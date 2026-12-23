use std::io;
use std::path::{Path, PathBuf};

use crate::config::is_system_crontab;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CronJob {
    pub schedule: String,
    pub user: Option<String>,
    pub command: String,
    pub logfile: Option<String>,
    pub errorfile: Option<String>,
}

pub struct LoadedCrontab {
    pub source: String,
    pub origin: String,
    pub system: bool,
}

pub fn current_username() -> Option<String> {
    std::env::var("USER")
        .ok()
        .or_else(|| std::env::var("LOGNAME").ok())
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

pub fn user_crontab_spool_paths(user: &str) -> [PathBuf; 2] {
    [
        PathBuf::from(format!("/var/spool/cron/crontabs/{user}")),
        PathBuf::from(format!("/var/spool/cron/{user}")),
    ]
}

pub async fn load_crontab(explicit: Option<&Path>) -> io::Result<LoadedCrontab> {
    if let Some(path) = explicit {
        let source = tokio::fs::read_to_string(path).await?;
        return Ok(LoadedCrontab {
            source,
            origin: path.display().to_string(),
            system: is_system_crontab(path),
        });
    }

    if let Some(user) = current_username() {
        for path in user_crontab_spool_paths(&user) {
            match tokio::fs::read_to_string(&path).await {
                Ok(source) => {
                    return Ok(LoadedCrontab {
                        source,
                        origin: path.display().to_string(),
                        system: false,
                    });
                }
                Err(error)
                    if error.kind() == io::ErrorKind::NotFound
                        || error.kind() == io::ErrorKind::PermissionDenied =>
                {
                    continue;
                }
                Err(error) => return Err(error),
            }
        }
    }

    let source = crontab_list().await?;
    Ok(LoadedCrontab {
        source,
        origin: "crontab -l".to_string(),
        system: false,
    })
}

async fn crontab_list() -> io::Result<String> {
    let output = tokio::process::Command::new("crontab")
        .arg("-l")
        .output()
        .await?;
    if output.status.success() {
        return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
    }
    let stderr = String::from_utf8_lossy(&output.stderr);
    if stderr.to_ascii_lowercase().contains("no crontab") {
        return Ok(String::new());
    }
    Err(io::Error::other(format!(
        "crontab -l failed: {}",
        stderr.trim()
    )))
}

pub fn parse_crontab(source: &str, system: bool) -> Vec<CronJob> {
    source
        .lines()
        .filter_map(|line| parse_line(line, system))
        .collect()
}

pub fn parse_crontab_mixed(source: &str) -> Vec<CronJob> {
    source.lines().filter_map(parse_line_mixed).collect()
}

pub fn docker_container_ref(container_name: &str, image: &str) -> String {
    let name = container_name.trim();
    if name.is_empty() {
        image.trim().to_string()
    } else {
        name.to_string()
    }
}

pub fn docker_job_tag(container_name: &str, image: &str, script: &str) -> String {
    let container = docker_container_ref(container_name, image);
    let script = script.trim();
    if script.is_empty() {
        container
    } else if script.starts_with('/') {
        format!("{container}{script}")
    } else {
        format!("{container}/{script}")
    }
}

fn parse_line(line: &str, system: bool) -> Option<CronJob> {
    let line = line.trim();
    if is_commented_or_blank(line) {
        return None;
    }

    let mut tokens = line.split_whitespace().peekable();
    let schedule = if line.starts_with('@') {
        tokens.next()?.to_string()
    } else {
        let fields: Vec<&str> = (0..5).filter_map(|_| tokens.next()).collect();
        if fields.len() != 5 {
            return None;
        }
        fields.join(" ")
    };

    let user = if system {
        Some(tokens.next()?.to_string())
    } else {
        None
    };

    let rest: Vec<&str> = tokens.collect();
    if rest.is_empty() {
        return None;
    }
    let (command, logfile, errorfile) = extract_redirects(&rest);

    if command.is_empty() {
        return None;
    }

    Some(CronJob {
        schedule,
        user,
        command,
        logfile,
        errorfile,
    })
}

fn parse_line_mixed(line: &str) -> Option<CronJob> {
    let as_user = parse_line(line, false);
    let as_system = parse_line(line, true);
    match (as_user, as_system) {
        (Some(_user), Some(system))
            if is_cron_user(system.user.as_deref()) && looks_like_command(&system.command) =>
        {
            Some(system)
        }
        (Some(user), _) => Some(user),
        (None, Some(system)) => Some(system),
        (None, None) => None,
    }
}

fn is_cron_user(user: Option<&str>) -> bool {
    let Some(user) = user else {
        return false;
    };
    let mut chars = user.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    (first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
        && !user.contains('/')
}

fn looks_like_command(command: &str) -> bool {
    command.starts_with('/') || command.starts_with('.') || command.starts_with('$')
}

impl CronJob {
    pub fn tag_name(&self) -> String {
        job_tag_name(self)
    }

    pub fn display_name(&self) -> String {
        docker_container_name(&self.command)
            .unwrap_or_else(|| self.command_path().unwrap_or_else(|| self.command.clone()))
    }

    pub fn command_path(&self) -> Option<String> {
        command_path(&self.command)
    }
}

pub fn job_tag_name(job: &CronJob) -> String {
    docker_container_name(&job.command)
        .or_else(|| job.command_path())
        .unwrap_or_else(|| job.command.clone())
}

pub fn command_path(command: &str) -> Option<String> {
    command.split_whitespace().next().and_then(nonempty)
}

pub fn docker_container_name(command: &str) -> Option<String> {
    let tokens: Vec<&str> = command.split_whitespace().collect();
    let mut index = 0;
    while index < tokens.len() {
        let token = tokens[index];
        if let Some(name) = token.strip_prefix("--name=") {
            return nonempty(name);
        }
        if token == "--name" {
            return tokens.get(index + 1).copied().and_then(nonempty);
        }
        index += 1;
    }
    None
}

fn nonempty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn is_commented_or_blank(line: &str) -> bool {
    line.is_empty() || line.starts_with('#')
}

fn extract_redirects(tokens: &[&str]) -> (String, Option<String>, Option<String>) {
    let mut command = Vec::new();
    let mut logfile = None;
    let mut errorfile = None;
    let mut index = 0;

    while index < tokens.len() {
        let token = tokens[index];
        if let Some(path) = redirect_path(token, "2>>") {
            errorfile = keep_redirect(&owned_or_next(path, tokens, &mut index));
        } else if let Some(path) = redirect_path(token, "2>") {
            errorfile = keep_redirect(&owned_or_next(path, tokens, &mut index));
        } else if let Some(path) = redirect_path(token, "1>>") {
            logfile = keep_redirect(&owned_or_next(path, tokens, &mut index));
        } else if let Some(path) = redirect_path(token, "1>") {
            logfile = keep_redirect(&owned_or_next(path, tokens, &mut index));
        } else if let Some(path) = redirect_path(token, ">>") {
            logfile = keep_redirect(&owned_or_next(path, tokens, &mut index));
        } else if let Some(path) = redirect_path(token, ">") {
            logfile = keep_redirect(&owned_or_next(path, tokens, &mut index));
        } else {
            command.push(token.to_string());
        }
        index += 1;
    }

    (command.join(" "), logfile, errorfile)
}

fn redirect_path<'a>(token: &'a str, prefix: &str) -> Option<&'a str> {
    token.strip_prefix(prefix)
}

