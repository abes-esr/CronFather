use std::path::{Path, PathBuf};

use cronfather_client::{Client, CreateExecution, JobStatus};

const FILENAME_DATE_LEN: usize = 10;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SupervisionFileName {
    pub slug: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SupervisionReport {
    pub slug: String,
    pub start_timestamp: String,
    pub pid: Option<i32>,
    pub last_time_alive: Option<String>,
    pub status: JobStatus,
    pub complete: bool,
    pub content: String,
}

#[cfg(test)]
pub fn job_tag_slug(tag_name: &str) -> String {
    let trimmed = tag_name.trim().trim_start_matches('/');
    let without_sh = trimmed
        .strip_suffix(".sh")
        .or_else(|| {
            if trimmed.to_ascii_lowercase().ends_with(".sh") {
                Some(&trimmed[..trimmed.len() - 3])
            } else {
                None
            }
        })
        .unwrap_or(trimmed);
    without_sh.replace('/', "_")
}

pub fn parse_supervision_filename(name: &str) -> Option<SupervisionFileName> {
    if name.contains('/') || name.contains('\\') || name.contains("..") {
        return None;
    }
    let stem = name.strip_suffix(".sup")?;
    if !stem.ends_with('Z') {
        return None;
    }
    let t = stem.rfind('T')?;
    if t < FILENAME_DATE_LEN + 1 {
        return None;
    }
    let date_start = t - FILENAME_DATE_LEN;
    if date_start == 0 || stem.as_bytes().get(date_start - 1) != Some(&b'_') {
        return None;
    }
    let slug = &stem[..date_start - 1];
    let timestamp = &stem[date_start..];
    if slug.is_empty() || !looks_like_iso_timestamp(timestamp) {
        return None;
    }
    Some(SupervisionFileName {
        slug: slug.to_string(),
        timestamp: timestamp.to_string(),
    })
}

fn looks_like_iso_timestamp(value: &str) -> bool {
    let Some(rest) = value.strip_suffix('Z') else {
        return false;
    };
    let Some((date, time)) = rest.split_once('T') else {
        return false;
    };
    date.len() == FILENAME_DATE_LEN
        && date.as_bytes().get(4) == Some(&b'-')
        && date.as_bytes().get(7) == Some(&b'-')
        && time.len() >= 8
        && time.as_bytes().get(2) == Some(&b':')
        && time.as_bytes().get(5) == Some(&b':')
}

pub fn parse_supervision_content(slug: &str, filename_ts: &str, content: &str) -> Option<SupervisionReport> {
    let mut start_timestamp = None;
    let mut pid = None;
    let mut last_heartbeat = None;
    let mut last_event = None;
    let mut stop = false;
    let mut ended = false;

    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let mut parts = line.splitn(3, ';');
        let Some(timestamp) = parts.next().map(str::trim).filter(|value| !value.is_empty()) else {
            continue;
        };
        let Some(tag) = parts.next().map(str::trim) else {
            continue;
        };
        let extra = parts.next().map(str::trim).unwrap_or("");
        last_event = Some(timestamp.to_string());
        match tag.to_ascii_uppercase().as_str() {
            "START" => {
                if start_timestamp.is_none() {
                    start_timestamp = Some(timestamp.to_string());
                    pid = extra.parse().ok();
                }
            }
            "HRTBT" | "HEARTBEAT" => {
                last_heartbeat = Some(timestamp.to_string());
            }
            "STOP" => {
                stop = true;
            }
            "END" => {
                ended = true;
            }
            _ => {}
        }
    }

    let start_timestamp = start_timestamp.unwrap_or_else(|| filename_ts.to_string());
    let last_time_alive = last_heartbeat.or(last_event);
    let status = if !ended {
        JobStatus::Pending
    } else if !stop {
        JobStatus::Error
    } else {
        JobStatus::Success
    };

    Some(SupervisionReport {
        slug: slug.to_string(),
        start_timestamp,
        pid,
        last_time_alive,
        status,
        complete: ended,
        content: content.to_string(),
    })
}

