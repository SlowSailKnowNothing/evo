pub mod keychain;

use axum::{
    body::Body,
    extract::{Query, State},
    http::{HeaderMap, StatusCode},
    response::Response,
    routing::post,
    Router,
};
use futures_util::StreamExt;
use reqwest::Client;
use serde::Deserialize;
use std::sync::Arc;
use tokio::sync::oneshot;

const ALLOWED_HOSTS: &[&str] = &[
    "api.anthropic.com",
    "api.openai.com",
    "generativelanguage.googleapis.com",
];

#[derive(Clone)]
struct ProxyState {
    client: Client,
    auth_token: String,
}

#[derive(Deserialize)]
struct ProxyParams {
    url: String,
    provider: Option<String>,
}

pub struct ProxyServer {
    pub port: u16,
    pub auth_token: String,
    _shutdown: oneshot::Sender<()>,
}

impl ProxyServer {
    pub async fn start() -> Result<Self, String> {
        let port = portpicker::pick_unused_port().ok_or("No available port")?;
        let auth_token = uuid::Uuid::new_v4().to_string();
        let state = Arc::new(ProxyState {
            client: Client::new(),
            auth_token: auth_token.clone(),
        });

        let app = Router::new()
            .route("/proxy", post(handle_proxy))
            .with_state(state);

        let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port));
        let listener = tokio::net::TcpListener::bind(addr)
            .await
            .map_err(|e| e.to_string())?;

        let (tx, rx) = oneshot::channel::<()>();

        tokio::spawn(async move {
            axum::serve(listener, app)
                .with_graceful_shutdown(async {
                    let _ = rx.await;
                })
                .await
                .ok();
        });

        Ok(Self {
            port,
            auth_token,
            _shutdown: tx,
        })
    }
}

fn validate_url(url: &str) -> Result<(), StatusCode> {
    let parsed = reqwest::Url::parse(url).map_err(|_| StatusCode::BAD_REQUEST)?;
    let host = parsed.host_str().ok_or(StatusCode::BAD_REQUEST)?;
    if !ALLOWED_HOSTS.contains(&host) {
        return Err(StatusCode::FORBIDDEN);
    }
    Ok(())
}

async fn handle_proxy(
    State(state): State<Arc<ProxyState>>,
    Query(params): Query<ProxyParams>,
    headers: HeaderMap,
    body: Body,
) -> Result<Response<Body>, StatusCode> {
    // Verify auth token
    let auth_header = headers
        .get("x-proxy-token")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if auth_header != state.auth_token {
        return Err(StatusCode::UNAUTHORIZED);
    }

    let provider = params.provider.as_deref().unwrap_or("openai");

    // Validate URL against whitelist
    validate_url(&params.url)?;

    // Build the target URL, injecting Gemini API key as query param
    let mut target_url = params.url.clone();
    if provider == "google" {
        if let Ok(Some(key)) = keychain::get_api_key("google") {
            let separator = if target_url.contains('?') { "&" } else { "?" };
            target_url = format!("{target_url}{separator}key={key}");
        }
    }

    // Build outgoing request
    let mut req_builder = state.client.post(&target_url);

    // Forward content-type
    if let Some(ct) = headers.get("content-type") {
        req_builder = req_builder.header("content-type", ct);
    }

    // Inject auth headers based on provider
    match provider {
        "anthropic" => {
            if let Ok(Some(key)) = keychain::get_api_key("anthropic") {
                req_builder = req_builder
                    .header("x-api-key", &key)
                    .header("anthropic-version", "2023-06-01");
            }
        }
        "openai" => {
            if let Ok(Some(key)) = keychain::get_api_key("openai") {
                req_builder = req_builder.header("authorization", format!("Bearer {key}"));
            }
        }
        // Gemini key already injected via URL query param
        _ => {}
    }

    // Stream the request body
    let body_bytes = axum::body::to_bytes(body, 10 * 1024 * 1024)
        .await
        .map_err(|_| StatusCode::BAD_REQUEST)?;

    let resp = req_builder
        .body(body_bytes)
        .send()
        .await
        .map_err(|_| StatusCode::BAD_GATEWAY)?;

    // Stream the response back
    let status = StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::OK);
    let mut response_builder = Response::builder().status(status);

    // Forward relevant headers
    for key in ["content-type", "transfer-encoding"] {
        if let Some(val) = resp.headers().get(key) {
            response_builder = response_builder.header(key, val);
        }
    }

    // Enable SSE streaming
    response_builder = response_builder.header("cache-control", "no-cache");

    let stream = resp.bytes_stream().map(|chunk| {
        chunk.map_err(std::io::Error::other)
    });

    let body = Body::from_stream(stream);

    response_builder
        .body(body)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)
}