fn keep_redirect(path: &str) -> Option<String> {
    let trimmed = path.trim();
    if trimmed.is_empty() || trimmed.starts_with("/proc/") {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn owned_or_next(path: &str, tokens: &[&str], index: &mut usize) -> String {
    if path.is_empty() {
        *index += 1;
        tokens.get(*index).copied().unwrap_or_default().to_string()
    } else {
        path.to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spool_paths_follow_debian_then_rhel() {
        let paths = user_crontab_spool_paths("deploy");
        assert_eq!(paths[0].as_os_str(), "/var/spool/cron/crontabs/deploy");
        assert_eq!(paths[1].as_os_str(), "/var/spool/cron/deploy");
    }

    #[test]
    fn skips_comments_and_blanks() {
        let jobs = parse_crontab("# comment\n\n  \n0 2 * * * echo hi\n", false);
        assert_eq!(jobs.len(), 1);
        assert_eq!(jobs[0].schedule, "0 2 * * *");
        assert_eq!(jobs[0].command, "echo hi");
    }

    #[test]
    fn ignores_commented_out_cron_lines() {
        let source = "\
# 0 2 * * * docker run --label cronfather.watch=true disabled
  # 30 3 * * * docker run --label cronfather.watch=true also-disabled
0 4 * * * docker run --label cronfather.watch=true enabled
";
        let jobs = parse_crontab(source, false);
        assert_eq!(jobs.len(), 1);
        assert_eq!(jobs[0].schedule, "0 4 * * *");
        assert_eq!(
            jobs[0].command,
            "docker run --label cronfather.watch=true enabled"
        );
    }

    #[test]
    fn parses_user_crontab_with_docker_and_redirects() {
        let line = "0 2 * * * docker run --name theses-harvest --label cronfather.watch=true image >> /var/log/x.log 2>> /var/log/x.err";
        let jobs = parse_crontab(line, false);
        assert_eq!(
            jobs[0],
            CronJob {
                schedule: "0 2 * * *".into(),
                user: None,
                command: "docker run --name theses-harvest --label cronfather.watch=true image"
                    .into(),
                logfile: Some("/var/log/x.log".into()),
                errorfile: Some("/var/log/x.err".into()),
            }
        );
    }

    #[test]
    fn parses_system_crontab_with_user() {
        let line = "30 3 * * * root docker run --label cronfather.watch=true image > /var/log/out.log 2> /var/log/err.log";
        let jobs = parse_crontab(line, true);
        assert_eq!(jobs[0].schedule, "30 3 * * *");
        assert_eq!(jobs[0].user.as_deref(), Some("root"));
        assert_eq!(
            jobs[0].command,
            "docker run --label cronfather.watch=true image"
        );
        assert_eq!(jobs[0].logfile.as_deref(), Some("/var/log/out.log"));
        assert_eq!(jobs[0].errorfile.as_deref(), Some("/var/log/err.log"));
    }

    #[test]
    fn parses_nickname_schedule() {
        let jobs = parse_crontab("@daily /usr/local/bin/backup", false);
        assert_eq!(jobs[0].schedule, "@daily");
        assert_eq!(jobs[0].command, "/usr/local/bin/backup");
    }

    #[test]
    fn parses_attached_redirects() {
        let jobs = parse_crontab("0 * * * * /bin/job >>/tmp/out.log 2>>/tmp/err.log", false);
        assert_eq!(jobs[0].command, "/bin/job");
        assert_eq!(jobs[0].logfile.as_deref(), Some("/tmp/out.log"));
        assert_eq!(jobs[0].errorfile.as_deref(), Some("/tmp/err.log"));
    }

    #[test]
    fn tag_name_uses_docker_name_flag() {
        let jobs = parse_crontab(
            "0 2 * * * docker run --name theses-harvest --label cronfather.watch=true image",
            false,
        );
        assert_eq!(jobs[0].tag_name(), "theses-harvest");
        assert_eq!(jobs[0].display_name(), "theses-harvest");
    }

    #[test]
    fn tag_name_uses_docker_name_equals() {
        let jobs = parse_crontab("0 2 * * * docker run --name=backup image", false);
        assert_eq!(jobs[0].tag_name(), "backup");
    }

    #[test]
    fn tag_name_uses_command_path() {
        let jobs = parse_crontab("0 2 * * * /usr/local/bin/backup --full", false);
        assert_eq!(jobs[0].tag_name(), "/usr/local/bin/backup");
        assert_eq!(jobs[0].display_name(), "/usr/local/bin/backup");
        let other = parse_crontab("30 2 * * * /usr/local/bin/backup --full", false);
        assert_eq!(jobs[0].tag_name(), other[0].tag_name());
    }

    #[test]
    fn mixed_parse_keeps_five_field_cronie_lines() {
        let source = "\
* * * * * /scripts/theses-batch-indexation.sh 1>/proc/1/fd/1 2>/proc/1/fd/2
* * * * * /scripts/theses-batch-suppression.sh 1>/proc/1/fd/1 2>/proc/1/fd/2
";
        let jobs = parse_crontab_mixed(source);
        assert_eq!(jobs.len(), 2);
        assert_eq!(jobs[0].schedule, "* * * * *");
        assert_eq!(jobs[0].user, None);
        assert_eq!(jobs[0].command, "/scripts/theses-batch-indexation.sh");
        assert_eq!(jobs[0].logfile, None);
        assert_eq!(jobs[0].errorfile, None);
    }

    #[test]
    fn docker_job_tag_uses_container_and_script() {
        assert_eq!(
            docker_job_tag(
                "theses-batch-indexation",
                "abesesr/theses:main-batch-indexation",
                "/scripts/index.sh",
            ),
            "theses-batch-indexation/scripts/index.sh"
        );
        assert_eq!(
            docker_job_tag("cronfather-mock", "cronfather-mock:latest", "/scripts/job.sh"),
            "cronfather-mock/scripts/job.sh"
        );
        assert_eq!(
            docker_job_tag("", "abesesr/theses:main-batch-indexation", "/scripts/job.sh"),
            "abesesr/theses:main-batch-indexation/scripts/job.sh"
        );
        assert_eq!(docker_job_tag("batch", "image", "job.sh"), "batch/job.sh");
        assert_eq!(docker_container_ref("cronfather-mock", "image"), "cronfather-mock");
        assert_eq!(docker_container_ref("  ", "image"), "image");
    }

    #[test]
    fn mixed_parse_reads_system_cron_d_user_field() {
        let jobs = parse_crontab_mixed("30 3 * * * root /scripts/job.sh >> /var/log/out.log");
        assert_eq!(jobs[0].schedule, "30 3 * * *");
        assert_eq!(jobs[0].user.as_deref(), Some("root"));
        assert_eq!(jobs[0].command, "/scripts/job.sh");
        assert_eq!(jobs[0].logfile.as_deref(), Some("/var/log/out.log"));
    }
}
