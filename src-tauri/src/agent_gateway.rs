use crate::account::{
    default_indicator_settings, validate_indicator_settings, validate_snapshot, AccountManager,
    AccountSnapshot, AccountStateResult, CategoryRecord, IndicatorSettings, StockRecord,
};
use crate::agent_guayao::get_guayao;
use crate::agent_presence::{AgentClientActivity, AgentPresence, AgentTask};
use crate::commands::chip;
use crate::local_preferences::LocalPreferencesManager;
use crate::market_watcher::{is_global_symbol, HistoryPoint, MarketManager, MarketTick};
use rand::{rngs::OsRng, RngCore};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

const MAX_BODY_BYTES: usize = 1024 * 1024;
const MAX_SYMBOLS: usize = 20;
const MAX_BARS: usize = 500;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(30);
const ANALYSIS_DEADLINE: Duration = Duration::from_secs(25);
const AGENT_MAX_WORKERS: usize = 8;
const MCP_PROTOCOL_VERSION: &str = "2025-06-18";
const SUPABASE_MARKET_SENTIMENT_URL: &str =
    "https://zifjsqcvahkpytcklzed.supabase.co/rest/v1/market_sentiment";
const SUPABASE_PUBLISHABLE_KEY: &str = "sb_publishable_3zxE5vieYY_1OKCWAfPlAw_SSlSUqv8";

pub struct AgentGateway {
    pub endpoint: String,
    pub discovery_path: PathBuf,
    pub bridge_path: PathBuf,
    available: bool,
    error: Option<String>,
    last_client_activity_at: Arc<AtomicU64>,
    presence: Arc<AgentPresence>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentGatewayConfig {
    pub available: bool,
    pub endpoint: String,
    pub discovery_path: String,
    pub bridge_path: String,
    pub protocol_version: String,
    pub error: Option<String>,
    pub last_client_activity_at: Option<u64>,
    pub clients: Vec<AgentClientActivity>,
}

impl AgentGateway {
    pub fn disconnect_client(&self, client_id: String) {
        self.presence.disconnect(client_id);
    }

    pub fn config(&self) -> AgentGatewayConfig {
        AgentGatewayConfig {
            available: self.available,
            endpoint: self.endpoint.clone(),
            discovery_path: self.discovery_path.to_string_lossy().to_string(),
            bridge_path: self.bridge_path.to_string_lossy().to_string(),
            protocol_version: MCP_PROTOCOL_VERSION.to_string(),
            error: self.error.clone(),
            last_client_activity_at: match self.last_client_activity_at.load(Ordering::Acquire) {
                0 => None,
                value => Some(value),
            },
            clients: self.presence.snapshot(Instant::now()),
        }
    }

    pub fn unavailable(app: &AppHandle, error: impl Into<String>) -> Self {
        let discovery_path = app
            .path()
            .app_data_dir()
            .ok()
            .map(|path| path.join("slstening-agent.json"))
            .unwrap_or_default();
        let bridge_path = resolve_bridge_path(app).unwrap_or_default();
        if !discovery_path.as_os_str().is_empty() {
            cleanup_discovery(&discovery_path);
        }
        Self {
            endpoint: String::new(),
            discovery_path,
            bridge_path,
            available: false,
            error: Some(sanitize_gateway_error(&error.into())),
            last_client_activity_at: Arc::new(AtomicU64::new(0)),
            presence: Arc::new(AgentPresence::default()),
        }
    }
}

impl Drop for AgentGateway {
    fn drop(&mut self) {
        if !self.discovery_path.as_os_str().is_empty() {
            cleanup_discovery(&self.discovery_path);
        }
    }
}

#[derive(Clone)]
struct GatewayContext {
    token: String,
    port: u16,
    account: AccountManager,
    local_preferences: LocalPreferencesManager,
    market: Arc<MarketManager>,
    http: reqwest::Client,
    app: AppHandle,
    rate: Arc<Mutex<RateLimit>>,
    last_client_activity_at: Arc<AtomicU64>,
    presence: Arc<AgentPresence>,
}

#[derive(Clone)]
struct ConnectionLimiter {
    active: Arc<AtomicUsize>,
    max: usize,
}

struct ConnectionPermit {
    active: Arc<AtomicUsize>,
}

impl ConnectionLimiter {
    fn new(max: usize) -> Self {
        Self {
            active: Arc::new(AtomicUsize::new(0)),
            max,
        }
    }

    fn try_acquire(&self) -> Option<ConnectionPermit> {
        let mut current = self.active.load(Ordering::Acquire);
        loop {
            if current >= self.max {
                return None;
            }
            match self.active.compare_exchange_weak(
                current,
                current + 1,
                Ordering::AcqRel,
                Ordering::Acquire,
            ) {
                Ok(_) => {
                    return Some(ConnectionPermit {
                        active: Arc::clone(&self.active),
                    });
                }
                Err(actual) => current = actual,
            }
        }
    }

    #[cfg(test)]
    fn active(&self) -> usize {
        self.active.load(Ordering::Acquire)
    }
}

impl Drop for ConnectionPermit {
    fn drop(&mut self) {
        self.active.fetch_sub(1, Ordering::AcqRel);
    }
}

#[derive(Debug)]
struct RateLimit {
    window_started: Instant,
    requests: u32,
    active: u32,
}

#[derive(Clone)]
struct HistoryResult {
    data: Vec<HistoryPoint>,
    fetched_at: Option<i64>,
    freshness: &'static str,
}

#[derive(Debug, Deserialize)]
struct PersistedMarketSentimentRow {
    source: String,
    data_date: String,
    score: Value,
    rating: Option<String>,
    #[serde(default)]
    indicators: Value,
    #[serde(default)]
    raw_data: Value,
}

#[derive(Debug, Deserialize)]
struct RpcRequest {
    jsonrpc: Option<String>,
    id: Option<Value>,
    method: String,
    #[serde(default)]
    params: Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct PresenceNotice {
    client_name: Option<String>,
    #[serde(default)]
    disconnect: bool,
}

pub fn start(
    app: &AppHandle,
    account: AccountManager,
    market: Arc<MarketManager>,
    local_preferences: LocalPreferencesManager,
) -> Result<AgentGateway, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| sanitize_gateway_error(&error.to_string()))?;
    fs::create_dir_all(&app_data_dir)
        .map_err(|error| sanitize_gateway_error(&error.to_string()))?;
    let discovery_path = app_data_dir.join("slstening-agent.json");
    // A previous process may have exited without running Drop. Never leave a
    // stale bearer token for the bridge to discover before this run is ready.
    cleanup_discovery(&discovery_path);
    let bridge_path = resolve_bridge_path(app)
        .ok_or_else(|| sanitize_gateway_error("AGENT_BRIDGE_UNAVAILABLE"))?;
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|error| sanitize_gateway_error(&format!("AGENT_BIND:{error}")))?;
    listener
        .set_nonblocking(false)
        .map_err(|error| sanitize_gateway_error(&format!("AGENT_BIND:{error}")))?;
    let port = listener
        .local_addr()
        .map_err(|error| sanitize_gateway_error(&error.to_string()))?
        .port();
    let token = random_token();
    if let Err(error) = write_discovery(&discovery_path, port, &token, &bridge_path) {
        cleanup_discovery(&discovery_path);
        return Err(sanitize_gateway_error(&error));
    }

    let last_client_activity_at = Arc::new(AtomicU64::new(0));
    let presence = Arc::new(AgentPresence::default());
    let context = GatewayContext {
        token,
        port,
        account,
        local_preferences,
        market,
        http: reqwest::Client::new(),
        app: app.clone(),
        rate: Arc::new(Mutex::new(RateLimit {
            window_started: Instant::now(),
            requests: 0,
            active: 0,
        })),
        last_client_activity_at: Arc::clone(&last_client_activity_at),
        presence: Arc::clone(&presence),
    };
    let limiter = ConnectionLimiter::new(AGENT_MAX_WORKERS);
    let cleanup_path = discovery_path.clone();
    thread::Builder::new()
        .name("slstening-agent-gateway".to_string())
        .spawn(move || {
            for stream in listener.incoming() {
                match stream {
                    Ok(stream) => {
                        let Some(permit) = limiter.try_acquire() else {
                            // Dropping the stream immediately keeps the
                            // accept loop responsive when clients connect but
                            // never send HTTP headers.
                            continue;
                        };
                        let context = context.clone();
                        if let Err(error) = thread::Builder::new()
                            .name("slstening-agent-request".to_string())
                            .spawn(move || {
                                let _permit = permit;
                                let result =
                                    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                                        handle_connection(stream, context)
                                    }));
                                match result {
                                    Ok(Ok(())) => {}
                                    Ok(Err(error)) if is_normal_connection_error(&error) => {
                                        log::debug!("Agent gateway connection ended: {error}");
                                    }
                                    Ok(Err(error)) => {
                                        log::warn!(
                                            "Agent gateway request failed: {}",
                                            sanitize_gateway_error(&error)
                                        );
                                    }
                                    Err(_) => {
                                        log::error!("Agent gateway request worker panicked");
                                    }
                                }
                            })
                        {
                            log::warn!(
                                "Agent gateway worker unavailable: {}",
                                sanitize_gateway_error(&error.to_string())
                            );
                        }
                    }
                    Err(error) => log::warn!(
                        "Agent gateway accept failed: {}",
                        sanitize_gateway_error(&error.to_string())
                    ),
                }
            }
            cleanup_discovery(&cleanup_path);
        })
        .map_err(|error| {
            cleanup_discovery(&discovery_path);
            sanitize_gateway_error(&format!("AGENT_START:{error}"))
        })?;

    Ok(AgentGateway {
        endpoint: format!("http://127.0.0.1:{port}/mcp"),
        discovery_path,
        bridge_path,
        available: true,
        error: None,
        last_client_activity_at,
        presence,
    })
}

fn cleanup_discovery(path: &Path) {
    match fs::remove_file(path) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => {}
    }
}

fn sanitize_gateway_error(error: &str) -> String {
    if matches!(
        error,
        "AGENT_BIND_FAILED"
            | "AGENT_START_FAILED"
            | "AGENT_PERMISSION_DENIED"
            | "AGENT_BRIDGE_UNAVAILABLE"
            | "AGENT_UNAVAILABLE"
    ) {
        return error.to_string();
    }
    let code = if error.contains("AGENT_BIND") {
        "AGENT_BIND_FAILED"
    } else if error.contains("AGENT_START") {
        "AGENT_START_FAILED"
    } else if error.contains("AGENT_BRIDGE") {
        "AGENT_BRIDGE_UNAVAILABLE"
    } else if error.contains("permission") || error.contains("Permission") {
        "AGENT_PERMISSION_DENIED"
    } else {
        "AGENT_UNAVAILABLE"
    };
    code.to_string()
}

fn is_normal_connection_error(error: &str) -> bool {
    let lower = error.to_ascii_lowercase();
    [
        "broken pipe",
        "connection reset",
        "connection aborted",
        "connection closed",
        "timed out",
        "invalid_http",
        "invalid_body",
        "content_length_required",
        "host_required",
        "chunked_unsupported",
    ]
    .iter()
    .any(|needle| lower.contains(needle))
}

fn resolve_bridge_path(app: &AppHandle) -> Option<PathBuf> {
    let resource_dir = app.path().resource_dir().ok();
    #[cfg(debug_assertions)]
    let development_bridge =
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../scripts/slstening-agent-bridge.mjs");
    #[cfg(debug_assertions)]
    let development_bridge = Some(development_bridge.as_path());
    #[cfg(not(debug_assertions))]
    let development_bridge = None;
    select_bridge_path(resource_dir.as_deref(), development_bridge)
}

fn select_bridge_path(
    resource_dir: Option<&Path>,
    development_bridge: Option<&Path>,
) -> Option<PathBuf> {
    resource_dir
        .map(|path| path.join("scripts/slstening-agent-bridge.mjs"))
        .filter(|path| path.is_file())
        .or_else(|| {
            development_bridge
                .filter(|path| path.is_file())
                .map(Path::to_path_buf)
        })
}

