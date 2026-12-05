use serde_json::Value;
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{mpsc, Mutex};
use std::time::Instant;
use tauri::{AppHandle, Emitter, EventTarget, Manager, State, WebviewWindow};

#[derive(Default)]
pub struct AgentGuayaoRequests {
    next_id: AtomicU64,
    pending: Mutex<HashMap<u64, mpsc::Sender<Option<Value>>>>,
}

impl AgentGuayaoRequests {
    fn request(
        &self,
        deadline: Instant,
        emit: impl FnOnce(u64) -> Result<(), String>,
    ) -> Result<Value, String> {
        if Instant::now() >= deadline {
            return Err("DEADLINE_EXCEEDED".to_string());
        }
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (send, receive) = mpsc::channel();
        self.pending
            .lock()
            .map_err(|_| "GUAYAO_UNAVAILABLE")?
            .insert(id, send);

        let result = emit(id).and_then(|()| {
            receive
                .recv_timeout(deadline.saturating_duration_since(Instant::now()))
                .map_err(|_| "DEADLINE_EXCEEDED".to_string())?
                .ok_or_else(|| "GUAYAO_DATA_UNAVAILABLE".to_string())
        });
        self.pending
            .lock()
            .map_err(|_| "GUAYAO_UNAVAILABLE")?
            .remove(&id);
        result
    }

    fn complete(&self, id: u64, result: Option<Value>) -> Result<(), String> {
        let sender = self
            .pending
            .lock()
            .map_err(|_| "GUAYAO_UNAVAILABLE")?
            .remove(&id);
        if let Some(sender) = sender {
            let _ = sender.send(result);
        }
        Ok(())
    }
}

pub fn get_guayao(app: &AppHandle, deadline: Instant) -> Result<Value, String> {
    if app.get_webview_window("main").is_none() {
        return Err("APP_UNAVAILABLE:GUAYAO_WINDOW".to_string());
    }
    app.state::<AgentGuayaoRequests>().request(deadline, |id| {
        app.emit_to(
            EventTarget::webview_window("main"),
            "agent-guayao-request",
            id,
        )
        .map_err(|_| "GUAYAO_UNAVAILABLE".to_string())
    })
}

#[tauri::command]
pub fn agent_complete_guayao(
    window: WebviewWindow,
    requests: State<'_, AgentGuayaoRequests>,
    request_id: u64,
    result: Option<Value>,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("GUAYAO_WINDOW_REQUIRED".to_string());
    }
    requests.complete(request_id, result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::time::Duration;

    #[test]
    fn returns_only_the_matching_reply_and_reports_a_provider_failure() {
        let requests = AgentGuayaoRequests::default();
        let deadline = Instant::now() + Duration::from_secs(1);
        let snapshot = json!({"state":"available","instrument":"TX"});
        let result = requests.request(deadline, |id| {
            requests.complete(id + 1, None)?;
            requests.complete(id, Some(snapshot.clone()))
        });
        assert_eq!(result, Ok(snapshot));
        assert_eq!(
            requests.request(deadline, |id| requests.complete(id, None)),
            Err("GUAYAO_DATA_UNAVAILABLE".to_string())
        );
        assert!(requests.pending.lock().unwrap().is_empty());
    }

    #[test]
    fn removes_pending_replies_when_the_window_errors_or_times_out() {
        let requests = AgentGuayaoRequests::default();
        let deadline = Instant::now() + Duration::from_secs(1);
        let failed = requests.request(deadline, |_| Err("GUAYAO_UNAVAILABLE".to_string()));
        assert_eq!(failed, Err("GUAYAO_UNAVAILABLE".to_string()));

        let timeout = requests.request(Instant::now() + Duration::from_millis(5), |_| Ok(()));
        assert_eq!(timeout, Err("DEADLINE_EXCEEDED".to_string()));
        assert!(requests.pending.lock().unwrap().is_empty());
    }
}
