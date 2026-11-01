//! Pairing: how an unknown origin gets its yes/no. The allowlist
//! knows the past; the policy decides the future. AL3 ships the
//! headless policy — deny new origins with a log line telling the
//! operator how to pre-allow one — and AL4's tray dialog replaces it
//! (the handshake hold, the Deny/Allow dialog, are that policy's
//! business, not the server's).

use std::future::Future;
use std::pin::Pin;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Decision {
    Allow,
    Deny,
}

pub type DecisionFuture = Pin<Box<dyn Future<Output = Decision> + Send>>;

pub trait PairingPolicy: Send + Sync {
    fn decide(&self, origin: &str) -> DecisionFuture;
}

/// The AL3 headless answer: no dialog exists, so a new origin is
/// denied — immediately, with the remedy in the log.
pub struct DenyNewOrigins;

impl PairingPolicy for DenyNewOrigins {
    fn decide(&self, origin: &str) -> DecisionFuture {
        tracing::warn!(
            "pairing: refusing unknown origin {origin} \
             (headless policy — restart with --allow-origin {origin} to pair)"
        );

        Box::pin(std::future::ready(Decision::Deny))
    }
}