pub async fn ingest_supervision_dir(
    client: &Client,
    folder: &Path,
) -> Result<(), Box<dyn std::error::Error>> {
    let mut entries = tokio::fs::read_dir(folder).await?;
    while let Some(entry) = entries.next_entry().await? {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let Some(name) = path.file_name().and_then(|value| value.to_str()) else {
            continue;
        };
        if let Err(error) = ingest_supervision_file(client, &path, name).await {
            tracing::warn!(file = %path.display(), %error, "supervision ingest failed");
        }
    }
    Ok(())
}

async fn ingest_supervision_file(
    client: &Client,
    path: &PathBuf,
    name: &str,
) -> Result<(), Box<dyn std::error::Error>> {
    let Some(file_name) = parse_supervision_filename(name) else {
        return Ok(());
    };
    let content = tokio::fs::read_to_string(path).await?;
    let Some(report) = parse_supervision_content(&file_name.slug, &file_name.timestamp, &content) else {
        return Ok(());
    };
    let payload = CreateExecution {
        job_id: None,
        tag_slug: Some(report.slug.clone()),
        start_timestamp: report.start_timestamp,
        status: Some(report.status.clone()),
        pid: report.pid,
        last_time_alive: report.last_time_alive,
        supervision: Some(report.content),
    };
    client.create_execution(&payload).await?;
    if report.complete {
        tokio::fs::remove_file(path).await?;
        tracing::info!(file = %path.display(), slug = %report.slug, "ingested and removed supervision file");
    } else {
        tracing::info!(file = %path.display(), slug = %report.slug, "ingested in-progress supervision file");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_replaces_slashes_and_strips_sh() {
        assert_eq!(job_tag_slug("/public/CRON/JOB.sh"), "public_CRON_JOB");
        assert_eq!(job_tag_slug("public/CRON/JOB.sh"), "public_CRON_JOB");
        assert_eq!(job_tag_slug("cronfather-mock"), "cronfather-mock");
        assert_eq!(
            job_tag_slug("/home/simon/DEV/HASH.sh"),
            "home_simon_DEV_HASH"
        );
        assert_eq!(
            job_tag_slug("cronfather-mock/scripts/job.sh"),
            "cronfather-mock_scripts_job"
        );
    }

    #[test]
    fn parses_filename_from_example() {
        let parsed = parse_supervision_filename("public_CRON_JOB_2026-12-23T10:06:55.659Z.sup")
            .unwrap();
        assert_eq!(parsed.slug, "public_CRON_JOB");
        assert_eq!(parsed.timestamp, "2026-12-23T10:06:55.659Z");
    }

    #[test]
    fn rejects_relative_or_non_sup_names() {
        assert!(parse_supervision_filename("../public_CRON_JOB_2026-12-23T10:06:55.659Z.sup").is_none());
        assert!(parse_supervision_filename("public_CRON_JOB.log").is_none());
        assert!(parse_supervision_filename("no-date.sup").is_none());
    }

    #[test]
    fn pending_without_end() {
        let report = parse_supervision_content(
            "public_CRON_JOB",
            "2026-12-23T10:06:55.659Z",
            "2026-12-23T10:06:55.659Z;START;26665169\n2026-12-23T10:07:55.659Z;HRTBT\n",
        )
        .unwrap();
        assert_eq!(report.status, JobStatus::Pending);
        assert!(!report.complete);
        assert_eq!(report.pid, Some(26665169));
        assert_eq!(report.last_time_alive.as_deref(), Some("2026-12-23T10:07:55.659Z"));
    }

    #[test]
    fn error_when_end_without_stop() {
        let report = parse_supervision_content(
            "public_CRON_JOB",
            "2026-12-23T10:06:55.659Z",
            "2026-12-23T10:06:55.659Z;START;1\n2026-12-23T10:08:55.659Z;END;1\n",
        )
        .unwrap();
        assert_eq!(report.status, JobStatus::Error);
        assert!(report.complete);
    }

    #[test]
    fn success_when_stop_and_end() {
        let source = include_str!("../../SUP_FILE.sup");
        let report = parse_supervision_content(
            "public_CRON_JOB",
            "2026-12-23T10:06:55.659Z",
            source,
        )
        .unwrap();
        assert_eq!(report.status, JobStatus::Success);
        assert!(report.complete);
        assert_eq!(report.pid, Some(26665169));
        assert_eq!(report.start_timestamp, "2026-12-23T10:06:55.659Z");
    }
}
