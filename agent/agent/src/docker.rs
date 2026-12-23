use std::collections::HashMap;

use async_trait::async_trait;
use bollard::exec::StartExecResults;
use bollard::models::{ContainerSummary, ExecConfig};
use bollard::query_parameters::ListContainersOptions;
use bollard::Docker;
use futures_util::StreamExt;

pub const WATCH_LABEL: &str = "cronfather.watch=true";

const COLLECT_CRONTAB_SH: &str = r#"
user=$(crontab -l 2>/dev/null) || true
if [ -n "$user" ]; then
  printf '%s\n' "$user"
  exit 0
fi
found=0
for f in /etc/cron.d/*; do
  [ -f "$f" ] || continue
  case "$f" in
    *.tmpl) continue ;;
  esac
  cat "$f"
  echo
  found=1
done
if [ -f /etc/crontab ]; then
  cat /etc/crontab
  found=1
fi
[ "$found" = 1 ]
"#;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatchedContainer {
    pub id: String,
    pub name: String,
    pub image: String,
    pub labels: HashMap<String, String>,
    pub state: String,
}

#[derive(Debug, thiserror::Error)]
pub enum DockerError {
    #[error(transparent)]
    Bollard(#[from] bollard::errors::Error),
    #[error("exec failed in {container}: {detail}")]
    Exec { container: String, detail: String },
}

#[async_trait]
pub trait DockerSource: Send + Sync {
    async fn list_watched(&self) -> Result<Vec<WatchedContainer>, DockerError>;
    async fn container_crontab(&self, container: &WatchedContainer) -> Result<String, DockerError>;
}

pub struct BollardDocker {
    docker: Docker,
}

impl BollardDocker {
    pub fn connect() -> Result<Self, DockerError> {
        Ok(Self {
            docker: Docker::connect_with_defaults()?,
        })
    }

    async fn exec(&self, container: &WatchedContainer, script: &str) -> Result<String, DockerError> {
        let target = if container.id.is_empty() {
            container.name.as_str()
        } else {
            container.id.as_str()
        };
        self.exec_cmd(
            target,
            vec![
                "/bin/sh".to_string(),
                "-c".to_string(),
                script.trim().to_string(),
            ],
        )
        .await
    }

    pub async fn exec_cmd(&self, container: &str, cmd: Vec<String>) -> Result<String, DockerError> {
        let created = self
            .docker
            .create_exec(
                container,
                ExecConfig {
                    attach_stdout: Some(true),
                    attach_stderr: Some(true),
                    cmd: Some(cmd),
                    ..Default::default()
                },
            )
            .await?;

        let mut stdout = String::new();
        let mut stderr = String::new();
        match self.docker.start_exec(&created.id, None).await? {
            StartExecResults::Attached { mut output, .. } => {
                while let Some(chunk) = output.next().await {
                    match chunk? {
                        bollard::container::LogOutput::StdOut { message }
                        | bollard::container::LogOutput::Console { message } => {
                            stdout.push_str(&String::from_utf8_lossy(&message));
                        }
                        bollard::container::LogOutput::StdErr { message } => {
                            stderr.push_str(&String::from_utf8_lossy(&message));
                        }
                        bollard::container::LogOutput::StdIn { .. } => {}
                    }
                }
            }
            StartExecResults::Detached => {
                return Err(DockerError::Exec {
                    container: container.to_string(),
                    detail: "exec detached".into(),
                });
            }
        }

        let inspect = self.docker.inspect_exec(&created.id).await?;
        let exit = inspect.exit_code.unwrap_or(0);
        if exit != 0 && stdout.trim().is_empty() {
            let detail = if stderr.trim().is_empty() {
                format!("exit {exit}")
            } else {
                format!("exit {exit}: {}", stderr.trim())
            };
            return Err(DockerError::Exec {
                container: container.to_string(),
                detail,
            });
        }
        Ok(stdout)
    }
}

#[async_trait]
impl DockerSource for BollardDocker {
    async fn list_watched(&self) -> Result<Vec<WatchedContainer>, DockerError> {
        let mut filters = HashMap::new();
        filters.insert("label".to_string(), vec![WATCH_LABEL.to_string()]);
        let options = ListContainersOptions {
            all: false,
            filters: Some(filters),
            ..Default::default()
        };
        let containers = self.docker.list_containers(Some(options)).await?;
        Ok(containers
            .into_iter()
            .map(WatchedContainer::from)
            .filter(|container| has_watch_label(&container.labels))
            .collect())
    }

    async fn container_crontab(&self, container: &WatchedContainer) -> Result<String, DockerError> {
        self.exec(container, COLLECT_CRONTAB_SH).await
    }
}

impl From<ContainerSummary> for WatchedContainer {
    fn from(summary: ContainerSummary) -> Self {
        let name = summary
            .names
            .unwrap_or_default()
            .into_iter()
            .next()
            .unwrap_or_default()
            .trim_start_matches('/')
            .to_string();
        Self {
            id: summary.id.unwrap_or_default(),
            name,
            image: summary.image.unwrap_or_default(),
            labels: summary.labels.unwrap_or_default(),
            state: summary
                .state
                .map(|state| state.to_string())
                .unwrap_or_default(),
        }
    }
}

pub fn is_allowed_container_name(name: &str) -> bool {
    let name = name.trim();
    if name.is_empty() || name.len() > 128 {
        return false;
    }
    let mut chars = name.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    first.is_ascii_alphanumeric()
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '.')
}

pub fn has_watch_label(labels: &HashMap<String, String>) -> bool {
    labels
        .get("cronfather.watch")
        .map(|value| value == "true")
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_plain_docker_container_names() {
        assert!(is_allowed_container_name("cronfather-mock"));
        assert!(is_allowed_container_name("cronfather-mock-2"));
        assert!(is_allowed_container_name("app.1"));
        assert!(!is_allowed_container_name(""));
        assert!(!is_allowed_container_name("../etc"));
        assert!(!is_allowed_container_name("abesesr/theses:main"));
        assert!(!is_allowed_container_name("name;rm"));
        assert!(!is_allowed_container_name("name with space"));
    }

    #[test]
    fn keeps_only_watch_true_labels() {
        let mut watched = HashMap::new();
        watched.insert("cronfather.watch".into(), "true".into());
        let mut ignored = HashMap::new();
        ignored.insert("cronfather.watch".into(), "false".into());
        assert!(has_watch_label(&watched));
        assert!(!has_watch_label(&ignored));
        assert!(!has_watch_label(&HashMap::new()));
    }

    struct MockDocker {
        containers: Vec<WatchedContainer>,
        crontabs: HashMap<String, String>,
    }

    #[async_trait]
    impl DockerSource for MockDocker {
        async fn list_watched(&self) -> Result<Vec<WatchedContainer>, DockerError> {
            Ok(self
                .containers
                .iter()
                .filter(|container| has_watch_label(&container.labels))
                .cloned()
                .collect())
        }

        async fn container_crontab(
            &self,
            container: &WatchedContainer,
        ) -> Result<String, DockerError> {
            self.crontabs
                .get(&container.name)
                .cloned()
                .ok_or_else(|| DockerError::Exec {
                    container: container.name.clone(),
                    detail: "no crontab".into(),
                })
        }
    }

    fn watched(name: &str, labels: HashMap<String, String>) -> WatchedContainer {
        WatchedContainer {
            id: name.into(),
            name: name.into(),
            image: "abesesr/theses:main-batch-indexation".into(),
            labels,
            state: "running".into(),
        }
    }

    #[tokio::test]
    async fn mock_lists_watched_containers() {
        let mut labels = HashMap::new();
        labels.insert("cronfather.watch".into(), "true".into());
        let docker = MockDocker {
            containers: vec![
                watched("batch", labels),
                watched("other", HashMap::new()),
            ],
            crontabs: HashMap::new(),
        };
        let watched_list = docker.list_watched().await.unwrap();
        assert_eq!(watched_list.len(), 1);
        assert_eq!(watched_list[0].name, "batch");
    }

    #[tokio::test]
    async fn mock_reads_container_crontab() {
        let mut labels = HashMap::new();
        labels.insert("cronfather.watch".into(), "true".into());
        let mut crontabs = HashMap::new();
        crontabs.insert(
            "batch".into(),
            "* * * * * /scripts/theses-batch-indexation.sh 1>/proc/1/fd/1 2>/proc/1/fd/2\n"
                .into(),
        );
        let docker = MockDocker {
            containers: vec![watched("batch", labels)],
            crontabs,
        };
        let source = docker
            .container_crontab(&docker.list_watched().await.unwrap()[0])
            .await
            .unwrap();
        assert!(source.contains("/scripts/theses-batch-indexation.sh"));
    }
}
