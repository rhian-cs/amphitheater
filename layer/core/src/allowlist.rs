//! The origin allowlist: which sites the daemon will talk to. This
//! is the security model's one user-facing knob (plan §6) — the
//! browser's LNA prompt authorizes the *page* to reach loopback; this
//! list is where the *daemon* decides who it trusts. Allow = always
//! allow, persisted, revocable (revocation kills live captures — the
//! server wires that).

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use tokio::sync::Mutex;

/// Normalizes an Origin header value into its stored form: lowercase,
/// no trailing slash. Web origins are `scheme://host[:port]` — the
/// port is part of the identity and stays.
pub fn normalize_origin(origin: &str) -> String {
    origin.trim().trim_end_matches('/').to_lowercase()
}

/// In-memory list + optional JSON-file persistence. File format is
/// one flat array of origins — human-readable, human-editable.
pub struct Allowlist {
    path: Option<PathBuf>,
    origins: Mutex<BTreeSet<String>>,
}

impl Allowlist {
    /// Loads from `path` (a missing file is an empty list — first
    /// run); without a path, purely in-memory (tests).
    pub fn load(path: Option<&Path>) -> Allowlist {
        let origins = path
            .and_then(|path| std::fs::read_to_string(path).ok())
            .and_then(|text| serde_json::from_str::<Vec<String>>(&text).ok())
            .map(|list| list.into_iter().map(|o| normalize_origin(&o)).collect())
            .unwrap_or_default();

        Allowlist {
            path: path.map(Path::to_owned),
            origins: Mutex::new(origins),
        }
    }

    pub async fn is_allowed(&self, origin: &str) -> bool {
        self.origins
            .lock()
            .await
            .contains(&normalize_origin(origin))
    }

    /// Adds an origin (persisting). Returns false when it was already
    /// allowed.
    pub async fn allow(&self, origin: &str) -> bool {
        let mut origins = self.origins.lock().await;
        if !origins.insert(normalize_origin(origin)) {
            return false;
        }

        self.persist(&origins).await;
        true
    }

    /// Removes an origin (persisting). Returns false when it wasn't
    /// there. The *caller* kills live captures for the origin — the
    /// list only remembers.
    pub async fn remove(&self, origin: &str) -> bool {
        let mut origins = self.origins.lock().await;
        if !origins.remove(&normalize_origin(origin)) {
            return false;
        }

        self.persist(&origins).await;
        true
    }

    pub async fn origins(&self) -> Vec<String> {
        self.origins.lock().await.iter().cloned().collect()
    }

    /// write-tmp + rename — a half-written list must never be
    /// observable. Persistence failures log loudly but don't undo the
    /// in-memory decision (the session is live either way).
    async fn persist(&self, origins: &BTreeSet<String>) {
        let Some(path) = &self.path else {
            return;
        };

        let list: Vec<&String> = origins.iter().collect();
        let Ok(json) = serde_json::to_string_pretty(&list) else {
            tracing::error!("allowlist: serialize failed");
            return;
        };

        let tmp = path.with_extension("json.tmp");
        let result = tokio::task::spawn_blocking({
            let tmp = tmp.clone();
            let path = path.clone();
            move || {
                if let Some(parent) = path.parent() {
                    std::fs::create_dir_all(parent)?;
                }
                std::fs::write(&tmp, json)?;
                std::fs::rename(&tmp, &path)
            }
        })
        .await;

        match result {
            Ok(Ok(())) => {}
            Ok(Err(err)) => {
                tracing::error!("allowlist: persist failed: {err}");
            }
            Err(err) => tracing::error!("allowlist: persist task failed: {err}"),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn origin(value: &str) -> String {
        normalize_origin(value)
    }

    #[test]
    fn normalizes_case_and_slash_but_keeps_port() {
        assert_eq!(origin("https://Example.com"), "https://example.com");
        assert_eq!(origin("https://example.com/"), "https://example.com");
        assert_eq!(origin("http://localhost:5173"), "http://localhost:5173");
    }

    #[tokio::test]
    async fn allows_removes_and_reloads_from_disk() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("sub").join("allowlist.json");

        let fresh = Allowlist::load(Some(&path));
        assert!(!fresh.is_allowed("https://example.com").await);

        assert!(fresh.allow("https://Example.com/").await);
        assert!(fresh.is_allowed("https://example.com").await);

        // Reload from the same path: the grant survived.
        let reloaded = Allowlist::load(Some(&path));
        assert!(reloaded.is_allowed("https://example.com").await);
        assert!(!reloaded.is_allowed("https://other.test").await);

        assert!(reloaded.remove("https://example.com/").await);
        assert!(!reloaded.is_allowed("https://example.com").await);

        let after = Allowlist::load(Some(&path));
        assert!(after.origins().await.is_empty());
    }

    #[tokio::test]
    async fn duplicate_allow_reports_false() {
        let list = Allowlist::load(None);
        assert!(list.allow("https://a.test").await);
        assert!(!list.allow("https://a.test").await);
    }
}