fn write_discovery(path: &Path, port: u16, token: &str, bridge_path: &Path) -> Result<(), String> {
    let value = json!({
        "endpoint": format!("http://127.0.0.1:{port}/mcp"),
        "port": port,
        "token": token,
        "bridgePath": bridge_path,
        "protocolVersion": MCP_PROTOCOL_VERSION,
    });
    let mut file = File::create(path).map_err(|error| error.to_string())?;
    file.write_all(value.to_string().as_bytes())
        .map_err(|error| error.to_string())?;
    file.sync_all().map_err(|error| error.to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

fn handle_connection(mut stream: TcpStream, context: GatewayContext) -> Result<(), String> {
    let request_deadline = Instant::now() + ANALYSIS_DEADLINE;
    stream
        .set_read_timeout(Some(REQUEST_TIMEOUT))
        .map_err(|error| error.to_string())?;
    stream
        .set_write_timeout(Some(REQUEST_TIMEOUT))
        .map_err(|error| error.to_string())?;
    let request = match read_http_request(&mut stream, context.port) {
        Ok(request) => request,
        Err(error) => {
            write_http_response(&mut stream, Err((400, error)))?;
            return Ok(());
        }
    };
    let mut dispatch_succeeded = false;
    let result = if matches!(request.path.as_str(), "/mcp" | "/mcp/presence")
        && request.method == "POST"
    {
        if !constant_time_eq(
            request.authorization.as_deref().unwrap_or(""),
            &format!("Bearer {}", context.token),
        ) {
            Err((401, "UNAUTHORIZED".to_string()))
        } else if !origin_allowed(request.origin.as_deref()) {
            Err((403, "ORIGIN_FORBIDDEN".to_string()))
        } else if request
            .client_id
            .as_deref()
            .is_some_and(|id| context.presence.is_disconnected(id))
        {
            Err((410, "CLIENT_DISCONNECTED".to_string()))
        } else if request.path == "/mcp/presence" {
            match (
                request.client_id.as_deref(),
                serde_json::from_slice::<PresenceNotice>(&request.body),
            ) {
                (Some(id), Ok(notice)) => {
                    if notice.disconnect {
                        context.presence.remove(id);
                    } else {
                        context
                            .presence
                            .touch(id, notice.client_name.as_deref(), Instant::now());
                    }
                    Ok((200, "null".to_string()))
                }
                _ => Err((400, "INVALID_PRESENCE".to_string())),
            }
        } else if !enter_request(&context.rate) {
            Err((429, "RATE_LIMITED".to_string()))
        } else {
            let result = dispatch_rpc(
                &context,
                &request.body,
                request.client_id.as_deref(),
                request_deadline,
            );
            dispatch_succeeded = result
                .as_ref()
                .map(|response| response.get("error").is_none())
                .unwrap_or(false);
            let result = result.map(|value| (200, value.to_string()));
            leave_request(&context.rate);
            result
        }
    } else {
        Err((404, "NOT_FOUND".to_string()))
    };
    let response = write_http_response(&mut stream, result);
    record_client_activity_if_successful(
        &context.last_client_activity_at,
        dispatch_succeeded,
        response.is_ok(),
    );
    response
}

struct HttpRequest {
    method: String,
    path: String,
    authorization: Option<String>,
    origin: Option<String>,
    client_id: Option<String>,
    body: Vec<u8>,
}

fn read_http_request(stream: &mut TcpStream, port: u16) -> Result<HttpRequest, String> {
    let mut bytes = Vec::new();
    let mut header_end = None;
    let mut chunk = [0_u8; 4096];
    while bytes.len() <= MAX_BODY_BYTES + 8192 {
        let read = stream.read(&mut chunk).map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        bytes.extend_from_slice(&chunk[..read]);
        if let Some(position) = bytes.windows(4).position(|window| window == b"\r\n\r\n") {
            header_end = Some(position + 4);
            break;
        }
    }
    let header_end = header_end.ok_or_else(|| "INVALID_HTTP".to_string())?;
    let header_text =
        std::str::from_utf8(&bytes[..header_end]).map_err(|_| "INVALID_HTTP".to_string())?;
    let mut lines = header_text.split("\r\n");
    let request_line = lines.next().ok_or_else(|| "INVALID_HTTP".to_string())?;
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or_default().to_string();
    let target = parts.next().unwrap_or_default();
    let (path, _) = target.split_once('?').unwrap_or((target, ""));
    let mut headers = HashMap::new();
    for line in lines.filter(|line| !line.is_empty()) {
        if let Some((key, value)) = line.split_once(':') {
            headers.insert(key.trim().to_ascii_lowercase(), value.trim().to_string());
        }
    }
    let expected_host = format!("127.0.0.1:{port}");
    let host = headers
        .get("host")
        .ok_or_else(|| "HOST_REQUIRED".to_string())?;
    if host != &expected_host && host != &format!("localhost:{port}") {
        return Err("HOST_FORBIDDEN".to_string());
    }
    if headers.get("transfer-encoding").is_some() {
        return Err("CHUNKED_UNSUPPORTED".to_string());
    }
    let length = headers
        .get("content-length")
        .and_then(|value| value.parse::<usize>().ok())
        .ok_or_else(|| "CONTENT_LENGTH_REQUIRED".to_string())?;
    if length > MAX_BODY_BYTES {
        return Err("BODY_TOO_LARGE".to_string());
    }
    let mut body = bytes[header_end..].to_vec();
    while body.len() < length {
        let read = stream.read(&mut chunk).map_err(|error| error.to_string())?;
        if read == 0 {
            break;
        }
        body.extend_from_slice(&chunk[..read]);
    }
    if body.len() < length {
        return Err("INVALID_BODY".to_string());
    }
    body.truncate(length);
    Ok(HttpRequest {
        method,
        path: path.to_string(),
        authorization: headers.get("authorization").cloned(),
        origin: headers.get("origin").cloned(),
        client_id: headers
            .get("x-slistening-client-id")
            .filter(|value| {
                value.len() == 36
                    && value
                        .bytes()
                        .all(|byte| byte.is_ascii_hexdigit() || byte == b'-')
            })
            .cloned(),
        body,
    })
}

fn write_http_response(
    stream: &mut TcpStream,
    result: Result<(u16, String), (u16, String)>,
) -> Result<(), String> {
    let (status, body) = match result {
        Ok(value) => value,
        Err((status, code)) => (status, json!({"error": code}).to_string()),
    };
    let reason = match status {
        200 => "OK",
        401 => "Unauthorized",
        403 => "Forbidden",
        404 => "Not Found",
        410 => "Gone",
        429 => "Too Many Requests",
        _ => "Bad Request",
    };
    let response = format!("HTTP/1.1 {status} {reason}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
    stream
        .write_all(response.as_bytes())
        .map_err(|error| error.to_string())
}

fn dispatch_rpc(
    context: &GatewayContext,
    bytes: &[u8],
    client_id: Option<&str>,
    deadline: Instant,
) -> Result<Value, (u16, String)> {
    let request: RpcRequest =
        serde_json::from_slice(bytes).map_err(|_| (400, "INVALID_JSON".to_string()))?;
    if request.jsonrpc.as_deref() != Some("2.0") {
        return Ok(rpc_error(
            request.id.unwrap_or(Value::Null),
            -32600,
            "Invalid JSON-RPC request",
        ));
    }
    let id = request.id.clone().unwrap_or(Value::Null);
    match request.method.as_str() {
        "initialize" => {
            if let Some(client_id) = client_id {
                let name = request
                    .params
                    .pointer("/clientInfo/name")
                    .and_then(Value::as_str);
                context.presence.touch(client_id, name, Instant::now());
            }
            Ok(rpc_result(
                id,
                json!({
                    "protocolVersion": MCP_PROTOCOL_VERSION,
                    "capabilities": {"tools": {"listChanged": false}},
                    "serverInfo": {"name": "SLstening", "version": "0.0.62"}
                }),
            ))
        }
        "notifications/initialized" | "notifications/cancelled" => Ok(Value::Null),
        "ping" => Ok(rpc_result(id, json!({}))),
        "tools/list" => Ok(rpc_result(id, json!({"tools": tool_definitions()}))),
        "tools/call" => match call_tool(context, &request.params, client_id, deadline) {
            Ok(value) => Ok(rpc_result(id, value)),
            Err((code, message)) if message.contains("REVISION_CONFLICT") => Ok(json!({
                "jsonrpc":"2.0",
                "id":id,
                "error":{
                    "code":code,
                    "message":message,
                    "data":{"reload_required":true,"retryable":true}
                }
            })),
            Err((code, message)) => Ok(rpc_error(id, code, &message)),
        },
        _ => Ok(rpc_error(id, -32601, "Method not found")),
    }
}

fn rpc_result(id: Value, result: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

fn rpc_error(id: Value, code: i64, message: &str) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "error": {"code": code, "message": message}})
}

fn tool_definitions() -> Vec<Value> {
    vec![
        tool(
            "get_context",
            "Get the authenticated SLstening session and capability context.",
            json!({"type":"object","properties":{},"additionalProperties":false}),
        ),
        tool(
            "list_watchlists",
            "List the current account's stocks, categories, and indicator settings.",
            json!({"type":"object","properties":{},"additionalProperties":false}),
        ),
        tool(
            "get_quotes",
            "Get bounded live quotes for tracked symbols.",
            json!({"type":"object","properties":{"symbols":{"type":"array","items":{"type":"string"},"maxItems":20}},"additionalProperties":false}),
        ),
        tool(
            "get_history",
            "Get bounded OHLCV history for one symbol.",
            json!({"type":"object","properties":{"symbol":{"type":"string"},"period":{"type":"string","enum":["1m","5m","30m","60m","d","w","m"]},"bars":{"type":"integer","minimum":1,"maximum":500}},"required":["symbol"],"additionalProperties":false}),
        ),
        tool(
            "get_technical_indicators",
            "Get history-derived technical indicators using the account settings.",
            json!({"type":"object","properties":{"symbol":{"type":"string"},"period":{"type":"string"}},"required":["symbol"],"additionalProperties":false}),
        ),
        tool(
            "get_chip_analysis",
            "Get the existing Taiwan institutional and margin analysis.",
            json!({"type":"object","properties":{"symbol":{"type":"string"}},"required":["symbol"],"additionalProperties":false}),
        ),
        tool(
            "get_analysis_snapshot",
            "Get one bounded analysis snapshot for tracked stocks.",
            json!({"type":"object","properties":{"symbols":{"type":"array","items":{"type":"string"},"maxItems":20},"period":{"type":"string"},"includeHistory":{"type":"boolean"},"includeChip":{"type":"boolean"}},"additionalProperties":false}),
        ),
        tool(
            "get_market_overview",
            "Get persisted market overview data: CNN Fear & Greed, Taiwan margin maintenance, and the 14-session USD/TWD trend and Taiwan-market impact.",
            json!({"type":"object","properties":{},"additionalProperties":false}),
        ),
        tool(
            "get_tx_guayao",
            "Read SLstening's TX front-month I Ching (卦爻) assessment from Taiwan Futures Exchange regular-session daily closes. Includes the hexagram, market stage, latest watch level, separately confirmed reversal, prior alerts, and historical validation. The estimated probability is for reaching the watch level within the observation window, expressed from 0 to 1.",
            json!({"type":"object","properties":{},"additionalProperties":false}),
        ),
        tool(
            "add_stock",
            "Add a stock to a specified category, or the active category and then the first category when categoryId is omitted. Returns CATEGORY_REQUIRED when the account has no categories.",
            json!({"type":"object","properties":{"stock":stock_record_schema(),"categoryId":{"type":"string","minLength":1}},"required":["stock"],"additionalProperties":false}),
        ),
        tool(
            "add_stocks",
            "Atomically add up to 300 stocks to a specified category, or the active category and then the first category when categoryId is omitted.",
            json!({"type":"object","properties":{"stocks":{"type":"array","items":stock_record_schema(),"minItems":1,"maxItems":300},"categoryId":{"type":"string","minLength":1}},"required":["stocks"],"additionalProperties":false}),
        ),
        tool(
            "remove_stock",
            "Remove a stock from the account and all categories.",
            json!({"type":"object","properties":{"symbol":{"type":"string"}},"required":["symbol"],"additionalProperties":false}),
        ),
        tool(
            "create_category",
            "Create an account category.",
            json!({"type":"object","properties":{"name":{"type":"string"}},"required":["name"],"additionalProperties":false}),
        ),
        tool(
            "rename_category",
            "Rename an account category.",
            json!({"type":"object","properties":{"categoryId":{"type":"string"},"name":{"type":"string"}},"required":["categoryId","name"],"additionalProperties":false}),
        ),
        tool(
            "delete_category",
            "Delete an account category.",
            json!({"type":"object","properties":{"categoryId":{"type":"string"}},"required":["categoryId"],"additionalProperties":false}),
        ),
        tool(
            "set_category_members",
            "Replace a category's stock membership.",
            json!({"type":"object","properties":{"categoryId":{"type":"string"},"stockIds":{"type":"array","items":{"type":"string"},"maxItems":300}},"required":["categoryId","stockIds"],"additionalProperties":false}),
        ),
        tool(
            "reorder_category",
            "Set the complete order of one category.",
            json!({"type":"object","properties":{"categoryId":{"type":"string"},"stockIds":{"type":"array","items":{"type":"string"},"maxItems":300}},"required":["categoryId","stockIds"],"additionalProperties":false}),
        ),
        tool(
            "update_indicator_settings",
            "Update one or more account indicator settings.",
            json!({"type":"object","properties":{"settings":{"type":"object"}},"required":["settings"],"additionalProperties":false}),
        ),
        tool(
            "reset_indicator_settings",
            "Reset account indicator settings to SLstening defaults.",
            json!({"type":"object","properties":{},"additionalProperties":false}),
        ),
    ]
}

fn stock_record_schema() -> Value {
    json!({
        "type":"object",
        "properties":{
            "id":{"type":"string"},
            "name":{"type":"string"},
            "group":{"type":"string"},
            "type":{"type":"string"}
        },
        "required":["id","name","group","type"],
        "additionalProperties":false
    })
}

fn tool(name: &str, description: &str, input_schema: Value) -> Value {
    json!({"name":name,"description":description,"inputSchema":input_schema})
}

fn call_tool(
    context: &GatewayContext,
    params: &Value,
    client_id: Option<&str>,
    deadline: Instant,
) -> Result<Value, (i64, String)> {
    let name = params
        .get("name")
        .and_then(Value::as_str)
        .ok_or((-32602, "Tool name is required".to_string()))?;
    let args = params
        .get("arguments")
        .cloned()
        .unwrap_or_else(|| json!({}));
    let mut task = client_id
        .zip(AgentTask::for_tool(name))
        .and_then(|(client, task)| context.presence.begin(client, task));
    let result = execute_tool(context, name, &args, deadline);
    if let Some(task) = &mut task {
        task.succeeded = result.is_ok();
    }
    let (_content, structured) = result?;
    Ok(json!({
        "content":[{"type":"text","text":serde_json::to_string(&structured).unwrap_or_else(|_| "{}".to_string())}],
        "structuredContent":structured,
        "isError":false,
        "_meta":{"configuration_epoch": structured.get("configuration_epoch").cloned().unwrap_or(Value::Null)}
    }))
}

fn execute_tool(
    context: &GatewayContext,
    name: &str,
    args: &Value,
    deadline: Instant,
) -> Result<(Vec<Value>, Value), (i64, String)> {
    let session = context
        .account
        .current_session()
        .map_err(internal_error)?
        .ok_or((-32001, "APP_UNAVAILABLE:SESSION_REQUIRED".to_string()))?;
    let session = context
        .account
        .active_session(session.epoch)
        .map_err(internal_error)?;
    let result = match name {
        "get_context" => Ok((vec![], {
            let _state =
                block_on_state(context, session.epoch, deadline).map_err(internal_error)?;
            envelope(
                session.epoch,
                json!({"context":{"account":{"id":session.user_id},"epoch":session.epoch,"capabilities":{"read":true,"write":true,"market":true,"chip_analysis":true},"app":{"open":true,"authenticated":true}}}),
            )
        })),
        "list_watchlists" => {
            let state = block_on_state(context, session.epoch, deadline).map_err(internal_error)?;
            let data = account_snapshot_with_local_indicator_settings(
                context,
                &session.user_id,
                session.epoch,
                &state,
                deadline,
            )
            .map_err(internal_error)?;
            Ok((vec![], envelope(session.epoch, json!({"watchlists":data}))))
        }
        "get_quotes" => {
            let state = block_on_state(context, session.epoch, deadline).map_err(internal_error)?;
            let configuration_epoch = session.epoch;
            let symbols = requested_symbols(args, &state).map_err(internal_error)?;
            let mut warnings = Vec::new();
            let quote_results = parallel_quotes(context, &symbols, deadline);
            let quotes = symbols
                .iter()
                .enumerate()
                .map(|(index, symbol)| match quote_results.get(index).and_then(|result| result.as_ref()) {
                    Some(Ok(value)) => value.clone(),
                    Some(Err((code, message))) => {
                        warnings.push(
                            json!({"symbol":symbol,"code":stable_market_error_code(&message, "QUOTE_PROVIDER_UNAVAILABLE"),"message":message,"retryable":true,"provider_code":code}),
                        );
                        quote_error_value(symbol, "error")
                    }
                    None => {
                        warnings.push(json!({"symbol":symbol,"code":"DEADLINE_EXCEEDED","message":"quote deadline exceeded","retryable":true}));
                        quote_error_value(symbol, "partial")
                    }
                })
                .collect::<Vec<_>>();
            Ok((
                vec![],
                envelope_with_warnings(
                    configuration_epoch,
                    json!({"quotes":quotes}),
                    Value::Array(warnings),
                ),
            ))
        }
        "get_history" => {
            let symbol = string_arg(args, "symbol")?;
            let period = args.get("period").and_then(Value::as_str).unwrap_or("d");
            let bars = bounded_bars(args.get("bars"));
            let configuration_epoch = session.epoch;
            match get_history(context, symbol, period, deadline) {
                Ok(history_result) => {
                    let history = trim_history(history_result.data, bars);
                    let observed_at = history.last().map(|bar| bar.t);
                    Ok((
                        vec![],
                        envelope(
                            configuration_epoch,
                            json!({"symbol":symbol,"provider_symbol":provider_symbol(symbol),"market":market_name(symbol),"period":period,"interval":period,"bars":history,"source":"SLstening via MarketManager","observed_at":observed_at,"fetched_at":history_result.fetched_at,"freshness":history_result.freshness,"state":"available","currency":if is_global_symbol(symbol) { "USD" } else { "TWD" },"units":{"price":"currency_per_share","volume":"shares"},"timezone":Value::Null,"adjustment":"unknown","unfinished_bar":Value::Null}),
                        ),
                    ))
                }
                Err((code, message)) => Ok((
                    vec![],
                    envelope_with_warnings(
                        configuration_epoch,
                        json!({"symbol":symbol,"provider_symbol":provider_symbol(symbol),"market":market_name(symbol),"period":period,"interval":period,"bars":Value::Null,"source":"SLstening via MarketManager","observed_at":Value::Null,"state":"error","freshness":"unknown","fetched_at":Value::Null,"currency":if is_global_symbol(symbol) { "USD" } else { "TWD" },"units":{"price":"currency_per_share","volume":"shares"},"timezone":Value::Null,"adjustment":"unknown","unfinished_bar":Value::Null}),
                        json!([{"symbol":symbol,"code":stable_market_error_code(&message, "HISTORY_PROVIDER_UNAVAILABLE"),"message":message,"retryable":true,"provider_code":code}]),
                    ),
                )),
            }
        }
        "get_technical_indicators" => {
            let symbol = string_arg(args, "symbol")?;
            let period = args.get("period").and_then(Value::as_str).unwrap_or("d");
            let state = block_on_state(context, session.epoch, deadline).map_err(internal_error)?;
            let data = account_snapshot_with_local_indicator_settings(
                context,
                &session.user_id,
                session.epoch,
                &state,
                deadline,
            )
            .map_err(internal_error)?;
            match get_history(context, symbol, period, deadline) {
                Ok(history_result) => {
                    let indicators = calculate_indicators_for_period(
                        &history_result.data,
                        &data.indicator_settings,
                        period,
                    );
                    Ok((
                        vec![],
                        envelope(
                            session.epoch,
                            json!({"symbol":symbol,"provider_symbol":provider_symbol(symbol),"market":market_name(symbol),"period":period,"settings":data.indicator_settings,"indicators":indicators,"technical_metadata":{"algorithm":"SLstening app indicator surface","algorithm_version":"app-canonical-v1","sample_size":history_result.data.len(),"warmup_policy":"seed_first_observation","rounding":"periods_rounded"},"source":"SLstening native history","freshness":history_result.freshness,"fetched_at":history_result.fetched_at,"state":"available","currency":if is_global_symbol(symbol) { "USD" } else { "TWD" },"units":{"price":"currency_per_share","volume":"shares"},"timezone":Value::Null,"adjustment":"unknown","unfinished_bar":Value::Null}),
                        ),
                    ))
                }
                Err((code, message)) => Ok((
                    vec![],
                    envelope_with_warnings(
                        session.epoch,
                        json!({"symbol":symbol,"provider_symbol":provider_symbol(symbol),"market":market_name(symbol),"period":period,"interval":period,"indicators":Value::Null,"technical_metadata":Value::Null,"source":"SLstening via MarketManager","state":"error","freshness":"unknown","fetched_at":Value::Null,"observed_at":Value::Null,"currency":if is_global_symbol(symbol) { "USD" } else { "TWD" },"units":{"price":"currency_per_share","volume":"shares"},"timezone":Value::Null,"adjustment":"unknown","unfinished_bar":Value::Null}),
                        json!([{"symbol":symbol,"code":stable_market_error_code(&message, "HISTORY_PROVIDER_UNAVAILABLE"),"message":message,"retryable":true,"provider_code":code}]),
                    ),
                )),
            }
        }
        "get_chip_analysis" => {
            let symbol = string_arg(args, "symbol")?;
            let configuration_epoch = session.epoch;
            let (provider_symbol, market) = normalize_market_symbol(symbol)?;
            if market != "TW"
                || !provider_symbol
                    .chars()
                    .all(|character| character.is_ascii_digit())
            {
                return Ok((
                    vec![],
                    envelope_with_warnings(
                        configuration_epoch,
                        json!({"symbol":symbol,"state":"unsupported","data":Value::Null}),
                        json!([{"symbol":symbol,"code":"CHIP_DATA_TW_ONLY","message":"chip analysis is available for Taiwan stock symbols","retryable":false}]),
                    ),
                ));
            }
            let chip_result = remaining_time(deadline)
                .map_err(|_| "DEADLINE_EXCEEDED".to_string())
                .and_then(|remaining| {
                    tauri::async_runtime::block_on(async {
                        tokio::time::timeout(remaining, chip::get_chip_data(provider_symbol))
                            .await
                            .map_err(|_| "DEADLINE_EXCEEDED".to_string())
                            .and_then(|result| result)
                    })
                });
            match chip_result {
                Ok(data) => Ok((
                    vec![],
                    envelope(
                        configuration_epoch,
                        serde_json::to_value(data)
                            .map_err(|_| (-32010, "CHIP_SERIALIZE_FAILED".to_string()))?,
                    ),
                )),
                Err(message) => Ok((
                    vec![],
                    envelope_with_warnings(
                        configuration_epoch,
                        json!({"symbol":symbol,"state":"error","data":Value::Null}),
                        json!([chip_error_warning(
                            &symbol,
                            &message,
                            "CHIP_PROVIDER_UNAVAILABLE",
                        )]),
                    ),
                )),
            }
        }
        "get_analysis_snapshot" => {
            let state = block_on_state(context, session.epoch, deadline).map_err(internal_error)?;
            let data = account_snapshot_with_local_indicator_settings(
                context,
                &session.user_id,
                session.epoch,
                &state,
                deadline,
            )
            .map_err(internal_error)?;
            let symbols = requested_symbols(args, &state).map_err(internal_error)?;
            let period = args.get("period").and_then(Value::as_str).unwrap_or("d");
            let include_history = args
                .get("includeHistory")
                .and_then(Value::as_bool)
                .unwrap_or(true);
            let include_chip = args
                .get("includeChip")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            let mut items = Vec::new();
            let mut warnings = Vec::new();
            let analysis_results = parallel_analysis(
                context,
                &symbols,
                period,
                include_history,
                include_chip,
                data.indicator_settings.clone(),
                deadline,
            );
            for (index, symbol) in symbols.iter().enumerate() {
                if let Some(Some((item, item_warnings))) = analysis_results.get(index) {
                    items.push(item.clone());
                    warnings.extend(item_warnings.iter().cloned());
                } else {
                    items.push(json!({"symbol":symbol,"state":"partial","quote":quote_error_value(symbol, "partial"),"history":Value::Null,"technical_indicators":Value::Null,"chip_analysis":Value::Null}));
                    warnings.push(json!({"symbol":symbol,"code":"DEADLINE_EXCEEDED","message":"analysis deadline exceeded","retryable":true}));
                }
            }
            if has_mixed_fetch_timestamps(&items) {
                warnings.push(json!({"code":"MIXED_FETCH_TIMESTAMPS","message":"analysis items were fetched at different wall-clock times","retryable":false}));
            }
            Ok((
                vec![],
                envelope_with_warnings(
                    session.epoch,
                    json!({"items":items,"period":period,"settings":data.indicator_settings}),
                    Value::Array(warnings),
                ),
            ))
        }
        "get_market_overview" => {
            let remaining = remaining_time(deadline).map_err(internal_error)?;
            let fetched = tauri::async_runtime::block_on(async {
                tokio::time::timeout(remaining, fetch_market_overview(&context.http))
                    .await
                    .map_err(|_| "DEADLINE_EXCEEDED".to_string())?
            });
            match fetched {
                Ok(data) => Ok((vec![], envelope(session.epoch, data))),
                Err(message) => Ok((
                    vec![],
                    envelope_with_warnings(
                        session.epoch,
                        json!({"state":"error","source":"Supabase market_sentiment","cnn_fear_and_greed":Value::Null,"tw_margin_maintenance":Value::Null,"usd_twd_exchange_rate":Value::Null}),
                        json!([{"code":"MARKET_OVERVIEW_UNAVAILABLE","message":message,"retryable":true}]),
                    ),
                )),
            }
        }
        "get_tx_guayao" => {
            if !args.as_object().is_some_and(|args| args.is_empty()) {
                return Err((
                    -32602,
                    "get_tx_guayao does not accept arguments".to_string(),
                ));
            }
            get_guayao(&context.app, deadline)
                .map(|reading| (vec![], envelope(session.epoch, reading)))
                .map_err(internal_error)
        }
        "add_stock" => {
            let stock_value = args
                .get("stock")
                .cloned()
                .ok_or((-32602, "stock is required".to_string()))?;
            let stock: StockRecord = serde_json::from_value(stock_value)
                .map_err(|_| (-32602, "invalid stock".to_string()))?;
            let category_id = optional_category_id(args)?;
            mutate(context, session.epoch, deadline, "add_stock", |data| {
                let ids = vec![stock.id.clone()];
                let category_id = add_stocks_to_category(data, vec![stock], category_id)?;
                Ok(json!({"kind":"addStocks","categoryId":category_id,"stockIds":ids}))
            })
        }
        "add_stocks" => {
            let stocks = parse_stocks_argument(args)?;
            let category_id = optional_category_id(args)?;
            mutate(context, session.epoch, deadline, "add_stocks", |data| {
                let ids = stocks
                    .iter()
                    .map(|stock| stock.id.clone())
                    .collect::<Vec<_>>();
                let category_id = add_stocks_to_category(data, stocks, category_id)?;
                Ok(json!({"kind":"addStocks","categoryId":category_id,"stockIds":ids}))
            })
        }
        "remove_stock" => {
            let symbol = string_arg(args, "symbol")?.to_string();
            mutate(context, session.epoch, deadline, "remove_stock", |data| {
                data.stocks.retain(|stock| stock.id != symbol);
                for category in &mut data.categories {
                    category.stock_ids.retain(|id| id != &symbol);
                }
                Ok(json!({"kind":"removeStock","symbol":symbol}))
            })
        }
        "create_category" => {
            let name = trimmed_category_name(string_arg(args, "name")?)
                .map_err(|error| (-32602, error))?;
            mutate(
                context,
                session.epoch,
                deadline,
                "create_category",
                |data| {
                    if data
                        .categories
                        .iter()
                        .any(|category| category.name.trim().eq_ignore_ascii_case(&name))
                    {
                        return Err("DUPLICATE_CATEGORY_NAME".to_string());
                    }
                    data.categories.push(CategoryRecord {
                        id: random_identifier("category"),
                        name,
                        stock_ids: vec![],
                    });
                    let category = data.categories.last().ok_or("CATEGORY_REQUIRED")?;
                    Ok(
                        json!({"kind":"createCategory","categoryId":category.id,"name":category.name}),
                    )
                },
            )
        }
        "rename_category" => {
            let id = string_arg(args, "categoryId")?.to_string();
            let name = trimmed_category_name(string_arg(args, "name")?)
                .map_err(|error| (-32602, error))?;
            mutate(
                context,
                session.epoch,
                deadline,
                "rename_category",
                |data| {
                    if data.categories.iter().any(|category| {
                        category.id != id && category.name.trim().eq_ignore_ascii_case(&name)
                    }) {
                        return Err("DUPLICATE_CATEGORY_NAME".to_string());
                    }
                    data.categories
                        .iter_mut()
                        .find(|category| category.id == id)
                        .ok_or("CATEGORY_NOT_FOUND")?
                        .name = name.clone();
                    Ok(json!({"kind":"renameCategory","categoryId":id,"name":name}))
                },
            )
        }
        "delete_category" => {
            let id = string_arg(args, "categoryId")?.to_string();
            mutate(
                context,
                session.epoch,
                deadline,
                "delete_category",
                |data| {
                    data.categories.retain(|category| category.id != id);
                    data.pinned_category_ids.retain(|value| value != &id);
                    data.recent_category_ids.retain(|value| value != &id);
                    if data.active_category_id == id {
                        data.active_category_id = data
                            .categories
                            .first()
                            .map(|category| category.id.clone())
                            .unwrap_or_default();
                    }
                    let memberships: std::collections::HashSet<String> = data
                        .categories
                        .iter()
                        .flat_map(|category| category.stock_ids.iter().cloned())
                        .collect();
                    data.stocks.retain(|stock| memberships.contains(&stock.id));
                    Ok(json!({"kind":"deleteCategory","categoryId":id}))
                },
            )
        }
        "set_category_members" | "reorder_category" => {
            let id = string_arg(args, "categoryId")?.to_string();
            let ids = args
                .get("stockIds")
                .and_then(Value::as_array)
                .ok_or((-32602, "stockIds must be an array".to_string()))?
                .iter()
                .map(|value| {
                    value
                        .as_str()
                        .map(ToOwned::to_owned)
                        .ok_or((-32602, "stockIds must be strings".to_string()))
                })
                .collect::<Result<Vec<_>, _>>()?;
            mutate(context, session.epoch, deadline, name, |data| {
                let known: std::collections::HashSet<String> =
                    data.stocks.iter().map(|stock| stock.id.clone()).collect();
                if ids.iter().any(|id| !known.contains(id)) || {
                    let mut set = std::collections::HashSet::new();
                    ids.iter().any(|id| !set.insert(id))
                } {
                    return Err("INVALID_CATEGORY_MEMBERSHIP".to_string());
                }
                {
                    let category = data
                        .categories
                        .iter_mut()
                        .find(|category| category.id == id)
                        .ok_or("CATEGORY_NOT_FOUND")?;
                    if name == "reorder_category" && ids.len() != category.stock_ids.len() {
                        return Err("INVALID_CATEGORY_ORDER".to_string());
                    }
                    category.stock_ids = ids.clone();
                }
                // Match the frontend's category semantics: a stock that is
                // no longer a member of any category is removed from the
                // tracked stock projection as part of the same mutation.
                let memberships: std::collections::HashSet<String> = data
                    .categories
                    .iter()
                    .flat_map(|category| category.stock_ids.iter().cloned())
                    .collect();
                data.stocks.retain(|stock| memberships.contains(&stock.id));
                Ok(
                    json!({"kind": if name == "reorder_category" { "reorderMembers" } else { "setMembers" }, "categoryId":id,"stockIds":ids}),
                )
            })
        }
        "update_indicator_settings" => {
            let settings = args
                .get("settings")
                .and_then(Value::as_object)
                .ok_or((-32602, "settings must be an object".to_string()))?
                .clone();
            update_local_indicator_settings(
                context,
                &session.user_id,
                session.epoch,
                Some(settings),
                false,
                deadline,
            )
        }
        "reset_indicator_settings" => update_local_indicator_settings(
            context,
            &session.user_id,
            session.epoch,
            None,
            true,
            deadline,
        ),
        _ => Err((-32601, format!("Unknown tool: {name}"))),
    };
    // Every tool may await market or cloud work. Re-check the native session
    // before publishing a response so a logout/account switch cannot leak a
    // previous account's result through the gateway.
    context
        .account
        .active_session(session.epoch)
        .map_err(internal_error)?;
    result
}

fn mutate<F>(
    context: &GatewayContext,
    epoch: u64,
    deadline: Instant,
    operation_name: &str,
    operation: F,
) -> Result<(Vec<Value>, Value), (i64, String)>
where
    F: FnOnce(&mut AccountSnapshot) -> Result<Value, String>,
{
    let state = block_on_state(context, epoch, deadline).map_err(internal_error)?;
    let mut data = account_snapshot_or_empty(&state).map_err(internal_error)?;
    let mutation = operation(&mut data).map_err(|error| (-32602, error))?;
    validate_snapshot(&data).map_err(internal_error)?;
    let result = block_on_write(context, epoch, data.clone(), deadline).map_err(internal_error)?;
    let _ = context.app.emit(
        "account-state-updated",
        account_state_updated_payload(&result, &data, operation_name, &mutation),
    );
    Ok((vec![], envelope(epoch, json!({"data":data,"epoch":epoch}))))
}

fn account_state_updated_payload(
    result: &crate::account::AccountWriteResult,
    data: &AccountSnapshot,
    operation: &str,
    mutation: &Value,
) -> Value {
    json!({
        "userId": result.user_id,
        "epoch": result.epoch,
        "data": data,
        "updatedAt": result.updated_at,
        "operation": operation,
        "mutation": mutation,
    })
}

fn block_on_state(
    context: &GatewayContext,
    epoch: u64,
    deadline: Instant,
) -> Result<crate::account::AccountStateResult, String> {
    let remaining = remaining_time(deadline)?;
    tauri::async_runtime::block_on(async move {
        tokio::time::timeout(remaining, context.account.get_state(epoch))
            .await
            .map_err(|_| "DEADLINE_EXCEEDED".to_string())?
    })
}

fn block_on_write(
    context: &GatewayContext,
    epoch: u64,
    data: AccountSnapshot,
    deadline: Instant,
) -> Result<crate::account::AccountWriteResult, String> {
    let remaining = remaining_time(deadline)?;
    tauri::async_runtime::block_on(async move {
        tokio::time::timeout(remaining, context.account.sync_state(epoch, data))
            .await
            .map_err(|_| "DEADLINE_EXCEEDED".to_string())?
    })
}

fn remaining_time(deadline: Instant) -> Result<Duration, String> {
    deadline
        .checked_duration_since(Instant::now())
        .filter(|remaining| !remaining.is_zero())
        .ok_or_else(|| "DEADLINE_EXCEEDED".to_string())
}

fn internal_error(error: String) -> (i64, String) {
    (-32000, error)
}

fn envelope(epoch: u64, value: Value) -> Value {
    envelope_with_warnings(epoch, value, Value::Array(Vec::new()))
}

fn envelope_with_warnings(epoch: u64, value: Value, warnings: Value) -> Value {
    json!({"schema_version":1,"snapshot_id":format!("snapshot-epoch-{epoch}"),"generated_at":unix_millis(),"configuration_epoch":epoch,"data":value,"warnings":warnings})
}

async fn fetch_market_overview(client: &reqwest::Client) -> Result<Value, String> {
    let response = client
        .get(SUPABASE_MARKET_SENTIMENT_URL)
        .header("apikey", SUPABASE_PUBLISHABLE_KEY)
        .header("Accept", "application/json")
        .query(&[
            (
                "select",
                "source,data_date,score,rating,indicators,raw_data",
            ),
            (
                "source",
                "in.(cnn_fear_and_greed,finlab_tw_margin_maintenance,twd_usd_exchange_rate)",
            ),
            ("order", "data_date.asc"),
            ("limit", "100"),
        ])
        .send()
        .await
        .map_err(|error| format!("market overview request failed: {error}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("market overview request failed: HTTP {status}"));
    }
    let rows = response
        .json::<Vec<PersistedMarketSentimentRow>>()
        .await
        .map_err(|error| format!("invalid market overview response: {error}"))?;
    Ok(market_overview_from_rows(&rows))
}

fn market_overview_from_rows(rows: &[PersistedMarketSentimentRow]) -> Value {
    let mut cnn = rows
        .iter()
        .filter(|row| row.source == "cnn_fear_and_greed")
        .collect::<Vec<_>>();
    let mut margin = rows
        .iter()
        .filter(|row| row.source == "finlab_tw_margin_maintenance")
        .collect::<Vec<_>>();
    let mut exchange = rows
        .iter()
        .filter(|row| row.source == "twd_usd_exchange_rate")
        .collect::<Vec<_>>();
    cnn.sort_by(|left, right| left.data_date.cmp(&right.data_date));
    margin.sort_by(|left, right| left.data_date.cmp(&right.data_date));
    exchange.sort_by(|left, right| left.data_date.cmp(&right.data_date));
    if cnn.len() > 10 {
        cnn = cnn.split_off(cnn.len() - 10);
    }
    if margin.len() > 10 {
        margin = margin.split_off(margin.len() - 10);
    }
    if exchange.len() > 14 {
        exchange = exchange.split_off(exchange.len() - 14);
    }

    let cnn_history = cnn
        .iter()
        .map(|row| json!({"date":row.data_date,"score":row.score,"rating":row.rating}))
        .collect::<Vec<_>>();
    let margin_history = margin
        .iter()
        .map(|row| json!({"date":row.data_date,"percent":row.score}))
        .collect::<Vec<_>>();
    let exchange_history = exchange
        .iter()
        .map(|row| json!({"date":row.data_date,"rate":row.score}))
        .collect::<Vec<_>>();
    let cnn_latest = cnn
        .last()
        .map(|row| json!({"date":row.data_date,"score":row.score,"rating":row.rating}));
    let margin_latest = margin
        .last()
        .map(|row| json!({"date":row.data_date,"percent":row.score}));
    let exchange_latest = exchange.last().map(|row| {
        json!({
            "date":row.data_date,
            "rate":row.score,
            "rating":row.rating,
            "window_days":row.indicators.get("trend_window_days").cloned().unwrap_or(Value::Null),
            "trend":row.indicators.get("trend").cloned().unwrap_or(Value::Null),
            "trend_label":row.indicators.get("trend_label").cloned().unwrap_or(Value::Null),
            "stock_market_impact":row.indicators.get("stock_market_impact").cloned().unwrap_or(Value::Null),
            "stock_market_impact_label":row.indicators.get("stock_market_impact_label").cloned().unwrap_or(Value::Null),
            "change":row.raw_data.get("fourteen_day_change").cloned().unwrap_or(Value::Null),
            "change_percent":row.raw_data.get("fourteen_day_change_percent").cloned().unwrap_or(Value::Null),
        })
    });

    json!({
        "state":"available",
        "source":"Supabase market_sentiment",
        "cnn_fear_and_greed":{"latest":cnn_latest,"history":cnn_history,"observation_count":cnn.len()},
        "tw_margin_maintenance":{"latest":margin_latest,"history":margin_history,"observation_count":margin.len()},
        "usd_twd_exchange_rate":{"latest":exchange_latest,"history":exchange_history,"observation_count":exchange.len()},
    })
}

fn empty_account_snapshot() -> AccountSnapshot {
    AccountSnapshot {
        stocks: Vec::new(),
        categories: Vec::new(),
        active_category_id: String::new(),
        pinned_category_ids: Vec::new(),
        recent_category_ids: Vec::new(),
        indicator_settings: default_indicator_settings(),
    }
}

fn account_snapshot_with_local_indicator_settings(
    context: &GatewayContext,
    user_id: &str,
    epoch: u64,
    state: &AccountStateResult,
    deadline: Instant,
) -> Result<AccountSnapshot, String> {
    let mut data = account_snapshot_or_empty(state)?;
    let local_settings = context.local_preferences.read_indicator_settings(
        &context.account,
        user_id,
        epoch,
        deadline,
    )?;
    overlay_local_indicator_settings(&mut data, local_settings.as_ref())?;
    Ok(data)
}

fn overlay_local_indicator_settings(
    data: &mut AccountSnapshot,
    local: Option<&IndicatorSettings>,
) -> Result<(), String> {
    let Some(local) = local else {
        return Ok(());
    };
    validate_indicator_settings(local)?;
    data.indicator_settings = local.clone();
    Ok(())
}

fn update_local_indicator_settings(
    context: &GatewayContext,
    user_id: &str,
    epoch: u64,
    patch: Option<serde_json::Map<String, Value>>,
    reset: bool,
    deadline: Instant,
) -> Result<(Vec<Value>, Value), (i64, String)> {
    context
        .account
        .active_session(epoch)
        .map_err(internal_error)?;
    remaining_time(deadline).map_err(internal_error)?;
    let local = context
        .local_preferences
        .read_indicator_settings(&context.account, user_id, epoch, deadline)
        .map_err(internal_error)?;
    let base = if let Some(local) = local {
        local
    } else if reset {
        default_indicator_settings()
    } else {
        let state = block_on_state(context, epoch, deadline).map_err(internal_error)?;
        account_snapshot_or_empty(&state)
            .map_err(internal_error)?
            .indicator_settings
    };
    let data = if reset {
        context
            .local_preferences
            .reset_indicator_settings(&context.account, user_id, epoch, deadline)
            .map_err(internal_error)?
    } else {
        context
            .local_preferences
            .patch_indicator_settings(
                &context.account,
                user_id,
                epoch,
                patch.unwrap_or_default(),
                &base,
                deadline,
            )
            .map_err(|error| {
                if error == "INVALID_INDICATOR_SETTINGS" {
                    (-32602, error)
                } else {
                    internal_error(error)
                }
            })?
    };
    context
        .account
        .active_session(epoch)
        .map_err(internal_error)?;
    let _ = context.app.emit(
        "account-local-preferences-updated",
        json!({
            "userId": user_id,
            "epoch": epoch,
            "indicatorSettings": data.clone(),
        }),
    );
    Ok((
        vec![],
        envelope(
            epoch,
            json!({
                "data": {"indicatorSettings": data},
                "settings": data,
                "epoch": epoch,
                "scope": "local",
            }),
        ),
    ))
}

fn account_snapshot_or_empty(
    state: &crate::account::AccountStateResult,
) -> Result<AccountSnapshot, String> {
    Ok(state.data.clone().unwrap_or_else(empty_account_snapshot))
}

fn requested_symbols(
    args: &Value,
    state: &crate::account::AccountStateResult,
) -> Result<Vec<String>, String> {
    if let Some(value) = args.get("symbols") {
        let list = value
            .as_array()
            .ok_or_else(|| "symbols must be an array".to_string())?;
        let mut symbols = Vec::new();
        for value in list {
            let symbol = value
                .as_str()
                .map(str::trim)
                .filter(|value| !value.is_empty() && value.len() <= 20)
                .ok_or_else(|| "invalid symbol".to_string())?;
            if !symbols.iter().any(|item| item == symbol) {
                symbols.push(symbol.to_string());
            }
        }
        if symbols.len() > MAX_SYMBOLS {
            return Err("symbols exceeds 20".to_string());
        }
        return Ok(symbols);
    }
    Ok(state
        .data
        .as_ref()
        .map(|data| {
            data.stocks
                .iter()
                .map(|stock| {
                    // Persisted stock records may come from older app
                    // versions without a market field. Numeric symbols are
                    // Taiwan by convention; alphabetic symbols are US. An
                    // explicit group still wins when the record has one.
                    let group = stock.group.to_ascii_lowercase();
                    let is_us = group.contains("us")
                        || group.contains("nasdaq")
                        || group.contains("nyse")
                        || is_global_symbol(&stock.id);
                    if is_us && !stock.id.contains(':') {
                        format!("US:{}", stock.id)
                    } else {
                        stock.id.clone()
                    }
                })
                .take(MAX_SYMBOLS)
                .collect()
        })
        .unwrap_or_default())
}

fn bounded_bars(value: Option<&Value>) -> usize {
    value
        .and_then(Value::as_u64)
        .unwrap_or(200)
        .clamp(1, MAX_BARS as u64) as usize
}

fn trimmed_category_name(value: &str) -> Result<String, String> {
    let name = value.trim();
    if name.is_empty() {
        Err("name is required".to_string())
    } else {
        Ok(name.to_string())
    }
}

fn normalize_market_symbol(raw: &str) -> Result<(String, &'static str), (i64, String)> {
    let trimmed = raw.trim();
    let (market, symbol) = match trimmed.split_once(':') {
        Some((prefix, value)) if prefix.eq_ignore_ascii_case("tw") => ("TW", value.trim()),
        Some((prefix, value)) if prefix.eq_ignore_ascii_case("us") => ("US", value.trim()),
        Some(_) => return Err((-32602, "INVALID_MARKET_PREFIX".to_string())),
        None => ("AUTO", trimmed),
    };
    if symbol.is_empty() || symbol.len() > 20 {
        return Err((-32602, "invalid symbol".to_string()));
    }
    if (market == "TW" && is_global_symbol(symbol)) || (market == "US" && !is_global_symbol(symbol))
    {
        return Err((-32602, "MARKET_SYMBOL_MISMATCH".to_string()));
    }
    let resolved = if market == "AUTO" {
        if is_global_symbol(symbol) {
            "US"
        } else {
            "TW"
        }
    } else {
        market
    };
    Ok((symbol.to_string(), resolved))
}

fn provider_symbol(raw: &str) -> String {
    raw.split_once(':')
        .map(|(_, symbol)| symbol.trim())
        .unwrap_or_else(|| raw.trim())
        .to_string()
}

fn market_name(raw: &str) -> &'static str {
    if raw
        .split_once(':')
        .map(|(market, _)| market.eq_ignore_ascii_case("us"))
        .unwrap_or_else(|| is_global_symbol(raw))
    {
        "US"
    } else {
        "TW"
    }
}

fn stable_market_error_code(message: &str, fallback: &'static str) -> &'static str {
    if message.contains("DEADLINE_EXCEEDED") {
        "DEADLINE_EXCEEDED"
    } else if message.contains("API_BLOCKED") {
        "MARKET_API_BLOCKED"
    } else if message.contains("REQUEST_IN_FLIGHT") {
        "MARKET_REQUEST_IN_FLIGHT"
    } else if message.contains("SESSION_") {
        "SESSION_CHANGED"
    } else {
        fallback
    }
}

fn chip_error_warning(symbol: &str, message: &str, fallback_code: &str) -> Value {
    let code = if message == "CHIP_NO_COMMON_DATE" {
        "CHIP_NO_COMMON_DATE"
    } else {
        fallback_code
    };
    json!({
        "symbol": symbol,
        "code": code,
        "message": message,
        "retryable": code != "CHIP_NO_COMMON_DATE"
    })
}

/// Fetch bounded quote requests concurrently and stop collecting at the
/// overall deadline. Each request still goes through MarketManager's global
/// provider gate, while the MCP call can return a partial result instead of
/// waiting on a long tail of symbols.
fn parallel_quotes(
    context: &GatewayContext,
    symbols: &[String],
    deadline: Instant,
) -> Vec<Option<Result<Value, (i64, String)>>> {
    let (sender, receiver) = std::sync::mpsc::channel();
    let mut batched_taiwan = Vec::new();
    let mut batched_indices = std::collections::HashSet::new();
    for (index, symbol) in symbols.iter().enumerate() {
        if let Ok((provider_symbol, "TW")) = normalize_market_symbol(symbol) {
            if context
                .market
                .get_from_cache_with_fetched_at(&provider_symbol)
                .is_none()
            {
                batched_taiwan.push((index, symbol.clone(), provider_symbol));
                batched_indices.insert(index);
            }
        }
    }
    if !batched_taiwan.is_empty() {
        let sender = sender.clone();
        let context = context.clone();
        thread::spawn(move || {
            if Instant::now() >= deadline {
                for (index, _, _) in batched_taiwan {
                    let _ = sender.send((index, Err((-32000, "DEADLINE_EXCEEDED".to_string()))));
                }
                return;
            }
            let provider_symbols: Vec<String> = batched_taiwan
                .iter()
                .map(|(_, _, provider_symbol)| provider_symbol.clone())
                .collect();
            let result = tauri::async_runtime::block_on(async {
                tokio::time::timeout(
                    remaining_time(deadline).unwrap_or_default(),
                    context
                        .market
                        .fetch_ticks_gated_with_meta(&provider_symbols),
                )
                .await
                .map_err(|_| (-32000, "DEADLINE_EXCEEDED".to_string()))?
                .map_err(|error| (-32000, error.to_string()))
            });
            match result {
                Ok((ticks, fetched)) => {
                    for (index, original, provider_symbol) in batched_taiwan {
                        let value = ticks
                            .iter()
                            .find(|tick| tick.id == provider_symbol)
                            .cloned()
                            .ok_or((-32000, "NO_QUOTE".to_string()))
                            .map(|tick| {
                                let fetched_at = context
                                    .market
                                    .get_from_cache_with_fetched_at(&provider_symbol)
                                    .map(|(_, fetched_at)| fetched_at);
                                quote_value(
                                    &original,
                                    &provider_symbol,
                                    "TW",
                                    tick,
                                    fetched_at,
                                    if fetched { "live" } else { "cached" },
                                )
                            });
                        let _ = sender.send((index, value));
                    }
                }
                Err(error) => {
                    for (index, _, _) in batched_taiwan {
                        let _ = sender.send((index, Err(error.clone())));
                    }
                }
            }
        });
    }
    let jobs = Arc::new(Mutex::new(
        symbols
            .iter()
            .cloned()
            .enumerate()
            .filter(|(index, _)| !batched_indices.contains(index))
            .collect::<Vec<_>>(),
    ));
    let worker_count = jobs
        .lock()
        .map(|jobs| jobs.len().min(AGENT_MAX_WORKERS))
        .unwrap_or(0);
    for _ in 0..worker_count {
        let sender = sender.clone();
        let context = context.clone();
        let jobs = jobs.clone();
        thread::spawn(move || loop {
            if Instant::now() >= deadline {
                break;
            }
            let job = jobs.lock().ok().and_then(|mut jobs| jobs.pop());
            let Some((index, symbol)) = job else { break };
            let _ = sender.send((index, get_quote(&context, &symbol, deadline)));
        });
    }
    drop(sender);
    let mut results = vec![None; symbols.len()];
    while let Some(remaining) = deadline.checked_duration_since(Instant::now()) {
        if remaining.is_zero() {
            break;
        }
        match receiver.recv_timeout(remaining) {
            Ok((index, result)) if index < results.len() => results[index] = Some(result),
            Ok(_) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Timeout)
            | Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
        }
        if results.iter().all(Option::is_some) {
            break;
        }
    }
    results
}

fn quote_value(
    symbol: &str,
    provider_symbol: &str,
    market: &str,
    tick: MarketTick,
    fetched_at: Option<i64>,
    freshness: &'static str,
) -> Value {
    let price_missing = !tick.price.is_finite() || tick.price <= 0.0;
    let previous_close_missing = !tick.previous_close.is_finite() || tick.previous_close <= 0.0;
    let change_percent_missing =
        !tick.change_percent.is_finite() || price_missing || previous_close_missing;
    let observed_at = (tick.refreshed_ts > 0).then_some(tick.refreshed_ts);
    let mut data = serde_json::to_value(&tick).unwrap_or(Value::Null);
    if let Some(object) = data.as_object_mut() {
        if price_missing {
            object.insert("price".to_string(), Value::Null);
        }
        if previous_close_missing {
            object.insert("previous_close".to_string(), Value::Null);
        }
        if change_percent_missing {
            object.insert("change_percent".to_string(), Value::Null);
        }
        if observed_at.is_none() {
            object.insert("refreshed_ts".to_string(), Value::Null);
        }
    }
    let mut missing_fields = Vec::new();
    if price_missing {
        missing_fields.push("price");
    }
    if previous_close_missing {
        missing_fields.push("previous_close");
    }
    if change_percent_missing {
        missing_fields.push("change_percent");
    }
    if observed_at.is_none() {
        missing_fields.push("refreshed_ts");
    }
    if tick.volume.is_none() {
        missing_fields.push("volume");
    }
    let state = if missing_fields.is_empty() {
        "available"
    } else {
        "partial"
    };
    json!({
        "symbol":symbol,
        "provider_symbol":provider_symbol,
        "market":market,
        "source":"Yahoo Finance via MarketManager",
        "observed_at":observed_at,
        "fetched_at":fetched_at,
        "freshness":freshness,
        "state":state,
        "missing_fields":missing_fields,
        "currency":if market == "TW" { "TWD" } else { "USD" },
        "units":{"price":"currency_per_share","volume":"shares"},
        "period":Value::Null,
        "interval":Value::Null,
        "timezone":Value::Null,
        "adjustment":"unknown",
        "unfinished_bar":Value::Null,
        "data":data
    })
}

fn quote_error_value(symbol: &str, state: &str) -> Value {
    let (provider_symbol, market) =
        normalize_market_symbol(symbol).unwrap_or_else(|_| (symbol.trim().to_string(), "TW"));
    json!({
        "symbol":symbol,
        "provider_symbol":provider_symbol,
        "market":market,
        "source":"Yahoo Finance via MarketManager",
        "observed_at":Value::Null,
        "fetched_at":Value::Null,
        "freshness":"unknown",
        "state":state,
        "currency":if market == "TW" { "TWD" } else { "USD" },
        "units":{"price":"currency_per_share","volume":"shares"},
        "period":Value::Null,
        "interval":Value::Null,
        "timezone":Value::Null,
        "adjustment":"unknown",
        "unfinished_bar":Value::Null,
        "data":Value::Null
    })
}

fn has_mixed_fetch_timestamps(items: &[Value]) -> bool {
    let mut timestamps = Vec::new();
    for item in items {
        for path in [["quote", "fetched_at"], ["history", "fetched_at"]] {
            if let Some(timestamp) = item
                .get(path[0])
                .and_then(|value| value.get(path[1]))
                .and_then(Value::as_i64)
            {
                if !timestamps.contains(&timestamp) {
                    timestamps.push(timestamp);
                }
            }
        }
    }
    timestamps.len() > 1
}

fn parallel_analysis(
    context: &GatewayContext,
    symbols: &[String],
    period: &str,
    include_history: bool,
    include_chip: bool,
    settings: IndicatorSettings,
    deadline: Instant,
) -> Vec<Option<(Value, Vec<Value>)>> {
    let (sender, receiver) = std::sync::mpsc::channel();
    let jobs = Arc::new(Mutex::new(
        symbols.iter().cloned().enumerate().collect::<Vec<_>>(),
    ));
    let worker_count = jobs
        .lock()
        .map(|jobs| jobs.len().min(AGENT_MAX_WORKERS))
        .unwrap_or(0);
    for _ in 0..worker_count {
        let sender = sender.clone();
        let context = context.clone();
        let period = period.to_string();
        let settings = settings.clone();
        let jobs = jobs.clone();
        thread::spawn(move || loop {
            if Instant::now() >= deadline {
                break;
            }
            let job = jobs.lock().ok().and_then(|mut jobs| jobs.pop());
            let Some((index, symbol)) = job else { break };
            let result = analysis_item(
                &context,
                &symbol,
                &period,
                include_history,
                include_chip,
                &settings,
                deadline,
            );
            let _ = sender.send((index, result));
        });
    }
    drop(sender);
    let mut results = vec![None; symbols.len()];
    while let Some(remaining) = deadline.checked_duration_since(Instant::now()) {
        if remaining.is_zero() {
            break;
        }
        match receiver.recv_timeout(remaining) {
            Ok((index, result)) if index < results.len() => results[index] = Some(result),
            Ok(_) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Timeout)
            | Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
        }
        if results.iter().all(Option::is_some) {
            break;
        }
    }
    results
}

