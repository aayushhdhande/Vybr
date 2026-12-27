use std::{sync::OnceLock, time::Duration};

use base64::{engine::general_purpose::STANDARD, Engine as _};
use reqwest::{header::CONTENT_TYPE, Client, StatusCode};

const LRCLIB_PREFIX: &str = "https://lrclib.net/api/";
const ALLOWED_LYRICS_PREFIXES: &[&str] = &[
    "https://lrclib.net/api/",
    "https://lyricsplus.binimum.org/",
    "https://lyricsplus.prjktla.workers.dev/",
    "https://lyricsplus-seven.vercel.app/",
    "https://lyrics-plus-backend.vercel.app/",
    "https://api-lyrics.simpmusic.org/",
];
const MAX_ARTWORK_BYTES: usize = 8 * 1024 * 1024;
const USER_AGENT: &str = "Vybr/1.0.0 (https://github.com/vybr-app)";

static HTTP_CLIENT: OnceLock<Client> = OnceLock::new();

fn client() -> &'static Client {
    HTTP_CLIENT.get_or_init(|| {
        Client::builder()
            .timeout(Duration::from_secs(10))
            .user_agent(USER_AGENT)
            .build()
            .unwrap_or_else(|_| Client::new())
    })
}

#[tauri::command]
pub async fn fetch_lrclib_json(url: String) -> Result<Option<String>, String> {
    if !url.starts_with(LRCLIB_PREFIX) {
        return Err("URL rejected: must start with https://lrclib.net/api/".to_string());
    }

    let response = client()
        .get(&url)
        .send()
        .await
        .map_err(|err| format!("LRCLIB request failed: {err}"))?;

    match response.status() {
        StatusCode::OK => {
            let body = response
                .text()
                .await
                .map_err(|err| format!("Failed reading LRCLIB response body: {err}"))?;
            Ok(Some(body))
        }
        StatusCode::NOT_FOUND => Ok(None),
        status => Err(format!("LRCLIB returned HTTP {status}")),
    }
}

fn is_retryable_status(status: StatusCode) -> bool {
    matches!(
        status,
        StatusCode::TOO_MANY_REQUESTS
            | StatusCode::BAD_GATEWAY
            | StatusCode::SERVICE_UNAVAILABLE
            | StatusCode::GATEWAY_TIMEOUT
    )
}

pub fn is_allowed_lyrics_url(url: &str) -> bool {
    ALLOWED_LYRICS_PREFIXES
        .iter()
        .any(|prefix| url.starts_with(prefix))
}

pub async fn fetch_lyrics_api_inner(url: &str) -> Result<Option<String>, String> {
    if !is_allowed_lyrics_url(url) {
        return Err("Disallowed lyrics host".to_string());
    }

    for attempt in 0..2 {
        let response = client()
            .get(url)
            .timeout(Duration::from_millis(4500))
            .send()
            .await
            .map_err(|err| format!("Lyrics request failed: {err}"))?;

        let status = response.status();
        match status {
            StatusCode::OK => {
                let body = response
                    .text()
                    .await
                    .map_err(|err| format!("Failed reading lyrics response body: {err}"))?;
                return Ok(Some(body));
            }
            StatusCode::NOT_FOUND => return Ok(None),
            _ if attempt == 0 && is_retryable_status(status) => {
                tokio::time::sleep(Duration::from_millis(250)).await;
                continue;
            }
            _ => return Err(format!("Lyrics API returned HTTP {status}")),
        }
    }

    Err("Lyrics API request exhausted retries".to_string())
}

#[tauri::command]
pub async fn fetch_lyrics_api(url: String) -> Result<Option<String>, String> {
    fetch_lyrics_api_inner(&url).await
}

const ALLOWED_ARTWORK_PREFIXES: &[&str] = &[
    "https://lh3.googleusercontent.com/",
    "https://lh4.googleusercontent.com/",
    "https://lh5.googleusercontent.com/",
    "https://lh6.googleusercontent.com/",
    "https://i.ytimg.com/",
    "https://yt3.ggpht.com/",
    "https://yt3.googleusercontent.com/",
];

pub fn is_allowed_artwork_url(url: &str) -> bool {
    ALLOWED_ARTWORK_PREFIXES
        .iter()
        .any(|prefix| url.starts_with(prefix))
}

pub async fn fetch_artwork_data_url_inner(url: &str) -> Result<String, String> {
    if !url.starts_with("https://") {
        return Err("Artwork URL rejected: must start with https://".to_string());
    }

    let response = client()
        .get(url)
        .send()
        .await
        .map_err(|err| format!("Artwork request failed: {err}"))?;

    if !response.status().is_success() {
        return Err(format!("Artwork returned HTTP {}", response.status()));
    }

    if let Some(len) = response.content_length() {
        if len > MAX_ARTWORK_BYTES as u64 {
            return Err("Artwork rejected: exceeds 8 MB size limit".to_string());
        }
    }

    let content_type = response
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .map(|raw| raw.split(';').next().unwrap_or("").trim().to_ascii_lowercase())
        .filter(|ct| ct.starts_with("image/"))
        .unwrap_or_else(|| "image/jpeg".to_string());

    let bytes = response
        .bytes()
        .await
        .map_err(|err| format!("Failed reading artwork bytes: {err}"))?;

    if bytes.len() > MAX_ARTWORK_BYTES {
        return Err("Artwork rejected: exceeds 8 MB size limit".to_string());
    }

    let encoded = STANDARD.encode(&bytes);
    Ok(format!("data:{content_type};base64,{encoded}"))
}

#[tauri::command]
pub async fn fetch_artwork_data_url(url: String) -> Result<String, String> {
    fetch_artwork_data_url_inner(&url).await
}
