// Desktop shell for Voxel Realms. The window opens the bundled server picker (apps/launcher); choosing a server navigates the window to that
// server's own web client, so the game is always current. This shell adds what a browser tab cannot: no ugly menu bar (shortcuts are injected
// into every page instead), and a signed auto-updater for the app itself (checked on launch, and from the picker's "Check for updates").
use serde::Serialize;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_updater::UpdaterExt;

#[derive(Serialize)]
struct UpdateInfo {
    version: String,
    notes: String,
}

// Keyboard shortcuts that used to live in the native menu: Ctrl/Cmd+Shift+S = switch server, F11 = fullscreen (Ctrl/Cmd+R reloads natively).
fn shortcuts_script() -> String {
    let launcher = if cfg!(windows) { "http://tauri.localhost/" } else { "tauri://localhost/" };
    format!(
        "(()=>{{const L='{launcher}#pick';addEventListener('keydown',e=>{{\
         if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='s'){{e.preventDefault();location.href=L;}}\
         else if(e.key==='F11'){{e.preventDefault();document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();}}\
         }},true);}})();"
    )
}

#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
async fn check_update(app: AppHandle) -> Result<Option<UpdateInfo>, String> {
    let u = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    Ok(u.map(|u| UpdateInfo { version: u.version.clone(), notes: u.body.clone().unwrap_or_default() }))
}

#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    do_install(app).await
}

async fn do_install(app: AppHandle) -> Result<(), String> {
    let Some(u) = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())? else { return Ok(()) };
    u.download_and_install(|_, _| {}, || {}).await.map_err(|e| e.to_string())?;
    app.restart()
}

// On launch: if a newer signed release exists, ask once (native dialog, works even after the window has navigated to a game server).
async fn startup_check(app: AppHandle) {
    let Ok(updater) = app.updater() else { return };
    let Ok(Some(u)) = updater.check().await else { return };
    let notes = u.body.clone().unwrap_or_default();
    let msg = format!("Voxel Realms {} is available (you have {}).\n\n{}", u.version, u.current_version, notes.chars().take(600).collect::<String>());
    let a = app.clone();
    app.dialog()
        .message(msg)
        .title("Update available")
        .kind(MessageDialogKind::Info)
        .buttons(MessageDialogButtons::OkCancelCustom("Update now".into(), "Later".into()))
        .show(move |yes| {
            if yes {
                tauri::async_runtime::spawn(async move {
                    if let Err(e) = do_install(a.clone()).await {
                        a.dialog().message(format!("Update failed: {e}")).title("Voxel Realms").kind(MessageDialogKind::Error).show(|_| {});
                    }
                });
            }
        });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![app_version, check_update, install_update])
        .setup(|app| {
            // Window is built here (not in tauri.conf.json) so the shortcut script is injected into every page, including remote game servers.
            let win = WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("Voxel Realms")
                .inner_size(1280.0, 800.0)
                .min_inner_size(800.0, 520.0)
                .center()
                .initialization_script(shortcuts_script())
                .build()?;
            // No menu bar on Windows/Linux. macOS keeps the default app menu (it carries Cmd+Q, copy/paste and window controls).
            #[cfg(not(target_os = "macos"))]
            {
                let _ = win.remove_menu();
                let _ = app.remove_menu();
            }
            let _ = &win;
            let h = app.handle().clone();
            tauri::async_runtime::spawn(startup_check(h));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running Voxel Realms");
}
