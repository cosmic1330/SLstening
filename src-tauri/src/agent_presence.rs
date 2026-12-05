use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const LEASE: Duration = Duration::from_secs(35);
const MAX_CLIENTS: usize = 64;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AgentTask {
    Connection,
    Watchlist,
    Quotes,
    History,
    Indicators,
    Chip,
    Analysis,
    Market,
    Guayao,
    EditWatchlist,
    EditCategories,
    EditIndicators,
}

impl AgentTask {
    pub fn for_tool(name: &str) -> Option<Self> {
        Some(match name {
            "get_context" => Self::Connection,
            "list_watchlists" => Self::Watchlist,
            "get_quotes" => Self::Quotes,
            "get_history" => Self::History,
            "get_technical_indicators" => Self::Indicators,
            "get_chip_analysis" => Self::Chip,
            "get_analysis_snapshot" => Self::Analysis,
            "get_market_overview" => Self::Market,
            "get_tx_guayao" => Self::Guayao,
            "add_stock" | "add_stocks" | "remove_stock" | "set_category_members" => {
                Self::EditWatchlist
            }
            "create_category" | "rename_category" | "delete_category" | "reorder_category" => {
                Self::EditCategories
            }
            "update_indicator_settings" | "reset_indicator_settings" => Self::EditIndicators,
            _ => return None,
        })
    }
}

#[derive(Clone, Copy, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FinishedTask {
    task: AgentTask,
    finished_at: u64,
    succeeded: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentClientActivity {
    id: String,
    name: Option<String>,
    active_task: Option<AgentTask>,
    running_count: usize,
    last_task: Option<FinishedTask>,
}

struct Client {
    name: Option<String>,
    connected_at: Instant,
    last_seen: Instant,
    running: Vec<(u64, AgentTask)>,
    last_task: Option<FinishedTask>,
}

#[derive(Default)]
struct Clients {
    entries: HashMap<String, Client>,
    disconnected: HashSet<String>,
    next_task: u64,
}

#[derive(Default)]
pub struct AgentPresence(Mutex<Clients>);

impl AgentPresence {
    pub fn touch(&self, id: &str, name: Option<&str>, now: Instant) {
        let mut clients = self.0.lock().expect("agent presence");
        if clients.disconnected.contains(id) {
            return;
        }
        clients
            .entries
            .retain(|_, client| now.saturating_duration_since(client.last_seen) < LEASE);
        if let Some(client) = clients.entries.get_mut(id) {
            client.last_seen = now;
            return;
        }
        if clients.entries.len() >= MAX_CLIENTS {
            return;
        }
        let name = name
            .map(|value| {
                value
                    .chars()
                    .filter(|ch| !ch.is_control())
                    .take(64)
                    .collect::<String>()
                    .trim()
                    .to_owned()
            })
            .filter(|value| !value.is_empty());
        clients.entries.insert(
            id.to_owned(),
            Client {
                name,
                connected_at: now,
                last_seen: now,
                running: Vec::new(),
                last_task: None,
            },
        );
    }

    pub fn remove(&self, id: &str) {
        self.0.lock().expect("agent presence").entries.remove(id);
    }

    pub fn disconnect(&self, id: String) {
        let mut clients = self.0.lock().expect("agent presence");
        if clients.entries.remove(&id).is_some() {
            // Keep the old bridge out if it sends another heartbeat or tool request.
            clients.disconnected.insert(id);
        }
    }

    pub fn is_disconnected(&self, id: &str) -> bool {
        self.0
            .lock()
            .expect("agent presence")
            .disconnected
            .contains(id)
    }

    pub fn begin<'a>(&'a self, id: &'a str, task: AgentTask) -> Option<TaskGuard<'a>> {
        let mut clients = self.0.lock().expect("agent presence");
        if !clients.entries.contains_key(id) {
            return None;
        }
        clients.next_task += 1;
        let sequence = clients.next_task;
        let client = clients.entries.get_mut(id)?;
        client.last_seen = Instant::now();
        client.running.push((sequence, task));
        Some(TaskGuard {
            presence: self,
            id,
            sequence,
            succeeded: false,
        })
    }