fn analysis_item(
    context: &GatewayContext,
    symbol: &str,
    period: &str,
    include_history: bool,
    include_chip: bool,
    settings: &IndicatorSettings,
    deadline: Instant,
) -> (Value, Vec<Value>) {
    let mut warnings = Vec::new();
    let quote = match get_quote(context, symbol, deadline) {
        Ok(value) => value,
        Err((code, message)) => {
            warnings.push(json!({
                "symbol":symbol,
                "code":stable_market_error_code(&message, "QUOTE_PROVIDER_UNAVAILABLE"),
                "message":message,
                "retryable":true,
                "provider_code":code
            }));
            quote_error_value(symbol, "error")
        }
    };
    let history_result = if include_history {
        match get_history(context, symbol, period, deadline) {
            Ok(value) => Some(value),
            Err((code, message)) => {
                warnings.push(json!({
                    "symbol":symbol,
                    "code":stable_market_error_code(&message, "HISTORY_PROVIDER_UNAVAILABLE"),
                    "message":message,
                    "retryable":true,
                    "provider_code":code
                }));
                None
            }
        }
    } else {
        None
    };
    let indicators = history_result
        .as_ref()
        .map(|value| calculate_indicators_for_period(&value.data, settings, period));
    let history = history_result.as_ref().map(|value| {
        let bars = trim_history(value.data.clone(), 120);
        let observed_at = bars.last().map(|bar| bar.t);
        json!({
            "symbol": symbol,
            "provider_symbol": provider_symbol(symbol),
            "market": market_name(symbol),
            "bars": bars,
            "period": period,
            "source": "SLstening via MarketManager",
            "observed_at": observed_at,
            "fetched_at": value.fetched_at,
            "freshness": value.freshness,
            "state": "available",
            "currency": if is_global_symbol(symbol) { "USD" } else { "TWD" },
            "units": {"price":"currency_per_share","volume":"shares"},
            "timezone": Value::Null,
            "adjustment": "unknown",
            "unfinished_bar": Value::Null
        })
    });
    let chip = if include_chip {
        match normalize_market_symbol(symbol) {
            Ok((provider_symbol, "TW"))
                if provider_symbol
                    .chars()
                    .all(|character| character.is_ascii_digit()) =>
            {
                let chip_result = remaining_time(deadline)
                    .map_err(|_| "DEADLINE_EXCEEDED".to_string())
                    .and_then(|remaining| {
                        tauri::async_runtime::block_on(async {
                            tokio::time::timeout(
                                remaining,
                                chip::get_chip_data(provider_symbol.clone()),
                            )
                            .await
                            .map_err(|_| "DEADLINE_EXCEEDED".to_string())
                            .and_then(|result| result)
                        })
                    });
                match chip_result {
                    Ok(value) => serde_json::to_value(value).ok(),
                    Err(message) => {
                        let fallback_code =
                            stable_market_error_code(&message, "CHIP_PROVIDER_UNAVAILABLE");
                        warnings.push(chip_error_warning(&symbol, &message, fallback_code));
                        None
                    }
                }
            }
            _ => {
                warnings.push(json!({"symbol":symbol,"code":"CHIP_DATA_TW_ONLY","message":"chip analysis is available for Taiwan stock symbols","retryable":false}));
                None
            }
        }
    } else {
        None
    };
    (
        json!({
            "symbol":symbol,
            "quote":quote,
            "history":history,
            "technical_indicators":indicators,
            "technical_metadata":history_result.as_ref().map(|value| json!({"algorithm":"SLstening app indicator surface","algorithm_version":"app-canonical-v1","sample_size":value.data.len(),"warmup_policy":"seed_first_observation","rounding":"periods_rounded"})),
            "chip_analysis":chip
        }),
        warnings,
    )
}

