//! The daemon's observable state — one watch channel fed at every
//! §6-relevant transition. The tray subscribes (AL4); tests assert
//! it. Rule 6's sibling: a state change nobody can see didn't
//! happen either.

use std::sync::Arc;

use tokio::sync::watch;

/// The five tray states of plan §5.4, as the daemon sees them.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ServerState {
    /// Bound, nobody holding the session.
    Idle,
    /// An unknown origin is knocking; the pairing policy is
    /// deciding (the tray's `?` badge — the handshake is held).
    Pending { origin: String },
    /// A client passed the gate and holds the single session.
    Connected { origin: String },
    /// Taps are up — the privacy affordance; always visible.
    Capturing {
        origin: String,
        /// Selected app names (own streams excluded, capped).
        apps: Vec<String>,
    },
    /// The engine reported a fault (transient — the next transition
    /// replaces it).
    Faulted { reason: String },
}

impl ServerState {
    /// The tray tooltip's subject, if any.
    pub fn origin(&self) -> Option<&str> {
        match self {
            Self::Idle | Self::Faulted { .. } => None,
            Self::Pending { origin }
            | Self::Connected { origin }
            | Self::Capturing { origin, .. } => Some(origin),
        }
    }
}

/// Cheap to clone; `set` never blocks (a UI that stopped listening
/// must not stall the session).
///
/// The stored receiver is load-bearing: a watch channel with zero
/// receivers is *closed*, and every send after that is dropped. The
/// keeper holds it open so `set` works even before anyone subscribes.
#[derive(Clone)]
pub struct StatusSink {
    sender: Arc<watch::Sender<ServerState>>,
    /// Never read; dropping it would close the channel.
    #[allow(dead_code)]
    keeper: watch::Receiver<ServerState>,
}

impl StatusSink {
    pub fn channel() -> Self {
        let (sender, keeper) = watch::channel(ServerState::Idle);
        Self {
            sender: Arc::new(sender),
            keeper,
        }
    }

    pub fn set(&self, state: ServerState) {
        let _ = self.sender.send(state);
    }

    /// A fresh receiver seeing the current state first.
    pub fn subscribe(&self) -> watch::Receiver<ServerState> {
        self.sender.subscribe()
    }
}

impl Default for StatusSink {
    fn default() -> Self {
        Self::channel()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn seen(receiver: &mut watch::Receiver<ServerState>) -> ServerState {
        receiver.changed().await.unwrap();
        receiver.borrow().clone()
    }

    #[tokio::test]
    async fn subscribers_see_every_transition() {
        // A watch coalesces rapid sends (it is the current value, not
        // a queue), so each transition is awaited before the next —
        // the session's own pacing.
        let sink = StatusSink::channel();
        let mut a = sink.subscribe();
        let mut b = sink.subscribe();

        sink.set(ServerState::Pending {
            origin: "https://a.example".into(),
        });
        for rx in [&mut a, &mut b] {
            assert_eq!(
                seen(rx).await,
                ServerState::Pending {
                    origin: "https://a.example".into()
                }
            );
        }

        sink.set(ServerState::Connected {
            origin: "https://a.example".into(),
        });
        for rx in [&mut a, &mut b] {
            assert_eq!(
                seen(rx).await,
                ServerState::Connected {
                    origin: "https://a.example".into()
                }
            );
        }
    }

    #[tokio::test]
    async fn set_works_before_anyone_subscribes() {
        // The regression this guards: a watch channel with zero
        // receivers is closed, and sends are silently dropped.
        let sink = StatusSink::channel();
        sink.set(ServerState::Pending {
            origin: "https://a.example".into(),
        });

        assert_eq!(
            sink.subscribe().borrow().clone(),
            ServerState::Pending {
                origin: "https://a.example".into()
            }
        );
    }

    #[tokio::test]
    async fn late_subscribers_start_at_the_current_state() {
        let sink = StatusSink::channel();
        sink.set(ServerState::Faulted {
            reason: "engine gone".into(),
        });

        let mut rx = sink.subscribe();
        assert_eq!(
            *rx.borrow(),
            ServerState::Faulted {
                reason: "engine gone".into()
            }
        );
        sink.set(ServerState::Idle);
        assert_eq!(seen(&mut rx).await, ServerState::Idle);
    }
}
