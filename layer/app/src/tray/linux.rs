//! The Linux tray backend: StatusNotifierItem over D-Bus (ksni —
//! pure Rust, no GTK). Native on KDE; GNOME needs the AppIndicator
//! extension (docs note, plan §9) — without a watcher the service
//! simply waits (ksni re-registers when one appears).

use ksni::menu::StandardItem;
use ksni::menu::{CheckmarkItem, MenuItem, SubMenu};
use ksni::{Icon as KsniIcon, Status, ToolTip};
use ksni::{Tray as KsniTray, TrayMethods};
use tokio::sync::mpsc::UnboundedSender;

use super::TrayCommand;
use crate::icons;

/// Shared by the D-Bus service (reads) and refresh (writes through
/// the ksni handle's `update`).
pub struct LinuxTray {
    version: &'static str,
    snapshot: super::Snapshot,
    commands: UnboundedSender<TrayCommand>,
}

/// None when no StatusNotifier host answered — every refresh is
/// then a no-op and the daemon stays headless.
pub struct KsniHandle {
    handle: Option<ksni::Handle<LinuxTray>>,
}

impl KsniHandle {
    pub async fn refresh(&self, snapshot: super::Snapshot) {
        if let Some(handle) = &self.handle {
            handle.update(move |tray| tray.snapshot = snapshot).await;
        }
    }
}

/// Boots the SNI service; logs and returns a parked handle on
/// failure (the daemon keeps running headless).
pub async fn spawn(version: &'static str, commands: UnboundedSender<TrayCommand>) -> KsniHandle {
    let tray = LinuxTray {
        version,
        snapshot: super::Snapshot::idle(),
        commands,
    };

    match tray.spawn().await {
        Ok(handle) => {
            tracing::info!("tray: StatusNotifier item registered");
            KsniHandle {
                handle: Some(handle),
            }
        }
        Err(reason) => {
            tracing::warn!("tray: no StatusNotifier host ({reason:?}) — running headless");
            KsniHandle { handle: None }
        }
    }
}

impl KsniTray for LinuxTray {
    fn id(&self) -> String {
        "amphitheater-audio-layer".into()
    }

    fn title(&self) -> String {
        "Amphitheater Audio Layer".into()
    }

    /// The icon is always Active — state is the status line, never
    /// the icon (§5.4 revision).
    fn status(&self) -> Status {
        Status::Active
    }

    /// The brand logo, always — state is the status line, not the
    /// icon (§5.4 revision).
    fn icon_pixmap(&self) -> Vec<KsniIcon> {
        vec![to_argb(&icons::APP_ICON)]
    }

    fn tool_tip(&self) -> ToolTip {
        ToolTip {
            title: "Amphitheater Audio Layer".into(),
            description: super::status_text(&self.snapshot),
            icon_name: String::new(),
            icon_pixmap: vec![],
        }
    }

    fn menu(&self) -> Vec<MenuItem<Self>> {
        menu_for(&self.snapshot, self.version)
    }

    fn watcher_offline(&self, reason: ksni::OfflineReason) -> bool {
        tracing::warn!("tray: StatusNotifier watcher went away ({reason:?}); waiting");
        true // keep the service; re-register when a watcher returns
    }
}

/// RGBA (the generator's layout) → ARGB32 network byte order.
fn to_argb(image: &crate::tray::TrayImage) -> KsniIcon {
    let rgba = image.rgba;
    let mut argb = Vec::with_capacity(rgba.len());
    for px in rgba.as_chunks::<4>().0 {
        argb.extend_from_slice(&[px[3], px[0], px[1], px[2]]);
    }

    KsniIcon {
        width: image.width as i32,
        height: image.height as i32,
        data: argb,
    }
}

fn menu_for(snapshot: &super::Snapshot, version: &'static str) -> Vec<MenuItem<LinuxTray>> {
    let mut items: Vec<MenuItem<LinuxTray>> = vec![
        StandardItem {
            label: format!("Amphitheater Audio Layer {version}"),
            enabled: false,
            ..StandardItem::default()
        }
        .into(),
        // The state, as text — the icon never varies (§5.4 revision).
        StandardItem {
            label: super::status_text(snapshot),
            enabled: false,
            ..StandardItem::default()
        }
        .into(),
    ];

    items.push(MenuItem::Separator);
    items.push(sites_submenu(snapshot));

    items.push(MenuItem::Separator);
    items.push(
        CheckmarkItem {
            label: "Start with system".into(),
            checked: snapshot.autostart,
            activate: send_command(TrayCommand::ToggleAutostart),
            ..CheckmarkItem::default()
        }
        .into(),
    );
    items.push(action("Open logs\u{2026}", TrayCommand::OpenLogs));
    items.push(action("About", TrayCommand::About));
    items.push(MenuItem::Separator);
    items.push(action("Quit", TrayCommand::Quit));

    items
}

/// One clickable row: the command rides in the closure; the tray
/// (handed to the callback) supplies the freshest channel.
fn action(label: &str, command: TrayCommand) -> MenuItem<LinuxTray> {
    StandardItem {
        label: label.into(),
        activate: send_command(command),
        ..StandardItem::default()
    }
    .into()
}

fn send_command(command: TrayCommand) -> Box<dyn Fn(&mut LinuxTray) + Send> {
    Box::new(move |tray: &mut LinuxTray| {
        if tray.commands.send(command.clone()).is_err() {
            tracing::warn!("tray: command receiver gone");
        }
    })
}

fn sites_submenu(snapshot: &super::Snapshot) -> MenuItem<LinuxTray> {
    // Add site… leads — the menu's one way to grow the allowlist
    // (pairing is always the human's call, never the network's).
    let mut sites: Vec<MenuItem<LinuxTray>> =
        vec![action("Add site\u{2026}", TrayCommand::AddSite)];

    if !snapshot.allowed.is_empty() {
        sites.push(MenuItem::Separator);
    }

    for site in &snapshot.allowed {
        let label = if site.connected {
            format!("\u{2713} {}", site.origin)
        } else {
            site.origin.clone()
        };

        sites.push(
            SubMenu {
                label,
                submenu: vec![action(
                    "Remove\u{2026}",
                    TrayCommand::Revoke {
                        origin: site.origin.clone(),
                    },
                )],
                ..SubMenu::default()
            }
            .into(),
        );
    }

    SubMenu {
        label: "Allowed sites".into(),
        submenu: sites,
        ..SubMenu::default()
    }
    .into()
}