fn get_quote(
    context: &GatewayContext,
    symbol: &str,
    deadline: Instant,
) -> Result<Value, (i64, String)> {
    let (provider_symbol, market) = normalize_market_symbol(symbol)?;
    let remaining = remaining_time(deadline).map_err(internal_error)?;
    let value = tauri::async_runtime::block_on(async {
        if let Some((tick, fetched_at)) = context
            .market
            .get_from_cache_with_fetched_at(&provider_symbol)
        {
            return Ok::<(MarketTick, Option<i64>, &'static str), String>((
                tick,
                Some(fetched_at),
                "cached",
            ));
        }
        let (ticks, fetched) = tokio::time::timeout(
            remaining,
            context
                .market
                .fetch_ticks_gated_with_meta(std::slice::from_ref(&provider_symbol)),
        )
        .await
        .map_err(|_| "DEADLINE_EXCEEDED".to_string())?
        .map_err(|error| error.to_string())?;
        let tick = ticks
            .into_iter()
            .next()
            .ok_or_else(|| "NO_QUOTE".to_string())?;
        let fetched_at = context
            .market
            .get_from_cache_with_fetched_at(&provider_symbol)
            .map(|(_, fetched_at)| fetched_at);
        Ok((tick, fetched_at, if fetched { "live" } else { "cached" }))
    })
    .map_err(internal_error)?;
    let (tick, fetched_at, freshness) = value;
    Ok(quote_value(
        symbol,
        &provider_symbol,
        market,
        tick,
        fetched_at,
        freshness,
    ))
}

