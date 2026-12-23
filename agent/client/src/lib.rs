use reqwest::header::{HeaderMap, HeaderValue};
use reqwest::StatusCode;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("HTTP {status}: {body}")]
    Http { status: u16, body: String },
    #[error(transparent)]
    Request(#[from] reqwest::Error),
}

#[derive(Clone)]
pub struct Client {
    http: reqwest::Client,
    base_url: String,
    host: String,
}

impl Client {
    pub fn new(base_url: impl Into<String>, host: impl Into<String>) -> Self {
        Self {
            http: reqwest::Client::new(),
            base_url: base_url.into().trim_end_matches('/').to_string(),
            host: host.into(),
        }
    }

    pub fn host(&self) -> &str {
        &self.host
    }

    pub async fn register(&self, name: &str) -> Result<Agent, Error> {
        self.send(
            reqwest::Method::POST,
            "/api/v1/agents/register",
            Some(&RegisterRequest {
                name,
                host: &self.host,
            }),
        )
        .await
    }

    pub async fn register_job(&self, job: &RegisterJob) -> Result<Job, Error> {
        self.send(reqwest::Method::POST, "/api/v1/jobs/register", Some(job))
            .await
    }

    pub async fn upsert_job(&self, job: &UpsertJob) -> Result<Job, Error> {
        self.send(reqwest::Method::POST, "/api/v1/jobs", Some(job))
            .await
    }

    pub async fn create_execution(&self, execution: &CreateExecution) -> Result<Execution, Error> {
        self.send(reqwest::Method::POST, "/api/v1/executions", Some(execution))
            .await
    }

    pub async fn update_execution(
        &self,
        id: i64,
        update: &UpdateExecution,
    ) -> Result<Execution, Error> {
        self.send(
            reqwest::Method::PUT,
            &format!("/api/v1/executions/{id}"),
            Some(update),
        )
        .await
    }

    async fn send<B, T>(
        &self,
        method: reqwest::Method,
        path: &str,
        body: Option<&B>,
    ) -> Result<T, Error>
    where
        B: Serialize + ?Sized,
        T: DeserializeOwned,
    {
        let mut headers = HeaderMap::new();
        headers.insert(
            "X-Agent-Host",
            HeaderValue::from_str(&self.host).unwrap_or_else(|_| HeaderValue::from_static("")),
        );

        let mut request = self
            .http
            .request(method, format!("{}{path}", self.base_url))
            .headers(headers);
        if let Some(body) = body {
            request = request.json(body);
        }

        let response = request.send().await?;
        let status = response.status();
        if status.is_success() {
            return Ok(response.json().await?);
        }

        let body = response.text().await.unwrap_or_default();
        Err(Error::Http {
            status: status.as_u16(),
            body,
        })
    }
}

#[derive(Debug, Serialize)]
struct RegisterRequest<'a> {
    name: &'a str,
    host: &'a str,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Agent {
    pub id: i32,
    pub name: String,
    pub host: String,
    pub last_update: Option<String>,
    #[serde(default)]
    pub last_response: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RegisterJob {
    pub tag_name: String,
    pub crontab: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub logfile: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub errorfile: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub container_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub display_name: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpsertJob {
    pub tag_name: String,
    pub display_name: String,
    pub description: Option<String>,
    pub crontab: String,
    pub logfile: Option<String>,
    pub errorfile: Option<String>,
    pub application_id: Option<i32>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Job {
    pub id: i32,
    pub tag_name: String,
    pub display_name: String,
    pub description: Option<String>,
    pub crontab: String,
    pub logfile: Option<String>,
    pub errorfile: Option<String>,
    #[serde(default)]
    pub container_name: Option<String>,
    pub application_id: Option<i32>,
    pub agent_id: i32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum JobStatus {
    Success,
    Error,
    Pending,
    Blocked,
    Cancelled,
    Planned,
}

#[derive(Debug, Clone, Serialize)]
pub struct CreateExecution {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub job_id: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tag_slug: Option<String>,
    pub start_timestamp: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<JobStatus>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pid: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_time_alive: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub supervision: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct UpdateExecution {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<JobStatus>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pid: Option<i32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub last_time_alive: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Execution {
    pub id: serde_json::Value,
    pub job_id: i32,
    pub start_timestamp: String,
    pub status: JobStatus,
    pub pid: Option<i32>,
    pub last_time_alive: Option<String>,
    #[serde(default)]
    pub supervision: Option<String>,
}

pub fn is_auth_error(error: &Error) -> bool {
    matches!(
        error,
        Error::Http {
            status: code,
            ..
        } if *code == StatusCode::UNAUTHORIZED.as_u16()
            || *code == StatusCode::FORBIDDEN.as_u16()
    )
}
