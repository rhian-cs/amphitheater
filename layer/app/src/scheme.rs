//! The OS registration for `amphitheater://` (BL2) — the browser's
//! door into the daemon. A page navigates to the launch URL; the
//! browser asks "Open Amphitheater Audio Layer?"; the OS runs
//! whichever command is registered for the scheme, and hands it the
//! URL as the only argument. The daemon registers itself on every
//! start, right after the port is bound — so only the instance that
//! actually becomes the daemon ever writes (a second launch exits at
//! the bind, BL1).
//!
//! Shape, on both platforms: read first, write only on change, never
//! fatal (a daemon that can't register still works when started by
//! hand — it logs and carries on), log every write with the command
//! that was there before. The registration is the Defender-shaped
//! replacement for the autostart removed at v0.3.3: a per-user
//! ASSOCIATION, not persistence — it fires only when a human clicks
//! through a browser prompt.
//!
//! Windows: `HKCU\Software\Classes\amphitheater` through the
//! registry API directly — never reg.exe, cmd.exe or PowerShell
//! (spawning a shell to touch the registry is its own malware
//! signal, and this exe is unsigned); only our own key, never an
//! existing scheme, never HKLM. Linux: one `.desktop` file in
//! `$XDG_DATA_HOME/applications` — the same thing the installer
//! writes, with the symlink path; both read as "current" for the
//! same payload, so neither rewrites the other.
//!
//! A packaged copy registers nothing (ST1): a Microsoft Store install
//! is an MSIX package whose manifest declares the scheme
//! (`windows.protocol`) — the OS registers that with the package and
//! removes it with the package. A registry write from inside such a
//! package lands in a per-app private hive no browser reads, and the
//! exe's path changes at every Store update. So the packaged check
//! comes first, before anything is read; a packaged daemon logs
//! `Skipped` and writes nothing. The bare `.exe` behaves as before.
//!
//! The pure helpers are unit-tested on any host; the platform
//! backends are what the manual rows exercise.

use std::path::Path;
#[cfg(any(target_os = "linux", test))]
use std::path::PathBuf;

/// The URL scheme the web app navigates to (`amphitheater://…`).
pub const SCHEME: &str = "amphitheater";

/// What `HKCU\Software\Classes\amphitheater` says it is — the
/// ProgID description (not what the browser's prompt shows; that
/// comes from the exe's FileDescription).
#[cfg(target_os = "windows")]
const PROGID_DESCRIPTION: &str = "URL:Amphitheater Audio Layer Protocol";

/// The Linux desktop entry's file name (the installer's name too).
#[cfg(target_os = "linux")]
const DESKTOP_FILE_NAME: &str = "amphitheater-audio-layer.desktop";

/// The MIME type a `.desktop` must claim for `xdg-open` to route the
/// scheme (freedesktop Desktop Entry spec, "Registering MIME Types").
#[cfg(any(target_os = "linux", test))]
const MIME_TYPE: &str = "x-scheme-handler/amphitheater";

/// What became of this start's registration check.
#[derive(Debug, PartialEq, Eq)]
pub enum Registration {
    /// The OS already runs this exact exe for the scheme.
    Current,
    /// The OS ran something else (or nothing) before; now it runs
    /// this exe. `previous` is the command that was there — None
    /// when the scheme was unregistered.
    Written { previous: Option<String> },
    /// Nothing was written; the reason says why (never fatal).
    Skipped(String),
}

impl Registration {
    /// Rule 6: every outcome leaves a line in the log.
    pub fn log(&self) {
        match self {
            Registration::Current => {
                tracing::debug!("scheme: {SCHEME}:// already launches this exe");
            }
            Registration::Written { previous } => {
                tracing::info!(
                    "scheme: registered {SCHEME}:// → this exe (was {})",
                    previous.as_deref().unwrap_or("unregistered")
                );
            }
            Registration::Skipped(reason) => {
                tracing::warn!("scheme: registration skipped — {reason}");
            }
        }
    }
}

/// Registers the running exe for the scheme, and logs the outcome.
/// Called once per start, after the port is bound.
pub fn register_this_exe() {
    match std::env::current_exe() {
        Ok(exe) => ensure_registered(&exe).log(),
        Err(err) => {
            tracing::warn!("scheme: cannot locate this exe — registration skipped ({err})");
        }
    }
}