fn get_history(
    context: &GatewayContext,
    symbol: &str,
    period: &str,
    deadline: Instant,
) -> Result<HistoryResult, (i64, String)> {
    let (provider_symbol, _) = normalize_market_symbol(symbol)?;
    if !["1m", "5m", "30m", "60m", "d", "w", "m"].contains(&period) {
        return Err((-32602, "invalid history query".to_string()));
    }
    let remaining = remaining_time(deadline).map_err(internal_error)?;
    let value = tauri::async_runtime::block_on(async {
        if let Some((history, fetched_at)) = context
            .market
            .get_history_from_cache_with_fetched_at(&provider_symbol, period)
        {
            return Ok::<HistoryResult, String>(HistoryResult {
                data: history.data,
                fetched_at: Some(fetched_at),
                freshness: "cached",
            });
        }
        let (history, fetched) = tokio::time::timeout(
            remaining,
            context
                .market
                .fetch_history_gated_with_meta(&provider_symbol, period),
        )
        .await
        .map_err(|_| "DEADLINE_EXCEEDED".to_string())?
        .map_err(|error| error.to_string())?;
        let fetched_at = context
            .market
            .get_history_from_cache_with_fetched_at(&provider_symbol, period)
            .map(|(_, fetched_at)| fetched_at);
        Ok(HistoryResult {
            data: history.data,
            fetched_at,
            freshness: if fetched { "live" } else { "cached" },
        })
    })
    .map_err(internal_error)?;
    Ok(value)
}

fn trim_history(mut history: Vec<HistoryPoint>, bars: usize) -> Vec<HistoryPoint> {
    if history.len() > bars {
        history.drain(0..history.len() - bars);
    }
    history
}

fn calculate_indicators_for_period(
    history: &[HistoryPoint],
    settings: &IndicatorSettings,
    period: &str,
) -> Value {
    if !matches!(period, "1m" | "5m" | "15m" | "30m" | "60m") {
        return calculate_indicators(history, settings);
    }
    let mut intraday_settings = settings.clone();
    intraday_settings.atr_len = settings.atr_len_intraday;
    if period == "60m" {
        intraday_settings.atr_mult = settings.atr_mult_hourly;
    }
    calculate_indicators(history, &intraday_settings)
}

fn calculate_indicators(history: &[HistoryPoint], settings: &IndicatorSettings) -> Value {
    let closes: Vec<f64> = history.iter().map(|point| point.c).collect();
    let highs: Vec<f64> = history.iter().map(|point| point.h).collect();
    let lows: Vec<f64> = history.iter().map(|point| point.l).collect();
    let volumes: Vec<f64> = history.iter().map(|point| point.v).collect();
    let period = |value: f64| value.max(1.0).round() as usize;
    let ma5 = moving_average(&closes, period(settings.ma5));
    let ma10 = moving_average(&closes, period(settings.ma10));
    let ma20 = moving_average(&closes, period(settings.ma20));
    let ma60 = moving_average(&closes, period(settings.ma60));
    let ma120 = moving_average(&closes, period(settings.ma120));
    let ma240 = moving_average(&closes, period(settings.ma240));
    let boll_period = period(settings.boll);
    let boll_ma = moving_average(&closes, boll_period);
    let boll = bollinger(&closes, boll_period);
    let (k, d, j) = stochastic(&highs, &lows, &closes, period(settings.kd));
    let ema_short_period = period(settings.ema_short);
    let ema_long_period = period(settings.ema_long);
    let ema_short = ema_series(&closes, ema_short_period)
        .last()
        .copied()
        .flatten();
    let ema_long = ema_series(&closes, ema_long_period)
        .last()
        .copied()
        .flatten();
    let (dif, osc) = macd(history);
    let obv_series = obv(&closes, &volumes);
    let obv = obv_series.last().copied();
    let obv_ema = ema_series(&obv_series, 10).last().copied().flatten();
    let obv_ma20 = moving_average(&obv_series, 20);
    let (supertrend, atr) = supertrend(history, period(settings.atr_len), settings.atr_mult);
    let (donchian_ub, donchian_lb, donchian_ma) =
        donchian(&highs, &lows, period(settings.donchian));
    let cci = cci(&highs, &lows, &closes, period(settings.cci));
    let mfi = money_flow_index(&highs, &lows, &closes, &volumes, period(settings.mfi));
    let cmf_period = period(settings.cmf);
    let cmf_series = chaikin_money_flow_series(&highs, &lows, &closes, &volumes, cmf_period);
    // @ch20026103/anysis initializes CMF and its EMA to zero during warm-up;
    // keep that explicit state instead of exposing a misleading null.
    let cmf = Some(cmf_series.last().copied().unwrap_or(0.0));
    let cmf_ema = Some(
        ema_series(&cmf_series, period(settings.cmf_ema))
            .last()
            .copied()
            .flatten()
            .unwrap_or(0.0),
    );
    let ema30 = ema_series(&closes, 30).last().copied().flatten();
    let ema200 = ema_series(&closes, 200).last().copied().flatten();
    let vma20 = moving_average(&volumes, 20);
    json!({
        "latest":closes.last().copied(),
        "ma5":ma5,
        "ma10":ma10,
        "ma20":ma20,
        "ma60":ma60,
        "ma120":ma120,
        "ma240":ma240,
        "ema30":ema30,
        "ema200":ema200,
        "emaShort":ema_short,
        "emaLong":ema_long,
        "ema_short":ema_short,
        "ema_long":ema_long,
        "vma20":vma20,
        "bollMa":boll_ma,
        "bollUb":boll.map(|value| value.0),
        "bollLb":boll.map(|value| value.1),
        "bandWidth":boll.and_then(|(upper, lower)| boll_ma.filter(|middle| *middle != 0.0).map(|middle| (upper - lower) / middle)),
        "k":k,
        "d":d,
        "j":j,
        "rsi":relative_strength_index(&closes, period(settings.rsi)),
        "mfi":mfi,
        "obv":obv,
        "obvEma":obv_ema,
        "obvMa20":obv_ma20,
        "cmf":cmf,
        "cmfEma":cmf_ema,
        "cmf_ema":cmf_ema,
        "osc":osc,
        "dif":dif,
        "atr":atr,
        "supertrend":supertrend,
        "donchianUb":donchian_ub,
        "donchianLb":donchian_lb,
        "donchianMa":donchian_ma,
        "cci":cci,
        "bars":closes.len()
    })
}

