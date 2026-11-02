//! The daemon's entire native-dialog surface (§5.4): the pairing
//! question, About, and "open the log". Three calls, nothing more —
//! the menu never grows a settings window.
//!
//! Linux shells out to the DE's dialog tool (zenity on GNOME,
//! kdialog on KDE — both standard installs); with neither, pairing
//! denies with a log line (degrade, never block — the headless
//! behavior of AL3). Windows answers in-process: TaskDialog when
//! available, MessageBoxW otherwise.

#[cfg(target_os = "linux")]
use std::io;
use std::path::Path;
use std::process::Command;

use amphitheater_layer_core::{Decision, PairingPolicy, ServerState, StatusSink};

const TITLE: &str = "Amphitheater Audio Layer";
const ASK_HEADING: &str = "This site wants to use the Audio Layer";
/// {origin} — the exact copy from plan §5.4.
const ASK_BODY: &str =
    "{origin}\n\nIt will be able to see which apps are playing audio and capture their sound.";
/// The AL4 pairing policy: mark the tray Pending, then ask the human
/// (plan §10.1 — Deny / Allow, Allow = always allow, revocable in
/// the tray menu; there is no session-scoped grant).
pub struct DialogPolicy {
    status: StatusSink,
}

impl DialogPolicy {
    pub fn new(status: StatusSink) -> Self {
        Self { status }
    }
}

impl PairingPolicy for DialogPolicy {
    fn decide(&self, origin: &str) -> amphitheater_layer_core::pairing::DecisionFuture {
        let status = self.status.clone();
        let origin = origin.to_owned();

        Box::pin(async move {
            status.set(ServerState::Pending {
                origin: origin.clone(),
            });
            tracing::info!("pairing: asking the user about {origin}");

            let asking = origin.clone();
            let decision = tokio::task::spawn_blocking(move || ask(&asking))
                .await
                .unwrap_or(Decision::Deny); // join failure → refuse

            // Allow → the server sets Connected as the session
            // starts; a denial restores idle (a denied knock leaves
            // the daemon exactly as it was).
            if decision == Decision::Deny {
                status.set(ServerState::Idle);
            }

            decision
        })
    }
}

fn ask(origin: &str) -> Decision {
    let body = ASK_BODY.replace("{origin}", origin);

    let decision = ask_native(origin, &body);
    tracing::info!("pairing: the user said {decision:?} to {origin}");
    decision
}

/// How long the handshake may be held for an unanswered dialog
/// (zenity supports it natively; the client's pairing window is the
/// same order).
#[cfg(target_os = "linux")]
const ASK_TIMEOUT_SECS: u64 = 120;

#[cfg(target_os = "linux")]
fn ask_native(_origin: &str, body: &str) -> Decision {
    // The heading rides along in the body text: zenity/kdialog have
    // one text block, not instruction/body split like TaskDialog.
    let body = &format!("{ASK_HEADING}\n\n{body}");
    // exec'd directly (no shell) — the origin rides along as an
    // argv element, never as code.
    let zenity = Command::new("zenity")
        .args([
            "--question",
            "--title",
            TITLE,
            "--text",
            body,
            "--ok-label",
            "Allow",
            "--cancel-label",
            "Deny",
            "--timeout",
            &ASK_TIMEOUT_SECS.to_string(),
        ])
        .status();

    match zenity {
        Ok(status) if status.success() => return Decision::Allow,
        Ok(status) => {
            // 1 = Deny, 5 = zenity timeout — both refuse.
            tracing::debug!("zenity exit: {status}");
            return Decision::Deny;
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => {
            tracing::warn!("pairing: zenity failed to run: {err}");
            return Decision::Deny;
        }
    }

    let kdialog = Command::new("kdialog")
        .args([
            "--title",
            TITLE,
            "--yesno",
            body,
            "--yeslabel",
            "Allow",
            "--nolabel",
            "Deny",
        ])
        .status();

    match kdialog {
        Ok(status) if status.success() => Decision::Allow,
        Ok(_) => Decision::Deny,
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            tracing::warn!(
                "pairing: no dialog tool (zenity/kdialog) — denying; \
                 pre-allow with --allow-origin"
            );
            Decision::Deny
        }
        Err(err) => {
            tracing::warn!("pairing: kdialog failed to run: {err}");
            Decision::Deny
        }
    }
}

#[cfg(target_os = "windows")]
fn ask_native(_origin: &str, body: &str) -> Decision {
    windows_dialog::ask(TITLE, ASK_HEADING, body)
}

