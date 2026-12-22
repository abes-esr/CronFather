use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::header::HeaderValue;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::connect_async;
use url::Url;

const RECONNECT_DELAY: Duration = Duration::from_secs(5);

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

pub async fn maintain_connection(master_url: &str, host: &str) {
    loop {
        match run_session(master_url, host).await {
            Ok(()) => tracing::info!("socket.io session closed"),
            Err(error) => tracing::warn!(%error, "socket.io session failed"),
        }
        tokio::time::sleep(RECONNECT_DELAY).await;
    }
}

async fn run_session(master_url: &str, host: &str) -> Result<(), RealtimeError> {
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
                let outgoing = handle_packet(&text, host)?;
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

fn handle_packet(text: &str, host: &str) -> Result<Vec<String>, RealtimeError> {
    if text == "2" {
        return Ok(vec!["3".to_string()]);
    }
    if let Some(error) = text.strip_prefix("44") {
        return Err(RealtimeError::Connect(error.to_string()));
    }
    if let Some((ack, event, _)) = parse_event(text) {
        if event == "ping" {
            tracing::info!("received ping");
            return pong_packets(host, ack);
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
    fn pong_packets_include_host_and_optional_ack() {
        let packets = pong_packets("agent-1.local", None).unwrap();
        assert_eq!(packets, [r#"42["pong",{"host":"agent-1.local"}]"#]);

        let packets = pong_packets("agent-1.local", Some(3)).unwrap();
        assert_eq!(
            packets[1],
            r#"433[{"host":"agent-1.local"}]"#
        );
    }
}