    pub fn snapshot(&self, now: Instant) -> Vec<AgentClientActivity> {
        let mut clients = self.0.lock().expect("agent presence");
        clients
            .entries
            .retain(|_, client| now.saturating_duration_since(client.last_seen) < LEASE);
        let mut ordered = clients.entries.iter().collect::<Vec<_>>();
        ordered.sort_unstable_by_key(|(id, client)| (client.connected_at, *id));
        ordered
            .into_iter()
            .map(|(id, client)| AgentClientActivity {
                id: id.clone(),
                name: client.name.clone(),
                active_task: client.running.last().map(|(_, task)| *task),
                running_count: client.running.len(),
                last_task: client.last_task,
            })
            .collect()
    }
}

pub struct TaskGuard<'a> {
    presence: &'a AgentPresence,
    id: &'a str,
    sequence: u64,
    pub succeeded: bool,
}

impl Drop for TaskGuard<'_> {
    fn drop(&mut self) {
        let mut clients = self.presence.0.lock().expect("agent presence");
        let Some(client) = clients.entries.get_mut(self.id) else {
            return;
        };
        let Some(index) = client
            .running
            .iter()
            .position(|(sequence, _)| *sequence == self.sequence)
        else {
            return;
        };
        let (_, task) = client.running.remove(index);
        client.last_task = Some(FinishedTask {
            task,
            finished_at: SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis() as u64,
            succeeded: self.succeeded,
        });
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tracks_independent_clients_and_all_concurrent_calls() {
        let presence = AgentPresence::default();
        let now = Instant::now();
        presence.touch("one", Some(" Codex\n "), now);
        presence.touch("two", Some("Claude"), now);
        let mut quotes = presence.begin("one", AgentTask::Quotes).unwrap();
        let history = presence.begin("one", AgentTask::History).unwrap();
        let agents = presence.snapshot(now);
        assert_eq!(agents.len(), 2);
        assert_eq!(agents[0].name.as_deref(), Some("Codex"));
        assert_eq!(agents[0].active_task, Some(AgentTask::History));
        assert_eq!(agents[0].running_count, 2);
        assert_eq!(agents[1].running_count, 0);

        drop(history);
        let agents = presence.snapshot(now);
        let agent = &agents[0];
        assert_eq!(agent.active_task, Some(AgentTask::Quotes));
        assert!(!agent.last_task.unwrap().succeeded);
        quotes.succeeded = true;
        drop(quotes);
        let agents = presence.snapshot(now);
        assert_eq!(agents[0].running_count, 0);
        assert!(agents[0].last_task.unwrap().succeeded);
    }

    #[test]
    fn disconnect_and_lease_expiry_remove_only_the_affected_client() {
        let presence = AgentPresence::default();
        let now = Instant::now();
        presence.touch("one", None, now);
        presence.touch("two", None, now);
        presence.touch("one", None, now + Duration::from_secs(10));
        assert_eq!(presence.snapshot(now + LEASE).len(), 1);
        presence.remove("one");
        assert!(presence.snapshot(now + LEASE).is_empty());
    }

    #[test]
    fn manual_disconnect_rejects_the_old_bridge_and_accepts_a_new_connection() {
        let presence = AgentPresence::default();
        let now = Instant::now();
        presence.touch("one", Some("Codex"), now);
        presence.touch("two", Some("Codex"), now);
        let tool_call = presence.begin("one", AgentTask::Quotes).unwrap();

        presence.disconnect("one".to_owned());
        presence.remove("one");
        presence.touch("one", Some("Codex"), now);
        drop(tool_call);

        assert!(presence.is_disconnected("one"));
        assert!(!presence.is_disconnected("two"));
        assert!(presence.begin("one", AgentTask::Quotes).is_none());
        assert_eq!(presence.snapshot(now)[0].id, "two");
        assert_eq!(presence.snapshot(now).len(), 1);

        presence.touch("new", Some("Codex"), now);
        assert!(!presence.is_disconnected("new"));
        assert_eq!(presence.snapshot(now).len(), 2);
    }
}