#[cfg(target_os = "linux")]
use linux::register;
#[cfg(not(any(target_os = "linux", target_os = "windows")))]
use nowhere::register;
#[cfg(target_os = "windows")]
use windows::{has_package_identity, register};

/// The log line of a packaged start.
const PACKAGED_REASON: &str =
    "packaged app (MSIX) — the package manifest declares the scheme, nothing to register";

/// What a start with this much package identity does before anything
/// is read: a packaged copy is `Skipped` here and never reaches the
/// platform backend; a bare exe proceeds. Pure, so its row runs on
/// any host — only Windows can answer the question.
fn packaged_skip(has_package_identity: bool) -> Option<Registration> {
    has_package_identity.then(|| Registration::Skipped(PACKAGED_REASON.to_owned()))
}

/// The platform dispatch: the Linux `.desktop`, the Windows registry
/// key, or nothing to do — once the packaged check has let it through.
pub fn ensure_registered(exe: &Path) -> Registration {
    match packaged_skip(has_package_identity()) {
        Some(skipped) => skipped,
        None => register(exe),
    }
}

/// Nowhere but Windows packages the daemon.
#[cfg(not(target_os = "windows"))]
fn has_package_identity() -> bool {
    false
}

/* Windows shape ----------------------------------------------------- */
/*
 * Tested on every host; in production only the Windows build uses
 * them (the unit rows pin the exact strings the registry gets).
 */

/// The command line the scheme runs: `"<exe>" "%1"` — the OS
/// substitutes the URL for `%1`.
#[cfg(any(target_os = "windows", test))]
fn windows_command(exe: &Path) -> Option<String> {
    Some(format!("{} \"%1\"", quoted_exe(exe)?))
}

/// The DefaultIcon value: `"<exe>",1` — the exe's first embedded
/// icon (the brand icon build.rs embeds).
#[cfg(any(target_os = "windows", test))]
fn windows_icon(exe: &Path) -> Option<String> {
    Some(format!("{},1", quoted_exe(exe)?))
}

/// `"<exe>"`, when the path can be spelled in a command — a quote or
/// a control character in it is never legitimate, and a command line
/// has no escape for either.
#[cfg(any(target_os = "windows", test))]
fn quoted_exe(exe: &Path) -> Option<String> {
    let exe = exe.to_str()?;
    let is_spellable = !exe.contains('"') && !exe.chars().any(char::is_control);

    is_spellable.then(|| format!("\"{exe}\""))
}

/// Whether the stored command already launches this exe — ASCII
/// case-insensitive: `current_exe()` casing can vary between
/// launches on Windows, and a case difference must not read as
/// "moved" (a moved exe rewrites; a re-cased one doesn't).
#[cfg(any(target_os = "windows", test))]
fn is_same_command(stored: &str, command: &str) -> bool {
    stored.eq_ignore_ascii_case(command)
}

/* Linux shape ------------------------------------------------------- */

/// The desktop entry for the scheme — the installer writes the same
/// shape with the symlink path.
#[cfg(any(target_os = "linux", test))]
fn desktop_entry(exe: &Path) -> Option<String> {
    let exe = exe.to_str()?;
    let is_spellable = !exe.contains('"') && !exe.chars().any(char::is_control);

    is_spellable.then(|| {
        format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Amphitheater Audio Layer\n\
             Exec=\"{exe}\" %u\n\
             Icon=amphitheater-audio-layer\n\
             Terminal=false\n\
             Categories=Audio;AudioVideo;\n\
             MimeType={MIME_TYPE};\n"
        )
    })
}

/// The `Exec=` line's value, if the entry has one.
#[cfg(any(target_os = "linux", test))]
fn exec_line(content: &str) -> Option<&str> {
    content.lines().find_map(|line| line.strip_prefix("Exec="))
}

/// What an `Exec=` line runs: its program — a quoted one is
/// everything up to the closing quote (the spec's spelling for a
/// path with spaces), otherwise the first token.
#[cfg(any(target_os = "linux", test))]
fn exec_target(content: &str) -> Option<PathBuf> {
    let exec = exec_line(content)?;

    let program = match exec.starts_with('"') {
        true => exec[1..].split('"').next()?,
        false => exec.split_whitespace().next()?,
    };

    Some(PathBuf::from(program))
}

