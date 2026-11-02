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

/// Parses a pasted address into its web origin — `scheme://host[:port]`
/// in the allowlist's normalized form. Accepts full URLs (path,
/// query, fragment discarded) and bare origins; http/https only,
/// no userinfo, no unbracketed IPv6 — anything else is None and
/// the caller explains the expected shape. This is paste parsing,
/// not URL conformance: the input came from a human's browser bar.
pub fn origin_from_url(input: &str) -> Option<String> {
    let input = input.trim();
    let (raw_scheme, rest) = input.split_once("://")?;

    let scheme = if raw_scheme.eq_ignore_ascii_case("http") {
        "http"
    } else if raw_scheme.eq_ignore_ascii_case("https") {
        "https"
    } else {
        return None;
    };

    let authority = rest.split(['/', '?', '#']).next()?;

    // host[:port]; an IPv6 literal must be bracketed, and unbracketed
    // colons ("http://::1") are not something a paste should save.
    let (host, port) = if let Some(after_bracket) = authority.strip_prefix('[') {
        let (inner, tail) = after_bracket.split_once(']')?;

        if inner.is_empty() {
            return None;
        }

        let port = match tail.strip_prefix(':') {
            None if tail.is_empty() => None,
            Some(digits) if !digits.is_empty() && digits.bytes().all(|b| b.is_ascii_digit()) => {
                Some(digits)
            }
            _ => return None,
        };

        (&authority[..inner.len() + 2], port)
    } else {
        match authority.split(':').collect::<Vec<_>>().as_slice() {
            [host] => (*host, None),
            [host, port] if !port.is_empty() && port.bytes().all(|b| b.is_ascii_digit()) => {
                (*host, Some(*port))
            }
            _ => return None,
        }
    };

    let is_host_char = |b: u8| b.is_ascii_alphanumeric() || b".-[]:".contains(&b);
    if host.is_empty() || host.contains(['@', ' ', '\\']) || !host.bytes().all(is_host_char) {
        return None;
    }

    let host = host.to_ascii_lowercase();

    match port {
        Some(port) => Some(format!("{scheme}://{host}:{port}")),
        None => Some(format!("{scheme}://{host}")),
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

    #[test]
    fn origin_from_url_parses_what_humans_paste() {
        // The tray's Add-site input: browser URLs, with or without
        // the path, either case, either scheme.
        assert_eq!(
            origin_from_url("https://aquatic-harmony.duckdns.org/r/ABC123"),
            Some("https://aquatic-harmony.duckdns.org".to_owned())
        );
        assert_eq!(
            origin_from_url("HTTPS://Example.COM:8443/x?q=1#f"),
            Some("https://example.com:8443".to_owned())
        );
        assert_eq!(
            origin_from_url("  http://localhost:5173/ "),
            Some("http://localhost:5173".to_owned())
        );
        assert_eq!(
            origin_from_url("https://[::1]:58823/r/x"),
            Some("https://[::1]:58823".to_owned())
        );
    }

    #[test]
    fn origin_from_url_rejects_the_unparseable() {
        // No scheme, wrong scheme, userinfo, bare IPv6 colons,
        // empty — all None; the tray answers with the expected shape.
        for bad in [
            "aquatic-harmony.duckdns.org",
            "ftp://example.com",
            "https://user@example.com",
            "http://::1",
            "https://",
            "",
        ] {
            assert_eq!(origin_from_url(bad), None, "must reject {bad:?}");
        }
    }
}
