//! The daemon's entire native-dialog surface: the tray's Add-site
//! input, About, and "open the log". Three calls, nothing more —
//! the menu never grows a settings window.
//!
//! Linux shells out to the DE's dialog tool (zenity on GNOME,
//! kdialog on KDE — both standard installs); with neither, Add site
//! logs and adds nothing (degrade, never block). Windows shells out
//! too: PowerShell runs a static WinForms script (add-site.ps1,
//! include_str! — nothing to quote, nothing hand-rolled) and shows
//! the OS's own input form. Every hop logs — a silent dialog is
//! undebuggable.

#[cfg(target_os = "linux")]
use std::io;
use std::path::Path;
use std::process::Command;

const TITLE: &str = "Amphitheater Audio Layer";
/// The Add-site prompt. The Windows twin lives inside add-site.ps1
/// (a static script — the text can't cross the process boundary
/// without re-introducing quoting).
#[cfg(target_os = "linux")]
const ASK_SITE_TEXT: &str = "Paste the site's address — the full URL from\nthe browser's address bar.\n\nExample: https://example.com";
const BAD_SITE_TEXT: &str = "That doesn't look like a site address.\n\nPaste the full URL from the browser's address\nbar, e.g. https://example.com";

/// The tray's Add site…: the pasted line back, or None (cancelled —
/// or no dialog tool, logged, never fatal).
pub fn ask_site() -> Option<String> {
    let entered = ask_site_native().map(|text| text.trim().to_owned());

    match entered.as_deref() {
        Some(text) if !text.is_empty() => entered,
        _ => {
            tracing::info!("add site: nothing entered — cancelled");
            None
        }
    }
}

/// The malformed-paste answer: say what the input should look like.
pub fn bad_site(input: &str) {
    tracing::warn!("add site: unparseable input {input:?}");
    bad_site_native();
}

/* Linux: the DE's own dialogs ---------------------------------------- */

#[cfg(target_os = "linux")]
fn ask_site_native() -> Option<String> {
    // exec'd directly (no shell) — the prompts are argv elements.
    let zenity = Command::new("zenity")
        .args([
            "--entry",
            "--title",
            TITLE,
            "--text",
            ASK_SITE_TEXT,
            "--ok-label",
            "Add",
        ])
        .output();

    match zenity {
        Ok(output) if output.status.success() => {
            return Some(String::from_utf8_lossy(&output.stdout).into_owned());
        }
        Ok(output) => {
            // A non-zero exit is the cancel — quiet.
            tracing::debug!("zenity exit: {}", output.status);
            return None;
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => {
            tracing::warn!("add site: zenity failed to run: {err}");
            return None;
        }
    }

    let kdialog = Command::new("kdialog")
        .args(["--title", TITLE, "--inputbox", ASK_SITE_TEXT])
        .output();

    match kdialog {
        Ok(output) if output.status.success() => {
            Some(String::from_utf8_lossy(&output.stdout).into_owned())
        }
        Ok(_) => None,
        Err(err) if err.kind() == io::ErrorKind::NotFound => {
            tracing::warn!("add site: no dialog tool (zenity/kdialog) — nothing added");
            None
        }
        Err(err) => {
            tracing::warn!("add site: kdialog failed to run: {err}");
            None
        }
    }
}

#[cfg(target_os = "linux")]
fn bad_site_native() {
    let _ = Command::new("zenity")
        .args(["--error", "--title", TITLE, "--text", BAD_SITE_TEXT])
        .status()
        .or_else(|_| {
            Command::new("kdialog")
                .args(["--title", TITLE, "--error", BAD_SITE_TEXT])
                .status()
        });
}

#[cfg(target_os = "windows")]
fn ask_site_native() -> Option<String> {
    // PowerShell runs the static WinForms script: no quoting (the
    // text is embedded at compile time), no console window
    // (CREATE_NO_WINDOW — PowerShell is a console app), and the
    // form is TopMost so it lands above the browser. STA is
    // WinForms' requirement. Cancel prints nothing, which
    // ask_site reads as "nothing entered".
    use std::os::windows::process::CommandExt;

    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    const ADD_SITE_PS1: &str = include_str!("add-site.ps1");

    tracing::info!("add site: asking via powershell (WinForms)");

    let output = Command::new("powershell.exe")
        .args(["-NoProfile", "-NoLogo", "-STA", "-Command"])
        .arg(ADD_SITE_PS1)
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    match output {
        Ok(output) => {
            let stderr = String::from_utf8_lossy(&output.stderr).trim().to_owned();

            if !output.status.success() {
                tracing::warn!("add site: dialog exited {} — {stderr}", output.status);
                return None;
            }

            if !stderr.is_empty() {
                tracing::warn!("add site: dialog grumbled on stderr — {stderr}");
            }

            let stdout = String::from_utf8_lossy(&output.stdout).into_owned();
            tracing::info!(
                "add site: dialog answered ({} byte(s) on stdout)",
                stdout.len()
            );
            Some(stdout)
        }
        Err(err) => {
            tracing::warn!("add site: powershell failed to run: {err}");
            None
        }
    }
}

#[cfg(target_os = "windows")]
fn bad_site_native() {
    message_box(TITLE, BAD_SITE_TEXT);
}

/* About + Open logs — menu actions ------------------------------------ */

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
        message_box(&title, body);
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

/* Windows notices ----------------------------------------------------- */

/// MessageBoxW — the OS's own notice, a single battle-tested call.
#[cfg(target_os = "windows")]
fn message_box(title: &str, body: &str) {
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{MB_ICONINFORMATION, MessageBoxW};

    unsafe {
        MessageBoxW(
            0 as HWND,
            wide(body).as_ptr(),
            wide(title).as_ptr(),
            MB_ICONINFORMATION,
        );
    }
}

#[cfg(target_os = "windows")]
fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(std::iter::once(0)).collect()
}