/// Whether a desktop entry already launches `exe` for the scheme:
/// same file (symlinks resolved — the installer's `~/.local/bin` link
/// counts), `%u` passed through, and the MIME type claimed. An
/// older entry without the MIME type is NOT current, however right
/// its path looks: the scheme would stay unregistered.
#[cfg(any(target_os = "linux", test))]
fn is_current_entry(content: &str, exe: &Path) -> bool {
    let Some(target) = exec_target(content) else {
        return false;
    };
    let Some(exec) = exec_line(content) else {
        return false;
    };

    let claims_scheme = content.lines().any(|line| {
        line.strip_prefix("MimeType=")
            .is_some_and(|types| types.split(';').any(|kind| kind == MIME_TYPE))
    });

    exec.contains("%u") && claims_scheme && is_same_file(&target, exe)
}

/// Same file, with symlinks resolved on both sides; when either
/// can't be resolved (the stale path is gone), the raw paths decide.
#[cfg(any(target_os = "linux", test))]
fn is_same_file(a: &Path, b: &Path) -> bool {
    match (a.canonicalize(), b.canonicalize()) {
        (Ok(a), Ok(b)) => a == b,
        _ => a == b,
    }
}

/* The Linux backend ------------------------------------------------- */

#[cfg(target_os = "linux")]
mod linux {
    use super::{DESKTOP_FILE_NAME, Registration, desktop_entry, exec_line, is_current_entry};
    use std::path::Path;

    const DATABASE_TOOL: &str = "update-desktop-database";

    pub(super) fn register(exe: &Path) -> Registration {
        let Some(apps_dir) = dirs::data_dir().map(|data| data.join("applications")) else {
            return Registration::Skipped("no XDG data dir".to_owned());
        };

        register_in(&apps_dir, exe)
    }

    /// The `.desktop` write, with the applications dir injected so
    /// the tests never touch the real one.
    pub(super) fn register_in(apps_dir: &Path, exe: &Path) -> Registration {
        let Some(entry) = desktop_entry(exe) else {
            return Registration::Skipped(
                "the exe path cannot be spelled in a desktop entry".to_owned(),
            );
        };

        let path = apps_dir.join(DESKTOP_FILE_NAME);
        let existing = match std::fs::read_to_string(&path) {
            Ok(content) => Some(content),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => None,
            Err(err) => {
                return Registration::Skipped(format!("cannot read {}: {err}", path.display()));
            }
        };

        if existing
            .as_deref()
            .is_some_and(|content| is_current_entry(content, exe))
        {
            return Registration::Current;
        }

        let previous = existing.as_deref().and_then(exec_line).map(str::to_owned);

        if let Err(err) = write_entry(apps_dir, &path, &entry) {
            return Registration::Skipped(format!("cannot write {}: {err}", path.display()));
        }

        refresh_database(apps_dir);

        Registration::Written { previous }
    }

    fn write_entry(apps_dir: &Path, path: &Path, entry: &str) -> std::io::Result<()> {
        std::fs::create_dir_all(apps_dir)?;
        std::fs::write(path, entry)
    }

    /// Tells the desktop's MIME cache it is stale. Best-effort, the
    /// same class as the zenity/xdg-open spawns: a machine without
    /// the tool keeps its old cache and the file still works. No
    /// shell — the tool is exec'd directly.
    fn refresh_database(apps_dir: &Path) {
        match std::process::Command::new(DATABASE_TOOL)
            .arg(apps_dir)
            .status()
        {
            Ok(status) if status.success() => {}
            Ok(status) => tracing::warn!("scheme: {DATABASE_TOOL} exited with {status}"),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                tracing::debug!(
                    "scheme: {DATABASE_TOOL} not installed — desktop database left as is"
                );
            }
            Err(err) => tracing::warn!("scheme: {DATABASE_TOOL} could not run: {err}"),
        }
    }
}

/* The Windows backend ----------------------------------------------- */

#[cfg(target_os = "windows")]
mod windows {
    use super::{PROGID_DESCRIPTION, Registration, is_same_command, windows_command, windows_icon};
    use std::path::Path;
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::{
        ERROR_FILE_NOT_FOUND, ERROR_INSUFFICIENT_BUFFER, ERROR_SUCCESS,
    };
    use windows_sys::Win32::Storage::Packaging::Appx::GetCurrentPackageFullName;
    use windows_sys::Win32::System::Registry::{
        HKEY, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ, RegCloseKey, RegCreateKeyW, RegGetValueW,
        RegSetValueExW,
    };

