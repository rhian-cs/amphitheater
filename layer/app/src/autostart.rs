//! Start-with-system (§5.4), default off (AL0 ruling 3). Linux:
//! an XDG autostart desktop entry; Windows: the per-user Run key.
//! Pure user state — no root, no system service.

use std::io;

const AUTOSTART_ID: &str = "amphitheater-audio-layer";

#[cfg(target_os = "linux")]
mod imp {
    use super::*;
    use std::path::PathBuf;

    fn entry_path() -> PathBuf {
        let config_home = std::env::var_os("XDG_CONFIG_HOME")
            .map(PathBuf::from)
            .or_else(|| std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".config")))
            .unwrap_or_else(|| PathBuf::from(".config"));

        config_home
            .join("autostart")
            .join(format!("{AUTOSTART_ID}.desktop"))
    }

    pub fn is_enabled() -> bool {
        entry_path().is_file()
    }

    pub fn enable() -> io::Result<()> {
        let Some(exe) = std::env::current_exe().ok() else {
            return Err(io::Error::other("cannot resolve own executable path"));
        };

        let path = entry_path();
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir)?;
        }

        let entry = format!(
            "[Desktop Entry]\n\
             Type=Application\n\
             Name=Amphitheater Audio Layer\n\
             Exec=\"{}\"\n\
             Terminal=false\n\
             X-GNOME-Autostart-enabled=true\n",
            exe.display()
        );
        std::fs::write(&path, entry)
    }

    pub fn disable() -> io::Result<()> {
        match std::fs::remove_file(entry_path()) {
            Ok(()) => Ok(()),
            Err(err) if err.kind() == io::ErrorKind::NotFound => Ok(()),
            Err(err) => Err(err),
        }
    }
}

#[cfg(target_os = "windows")]
mod imp {
    use super::*;

    const RUN_KEY: &str = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";

    pub fn is_enabled() -> bool {
        windows_registry::CURRENT_USER
            .open(RUN_KEY)
            .and_then(|key| key.get_value(AUTOSTART_ID))
            .is_ok()
    }

    pub fn enable() -> io::Result<()> {
        let Some(exe) = std::env::current_exe().ok() else {
            return Err(io::Error::other("cannot resolve own executable path"));
        };

        let run = windows_registry::CURRENT_USER
            .create(RUN_KEY)
            .map_err(|err| io::Error::other(err.to_string()))?;
        run.set_string(AUTOSTART_ID, exe.to_string_lossy().as_ref())
            .map_err(|err| io::Error::other(err.to_string()))
    }

    pub fn disable() -> io::Result<()> {
        let run = windows_registry::CURRENT_USER
            .open(RUN_KEY)
            .map_err(|err| io::Error::other(err.to_string()))?;
        match run.remove_value(AUTOSTART_ID) {
            Ok(()) => Ok(()),
            Err(err) if err.code().0 == 2 /* ERROR_FILE_NOT_FOUND */ => Ok(()),
            Err(err) => Err(io::Error::other(err.to_string())),
        }
    }
}

pub fn is_enabled() -> bool {
    imp::is_enabled()
}

/// Idempotent in both directions; every flip is logged by the caller.
pub fn set(enabled: bool) -> io::Result<()> {
    if enabled {
        imp::enable()
    } else {
        imp::disable()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // The real imp touches the user's config; the toggle contract
    // (idempotent disable, error on missing exe is untestable) is
    // thin enough that the manual rows cover it. What we can test
    // without touching the user's home: the plumbing maps bool → op.

    #[test]
    fn is_enabled_is_a_bool_without_panicking() {
        // On a machine without the entry this is just false — the
        // point is it never takes the daemon down.
        let _ = is_enabled();
    }
}