fn moving_average(values: &[f64], period: usize) -> Option<f64> {
    if period == 0 || values.len() < period {
        return None;
    }
    Some(round_two(
        values[values.len() - period..].iter().sum::<f64>() / period as f64,
    ))
}

fn ema_series(values: &[f64], period: usize) -> Vec<Option<f64>> {
    if values.is_empty() || period == 0 {
        return Vec::new();
    }
    let mut result = vec![None; values.len()];
    if values.len() < period {
        return result;
    }
    let mut previous = values[..period].iter().sum::<f64>() / period as f64;
    result[period - 1] = Some(previous);
    for (index, value) in values.iter().enumerate().skip(period) {
        previous = (*value * 2.0 + (period - 1) as f64 * previous) / (period + 1) as f64;
        result[index] = Some(previous);
    }
    result
}

fn bollinger(values: &[f64], period: usize) -> Option<(f64, f64)> {
    if period == 0 || values.len() < period {
        return None;
    }
    let window = &values[values.len() - period..];
    let mean = round_two(window.iter().sum::<f64>() / period as f64);
    let variance = window
        .iter()
        .map(|value| (value - mean).powi(2))
        .sum::<f64>()
        / period as f64;
    let deviation = round_two(variance.sqrt()) * 2.0;
    Some((mean + deviation, mean - deviation))
}

fn stochastic(
    highs: &[f64],
    lows: &[f64],
    closes: &[f64],
    period: usize,
) -> (Option<f64>, Option<f64>, Option<f64>) {
    if period == 0 || closes.len() < period || highs.len() < period || lows.len() < period {
        return (None, None, None);
    }
    let mut k = 0.0;
    let mut d = 0.0;
    let mut j = 0.0;
    let mut computed = false;
    for index in 0..closes.len() {
        if index + 1 < period {
            continue;
        }
        let begin = index + 1 - period;
        let high = highs[begin..=index]
            .iter()
            .copied()
            .fold(f64::NEG_INFINITY, f64::max);
        let low = lows[begin..=index]
            .iter()
            .copied()
            .fold(f64::INFINITY, f64::min);
        if !high.is_finite() || !low.is_finite() || high == low {
            return (None, None, None);
        }
        let rsv = round_two((closes[index] - low) / (high - low) * 100.0);
        let next_k = (2.0 / 3.0) * if k != 0.0 { k } else { 50.0 } + (1.0 / 3.0) * rsv;
        let next_d = (2.0 / 3.0) * if d != 0.0 { d } else { 50.0 } + (1.0 / 3.0) * next_k;
        k = round_two(next_k);
        d = round_two(next_d);
        j = round_two(3.0 * next_k - 2.0 * next_d);
        computed = true;
    }
    if computed {
        (Some(k), Some(d), Some(j))
    } else {
        (None, None, None)
    }
}

fn relative_strength_index(values: &[f64], period: usize) -> Option<f64> {
    if period == 0 || values.len() <= period {
        return None;
    }
    let mut gain = 0.0;
    let mut loss = 0.0;
    for pair in values[..=period].windows(2) {
        let change = pair[1] - pair[0];
        gain += change.max(0.0);
        loss += (-change).max(0.0);
    }
    gain /= period as f64;
    loss /= period as f64;
    for pair in values[period..].windows(2) {
        let change = pair[1] - pair[0];
        gain = (gain * (period - 1) as f64 + change.max(0.0)) / period as f64;
        loss = (loss * (period - 1) as f64 + (-change).max(0.0)) / period as f64;
    }
    if loss == 0.0 {
        return (gain > 0.0).then_some(100.0);
    }
    Some(100.0 - 100.0 / (1.0 + gain / loss))
}

fn money_flow_index(
    highs: &[f64],
    lows: &[f64],
    closes: &[f64],
    volumes: &[f64],
    period: usize,
) -> Option<f64> {
    if period == 0
        || closes.len() <= period
        || highs.len() != closes.len()
        || lows.len() != closes.len()
        || volumes.len() != closes.len()
    {
        return None;
    }
    let start = closes.len() - period - 1;
    let typical: Vec<f64> = (start..closes.len())
        .map(|index| (highs[index] + lows[index] + closes[index]) / 3.0)
        .collect();
    let mut positive = 0.0;
    let mut negative = 0.0;
    for index in 1..typical.len() {
        let flow = typical[index] * volumes[start + index];
        if typical[index] > typical[index - 1] {
            positive += flow;
        } else {
            negative += flow;
        }
    }
    Some(if negative == 0.0 {
        100.0
    } else {
        100.0 - 100.0 / (1.0 + positive / negative)
    })
}

fn obv(closes: &[f64], volumes: &[f64]) -> Vec<f64> {
    let mut result = Vec::with_capacity(closes.len());
    let mut total = volumes.first().copied().unwrap_or(0.0);
    for index in 0..closes.len() {
        if index > 0 {
            if closes[index] > closes[index - 1] {
                total += volumes[index];
            } else if closes[index] < closes[index - 1] {
                total -= volumes[index];
            }
        }
        result.push(total);
    }
    result
}

fn chaikin_money_flow(
    highs: &[f64],
    lows: &[f64],
    closes: &[f64],
    volumes: &[f64],
    period: usize,
) -> Option<f64> {
    if period == 0
        || closes.len() < period
        || highs.len() != closes.len()
        || lows.len() != closes.len()
        || volumes.len() != closes.len()
    {
        return None;
    }
    let start = closes.len() - period;
    let mut money_flow = 0.0;
    let mut volume = 0.0;
    for index in start..closes.len() {
        let range = highs[index] - lows[index];
        if range != 0.0 {
            money_flow +=
                ((2.0 * closes[index] - lows[index] - highs[index]) / range) * volumes[index];
        }
        volume += volumes[index];
    }
    if volume == 0.0 {
        None
    } else {
        Some(money_flow / volume)
    }
}

fn chaikin_money_flow_series(
    highs: &[f64],
    lows: &[f64],
    closes: &[f64],
    volumes: &[f64],
    period: usize,
) -> Vec<f64> {
    if period == 0 || closes.len() < period {
        return Vec::new();
    }
    (period..=closes.len())
        .filter_map(|end| {
            chaikin_money_flow(
                &highs[..end],
                &lows[..end],
                &closes[..end],
                &volumes[..end],
                period,
            )
        })
        .collect()
}

fn macd(history: &[HistoryPoint]) -> (Option<f64>, Option<f64>) {
    let mut ema12 = 0.0;
    let mut ema26 = 0.0;
    let mut diffs = Vec::new();
    let mut signal = 0.0;
    let mut osc = None;
    for (index, point) in history.iter().enumerate() {
        let di = (point.h + point.l + 2.0 * point.c) / 4.0;
        let length = index + 1;
        if length == 12 {
            ema12 = history[..=index]
                .iter()
                .map(|item| (item.h + item.l + 2.0 * item.c) / 4.0)
                .sum::<f64>()
                / 12.0;
            ema12 = round_two((ema12 * 11.0 + di * 2.0) / 13.0);
        } else if length > 12 && ema12 != 0.0 {
            ema12 = round_two((ema12 * 11.0 + di * 2.0) / 13.0);
        }
        if length == 26 {
            ema26 = history[..=index]
                .iter()
                .map(|item| (item.h + item.l + 2.0 * item.c) / 4.0)
                .sum::<f64>()
                / 26.0;
            ema26 = round_two((ema26 * 25.0 + di * 2.0) / 27.0);
        } else if length > 26 && ema26 != 0.0 {
            ema26 = round_two((ema26 * 25.0 + di * 2.0) / 27.0);
        }
        if ema12 != 0.0 && ema26 != 0.0 {
            let dif = round_two(ema12 - ema26);
            diffs.push(dif);
            if diffs.len() == 9 {
                signal = diffs.iter().sum::<f64>();
                for item in &diffs {
                    signal = round_two(signal + (item - signal) * 2.0 / 10.0);
                    osc = Some(round_two(item - signal));
                }
            } else if diffs.len() > 9 {
                signal = round_two(signal + (dif - signal) * 2.0 / 10.0);
                osc = Some(round_two(dif - signal));
                diffs.remove(0);
            }
        }
    }
    let dif = if ema12 != 0.0 && ema26 != 0.0 {
        diffs.last().copied()
    } else {
        None
    };
    (dif, osc)
}

fn donchian(highs: &[f64], lows: &[f64], period: usize) -> (Option<f64>, Option<f64>, Option<f64>) {
    if period == 0 || highs.len() < period || lows.len() < period {
        return (None, None, None);
    }
    let start = highs.len() - period;
    let upper = highs[start..]
        .iter()
        .copied()
        .fold(f64::NEG_INFINITY, f64::max);
    let lower = lows[start..].iter().copied().fold(f64::INFINITY, f64::min);
    if !upper.is_finite() || !lower.is_finite() {
        return (None, None, None);
    }
    (Some(upper), Some(lower), Some((upper + lower) / 2.0))
}

fn cci(highs: &[f64], lows: &[f64], closes: &[f64], period: usize) -> Option<f64> {
    if period == 0 || closes.len() < period {
        return None;
    }
    let start = closes.len() - period;
    let typical: Vec<f64> = (start..closes.len())
        .map(|index| (highs[index] + lows[index] + closes[index]) / 3.0)
        .collect();
    let mean = typical.iter().sum::<f64>() / period as f64;
    let deviation = typical
        .iter()
        .map(|value| (value - mean).abs())
        .sum::<f64>()
        / period as f64;
    Some(if deviation == 0.0 {
        0.0
    } else {
        (typical[period - 1] - mean) / (0.015 * deviation)
    })
}

fn supertrend(
    history: &[HistoryPoint],
    period: usize,
    multiplier: f64,
) -> (Option<f64>, Option<f64>) {
    if history.is_empty() || period == 0 {
        return (None, None);
    }
    let mut previous_atr = 0.0;
    let mut previous_upper = 0.0;
    let mut previous_lower = 0.0;
    let mut previous_supertrend = None;
    let mut direction = 1.0;
    let mut latest_atr = None;
    let mut latest_value = None;
    for (index, deal) in history.iter().enumerate() {
        let previous_close = index.checked_sub(1).map(|value| history[value].c);
        let mut true_range = deal.h - deal.l;
        if let Some(previous_close) = previous_close {
            true_range = true_range
                .max((deal.h - previous_close).abs())
                .max((deal.l - previous_close).abs());
        }
        let atr = if index == 0 {
            true_range
        } else if index < period {
            (previous_atr * index as f64 + true_range) / (index + 1) as f64
        } else {
            (previous_atr * (period - 1) as f64 + true_range) / period as f64
        };
        let source = (deal.h + deal.l) / 2.0;
        let basic_upper = source + multiplier * atr;
        let basic_lower = source - multiplier * atr;
        let upper = if index > 0
            && previous_close.is_some()
            && (basic_upper < previous_upper || previous_close.unwrap() > previous_upper)
        {
            basic_upper
        } else if index > 0 {
            previous_upper
        } else {
            basic_upper
        };
        let lower = if index > 0
            && previous_close.is_some()
            && (basic_lower > previous_lower || previous_close.unwrap() < previous_lower)
        {
            basic_lower
        } else if index > 0 {
            previous_lower
        } else {
            basic_lower
        };
        if index > 0 {
            direction =
                if previous_supertrend.is_none() || previous_supertrend == Some(previous_upper) {
                    if deal.c > upper {
                        -1.0
                    } else {
                        1.0
                    }
                } else if deal.c < lower {
                    1.0
                } else {
                    -1.0
                };
        }
        let value = if direction < 0.0 { lower } else { upper };
        previous_atr = atr;
        previous_upper = upper;
        previous_lower = lower;
        previous_supertrend = Some(value);
        latest_atr = Some(atr);
        latest_value = (value > 0.0).then_some(value);
    }
    (latest_value, latest_atr)
}

fn optional_category_id(args: &Value) -> Result<Option<&str>, (i64, String)> {
    match args.get("categoryId") {
        None => Ok(None),
        Some(Value::String(id)) if !id.is_empty() => Ok(Some(id)),
        _ => Err((-32602, "categoryId must be a non-empty string".to_string())),
    }
}

fn parse_stocks_argument(args: &Value) -> Result<Vec<StockRecord>, (i64, String)> {
    let values = args
        .get("stocks")
        .and_then(Value::as_array)
        .filter(|stocks| !stocks.is_empty() && stocks.len() <= 300)
        .ok_or((
            -32602,
            "stocks must be a non-empty array with at most 300 items".to_string(),
        ))?;
    values
        .iter()
        .enumerate()
        .map(|(index, value)| {
            serde_json::from_value(value.clone())
                .map_err(|_| (-32602, format!("invalid stock at index {index}")))
        })
        .collect()
}

fn category_index_for_addition(
    data: &AccountSnapshot,
    category_id: Option<&str>,
) -> Result<usize, String> {
    match category_id {
        Some(id) => data
            .categories
            .iter()
            .position(|category| category.id == id)
            .ok_or("CATEGORY_NOT_FOUND".to_string()),
        None => data
            .categories
            .iter()
            .position(|category| category.id == data.active_category_id)
            .or_else(|| (!data.categories.is_empty()).then_some(0))
            .ok_or("CATEGORY_REQUIRED".to_string()),
    }
}

/// Apply one or more requested stocks as one snapshot mutation. The first
/// record for each ID wins within the request; existing master metadata is
/// deliberately retained. Only requested IDs absent from the target category
/// are prepended in request order, so existing memberships are never moved.
fn add_stocks_to_category(
    data: &mut AccountSnapshot,
    stocks: Vec<StockRecord>,
    category_id: Option<&str>,
) -> Result<String, String> {
    let category_index = category_index_for_addition(data, category_id)?;
    let mut requested_ids = HashSet::new();
    let requested = stocks
        .into_iter()
        .filter(|stock| requested_ids.insert(stock.id.clone()))
        .collect::<Vec<_>>();

    let known_ids = data
        .stocks
        .iter()
        .map(|stock| stock.id.as_str())
        .collect::<HashSet<_>>();
    let new_stocks = requested
        .iter()
        .filter(|stock| !known_ids.contains(stock.id.as_str()))
        .cloned()
        .collect::<Vec<_>>();
    data.stocks.splice(0..0, new_stocks);

    let category = data
        .categories
        .get_mut(category_index)
        .ok_or("CATEGORY_REQUIRED")?;
    let new_members = requested
        .iter()
        .filter(|stock| !category.stock_ids.contains(&stock.id))
        .map(|stock| stock.id.clone())
        .collect::<Vec<_>>();
    category.stock_ids.splice(0..0, new_members);
    Ok(category.id.clone())
}

fn string_arg<'a>(args: &'a Value, key: &str) -> Result<&'a str, (i64, String)> {
    args.get(key)
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty())
        .ok_or((-32602, format!("{key} is required")))
}

fn enter_request(rate: &Arc<Mutex<RateLimit>>) -> bool {
    let Ok(mut value) = rate.lock() else {
        return false;
    };
    if value.window_started.elapsed() >= Duration::from_secs(60) {
        value.window_started = Instant::now();
        value.requests = 0;
    }
    if value.requests >= 60 {
        return false;
    }
    if value.active >= 8 {
        return false;
    }
    value.requests += 1;
    value.active += 1;
    true
}

fn leave_request(rate: &Arc<Mutex<RateLimit>>) {
    if let Ok(mut value) = rate.lock() {
        value.active = value.active.saturating_sub(1);
    }
}

fn origin_allowed(origin: Option<&str>) -> bool {
    matches!(
        origin,
        None | Some("null") | Some("tauri://localhost") | Some("http://localhost")
    )
}

fn constant_time_eq(left: &str, right: &str) -> bool {
    let mut result = left.len() ^ right.len();
    for (a, b) in left.bytes().zip(right.bytes()) {
        result |= usize::from(a ^ b);
    }
    result == 0
}

