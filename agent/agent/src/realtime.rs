use std::io::SeekFrom;
use std::path::Path;
use std::time::Duration;

use crate::docker::{is_allowed_container_name, BollardDocker, DockerError};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::header::HeaderValue;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::connect_async;
use url::Url;

const RECONNECT_DELAY: Duration = Duration::from_secs(5);
const FILE_TAIL_MAX_BYTES: u64 = 256 * 1024;
const DEFAULT_TAIL_LINES: usize = 200;
const MAX_TAIL_LINES: usize = 2000;

pub type FetchReply = tokio::sync::oneshot::Sender<Result<(), String>>;
pub type FetchJobsTx = tokio::sync::mpsc::Sender<FetchReply>;

#[derive(Debug, thiserror::Error)]
pub enum RealtimeError {
    #[error("invalid master url")]
    Url,
    #[error("socket.io connect error: {0}")]
    Connect(String),
    #[error(transparent)]
    Ws(#[from] tokio_tungstenite::tungstenite::Error),
    #[error(transparent)]
    Http(#[from] tokio_tungstenite::tungstenite::http::Error),
    #[error(transparent)]
    Json(#[from] serde_json::Error),
}

pub fn socket_io_url(master_url: &str) -> Result<String, RealtimeError> {
    let trimmed = master_url.trim().trim_end_matches('/');
    let mut url = Url::parse(trimmed).map_err(|_| RealtimeError::Url)?;
    match url.scheme() {
        "https" | "wss" => {
            url.set_scheme("wss").map_err(|_| RealtimeError::Url)?;
        }
        "http" | "ws" => {
            url.set_scheme("ws").map_err(|_| RealtimeError::Url)?;
        }
        _ => return Err(RealtimeError::Url),
    }
    url.set_path("/socket.io/");
    url.set_query(Some("EIO=4&transport=websocket"));
    Ok(url.into())
}

pub fn parse_event(text: &str) -> Option<(Option<u64>, String, Vec<Value>)> {
    let rest = text.strip_prefix("42")?;
    let json_start = rest.find('[')?;
    let ack = if json_start == 0 {
        None
    } else {
        rest[..json_start].parse().ok()
    };
    let values: Vec<Value> = serde_json::from_str(&rest[json_start..]).ok()?;
    let event = values.first()?.as_str()?.to_string();
    Some((ack, event, values[1..].to_vec()))
}

pub fn subscribe_packets(host: &str) -> Result<Vec<String>, RealtimeError> {
    Ok(vec![format!(
        "42{}",
        serde_json::to_string(&json!(["subscribe", host]))?
    )])
}

pub fn pong_packets(host: &str, ack: Option<u64>) -> Result<Vec<String>, RealtimeError> {
    let payload = json!({"host": host});
    let mut packets = vec![format!(
        "42{}",
        serde_json::to_string(&json!(["pong", payload]))?
    )];
    if let Some(id) = ack {
        packets.push(format!(
            "43{id}{}",
            serde_json::to_string(&json!([payload]))?
        ));
    }
    Ok(packets)
}

pub async fn maintain_connection(master_url: &str, host: &str, fetch_tx: Option<FetchJobsTx>) {
    loop {
        match run_session(master_url, host, fetch_tx.as_ref()).await {
            Ok(()) => tracing::info!("socket.io session closed"),
            Err(error) => tracing::warn!(%error, "socket.io session failed"),
        }
        tokio::time::sleep(RECONNECT_DELAY).await;
    }
}

async fn run_session(
    master_url: &str,
    host: &str,
    fetch_tx: Option<&FetchJobsTx>,
) -> Result<(), RealtimeError> {
    let url = socket_io_url(master_url)?;
    let mut request = url.into_client_request()?;
    request.headers_mut().insert(
        "X-Agent-Host",
        HeaderValue::from_str(host).map_err(|_| RealtimeError::Url)?,
    );

    let (mut ws, _) = connect_async(request).await?;
    tracing::info!("socket.io websocket opened");

    let connect = format!("40{}", serde_json::to_string(&json!({"host": host}))?);
    let mut opened = false;

    while let Some(message) = ws.next().await {
        match message? {
            Message::Text(text) => {
                if !opened {
                    if text == "2" {
                        ws.send(Message::Text("3".into())).await?;
                        continue;
                    }
                    if text.starts_with('0') {
                        opened = true;
                        ws.send(Message::Text(connect.clone().into())).await?;
                    }
                    continue;
                }
                let outgoing = handle_packet(&text, host, fetch_tx).await?;
                for packet in outgoing {
                    ws.send(Message::Text(packet.into())).await?;
                }
            }
            Message::Ping(payload) => {
                ws.send(Message::Pong(payload)).await?;
            }
            Message::Close(_) => break,
            _ => {}
        }
    }

    Ok(())
}

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum FileReadError {
    #[error("Fichier introuvable")]
    NotFound,
    #[error("Fichier inaccessible")]
    Inaccessible,
    #[error("Ce chemin n'est pas un fichier")]
    NotAFile,
    #[error("Chemin invalide")]
    Invalid,
    #[error("Container invalide")]
    InvalidContainer,
    #[error("Container introuvable")]
    ContainerNotFound,
}

pub fn is_allowed_log_path(path: &str) -> bool {
    let path = path.trim();
    if path.is_empty() || path.contains('\0') {
        return false;
    }
    if path.starts_with("./") || path.starts_with("../") {
        return false;
    }
    if path.split(['/', '\\']).any(|part| part == "." || part == "..") {
        return false;
    }
    let lower = path.to_ascii_lowercase();
    lower.ends_with(".log") || lower.ends_with(".sup") || lower.ends_with(".error")
}

pub async fn read_tail(path: &str, max_lines: usize) -> Result<String, FileReadError> {
    if !is_allowed_log_path(path) {
        return Err(FileReadError::Invalid);
    }
    let path = Path::new(path);
    let meta = tokio::fs::metadata(path).await.map_err(map_io_error)?;
    if meta.is_dir() {
        return Err(FileReadError::NotAFile);
    }

    let mut file = tokio::fs::File::open(path)
        .await
        .map_err(map_io_error)?;
    let file_len = meta.len();
    let read_from = file_len.saturating_sub(FILE_TAIL_MAX_BYTES);
    if read_from > 0 {
        file.seek(SeekFrom::Start(read_from))
            .await
            .map_err(map_io_error)?;
    }

    let mut buf = Vec::new();
    file.read_to_end(&mut buf).await.map_err(map_io_error)?;
    let text = String::from_utf8_lossy(&buf);
    let content = if read_from > 0 {
        text.split_once('\n').map(|(_, rest)| rest).unwrap_or(&text)
    } else {
        &text
    };
    let lines: Vec<&str> = content.lines().collect();
    let take = max_lines.clamp(1, MAX_TAIL_LINES);
    let start = lines.len().saturating_sub(take);
    Ok(lines[start..].join("\n"))
}

const CONTAINER_TAIL_SH: &str = r#"
n=$1
f=$2
if [ ! -e "$f" ]; then exit 2; fi
if [ -d "$f" ]; then exit 3; fi
tail -n "$n" -- "$f"
"#;

pub async fn read_tail_in_container(
    container: &str,
    path: &str,
    max_lines: usize,
) -> Result<String, FileReadError> {
    if !is_allowed_log_path(path) {
        return Err(FileReadError::Invalid);
    }
    if !is_allowed_container_name(container) {
        return Err(FileReadError::InvalidContainer);
    }
    let docker = BollardDocker::connect().map_err(|_| FileReadError::Inaccessible)?;
    let take = max_lines.clamp(1, MAX_TAIL_LINES);
    let cmd = vec![
        "/bin/sh".to_string(),
        "-c".to_string(),
        CONTAINER_TAIL_SH.trim().to_string(),
        "cf-tail".to_string(),
        take.to_string(),
        path.to_string(),
    ];
    match docker.exec_cmd(container, cmd).await {
        Ok(stdout) => Ok(trim_tail_output(&stdout)),
        Err(error) => Err(map_docker_read_error(error)),
    }
}

fn trim_tail_output(stdout: &str) -> String {
    stdout.trim_end_matches('\n').to_string()
}

fn map_docker_read_error(error: DockerError) -> FileReadError {
    let text = error.to_string().to_ascii_lowercase();
    if text.contains("no such container") || text.contains("404") {
        return FileReadError::ContainerNotFound;
    }
    if let DockerError::Exec { detail, .. } = &error {
        if detail.contains("exit 2") {
            return FileReadError::NotFound;
        }
        if detail.contains("exit 3") {
            return FileReadError::NotAFile;
        }
    }
    FileReadError::Inaccessible
}

fn map_io_error(error: std::io::Error) -> FileReadError {
    match error.kind() {
        std::io::ErrorKind::NotFound => FileReadError::NotFound,
        std::io::ErrorKind::PermissionDenied => FileReadError::Inaccessible,
        _ => FileReadError::Inaccessible,
    }
}

fn fetch_jobs_packets(payload: &Value, ack: Option<u64>) -> Result<Vec<String>, RealtimeError> {
    let mut packets = vec![format!(
        "42{}",
        serde_json::to_string(&json!(["jobs_fetched", payload]))?
    )];
    if let Some(id) = ack {
        packets.push(ack_packet(id, payload)?);
    }
    Ok(packets)
}

async fn run_fetch_jobs(fetch_tx: Option<&FetchJobsTx>) -> Value {
    let Some(tx) = fetch_tx else {
        return json!({"ok": false, "error": "Fetch indisponible"});
    };
    let (reply, rx) = tokio::sync::oneshot::channel();
    if tx.send(reply).await.is_err() {
        return json!({"ok": false, "error": "Fetch indisponible"});
    }
    match rx.await {
        Ok(Ok(())) => json!({"ok": true}),
        Ok(Err(error)) => json!({"ok": false, "error": error}),
        Err(_) => json!({"ok": false, "error": "Fetch interrompu"}),
    }
}

fn ack_packet(id: u64, payload: &Value) -> Result<String, RealtimeError> {
    Ok(format!(
        "43{id}{}",
        serde_json::to_string(&json!([payload]))?
    ))
}

fn file_result_packets(
    payload: Value,
    ack: Option<u64>,
) -> Result<Vec<String>, RealtimeError> {
    let mut packets = vec![format!(
        "42{}",
        serde_json::to_string(&json!(["file_content", payload]))?
    )];
    if let Some(id) = ack {
        packets.push(ack_packet(id, &payload)?);
    }
    Ok(packets)
}

async fn handle_packet(
    text: &str,
    host: &str,
    fetch_tx: Option<&FetchJobsTx>,
) -> Result<Vec<String>, RealtimeError> {
    if text == "2" {
        return Ok(vec!["3".to_string()]);
    }
    if let Some(error) = text.strip_prefix("44") {
        return Err(RealtimeError::Connect(error.to_string()));
    }
    if text == "40" || text.starts_with("40{") {
        tracing::info!(host, "socket.io connected, subscribing to host room");
        return subscribe_packets(host);
    }
    if let Some((ack, event, data)) = parse_event(text) {
        if event == "ping" {
            tracing::info!("received ping");
            return pong_packets(host, ack);
        }
        if event == "fetch_jobs" {
            tracing::info!("received fetch_jobs");
            let payload = run_fetch_jobs(fetch_tx).await;
            return fetch_jobs_packets(&payload, ack);
        }
        if event == "read_file" {
            let req = data.first().cloned().unwrap_or_else(|| json!({}));
            let path = req
                .get("path")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            let lines = req
                .get("lines")
                .and_then(Value::as_u64)
                .unwrap_or(DEFAULT_TAIL_LINES as u64) as usize;
            let container = req
                .get("container")
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string);
            tracing::info!(
                path,
                container = container.as_deref().unwrap_or(""),
                lines,
                "reading file tail"
            );
            let result = if let Some(container) = container.as_deref() {
                read_tail_in_container(container, &path, lines).await
            } else {
                read_tail(&path, lines).await
            };
            let payload = match result {
                Ok(content) => json!({"ok": true, "path": path, "content": content}),
                Err(error) => json!({"ok": false, "path": path, "error": error.to_string()}),
            };
            return file_result_packets(payload, ack);
        }
    }
    Ok(vec![])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn socket_url_maps_http_to_engine_io() {
        assert_eq!(
            socket_io_url("http://localhost:5169/").unwrap(),
            "ws://localhost:5169/socket.io/?EIO=4&transport=websocket"
        );
        assert_eq!(
            socket_io_url("https://cronfather.example.local").unwrap(),
            "wss://cronfather.example.local/socket.io/?EIO=4&transport=websocket"
        );
    }

    #[test]
    fn parses_ping_with_and_without_ack() {
        let (ack, event, _) = parse_event(r#"42["ping"]"#).unwrap();
        assert_eq!(ack, None);
        assert_eq!(event, "ping");

        let (ack, event, _) = parse_event(r#"427["ping",{"ts":1}]"#).unwrap();
        assert_eq!(ack, Some(7));
        assert_eq!(event, "ping");
    }

    #[test]
    fn subscribe_packet_uses_host_as_room() {
        assert_eq!(
            subscribe_packets("simon-local").unwrap(),
            [r#"42["subscribe","simon-local"]"#]
        );
    }

    #[test]
    fn pong_packets_include_host_and_optional_ack() {
        let packets = pong_packets("agent-1.local", None).unwrap();
        assert_eq!(packets, [r#"42["pong",{"host":"agent-1.local"}]"#]);

        let packets = pong_packets("agent-1.local", Some(3)).unwrap();
        assert_eq!(
            packets[1],
            r#"433[{"host":"agent-1.local"}]"#
        );
    }

    fn ack_payload(packet: &str) -> Value {
        let json = packet.trim_start_matches(|c: char| c.is_ascii_digit());
        serde_json::from_str(json).unwrap()
    }

    #[tokio::test]
    async fn fetch_jobs_without_handler_acks_error() {
        let packets = handle_packet(r#"425["fetch_jobs"]"#, "host", None)
            .await
            .unwrap();
        assert_eq!(
            ack_payload(&packets[1]),
            json!([{"ok": false, "error": "Fetch indisponible"}])
        );
    }

    #[tokio::test]
    async fn fetch_jobs_runs_handler_and_acks() {
        let (tx, mut rx) = tokio::sync::mpsc::channel::<FetchReply>(1);
        let worker = tokio::spawn(async move {
            let reply = rx.recv().await.unwrap();
            reply.send(Ok(())).unwrap();
        });
        let packets = handle_packet(r#"421["fetch_jobs"]"#, "host", Some(&tx))
            .await
            .unwrap();
        assert_eq!(ack_payload(&packets[1]), json!([{"ok": true}]));
        worker.await.unwrap();
    }

    #[test]
    fn allows_only_log_and_sup_without_relative_segments() {
        assert!(is_allowed_log_path("/var/log/job.log"));
        assert!(is_allowed_log_path("/tmp/gamma.sup"));
        assert!(is_allowed_log_path("/tmp/job.error"));
        assert!(is_allowed_log_path("/tmp/Job.LOG"));
        assert!(!is_allowed_log_path("./job.log"));
        assert!(!is_allowed_log_path("../job.log"));
        assert!(!is_allowed_log_path("/tmp/../etc/passwd.log"));
        assert!(!is_allowed_log_path("/tmp/./job.log"));
        assert!(!is_allowed_log_path("/etc/passwd"));
        assert!(!is_allowed_log_path("/tmp/notes.txt"));
        assert!(!is_allowed_log_path(""));
    }

    #[tokio::test]
    async fn container_tail_rejects_invalid_names_without_docker() {
        assert_eq!(
            read_tail_in_container("../x", "/scripts/job.log", 10)
                .await
                .unwrap_err(),
            FileReadError::InvalidContainer
        );
        assert_eq!(
            read_tail_in_container("cronfather-mock", "../secret.log", 10)
                .await
                .unwrap_err(),
            FileReadError::Invalid
        );
        let packets = handle_packet(
            r#"421["read_file",{"path":"/scripts/job.log","container":"foo/bar"}]"#,
            "host",
            None,
        )
        .await
        .unwrap();
        assert_eq!(
            ack_payload(&packets[1]),
            json!([{"ok": false, "path": "/scripts/job.log", "error": "Container invalide"}])
        );
    }

    #[tokio::test]
    async fn tail_returns_last_lines() {
        let path = std::env::temp_dir().join(format!(
            "cronfather-tail-{}.log",
            std::process::id()
        ));
        tokio::fs::write(&path, "a\nb\nc\nd\n").await.unwrap();
        let content = read_tail(path.to_str().unwrap(), 2).await.unwrap();
        assert_eq!(content, "c\nd");
        tokio::fs::remove_file(&path).await.ok();
    }

    #[tokio::test]
    async fn tail_missing_file_is_not_found() {
        let error = read_tail("/no/such/cronfather-file.log", 10)
            .await
            .unwrap_err();
        assert_eq!(error, FileReadError::NotFound);
    }

    #[tokio::test]
    async fn tail_rejects_disallowed_paths_before_io() {
        assert_eq!(
            read_tail("../secret.log", 10).await.unwrap_err(),
            FileReadError::Invalid
        );
        assert_eq!(
            read_tail("./app.log", 10).await.unwrap_err(),
            FileReadError::Invalid
        );
        let txt = std::env::temp_dir().join(format!(
            "cronfather-tail-{}.txt",
            std::process::id()
        ));
        tokio::fs::write(&txt, "nope\n").await.unwrap();
        assert_eq!(
            read_tail(txt.to_str().unwrap(), 10).await.unwrap_err(),
            FileReadError::Invalid
        );
        tokio::fs::remove_file(&txt).await.ok();
    }
}