    /// `Software\Classes\amphitheater` under HKCU — the per-user
    /// scheme key (no admin needed).
    const SCHEME_KEY: &str = r"Software\Classes\amphitheater";
    const DEFAULT_ICON_KEY: &str = r"Software\Classes\amphitheater\DefaultIcon";
    const COMMAND_KEY: &str = r"Software\Classes\amphitheater\shell\open\command";

    pub(super) fn register(exe: &Path) -> Registration {
        let (Some(command), Some(icon)) = (windows_command(exe), windows_icon(exe)) else {
            return Registration::Skipped("the exe path cannot be spelled in a command".to_owned());
        };

        let previous = match read_command() {
            Ok(previous) => previous,
            Err(reason) => {
                return Registration::Skipped(format!("cannot read the registration: {reason}"));
            }
        };

        if previous
            .as_deref()
            .is_some_and(|stored| is_same_command(stored, &command))
        {
            return Registration::Current;
        }

        if let Err(reason) = write_all(&icon, &command) {
            return Registration::Skipped(format!("cannot write the registration: {reason}"));
        }

        Registration::Written { previous }
    }

    /// Whether this process has package identity — an MSIX install,
    /// the Microsoft Store's. The size query with a null buffer
    /// answers it: a name to size means a package; a bare exe gets
    /// `APPMODEL_ERROR_NO_PACKAGE`. Only the positive answer counts,
    /// so no other error can pass for a package and silence a bare
    /// exe's registration.
    pub(super) fn has_package_identity() -> bool {
        let mut len: u32 = 0;
        let status = unsafe { GetCurrentPackageFullName(&mut len, null_mut()) };

        status == ERROR_INSUFFICIENT_BUFFER
    }

    /// The four values, each under its own key.
    fn write_all(icon: &str, command: &str) -> Result<(), String> {
        set_value(SCHEME_KEY, None, PROGID_DESCRIPTION)?;

        // The one value the OS insists on: "URL Protocol" as an
        // empty string. Without it the handler never launches.
        set_value(SCHEME_KEY, Some("URL Protocol"), "")?;

        set_value(DEFAULT_ICON_KEY, None, icon)?;

        set_value(COMMAND_KEY, None, command)
    }

    /// Writes one REG_SZ under HKCU, creating the key if needed.
    fn set_value(subkey: &str, name: Option<&str>, value: &str) -> Result<(), String> {
        let key = RegKey::create(subkey)?;
        let value = wide(value);
        let name = name.map(wide);
        let name_ptr = name.as_ref().map_or(null(), |name| name.as_ptr());

        // REG_SZ is UTF-16; the size is in bytes, terminator included.
        let size = (value.len() * 2) as u32;
        let status =
            unsafe { RegSetValueExW(key.raw(), name_ptr, 0, REG_SZ, value.as_ptr().cast(), size) };

        if status == ERROR_SUCCESS {
            Ok(())
        } else {
            Err(format!(
                "RegSetValueExW({subkey}) failed with error {status}"
            ))
        }
    }

