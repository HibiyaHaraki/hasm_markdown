use crate::domain::{manifest, package};
use crate::domain::package::WorkspaceSession;
use crate::models::payload::{PackageStatePayload, RuntimeAssetMetadata};
use crate::AppState;
use chrono::Utc;
use std::fs;
use std::path::Path;
use tauri::Emitter;
use uuid::Uuid;

#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct AssetProgress {
    stage: String,
    percentage: f32,
}

/// [REQ-MD-03-016][REQ-MD-03-040] Asset bytes and MIME type for runtime display.
#[derive(serde::Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AssetDataPayload {
    pub bytes: Vec<u8>,
    pub mime_type: String,
}

/// [REQ-MD-03-016][REQ-MD-03-040] Read asset bytes for runtime display.
#[tauri::command]
pub fn read_asset_data(
    state: tauri::State<'_, AppState>,
    alias: String,
) -> Result<AssetDataPayload, String> {
    let active = state.workspace.lock().map_err(|_| "Failed to lock workspace state".to_string())?;
    let session = active.as_ref().ok_or_else(|| "No active workspace".to_string())?;
    let asset = session.payload.manifest.assets.get(&alias).ok_or_else(|| "Asset alias does not exist.".to_string())?;
    if asset.is_deleted {
        return Err("Asset is marked as deleted.".to_string());
    }

    let bytes = read_asset_bytes(session, asset)?;
    Ok(AssetDataPayload { bytes, mime_type: asset.mime_type.clone() })
}

fn read_asset_bytes(session: &WorkspaceSession, asset: &RuntimeAssetMetadata) -> Result<Vec<u8>, String> {
    if matches!(session.payload.target_type, crate::models::payload::TargetType::Archive)
        && asset.resolved_path.starts_with("asset-stream://") {
        let archive_path = session.payload.target_path.as_deref().ok_or_else(|| "Archive path is unavailable.".to_string())?;
        crate::services::zip_engine::read_entry_bytes(std::path::Path::new(archive_path), &asset.relative_path)
            .map_err(|error| error.to_string())
    } else {
        let path = if asset.resolved_path.is_empty() {
            session.payload.target_path.as_deref().map(std::path::PathBuf::from).unwrap_or_default().join(&asset.relative_path)
        } else {
            std::path::PathBuf::from(&asset.resolved_path)
        };
        fs::read(path).map_err(|error| error.to_string())
    }
}

/// [REQ-MD-03-013][REQ-MD-03-014][REQ-MD-03-023][REQ-MD-03-040] Register an external asset.
#[tauri::command]
pub fn register_and_bind_single_asset_path(
    state: tauri::State<'_, AppState>,
    app: tauri::AppHandle,
    source_path: String,
    custom_alias: String,
) -> Result<PackageStatePayload, String> {
    let source = Path::new(&source_path);
    if !source.is_file() {
        return Err("Selected asset file does not exist.".to_string());
    }
    let extension = source.extension().and_then(|value| value.to_str()).unwrap_or("bin").to_ascii_lowercase();
    let _ = app.emit("asset_register_progress", AssetProgress { stage: "ValidatingAlias".to_string(), percentage: 0.0 });
    let mut active = state.workspace.lock().map_err(|_| "Failed to lock workspace state".to_string())?;
    let session = active.as_mut().ok_or_else(|| "No active workspace".to_string())?;
    manifest::validate_alias(&session.payload.manifest, &custom_alias).map_err(|error| error.to_string())?;

    let asset_uuid = Uuid::new_v4().to_string();
    let relative_path = format!("assets/{asset_uuid}.{extension}");
    let metadata = fs::metadata(source).map_err(|error| error.to_string())?;
    session.payload.manifest.assets.insert(custom_alias, RuntimeAssetMetadata {
        uuid: format!("{asset_uuid}.{extension}"),
        relative_path,
        resolved_path: source_path,
        mime_type: mime_type_for_extension(&extension),
        size: metadata.len(),
        is_external: true,
        is_deleted: false,
        deleted_at: None,
    });
    let _ = app.emit("asset_register_progress", AssetProgress { stage: "GeneratingThumbnail".to_string(), percentage: 50.0 });
    package::persist_manifest(session).map_err(|error| error.to_string())?;
    let _ = app.emit("asset_register_progress", AssetProgress { stage: "Complete".to_string(), percentage: 100.0 });
    Ok(session.payload.clone())
}