/* About + Open logs — menu actions, not pairing --------------------- */

pub fn about(version: &str) {
    let body = "Per-app audio for Amphitheater browser sessions.\n\n\
         Unreleased build — contains unlicensed upstream engine code; \
         do not distribute.";
    let title = format!("{TITLE} {version}");

    #[cfg(target_os = "linux")]
    {
        let _ = Command::new("zenity")
            .args(["--info", "--title", title.as_str(), "--text", body])
            .status()
            .or_else(|_| {
                Command::new("kdialog")
                    .args(["--title", title.as_str(), "--msgbox", body])
                    .status()
            });
    }

    #[cfg(target_os = "windows")]
    {
        windows_dialog::message(&title, body);
    }
}

pub fn open_logs(path: &Path) {
    #[cfg(target_os = "linux")]
    let spawn = Command::new("xdg-open").arg(path).spawn();

    #[cfg(target_os = "windows")]
    let spawn = Command::new("notepad").arg(path).spawn();

    match spawn {
        Ok(_) => {}
        Err(err) => tracing::warn!("could not open the log: {err} ({})", path.display()),
    }
}

/* Windows plumbing --------------------------------------------------- */

#[cfg(target_os = "windows")]
mod windows_dialog {
    //! TaskDialogIndirect gives the real "Allow / Deny" buttons; it
    //! needs the comctl32 v6 activation context (a manifest — Rust
    //! binaries ship none), so a plain MessageBox fallback answers
    //! Yes/No on failure. Both refuse on anything ambiguous.

    use super::TITLE;
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::Controls::{
        TASKDIALOG_BUTTON, TASKDIALOGCONFIG, TD_INFORMATION_ICON, TDF_ALLOW_DIALOG_CANCELLATION,
        TaskDialogIndirect,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        IDYES, MB_ICONINFORMATION, MB_ICONWARNING, MB_YESNO, MessageBoxW,
    };

    const ALLOW_ID: i32 = 1001;
    const DENY_ID: i32 = 1002;

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub fn ask(title: &str, heading: &str, body: &str) -> super::Decision {
        // The wide strings must outlive every pointer into them —
        // bind first, point after, in that order.
        let allow_w = wide("Allow");
        let deny_w = wide("Deny");
        let buttons = [
            TASKDIALOG_BUTTON {
                nButtonID: ALLOW_ID,
                pszButtonText: allow_w.as_ptr(),
            },
            TASKDIALOG_BUTTON {
                nButtonID: DENY_ID,
                pszButtonText: deny_w.as_ptr(),
            },
        ];

        let title_w = wide(title);
        let heading_w = wide(heading);
        let body_w = wide(body);

        // Zeroed is a valid TASKDIALOGCONFIG: every field we don't
        // set is a null pointer / zero flag.
        let mut config: TASKDIALOGCONFIG = unsafe { std::mem::zeroed() };
        config.cbSize = std::mem::size_of::<TASKDIALOGCONFIG>() as u32;
        config.pszWindowTitle = title_w.as_ptr();
        config.pszMainInstruction = heading_w.as_ptr();
        config.pszContent = body_w.as_ptr();
        config.cButtons = buttons.len() as u32;
        config.pButtons = buttons.as_ptr();
        config.nDefaultButton = ALLOW_ID;
        config.Anonymous1.pszMainIcon = TD_INFORMATION_ICON;
        config.dwFlags = TDF_ALLOW_DIALOG_CANCELLATION;

        let mut clicked: i32 = 0;
        let result = unsafe {
            TaskDialogIndirect(
                &config,
                &mut clicked,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
            )
        };

        if result >= 0 && clicked == ALLOW_ID {
            return super::Decision::Allow;
        }

        // No comctl32 v6 context (or a refusal): MessageBox answers
        // in Yes/No form — Yes carries Allow's meaning.
        let text = wide(&format!("{heading}\n\n{body}"));
        let caption = wide(TITLE);
        let choice = unsafe {
            MessageBoxW(
                0 as HWND,
                text.as_ptr(),
                caption.as_ptr(),
                MB_YESNO | MB_ICONWARNING,
            )
        };
        if choice == IDYES {
            super::Decision::Allow
        } else {
            super::Decision::Deny
        }
    }

    pub fn message(title: &str, body: &str) {
        let caption = wide(title);
        let text = wide(body);
        unsafe {
            MessageBoxW(
                0 as HWND,
                text.as_ptr(),
                caption.as_ptr(),
                MB_ICONINFORMATION,
            );
        }
    }
}