    /// The command currently registered — None when nothing is.
    fn read_command() -> Result<Option<String>, String> {
        let subkey = wide(COMMAND_KEY);

        // Size first: a null buffer is the documented size query.
        let mut bytes: u32 = 0;
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                null(),
                RRF_RT_REG_SZ,
                null_mut(),
                null_mut(),
                &mut bytes,
            )
        };

        if status == ERROR_FILE_NOT_FOUND {
            return Ok(None);
        }
        if status != ERROR_SUCCESS {
            return Err(format!(
                "RegGetValueW({COMMAND_KEY}) failed with error {status}"
            ));
        }

        // One unit of room beyond the size: the API appends a
        // terminator when the stored string lacks one, and fails
        // with ERROR_MORE_DATA if the buffer can't take it.
        let mut buffer = vec![0u16; bytes as usize / 2 + 1];
        let status = unsafe {
            RegGetValueW(
                HKEY_CURRENT_USER,
                subkey.as_ptr(),
                null(),
                RRF_RT_REG_SZ,
                null_mut(),
                buffer.as_mut_ptr().cast(),
                &mut bytes,
            )
        };

        if status != ERROR_SUCCESS {
            return Err(format!(
                "RegGetValueW({COMMAND_KEY}) failed with error {status}"
            ));
        }

        let len = buffer
            .iter()
            .position(|&unit| unit == 0)
            .unwrap_or(buffer.len());

        Ok(Some(String::from_utf16_lossy(&buffer[..len])))
    }

    /// An open registry key, closed on drop.
    struct RegKey(HKEY);

    impl RegKey {
        /// Opens-or-creates the subkey under HKCU. RegCreateKeyW over
        /// RegCreateKeyExW: the key inherits HKCU's per-user
        /// permissions anyway, and the Ex form would cost the
        /// Win32_Security feature for a pointer we'd pass as null.
        fn create(subkey: &str) -> Result<Self, String> {
            let subkey_wide = wide(subkey);
            let mut key: HKEY = null_mut();

            let status =
                unsafe { RegCreateKeyW(HKEY_CURRENT_USER, subkey_wide.as_ptr(), &mut key) };

            if status == ERROR_SUCCESS {
                Ok(Self(key))
            } else {
                Err(format!(
                    "RegCreateKeyW({subkey}) failed with error {status}"
                ))
            }
        }

        fn raw(&self) -> HKEY {
            self.0
        }
    }

    impl Drop for RegKey {
        fn drop(&mut self) {
            let _ = unsafe { RegCloseKey(self.0) };
        }
    }

    /// NUL-terminated UTF-16, as the W APIs take it.
    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(Some(0)).collect()
    }
}

/* Anywhere else ------------------------------------------------------ */

#[cfg(not(any(target_os = "linux", target_os = "windows")))]
mod nowhere {
    use super::Registration;
    use std::path::Path;