fn random_token() -> String {
    let mut bytes = [0_u8; 32];
    OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn random_identifier(prefix: &str) -> String {
    let mut bytes = [0_u8; 16];
    OsRng.fill_bytes(&mut bytes);
    let value: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
    format!("{prefix}-{value}")
}

fn unix_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}

fn record_client_activity_if_successful(
    last_client_activity_at: &AtomicU64,
    dispatch_succeeded: bool,
    response_succeeded: bool,
) {
    if dispatch_succeeded && response_succeeded {
        last_client_activity_at.store(unix_millis() as u64, Ordering::Release);
    }
}

fn round_two(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::local_preferences::apply_indicator_patch;
    use std::io::Write;
    use std::net::TcpListener;

    fn parse_loopback_request(builder: impl FnOnce(u16) -> String) -> Result<HttpRequest, String> {
        let listener = match TcpListener::bind("127.0.0.1:0") {
            Ok(listener) => listener,
            Err(_) => return Err("LOOPBACK_UNAVAILABLE".to_string()),
        };
        let address = listener.local_addr().expect("address");
        let request = builder(address.port());
        let sender = thread::spawn(move || {
            let mut stream = std::net::TcpStream::connect(address).expect("connect");
            stream.write_all(request.as_bytes()).expect("request");
        });
        let (mut stream, _) = listener.accept().expect("accept");
        let result = read_http_request(&mut stream, address.port());
        sender.join().expect("sender");
        result
    }

    #[test]
    fn origin_and_token_checks_are_strict() {
        assert!(origin_allowed(None));
        assert!(origin_allowed(Some("tauri://localhost")));
        assert!(!origin_allowed(Some("https://evil.example")));
        assert!(constant_time_eq("Bearer token", "Bearer token"));
        assert!(!constant_time_eq("Bearer token", "Bearer other"));
    }

    #[test]
    fn loopback_parser_enforces_host_and_body_bounds() {
        let valid = parse_loopback_request(|port| {
            format!("POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Length: 2\r\n\r\n{{}}")
        });
        if matches!(&valid, Err(error) if error == "LOOPBACK_UNAVAILABLE") {
            return;
        }
        assert!(valid.is_ok());
        let wrong_host = parse_loopback_request(|port| {
            format!(
                "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Length: 0\r\n\r\n",
                port + 1
            )
        });
        assert!(wrong_host.is_err());
        let too_large = parse_loopback_request(|port| {
            format!(
                "POST /mcp HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nContent-Length: {}\r\n\r\n",
                port,
                MAX_BODY_BYTES + 1
            )
        });
        assert!(too_large.is_err());
    }

    #[test]
    fn rate_limit_bounds_requests() {
        let rate = Arc::new(Mutex::new(RateLimit {
            window_started: Instant::now(),
            requests: 0,
            active: 0,
        }));
        for _ in 0..60 {
            assert!(enter_request(&rate));
            leave_request(&rate);
        }
        assert!(!enter_request(&rate));
    }

    #[test]
    fn connection_limiter_rejects_excess_clients_and_releases_every_slot() {
        let limiter = ConnectionLimiter::new(AGENT_MAX_WORKERS);
        let permits = (0..AGENT_MAX_WORKERS)
            .map(|_| limiter.try_acquire().expect("slot"))
            .collect::<Vec<_>>();
        assert_eq!(limiter.active(), AGENT_MAX_WORKERS);
        assert!(limiter.try_acquire().is_none());
        drop(permits);
        assert_eq!(limiter.active(), 0);
        assert!(limiter.try_acquire().is_some());
    }

    #[test]
    fn malformed_or_disconnected_connection_errors_are_not_app_fatal() {
        assert!(is_normal_connection_error("INVALID_HTTP"));
        assert!(is_normal_connection_error("Broken pipe"));
        assert!(is_normal_connection_error("connection reset by peer"));
        assert!(!is_normal_connection_error("worker invariant violated"));
    }

    #[test]
    fn unavailable_gateway_config_is_explicit_and_does_not_expose_details() {
        let gateway = AgentGateway {
            endpoint: String::new(),
            discovery_path: PathBuf::from("/tmp/slstening-agent.json"),
            bridge_path: PathBuf::from("/tmp/bridge.mjs"),
            available: false,
            error: Some("AGENT_BIND_FAILED".to_string()),
            last_client_activity_at: Arc::new(AtomicU64::new(0)),
            presence: Arc::new(AgentPresence::default()),
        };
        let config = gateway.config();
        assert!(!config.available);
        assert_eq!(config.error.as_deref(), Some("AGENT_BIND_FAILED"));
        assert_eq!(config.last_client_activity_at, None);
        let serialized = serde_json::to_value(&config).expect("config serializes");
        assert!(serialized["lastClientActivityAt"].is_null());
        assert_eq!(serialized["clients"], json!([]));
        assert!(serialized.get("token").is_none());
        assert!(!config.endpoint.contains("token"));
    }

    #[test]
    fn every_published_tool_has_a_readable_presence_category() {
        for tool in tool_definitions() {
            let name = tool["name"].as_str().expect("tool name");
            assert!(AgentTask::for_tool(name).is_some(), "{name}");
        }
        assert!(AgentTask::for_tool("unrecognized").is_none());
    }

    #[test]
    fn bridge_resolution_prefers_bundled_resource_and_never_uses_cwd() {
        let resource_dir = tempfile::tempdir().unwrap();
        let resource_scripts = resource_dir.path().join("scripts");
        fs::create_dir_all(&resource_scripts).unwrap();
        let bundled = resource_scripts.join("slstening-agent-bridge.mjs");
        fs::write(&bundled, "// bundled").unwrap();

        let development_dir = tempfile::tempdir().unwrap();
        let development = development_dir.path().join("bridge with spaces.mjs");
        fs::write(&development, "// development").unwrap();

        assert_eq!(
            select_bridge_path(Some(resource_dir.path()), Some(&development)),
            Some(bundled)
        );
        assert_eq!(
            select_bridge_path(None, Some(&development)),
            Some(development)
        );
        assert_eq!(
            select_bridge_path(None, Some(Path::new("missing.mjs"))),
            None
        );
    }

    #[test]
    fn discovery_serializes_windows_bridge_paths_without_exposing_token_elsewhere() {
        let directory = tempfile::tempdir().unwrap();
        let discovery = directory.path().join("slstening-agent.json");
        let bridge =
            Path::new(r"C:\Program Files\SLstening\resources\scripts\slstening-agent-bridge.mjs");

        write_discovery(&discovery, 43123, "owner-only-token", bridge).unwrap();

        let value: Value = serde_json::from_slice(&fs::read(&discovery).unwrap()).unwrap();
        assert_eq!(value["bridgePath"].as_str(), bridge.to_str());
        assert_eq!(value["endpoint"], "http://127.0.0.1:43123/mcp");
        assert_eq!(value["protocolVersion"], MCP_PROTOCOL_VERSION);
        assert!(value.get("accountToken").is_none());
    }

    #[test]
    fn bridge_failures_use_a_stable_path_free_error_code() {
        assert_eq!(
            sanitize_gateway_error("AGENT_BRIDGE_UNAVAILABLE: /private/build/path"),
            "AGENT_BRIDGE_UNAVAILABLE"
        );
    }

    #[test]
    fn chip_error_warning_preserves_no_common_date_for_both_gateway_paths() {
        let direct_path =
            chip_error_warning("2330", "CHIP_NO_COMMON_DATE", "CHIP_PROVIDER_UNAVAILABLE");
        let snapshot_fallback =
            stable_market_error_code("CHIP_NO_COMMON_DATE", "CHIP_PROVIDER_UNAVAILABLE");
        let snapshot_path = chip_error_warning("2330", "CHIP_NO_COMMON_DATE", snapshot_fallback);

        for warning in [direct_path, snapshot_path] {
            assert_eq!(warning["code"], "CHIP_NO_COMMON_DATE");
            assert_eq!(warning["retryable"], false);
        }

        let provider_error =
            chip_error_warning("2330", "FinMind HTTP 503", "CHIP_PROVIDER_UNAVAILABLE");
        assert_eq!(provider_error["code"], "CHIP_PROVIDER_UNAVAILABLE");
        assert_eq!(provider_error["retryable"], true);

        let deadline_error = chip_error_warning(
            "2330",
            "DEADLINE_EXCEEDED",
            stable_market_error_code("DEADLINE_EXCEEDED", "CHIP_PROVIDER_UNAVAILABLE"),
        );
        assert_eq!(deadline_error["code"], "DEADLINE_EXCEEDED");
        assert_eq!(deadline_error["retryable"], true);
    }

    #[test]
    fn client_activity_is_recorded_only_after_dispatch_and_http_success() {
        let activity = AtomicU64::new(0);

        // Unauthorized, forbidden, rate-limited, and malformed JSON requests
        // never reach a successful dispatch and must not turn the indicator
        // green.
        record_client_activity_if_successful(&activity, false, true);
        assert_eq!(activity.load(Ordering::Acquire), 0);
        record_client_activity_if_successful(&activity, true, false);
        assert_eq!(activity.load(Ordering::Acquire), 0);

        record_client_activity_if_successful(&activity, true, true);
        assert!(activity.load(Ordering::Acquire) > 0);
    }

    #[test]
    fn technical_snapshot_exposes_the_app_indicator_surface() {
        let history: Vec<HistoryPoint> = (0..80)
            .map(|index| {
                let close = 100.0 + index as f64;
                HistoryPoint {
                    t: index,
                    o: close - 1.0,
                    h: close + if index == 79 { 11.0 } else { 2.0 },
                    l: close - 2.0,
                    c: close,
                    v: 1_000.0 + index as f64,
                }
            })
            .collect();
        let settings = IndicatorSettings {
            ma5: 5.0,
            ma10: 10.0,
            ma20: 30.0,
            ma60: 60.0,
            boll: 30.0,
            kd: 9.0,
            mfi: 14.0,
            rsi: 14.0,
            ma120: 120.0,
            ma240: 240.0,
            ema_short: 5.0,
            ema_long: 10.0,
            cmf: 21.0,
            cmf_ema: 5.0,
            atr_len: 10.0,
            atr_len_intraday: 18.0,
            atr_mult_hourly: 2.5,
            atr_mult: 3.0,
            donchian: 20.0,
            cci: 26.0,
        };
        let result = calculate_indicators(&history, &settings);
        for key in [
            "ma5",
            "ma20",
            "bollUb",
            "k",
            "rsi",
            "mfi",
            "obv",
            "cmf",
            "dif",
            "atr",
            "supertrend",
            "donchianUb",
            "cci",
        ] {
            assert!(result.get(key).is_some(), "missing {key}");
        }
        assert_eq!(result["bars"], 80);
        assert!(result["ma5"].as_f64().is_some());

        let hourly = calculate_indicators_for_period(&history, &settings, "60m");
        let daily = calculate_indicators_for_period(&history, &settings, "d");
        let weekly = calculate_indicators_for_period(&history, &settings, "w");
        let quarters = calculate_indicators_for_period(&history, &settings, "15m");
        assert_ne!(hourly["atr"], daily["atr"]);
        assert_eq!(hourly["atr"], quarters["atr"]);
        assert_eq!(weekly, daily);
        assert_ne!(hourly["supertrend"], daily["supertrend"]);
        assert_eq!(daily["supertrend"], result["supertrend"]);
    }

    #[test]
    fn indicator_golden_fixture_uses_account_ema_periods_and_cmf_ema() {
        let closes = [10.0, 12.0, 11.0, 15.0, 14.0, 18.0, 17.0, 20.0];
        let highs = [11.0, 14.0, 13.0, 17.0, 15.0, 20.0, 19.0, 22.0];
        let lows = [9.0, 10.0, 9.0, 13.0, 12.0, 15.0, 14.0, 18.0];
        let volumes = [100.0, 120.0, 80.0, 150.0, 130.0, 160.0, 110.0, 180.0];
        let history: Vec<HistoryPoint> = (0..closes.len())
            .map(|index| HistoryPoint {
                t: index as i64,
                o: closes[index],
                h: highs[index],
                l: lows[index],
                c: closes[index],
                v: volumes[index],
            })
            .collect();
        let mut settings = default_indicator_settings();
        settings.ema_short = 3.0;
        settings.ema_long = 5.0;
        settings.cmf = 3.0;
        settings.cmf_ema = 2.0;
        let result = calculate_indicators(&history, &settings);
        assert!((result["emaShort"].as_f64().unwrap() - 18.1875).abs() < 1e-10);
        assert!((result["emaLong"].as_f64().unwrap() - 16.785185185185185).abs() < 1e-10);
        assert!((result["cmfEma"].as_f64().unwrap() - 0.1497285613334996).abs() < 1e-10);
    }

    #[test]
    fn history_bars_follow_the_tool_schema_bounds() {
        assert_eq!(bounded_bars(Some(&json!(0))), 1);
        assert_eq!(bounded_bars(Some(&json!(1))), 1);
        assert_eq!(bounded_bars(Some(&json!(500))), 500);
        assert_eq!(bounded_bars(Some(&json!(501))), 500);
        assert_eq!(bounded_bars(None), 200);
    }

    #[test]
    fn category_names_trim_and_reject_whitespace_only_values() {
        assert_eq!(
            trimmed_category_name("  Semiconductor  ").unwrap(),
            "Semiconductor"
        );
        assert_eq!(
            trimmed_category_name(" \t\n "),
            Err("name is required".to_string())
        );
    }

    fn test_stock(id: &str, name: &str) -> StockRecord {
        StockRecord {
            id: id.to_string(),
            name: name.to_string(),
            group: "TW".to_string(),
            stock_type: "stock".to_string(),
        }
    }

    fn test_snapshot() -> AccountSnapshot {
        AccountSnapshot {
            stocks: vec![],
            categories: vec![
                CategoryRecord {
                    id: "active".to_string(),
                    name: "Active".to_string(),
                    stock_ids: vec![],
                },
                CategoryRecord {
                    id: "target".to_string(),
                    name: "Target".to_string(),
                    stock_ids: vec![],
                },
            ],
            active_category_id: "active".to_string(),
            pinned_category_ids: vec![],
            recent_category_ids: vec![],
            indicator_settings: default_indicator_settings(),
        }
    }

    #[test]
    fn add_stock_schemas_expose_an_optional_category_and_bounded_batch() {
        let tools = tool_definitions();
        assert_eq!(tools.len(), 19);
        let add_stock = tools
            .iter()
            .find(|tool| tool["name"] == "add_stock")
            .expect("add_stock schema");
        let add_stocks = tools
            .iter()
            .find(|tool| tool["name"] == "add_stocks")
            .expect("add_stocks schema");

        assert_eq!(add_stock["inputSchema"]["additionalProperties"], false);
        assert_eq!(
            add_stock["inputSchema"]["properties"]["categoryId"]["type"],
            "string"
        );
        assert_eq!(
            add_stock["inputSchema"]["properties"]["stock"]["additionalProperties"],
            false
        );
        assert_eq!(add_stocks["inputSchema"]["additionalProperties"], false);
        assert_eq!(
            add_stocks["inputSchema"]["properties"]["stocks"]["minItems"],
            1
        );
        assert_eq!(
            add_stocks["inputSchema"]["properties"]["stocks"]["maxItems"],
            300
        );
        assert_eq!(
            add_stocks["inputSchema"]["properties"]["stocks"]["items"]["additionalProperties"],
            false
        );
    }

    #[test]
    fn market_overview_tool_is_read_only_and_assembles_bounded_persisted_series() {
        let tools = tool_definitions();
        let market_overview = tools
            .iter()
            .find(|tool| tool["name"] == "get_market_overview")
            .expect("market overview schema");
        assert_eq!(market_overview["inputSchema"]["properties"], json!({}));
        assert_eq!(
            market_overview["inputSchema"]["additionalProperties"],
            false
        );

        let rows: Vec<PersistedMarketSentimentRow> = serde_json::from_value(json!([
            {"source":"cnn_fear_and_greed","data_date":"2026-11-20","score":24.5,"rating":"fear","indicators":{},"raw_data":{}},
            {"source":"finlab_tw_margin_maintenance","data_date":"2026-11-20","score":171.2,"rating":null,"indicators":{},"raw_data":{}},
            {"source":"twd_usd_exchange_rate","data_date":"2026-11-19","score":32.942,"rating":"USD/TWD","indicators":{"trend_window_days":14,"trend":"twd_depreciating","stock_market_impact":"bearish"},"raw_data":{"fourteen_day_change_percent":0.5372}},
            {"source":"twd_usd_exchange_rate","data_date":"2026-11-20","score":32.936,"rating":"台股偏利空","indicators":{"trend_window_days":14,"trend":"twd_depreciating","trend_label":"台幣貶值","stock_market_impact":"bearish","stock_market_impact_label":"台股偏利空"},"raw_data":{"fourteen_day_change":0.176,"fourteen_day_change_percent":0.5372}}
        ])).expect("market rows");
        let overview = market_overview_from_rows(&rows);

        assert_eq!(overview["state"], "available");
        assert_eq!(overview["cnn_fear_and_greed"]["latest"]["score"], 24.5);
        assert_eq!(
            overview["tw_margin_maintenance"]["latest"]["percent"],
            171.2
        );
        assert_eq!(overview["usd_twd_exchange_rate"]["observation_count"], 2);
        assert_eq!(overview["usd_twd_exchange_rate"]["latest"]["rate"], 32.936);
        assert_eq!(
            overview["usd_twd_exchange_rate"]["latest"]["window_days"],
            14
        );
        assert_eq!(
            overview["usd_twd_exchange_rate"]["latest"]["change_percent"],
            0.5372
        );
        assert_eq!(
            overview["usd_twd_exchange_rate"]["latest"]["stock_market_impact"],
            "bearish"
        );
    }

    #[test]
    fn batch_arguments_require_a_non_empty_bounded_stock_array() {
        assert!(matches!(
            parse_stocks_argument(&json!({})),
            Err((-32602, message)) if message == "stocks must be a non-empty array with at most 300 items"
        ));
        assert!(matches!(
            parse_stocks_argument(&json!({"stocks":[]})),
            Err((-32602, message)) if message == "stocks must be a non-empty array with at most 300 items"
        ));
        assert!(matches!(
            parse_stocks_argument(&json!({"stocks":[{"id":"2330"}]})),
            Err((-32602, message)) if message == "invalid stock at index 0"
        ));
        assert!(matches!(
            optional_category_id(&json!({"categoryId":false})),
            Err((-32602, message)) if message == "categoryId must be a non-empty string"
        ));
    }

    #[test]
    fn additions_target_explicit_or_fallback_categories_without_changing_active() {
        let mut explicit = test_snapshot();
        add_stocks_to_category(
            &mut explicit,
            vec![test_stock("2330", "TSMC")],
            Some("target"),
        )
        .expect("explicit category");
        assert_eq!(explicit.active_category_id, "active");
        assert!(explicit.categories[0].stock_ids.is_empty());
        assert_eq!(explicit.categories[1].stock_ids, ["2330"]);

        let mut fallback = test_snapshot();
        fallback.active_category_id = "missing".to_string();
        add_stocks_to_category(&mut fallback, vec![test_stock("2454", "MediaTek")], None)
            .expect("first category fallback");
        assert_eq!(fallback.categories[0].stock_ids, ["2454"]);

        let before = fallback.clone();
        assert_eq!(
            add_stocks_to_category(
                &mut fallback,
                vec![test_stock("2317", "Hon Hai")],
                Some("missing"),
            ),
            Err("CATEGORY_NOT_FOUND".to_string())
        );
        assert_eq!(fallback, before);

        let mut no_categories = empty_account_snapshot();
        assert_eq!(
            add_stocks_to_category(&mut no_categories, vec![test_stock("2330", "TSMC")], None,),
            Err("CATEGORY_REQUIRED".to_string())
        );
    }

    #[test]
    fn batch_additions_dedupe_in_request_order_and_preserve_existing_metadata() {
        let mut snapshot = test_snapshot();
        snapshot.stocks = vec![
            test_stock("existing-target", "Original target metadata"),
            test_stock("existing-master", "Original master metadata"),
            test_stock("base", "Base"),
        ];
        snapshot.categories[1].stock_ids = vec!["base".to_string(), "existing-target".to_string()];

        add_stocks_to_category(
            &mut snapshot,
            vec![
                test_stock("existing-target", "Attempted target overwrite"),
                test_stock("new-a", "First new"),
                test_stock("existing-master", "Attempted master overwrite"),
                test_stock("new-b", "Second new"),
                test_stock("new-a", "Ignored duplicate"),
            ],
            Some("target"),
        )
        .expect("batch apply");

        assert_eq!(
            snapshot
                .stocks
                .iter()
                .map(|stock| stock.id.as_str())
                .collect::<Vec<_>>(),
            [
                "new-a",
                "new-b",
                "existing-target",
                "existing-master",
                "base"
            ]
        );
        assert_eq!(snapshot.stocks[2].name, "Original target metadata");
        assert_eq!(snapshot.stocks[3].name, "Original master metadata");
        assert_eq!(
            snapshot.categories[1].stock_ids,
            [
                "new-a",
                "existing-master",
                "new-b",
                "base",
                "existing-target"
            ]
        );
    }

    #[test]
    fn adding_an_existing_target_member_is_a_strict_no_op() {
        let mut snapshot = test_snapshot();
        snapshot.stocks = vec![
            test_stock("2330", "TSMC"),
            test_stock("target-stock", "Target stock"),
        ];
        snapshot.categories[0].stock_ids = vec!["2330".to_string()];
        snapshot.categories[1].stock_ids = vec!["target-stock".to_string()];
        let before = snapshot.clone();

        add_stocks_to_category(
            &mut snapshot,
            vec![test_stock("2330", "Attempted overwrite")],
            Some("active"),
        )
        .expect("existing member is valid");

        assert_eq!(snapshot, before);
    }

    #[test]
    fn local_indicator_overlay_wins_over_cloud_defaults() {
        let mut cloud = empty_account_snapshot();
        cloud.indicator_settings.ma5 = 5.0;
        let mut local = empty_account_snapshot();
        local.indicator_settings.ma5 = 17.0;

        overlay_local_indicator_settings(&mut cloud, Some(&local.indicator_settings))
            .expect("valid local preferences");

        assert_eq!(cloud.indicator_settings.ma5, 17.0);
    }

    #[test]
    fn local_indicator_update_changes_cache_value_without_a_cloud_write_payload() {
        let mut snapshot = empty_account_snapshot();
        let patch = serde_json::from_value::<serde_json::Map<String, Value>>(
            json!({"ma5": 21.0, "rsi": 22.0}),
        )
        .expect("indicator patch");

        snapshot.indicator_settings = apply_indicator_patch(&snapshot.indicator_settings, patch)
            .expect("valid indicator patch");

        assert_eq!(snapshot.indicator_settings.ma5, 21.0);
        assert_eq!(snapshot.indicator_settings.rsi, 22.0);
        assert!(snapshot.categories.is_empty());
    }

    #[test]
    fn qualified_market_symbols_preserve_provider_mapping() {
        assert_eq!(
            normalize_market_symbol("US:AAPL").unwrap(),
            ("AAPL".to_string(), "US")
        );
        assert_eq!(
            normalize_market_symbol("TW:2330").unwrap(),
            ("2330".to_string(), "TW")
        );
        assert!(matches!(
            normalize_market_symbol("US:2330"),
            Err((-32602, message)) if message == "MARKET_SYMBOL_MISMATCH"
        ));
        assert!(matches!(
            normalize_market_symbol("TW:AAPL"),
            Err((-32602, message)) if message == "MARKET_SYMBOL_MISMATCH"
        ));
        assert!(matches!(
            normalize_market_symbol("HK:2330"),
            Err((-32602, message)) if message == "INVALID_MARKET_PREFIX"
        ));
    }

    #[test]
    fn quote_payload_marks_missing_market_values_as_partial() {
        let tick = MarketTick {
            id: "2330".to_string(),
            name: Some("TSMC".to_string()),
            price: 100.0,
            change_percent: 0.0,
            refreshed_ts: 0,
            closes: vec![],
            avg_prices: vec![],
            previous_close: 0.0,
            timestamps: vec![],
            volume: None,
        };
        let value = quote_value("2330", "2330.TW", "TW", tick, Some(1), "live");

        assert_eq!(value["state"], "partial");
        assert!(value["data"]["previous_close"].is_null());
        assert!(value["data"]["change_percent"].is_null());
        assert!(value["data"]["refreshed_ts"].is_null());
        assert!(value["missing_fields"]
            .as_array()
            .expect("missing fields")
            .contains(&json!("change_percent")));
    }

    #[test]
    fn missing_payload_is_a_valid_empty_account_snapshot() {
        let state = crate::account::AccountStateResult {
            user_id: "user-a".to_string(),
            epoch: 1,
            schema_version: 1,
            data: None,
            updated_at: None,
        };
        let snapshot = account_snapshot_or_empty(&state).expect("empty account");
        assert!(snapshot.stocks.is_empty());
        assert!(snapshot.categories.is_empty());
        assert_eq!(snapshot.indicator_settings, default_indicator_settings());
        assert!(requested_symbols(&json!({}), &state)
            .expect("empty requested symbols")
            .is_empty());
    }

    #[test]
    fn successful_mutation_event_contains_the_exact_snapshot_and_cloud_timestamp() {
        let data = test_snapshot();
        let result = crate::account::AccountWriteResult {
            user_id: "user-a".to_string(),
            epoch: 7,
            updated_at: Some("2026-10-11T08:00:00.000Z".to_string()),
        };

        let event = account_state_updated_payload(
            &result,
            &data,
            "add_stocks",
            &json!({"kind":"addStocks","categoryId":"group-a","stockIds":["2330"]}),
        );

        assert_eq!(event["userId"], "user-a");
        assert_eq!(event["epoch"], 7);
        assert_eq!(event["updatedAt"], "2026-10-11T08:00:00.000Z");
        assert_eq!(event["operation"], "add_stocks");
        assert_eq!(event["mutation"]["kind"], "addStocks");
        assert_eq!(
            event["data"],
            serde_json::to_value(&data).expect("serializable snapshot")
        );
    }

    #[test]
    fn canonical_app_indicator_fixture_matches_all_agent_indicators() {
        let history: Vec<HistoryPoint> = (0..80)
            .map(|index| {
                let close = 100.0 + (index as f64 / 3.0).sin() * 7.0 + index as f64 * 0.35;
                HistoryPoint {
                    t: index as i64 + 1,
                    o: close - 0.8,
                    h: close + 2.2 + (index % 4) as f64 * 0.15,
                    l: close - 2.4 - (index % 3) as f64 * 0.2,
                    c: close,
                    v: 1000.0 + index as f64 * 37.0 + (index % 5) as f64 * 11.0,
                }
            })
            .collect();
        let result = calculate_indicators(&history, &default_indicator_settings());
        let expected = [
            ("latest", 134.17577433390815),
            ("ma5", 130.13),
            ("ma10", 124.84),
            ("ma20", 121.94),
            ("ma60", 117.6),
            ("ema30", 122.57131235281649),
            ("emaShort", 130.31451801325775),
            ("emaLong", 127.25986128299564),
            ("vma20", 3593.5),
            ("bollMa", 121.94),
            ("bollUb", 134.62),
            ("bollLb", 109.25999999999999),
            ("bandWidth", 0.20797113334426778),
            ("k", 81.18),
            ("d", 70.08),
            ("j", 103.39),
            ("rsi", 75.48392844504248),
            ("mfi", 66.9781352011632),
            ("obv", 35722.0),
            ("obvEma", 22933.91384749985),
            ("obvMa20", 18597.0),
            ("cmf", 0.03252388395343906),
            ("cmfEma", 0.03420665256365215),
            ("osc", 1.08),
            ("dif", 3.22),
            ("atr", 5.0573070881789315),
            ("supertrend", 121.55750661346083),
            ("donchianUb", 136.82577433390813),
            ("donchianLb", 115.0821260870131),
            ("donchianMa", 125.95395021046062),
            ("cci", 160.75349050921702),
        ];
        for (key, expected) in expected {
            let actual = result[key].as_f64().unwrap_or(f64::NAN);
            assert!(
                (actual - expected).abs() < 1e-9,
                "{key}: {actual} != {expected}"
            );
        }
        for key in ["ema200", "ma120", "ma240"] {
            assert!(result[key].is_null(), "{key} should remain in warm-up");
        }

        let warmups: &[(usize, &[(&str, Option<f64>)])] = &[
            (
                0,
                &[
                    ("ma5", None),
                    ("ema30", None),
                    ("k", None),
                    ("rsi", None),
                    ("mfi", None),
                    ("obv", Some(1000.0)),
                    ("cmf", Some(0.0)),
                    ("cmfEma", Some(0.0)),
                    ("osc", None),
                ],
            ),
            (
                4,
                &[
                    ("ma5", Some(104.56)),
                    ("ema30", None),
                    ("k", None),
                    ("rsi", None),
                    ("mfi", None),
                    ("obv", Some(5480.0)),
                    ("cmf", Some(0.0)),
                    ("cmfEma", Some(0.0)),
                    ("osc", None),
                ],
            ),
            (
                9,
                &[
                    ("ma5", Some(106.97)),
                    ("ema30", None),
                    ("k", Some(48.47)),
                    ("rsi", None),
                    ("mfi", None),
                    ("obv", Some(1445.0)),
                    ("cmf", Some(0.0)),
                    ("cmfEma", Some(0.0)),
                    ("osc", None),
                ],
            ),
            (
                19,
                &[
                    ("ma5", Some(102.34)),
                    ("ema30", None),
                    ("k", Some(61.61)),
                    ("rsi", Some(65.59363708200894)),
                    ("mfi", Some(39.713468607091556)),
                    ("obv", Some(2370.0)),
                    ("cmf", Some(0.0)),
                    ("cmfEma", Some(0.0)),
                    ("osc", None),
                ],
            ),
            (
                29,
                &[
                    ("ma5", Some(112.02)),
                    ("ema30", Some(106.41387715943544)),
                    ("k", Some(48.6)),
                    ("rsi", Some(54.1364256144487)),
                    ("mfi", Some(60.48983111425408)),
                    ("obv", Some(1445.0)),
                    ("cmf", Some(0.03653491483740586)),
                    ("cmfEma", Some(0.03555234469680186)),
                    ("osc", None),
                ],
            ),
            (
                33,
                &[
                    ("ma5", Some(105.92)),
                    ("ema30", Some(106.13613057568881)),
                    ("k", Some(23.88)),
                    ("rsi", Some(44.72659349104723)),
                    ("mfi", Some(41.268467353434744)),
                    ("obv", Some(-7283.0)),
                    ("cmf", Some(0.03571039124512102)),
                    ("cmfEma", Some(0.03542058675704345)),
                    ("osc", Some(-3.78)),
                ],
            ),
            (
                59,
                &[
                    ("ma5", Some(120.89)),
                    ("ema30", Some(115.07617726271101)),
                    ("k", Some(76.6)),
                    ("rsi", Some(73.446329519325)),
                    ("mfi", Some(53.280356766931995)),
                    ("obv", Some(19594.0)),
                    ("cmf", Some(0.032896728505845296)),
                    ("cmfEma", Some(0.03427957840397013)),
                    ("osc", Some(0.78)),
                ],
            ),
        ];
        for (end, fields) in warmups {
            let prefix = calculate_indicators(&history[..=*end], &default_indicator_settings());
            for &(key, expected) in fields.iter() {
                match expected {
                    Some(value) => {
                        let actual = prefix[key].as_f64().unwrap_or(f64::NAN);
                        assert!(
                            (actual - value).abs() < 1e-9,
                            "prefix {end} {key}: {actual} != {value}"
                        );
                    }
                    None => assert!(prefix[key].is_null(), "prefix {end} {key} should be null"),
                }
            }
        }
    }
}
