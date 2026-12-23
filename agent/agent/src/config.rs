use std::env;
use std::path::{Path, PathBuf};
use std::time::Duration;

pub const DEFAULT_CRONTAB_SYNC_INTERVAL_SECS: u64 = 3600;
pub const DEFAULT_SUPERVISION_INTERVAL_SECS: u64 = 30;

#[derive(Debug, thiserror::Error)]
pub enum ConfigError {
    #[error("missing required env {0}")]
    Missing(&'static str),
    #[error("invalid env {0}")]
    Invalid(&'static str),
    #[error("could not determine hostname")]
    Hostname,
}

#[derive(Debug, Clone)]
pub struct Config {
    pub master_url: String,
    pub host: String,
    pub name: String,
    pub crontab_path: Option<PathBuf>,
    pub crontab_sync_interval: Duration,
    pub supervision_folder: Option<PathBuf>,
    pub supervision_interval: Duration,
}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        let _ = dotenvy::dotenv();
        let master_url = required("CRONFATHER_MASTER_URL")?;
        let host = optional("CRONFATHER_HOST").map_or_else(machine_host, Ok)?;
        let name = optional("CRONFATHER_NAME").unwrap_or_else(|| host.clone());
        let crontab_path = optional("CRONFATHER_CRONTAB_PATH").map(PathBuf::from);
        let crontab_sync_interval = Duration::from_secs(parse_interval_secs(
            optional("CRONFATHER_CRONTAB_SYNC_INTERVAL_SECS").as_deref(),
            DEFAULT_CRONTAB_SYNC_INTERVAL_SECS,
            "CRONFATHER_CRONTAB_SYNC_INTERVAL_SECS",
        )?);
        let supervision_folder = optional("CRONFATHER_SUPERVISION_FOLDER").map(PathBuf::from);
        let supervision_interval = Duration::from_secs(parse_interval_secs(
            optional("CRONFATHER_SUPERVISION_INTERVAL_SECS").as_deref(),
            DEFAULT_SUPERVISION_INTERVAL_SECS,
            "CRONFATHER_SUPERVISION_INTERVAL_SECS",
        )?);
        Ok(Self {
            master_url,
            host,
            name,
            crontab_path,
            crontab_sync_interval,
            supervision_folder,
            supervision_interval,
        })
    }
}

pub fn parse_interval_secs(
    value: Option<&str>,
    default: u64,
    key: &'static str,
) -> Result<u64, ConfigError> {
    let Some(raw) = value else {
        return Ok(default);
    };
    let parsed = raw.parse::<u64>().map_err(|_| ConfigError::Invalid(key))?;
    if parsed == 0 {
        return Err(ConfigError::Invalid(key));
    }
    Ok(parsed)
}

pub fn is_system_crontab(path: &Path) -> bool {
    path == Path::new("/etc/crontab")
        || path
            .components()
            .any(|component| component.as_os_str() == "cron.d")
}

fn required(key: &'static str) -> Result<String, ConfigError> {
    optional(key).ok_or(ConfigError::Missing(key))
}

fn optional(key: &str) -> Option<String> {
    env::var(key)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn machine_host() -> Result<String, ConfigError> {
    hostname::get()
        .ok()
        .and_then(|name| name.into_string().ok())
        .filter(|name| !name.is_empty())
        .ok_or(ConfigError::Hostname)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn interval_defaults_when_unset() {
        assert_eq!(
            parse_interval_secs(None, DEFAULT_CRONTAB_SYNC_INTERVAL_SECS, "INTERVAL").unwrap(),
            3600
        );
    }

    #[test]
    fn interval_parses_positive_seconds() {
        assert_eq!(parse_interval_secs(Some("90"), 3600, "INTERVAL").unwrap(), 90);
    }

    #[test]
    fn interval_rejects_zero_and_invalid() {
        assert!(parse_interval_secs(Some("0"), 3600, "INTERVAL").is_err());
        assert!(parse_interval_secs(Some("nope"), 3600, "INTERVAL").is_err());
    }
}
