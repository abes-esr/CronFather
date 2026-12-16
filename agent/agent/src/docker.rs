use std::collections::HashMap;

use async_trait::async_trait;
use bollard::models::ContainerSummary;
use bollard::query_parameters::ListContainersOptions;
use bollard::Docker;

pub const WATCH_LABEL: &str = "cronfather.watch=true";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WatchedContainer {
    pub id: String,
    pub name: String,
    pub labels: HashMap<String, String>,
    pub state: String,
}

#[derive(Debug, thiserror::Error)]
pub enum DockerError {
    #[error(transparent)]
    Bollard(#[from] bollard::errors::Error),
}

#[async_trait]
pub trait DockerSource: Send + Sync {
    async fn list_watched(&self) -> Result<Vec<WatchedContainer>, DockerError>;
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
            labels: summary.labels.unwrap_or_default(),
            state: summary
                .state
                .map(|state| state.to_string())
                .unwrap_or_default(),
        }
    }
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
    }

    #[tokio::test]
    async fn mock_lists_watched_containers() {
        let mut labels = HashMap::new();
        labels.insert("cronfather.watch".into(), "true".into());
        let docker = MockDocker {
            containers: vec![
                WatchedContainer {
                    id: "abc".into(),
                    name: "batch".into(),
                    labels,
                    state: "running".into(),
                },
                WatchedContainer {
                    id: "def".into(),
                    name: "other".into(),
                    labels: HashMap::new(),
                    state: "running".into(),
                },
            ],
        };
        let watched = docker.list_watched().await.unwrap();
        assert_eq!(watched.len(), 1);
        assert_eq!(watched[0].name, "batch");
    }
}
