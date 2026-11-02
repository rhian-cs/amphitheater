//! The Windows tray backend: tray-icon over the Win32 notification
//! area. The icon and its menu live on a dedicated message-pump
//! thread (a notification icon needs its creating thread pumping
//! messages); refreshes travel there as plain snapshots.

use std::sync::mpsc as std_mpsc;
use std::thread;
use std::time::Duration;

use tokio::sync::mpsc::UnboundedSender;
use tray_icon::menu::{CheckMenuItem, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tray_icon::{Icon, TrayIconBuilder};

use super::TrayCommand;
use crate::icons;

/// Menu ids — MenuEvent hands back strings; these are the whole
/// vocabulary.
mod id {
    pub const QUIT: &str = "quit";
    pub const ABOUT: &str = "about";
    pub const LOGS: &str = "logs";
    pub const AUTOSTART: &str = "autostart";
    pub const ADD_SITE: &str = "add-site";
    pub const REVOKE_PREFIX: &str = "revoke:";
}

pub struct WinTrayHandle {
    refresh: std_mpsc::Sender<super::Snapshot>,
}

impl WinTrayHandle {
    pub async fn refresh(&self, snapshot: super::Snapshot) {
        // Std sync send — the pump thread applies it. A closed
        // channel (thread gone) is a lost frame, not a crash.
        if self.refresh.send(snapshot).is_err() {
            tracing::warn!("tray: pump thread gone");
        }
    }
}

/// Boots the pump thread; never fails (a missing icon shows up as
/// the manual checklist row, not a daemon death).
pub fn spawn(version: &'static str, commands: UnboundedSender<TrayCommand>) -> WinTrayHandle {
    let (refresh_tx, refresh_rx) = std_mpsc::channel::<super::Snapshot>();

    thread::Builder::new()
        .name("tray-pump".into())
        .spawn(move || pump(version, commands, refresh_rx))
        .map(|_| tracing::info!("tray: notification-area icon thread started"))
        .unwrap_or_else(|err| tracing::warn!("tray: pump thread failed to start: {err}"));

    WinTrayHandle {
        refresh: refresh_tx,
    }
}

fn pump(
    version: &'static str,
    commands: UnboundedSender<TrayCommand>,
    refresh: std_mpsc::Receiver<super::Snapshot>,
) {
    let mut snapshot = super::Snapshot::idle();

    let Some(icon) = build_icon() else {
        tracing::warn!("tray: could not build the tray icon");
        return;
    };

    let tray = match TrayIconBuilder::new()
        .with_icon(icon)
        .with_tooltip(super::tooltip(&snapshot))
        .with_menu(Box::new(build_menu(&snapshot, version)))
        .build()
    {
        Ok(tray) => tray,
        Err(err) => {
            tracing::warn!("tray: icon build failed: {err}");
            return;
        }
    };

    // PeekMessage pump + 20 Hz poll of the refresh channel and menu
    // events: a notification area is not a render loop. Visuals are
    // rebuilt only when a snapshot actually differs — the "for N min"
    // row therefore updates on real transitions, not every tick.
    let mut applied = snapshot.clone();
    loop {
        pump_windows_messages();

        while let Ok(next) = refresh.try_recv() {
            snapshot = next;
        }

        if let Ok(event) = MenuEvent::receiver().try_recv() {
            dispatch(&event.id.0, &commands);
        }

        if snapshot != applied {
            applied = snapshot.clone();
            let _ = tray.set_tooltip(Some(super::tooltip(&snapshot)));
            tray.set_menu(Some(Box::new(build_menu(&snapshot, version))));
        }

        thread::sleep(Duration::from_millis(50));
    }
}

fn dispatch(id: &str, commands: &UnboundedSender<TrayCommand>) {
    let command = if id == id::QUIT {
        Some(TrayCommand::Quit)
    } else if id == id::ABOUT {
        Some(TrayCommand::About)
    } else if id == id::LOGS {
        Some(TrayCommand::OpenLogs)
    } else if id == id::AUTOSTART {
        Some(TrayCommand::ToggleAutostart)
    } else if id == id::ADD_SITE {
        Some(TrayCommand::AddSite)
    } else {
        id.strip_prefix(id::REVOKE_PREFIX)
            .map(|origin| TrayCommand::Revoke {
                origin: origin.to_owned(),
            })
            .or_else(|| {
                // The header/status rows are disabled and never
                // fire; anything unexplained should be visible.
                tracing::warn!("tray: unrecognized menu id {id:?}");
                None
            })
    };

    if let Some(command) = command
        && commands.send(command).is_err()
    {
        tracing::warn!("tray: command receiver gone");
    }
}

fn build_menu(snapshot: &super::Snapshot, version: &'static str) -> Menu {
    let menu = Menu::new();

    let _ = menu.append(&MenuItem::with_id(
        "header",
        format!("Amphitheater Audio Layer {version}"),
        false,
        None,
    ));
    // The state, as text — the icon never varies (§5.4 revision).
    let _ = menu.append(&MenuItem::with_id(
        "status",
        super::status_text(snapshot),
        false,
        None,
    ));

    let _ = menu.append(&PredefinedMenuItem::separator());

    let mut sites: Vec<Box<dyn tray_icon::menu::IsMenuItem>> = vec![Box::new(MenuItem::with_id(
        id::ADD_SITE,
        "Add site\u{2026}",
        true,
        None,
    ))];
    if !snapshot.allowed.is_empty() {
        // PredefinedMenuItem::separator isn't Box<dyn IsMenuItem> —
        // one blank labeled row carries the same break.
        sites.push(Box::new(MenuItem::with_id("sites-sep", "", false, None)));
    }
    for site in &snapshot.allowed {
        let label = if site.connected {
            format!("\u{2713} {}", site.origin)
        } else {
            site.origin.clone()
        };
        let remove = MenuItem::with_id(
            format!("{}{}", id::REVOKE_PREFIX, site.origin),
            "Remove\u{2026}",
            true,
            None,
        );
        let submenu = Submenu::with_id_and_items("site", &label, true, &[&remove]);
        if let Ok(submenu) = submenu {
            sites.push(Box::new(submenu));
        }
    }

    let refs: Vec<&dyn tray_icon::menu::IsMenuItem> = sites.iter().map(|s| s.as_ref()).collect();
    if let Ok(sites_menu) = Submenu::with_id_and_items("sites", "Allowed sites", true, &refs) {
        let _ = menu.append(&sites_menu);
    }

    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&CheckMenuItem::with_id(
        id::AUTOSTART,
        "Start with system",
        true,
        snapshot.autostart,
        None,
    ));
    let _ = menu.append(&MenuItem::with_id(
        id::LOGS,
        "Open logs\u{2026}",
        true,
        None,
    ));
    let _ = menu.append(&MenuItem::with_id(id::ABOUT, "About", true, None));
    let _ = menu.append(&PredefinedMenuItem::separator());
    let _ = menu.append(&MenuItem::with_id(id::QUIT, "Quit", true, None));

    menu
}

fn build_icon() -> Option<Icon> {
    Icon::from_rgba(
        icons::APP_ICON.rgba.to_vec(),
        icons::APP_ICON.width,
        icons::APP_ICON.height,
    )
    .ok()
}

fn pump_windows_messages() {
    // The notification icon needs its thread pumping Win32 messages.
    // PeekMessage removes, DispatchMessage delivers — both halves:
    // a message removed but never dispatched is swallowed, and the
    // icon renders while ignoring every click (the AL4 bug).
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        DispatchMessageW, MSG, PM_REMOVE, PeekMessageW, TranslateMessage,
    };

    let mut msg: MSG = unsafe { std::mem::zeroed() };
    unsafe {
        loop {
            if PeekMessageW(&mut msg, std::ptr::null_mut(), 0, 0, PM_REMOVE) == 0 {
                break;
            }
            let _ = TranslateMessage(&msg);
            let _ = DispatchMessageW(&msg);
        }
    }
}