/// [REQ-MD-03-022][REQ-MD-03-023][REQ-MD-03-031] Soft-delete an asset and update diagnostics.
#[tauri::command]
pub fn soft_delete_asset_mapping(
    state: tauri::State<'_, AppState>,
    app: tauri::AppHandle,
    alias: String,
) -> Result<PackageStatePayload, String> {
    let _ = app.emit("asset_delete_progress", AssetProgress { stage: "SettingDeleteFlag".to_string(), percentage: 0.0 });
    let mut active = state.workspace.lock().map_err(|_| "Failed to lock workspace state".to_string())?;
    let session = active.as_mut().ok_or_else(|| "No active workspace".to_string())?;
    let asset = session.payload.manifest.assets.get_mut(&alias).ok_or_else(|| "Asset alias does not exist.".to_string())?;
    asset.is_deleted = true;
    asset.deleted_at = Some(Utc::now().to_rfc3339());
    package::persist_manifest(session).map_err(|error| error.to_string())?;
    let (missing_assets, warnings) = package::recalculate_asset_state(session).map_err(|error| error.to_string())?;
    session.payload.missing_assets = missing_assets;
    session.payload.warnings = warnings;
    let _ = app.emit("asset_delete_progress", AssetProgress { stage: "Complete".to_string(), percentage: 100.0 });
    Ok(session.payload.clone())
}

fn mime_type_for_extension(extension: &str) -> String {
    match extension.to_ascii_lowercase().as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        "svg" => "image/svg+xml",
        "bmp" => "image/bmp",
        "avif" => "image/avif",
        "ico" => "image/x-icon",
        "pdf" => "application/pdf",
        "mp3" => "audio/mpeg",
        "wav" => "audio/wav",
        "ogg" => "audio/ogg",
        "m4a" => "audio/mp4",
        "mp4" => "video/mp4",
        "webm" => "video/webm",
        "txt" | "log" => "text/plain",
        "html" | "htm" => "text/html",
        "css" => "text/css",
        "csv" => "text/csv",
        "md" | "markdown" => "text/markdown",
        "js" | "mjs" | "cjs" | "jsx" | "ts" | "tsx" | "json" | "jsonl" | "xml" | "yaml" | "yml" | "toml" | "ini" | "cfg" | "conf" | "rs" | "py" | "c" | "h" | "cpp" | "hpp" | "java" | "go" | "sh" | "sql" => "text/plain",
        _ => "application/octet-stream",
    }.to_string()
}

#[cfg(test)]
mod tests {
    use super::{mime_type_for_extension, read_asset_bytes};
    use crate::domain::package;
    use crate::models::payload::RuntimeAssetMetadata;
    use std::io::Write;

    #[test]
    fn asset_mime_types_cover_visual_and_downloadable_files() {
        assert_eq!(mime_type_for_extension("SVG"), "image/svg+xml");
        assert_eq!(mime_type_for_extension("log"), "text/plain");
        assert_eq!(mime_type_for_extension("html"), "text/html");
        assert_eq!(mime_type_for_extension("exe"), "application/octet-stream");
    }

    #[test]
    fn archive_reads_new_external_and_saved_bytes_and_reports_missing() {
        let base = std::env::temp_dir().join(format!("hasm-asset-read-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&base).unwrap();
        let archive_path = base.join("workspace.hasmmd");
        let mut archive = zip::ZipWriter::new(std::fs::File::create(&archive_path).unwrap());
        let options = zip::write::SimpleFileOptions::default();
        archive.start_file("main.md", options).unwrap();
        archive.write_all(b"[file](asset:file)").unwrap();
        archive.start_file("assets.json", options).unwrap();
        archive.write_all(br#"{"version":"1","assets":{}}"#).unwrap();
        archive.start_file("assets/saved.bin", options).unwrap();
        archive.write_all(&[0, 255, 42]).unwrap();
        archive.finish().unwrap();
        let session = package::open_archive(&base, &archive_path).unwrap();
        let external = base.join("external.log");
        std::fs::write(&external, b"log contents").unwrap();
        let asset = RuntimeAssetMetadata { resolved_path: external.to_string_lossy().into_owned(), relative_path: "assets/new.log".into(), ..Default::default() };
        assert_eq!(read_asset_bytes(&session, &asset).unwrap(), b"log contents");
        let saved = RuntimeAssetMetadata { resolved_path: "asset-stream://package/saved.bin".into(), relative_path: "assets/saved.bin".into(), ..Default::default() };
        assert_eq!(read_asset_bytes(&session, &saved).unwrap(), [0, 255, 42]);
        std::fs::remove_file(external).unwrap();
        assert!(read_asset_bytes(&session, &asset).is_err());
        session.close().unwrap();
        std::fs::remove_dir_all(base).unwrap();
    }
}