    pub(super) fn register(_exe: &Path) -> Registration {
        Registration::Skipped("no registration on this platform".to_owned())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A fresh scratch dir under the temp dir — the rows write
    /// registration files and never touch the real data dir.
    #[cfg(target_os = "linux")]
    fn scratch(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("amphitheater-scheme-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).expect("scratch dir");

        dir
    }

    /// A stand-in for the running exe: the registration only needs a
    /// path that exists.
    #[cfg(target_os = "linux")]
    fn fake_exe(dir: &Path, relative: &str) -> PathBuf {
        let exe = dir.join(relative);
        std::fs::create_dir_all(exe.parent().expect("parent")).expect("exe dir");
        std::fs::write(&exe, b"not really an exe").expect("fake exe");

        exe
    }

    const WINDOWS_EXE: &str = r"C:\Users\u\Downloads\amphitheater-layer-app.exe";

    #[test]
    fn the_windows_command_quotes_the_exe_and_the_placeholder() {
        let command = windows_command(Path::new(WINDOWS_EXE)).expect("spellable path");

        assert_eq!(
            command,
            r#""C:\Users\u\Downloads\amphitheater-layer-app.exe" "%1""#
        );
        assert_eq!(
            windows_icon(Path::new(WINDOWS_EXE)).expect("spellable path"),
            r#""C:\Users\u\Downloads\amphitheater-layer-app.exe",1"#
        );
    }

    #[test]
    fn a_path_that_cannot_be_spelled_registers_nothing() {
        // A quote or a control character has no escape in a command
        // line — refuse rather than write something the OS misreads.
        for odd in [r#"C:\bad"name.exe"#, "C:\\bad\nname.exe"] {
            assert!(windows_command(Path::new(odd)).is_none(), "{odd:?}");
            assert!(desktop_entry(Path::new(odd)).is_none(), "{odd:?}");
        }
    }

    #[test]
    fn the_windows_command_ignores_case_but_not_a_different_path() {
        let command = windows_command(Path::new(WINDOWS_EXE)).expect("spellable path");

        assert!(is_same_command(&command, &command));
        assert!(is_same_command(&command.to_uppercase(), &command));
        assert!(!is_same_command(r#""C:\elsewhere\app.exe" "%1""#, &command));
        assert!(!is_same_command(&format!("{command} --extra"), &command));
    }

    #[test]
    fn a_packaged_copy_registers_nothing() {
        // A Store (MSIX) install declares the scheme in its package
        // manifest; the daemon's own registry write would land in a
        // private hive and point at a path the next update deletes.
        // The flag is injected, so this row runs on any host and
        // touches no disk.
        assert_eq!(
            packaged_skip(true),
            Some(Registration::Skipped(PACKAGED_REASON.to_owned()))
        );
        assert_eq!(packaged_skip(false), None);
    }

    #[test]
    fn the_desktop_entry_claims_the_scheme_and_passes_the_url_through() {
        let exe = Path::new("/home/u/layer/amphitheater-layer");
        let entry = desktop_entry(exe).expect("spellable path");

        assert!(entry.starts_with("[Desktop Entry]\n"));
        assert!(entry.contains("Exec=\"/home/u/layer/amphitheater-layer\" %u\n"));
        assert!(entry.contains(&format!("MimeType={MIME_TYPE};\n")));
        assert!(entry.contains("Name=Amphitheater Audio Layer\n"));
        assert_eq!(exec_target(&entry).as_deref(), Some(exe));
        assert!(is_current_entry(&entry, exe));
    }

    #[test]
    fn exec_target_reads_the_first_token_and_strips_quotes() {
        assert_eq!(
            exec_target("Exec=/usr/bin/layer %u").as_deref(),
            Some(Path::new("/usr/bin/layer"))
        );
        assert_eq!(
            exec_target("Exec=\"/opt/a b/layer\" %u").as_deref(),
            Some(Path::new("/opt/a b/layer"))
        );
        assert_eq!(exec_target("Name=x"), None);
    }

    #[test]
    fn an_entry_without_the_scheme_or_with_a_moved_exe_is_stale() {
        let exe = Path::new("/home/u/layer/amphitheater-layer");
        let current = desktop_entry(exe).expect("spellable path");

        // An older installer entry (pre-BL2) has no MIME type: the
        // scheme would stay unregistered however right the path is.
        let no_mime = current.replace(&format!("MimeType={MIME_TYPE};\n"), "");
        assert!(!is_current_entry(&no_mime, exe));

        // The URL must reach the daemon.
        let no_placeholder = current.replace(" %u\n", "\n");
        assert!(!is_current_entry(&no_placeholder, exe));

        // Moved exe: the old entry is stale, the daemon rewrites.
        assert!(!is_current_entry(
            &current,
            Path::new("/home/u/moved/amphitheater-layer")
        ));
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn the_installer_s_symlink_counts_as_the_same_exe() {
        // The installer's entry says ~/.local/bin/<link>; the daemon
        // runs from ~/.local/opt/<payload>. Same file through the
        // symlink → current → the installer's file is never rewritten.
        let dir = scratch("symlink");
        let payload = fake_exe(&dir, "opt/amphitheater-audio-layer/amphitheater-layer");
        let link = dir.join("bin/amphitheater-audio-layer");
        std::fs::create_dir_all(link.parent().expect("parent")).expect("bin dir");
        std::os::unix::fs::symlink(&payload, &link).expect("symlink");

        let entry = desktop_entry(&link).expect("spellable path");

        assert!(is_same_file(&link, &payload));
        assert!(is_current_entry(&entry, &payload));

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(target_os = "linux")]
    #[test]
    fn the_linux_backend_writes_once_then_reads_current_and_follows_a_move() {
        let dir = scratch("apps");
        let apps_dir = dir.join("applications");
        let exe = fake_exe(&dir, "payload/amphitheater-layer");

        // First run: nothing was registered.
        assert_eq!(
            linux::register_in(&apps_dir, &exe),
            Registration::Written { previous: None }
        );
        let written =
            std::fs::read_to_string(apps_dir.join(DESKTOP_FILE_NAME)).expect("desktop entry");
        assert!(is_current_entry(&written, &exe));

        // Second run: current, nothing written.
        assert_eq!(linux::register_in(&apps_dir, &exe), Registration::Current);

        // Moved: rewritten, and the log names the command that was there.
        let moved = fake_exe(&dir, "moved/amphitheater-layer");
        assert_eq!(
            linux::register_in(&apps_dir, &moved),
            Registration::Written {
                previous: Some(exec_line(&written).expect("exec line").to_owned())
            }
        );

        let _ = std::fs::remove_dir_all(&dir);
    }
}
