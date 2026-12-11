use crate::domain::lock;
use crate::domain::manifest;
use crate::models::error::PackageError;
use crate::models::payload::{AssetManifest, MissingAssetInfo, PackageStatePayload, PackageWarning, TargetType};
use crate::services::zip_engine;
use std::collections::HashSet;
use std::fs::{self, File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use uuid::Uuid;
use crate::logger::init_logger;
use log::{debug, error, info, warn};

/// [REQ-MD-01-031][REQ-MD-05-022] Active workspace state and handles.
#[derive(Debug)]
pub struct WorkspaceSession {
    pub payload: PackageStatePayload,
    pub lock_path: PathBuf,
    handles: Vec<File>,
}

impl WorkspaceSession {
    /// [REQ-MD-05-010][REQ-MD-05-011][REQ-MD-05-100] Release workspace handles.
    pub fn release_handles(&mut self) {
        self.handles.clear();
    }

    /// [REQ-MD-05-021][REQ-MD-05-100] Release handles before unlocking.
    pub fn close(self) -> Result<(), PackageError> {
        drop(self.handles);
        lock::release(&self.lock_path)
    }
}

/// [REQ-MD-01-010][REQ-MD-01-030] Mount archive metadata and resolve asset paths.
pub fn open_archive(base_path: &Path, archive_path: &Path) -> Result<WorkspaceSession, PackageError> {
    // SEQ-MD-01 / Mode A: read only main.md and assets.json; keep archive media in place.
    init_logger();
    info!("[SEQ-MD-01][IMPORT][ARCHIVE] start target={}", archive_path.display());
    if !archive_path.is_file() {
        error!("[SEQ-MD-01][IMPORT][ARCHIVE][ERROR] target missing={}", archive_path.display());
        return Err(PackageError::Io("NotFound".to_string()));
    }
    let uuid = Uuid::new_v4().to_string();
    let temp_dir = base_path.join(&uuid);
    fs::create_dir_all(&temp_dir)?;
    let (markdown, raw_manifest) = match zip_engine::read_metadata(archive_path) {
        Ok(metadata) => metadata,
        Err(error) => { let _ = fs::remove_dir_all(&temp_dir); return Err(error); }
    };
    let result = finish_mount(temp_dir.clone(), uuid, TargetType::Archive, Some(archive_path), markdown, raw_manifest, Some(archive_path));
    if result.is_err() { let _ = fs::remove_dir_all(temp_dir); }
    if result.is_ok() { info!("[SEQ-MD-01][IMPORT][ARCHIVE] metadata mounted target={}", archive_path.display()); }
    result
}

/// [REQ-MD-01-011][REQ-MD-01-013][REQ-MD-01-030] Mount folder metadata and resolve asset paths.
pub fn open_folder(base_path: &Path, folder_path: &Path) -> Result<WorkspaceSession, PackageError> {
    // SEQ-MD-01 / Mode B: mount metadata without copying the external assets directory.
    init_logger();
    info!("[SEQ-MD-01][IMPORT][FOLDER] start target={}", folder_path.display());
    if !folder_path.is_dir() {
        return Err(PackageError::InvalidTarget(format!("Workspace folder does not exist: {}", folder_path.display())));
    }
    let markdown_path = folder_path.join("main.md");
    let markdown = fs::read_to_string(&markdown_path).map_err(|_| PackageError::MissingMetadata("Missing main.md".to_string()))?;
    let raw_manifest = manifest::read_folder_manifest(folder_path)?;
    let uuid = Uuid::new_v4().to_string();
    let temp_dir = base_path.join(&uuid);
    fs::create_dir_all(&temp_dir)?;
    let result = finish_mount(temp_dir.clone(), uuid, TargetType::Folder, Some(folder_path), markdown, raw_manifest, None);
    if result.is_err() { let _ = fs::remove_dir_all(temp_dir); }
    result
}

/// [REQ-MD-01-012] Scaffold a new unbound workspace.
pub fn create_new(base_path: &Path) -> Result<WorkspaceSession, PackageError> {
    // SEQ-MD-01 / Mode C: scaffold only the local metadata and empty assets directory.
    init_logger();
    info!("[SEQ-MD-01][IMPORT][NEW] scaffold base={}", base_path.display());
    let uuid = Uuid::new_v4().to_string();
    let temp_dir = base_path.join(&uuid);
    fs::create_dir_all(temp_dir.join("assets"))?;
    finish_mount(temp_dir, uuid, TargetType::Unbound, None, "# New HASM Markdown\n\nStart editing here.\n".to_string(), r#"{"version":"1","assets":{}}"#.to_string(), None)
}

fn finish_mount(
    temp_dir: PathBuf,
    uuid: String,
    target_type: TargetType,
    target_path: Option<&Path>,
    markdown: String,
    raw_manifest: String,
    archive_path: Option<&Path>,
) -> Result<WorkspaceSession, PackageError> {
    fs::write(temp_dir.join("main.md"), &markdown)?;
    fs::write(temp_dir.join("assets.json"), &raw_manifest)?;
    fs::create_dir_all(temp_dir.join("assets"))?;
    let lock_path = temp_dir.join(".lock");
    lock::acquire(&lock_path)?;

    let archive_uuid = matches!(target_type, TargetType::Archive).then_some(uuid.as_str());
    let target_root = target_path.unwrap_or(&temp_dir);
    let manifest = manifest::parse_and_resolve(&raw_manifest, target_root, archive_uuid)?;
    debug!("[SEQ-MD-01][PATH-RESOLUTION] resolved manifest assets={} archive={}", manifest.assets.len(), archive_uuid.is_some());
    let (missing_assets, warnings) = inspect_assets(&manifest, &markdown, target_root, archive_path)?;
    if !missing_assets.is_empty() { warn!("[SEQ-MD-01][VALIDATION] missing_assets={}", missing_assets.len()); }

    let mut handles = Vec::new();
    handles.push(OpenOptions::new().read(true).write(true).open(temp_dir.join("main.md"))?);
    handles.push(OpenOptions::new().read(true).write(true).open(temp_dir.join("assets.json"))?);
    if matches!(target_type, TargetType::Folder) {
        if let Some(folder) = target_path {
            handles.push(OpenOptions::new().read(true).write(true).open(folder.join("main.md"))?);
            // An asset-free folder may have no assets.json; never create it just to hold a lock.
            let folder_manifest = folder.join("assets.json");
            if folder_manifest.is_file() {
                handles.push(OpenOptions::new().read(true).write(true).open(folder_manifest)?);
            }
        }
    }
    if let Some(path) = archive_path { handles.push(File::open(path)?); }

    Ok(WorkspaceSession {
        payload: PackageStatePayload {
            uuid,
            temp_dir_path: temp_dir.to_string_lossy().into_owned(),
            target_type,
            target_path: target_path.map(|path| path.to_string_lossy().into_owned()),
            is_loaded: true,
            is_dirty: false,
            raw_content: markdown.clone(),
            last_saved_content: markdown,
            manifest,
            missing_assets,
            warnings,
        },
        lock_path,
        handles,
    })
}

fn inspect_assets(
    manifest: &AssetManifest,
    markdown: &str,
    root: &Path,
    archive_path: Option<&Path>,
) -> Result<(Vec<MissingAssetInfo>, Vec<PackageWarning>), PackageError> {
    let archive_entries = if let Some(path) = archive_path { Some(zip_engine::list_asset_entries(path)?.into_iter().collect::<HashSet<_>>()) } else { None };
    let mut missing = Vec::new();
    let references = referenced_asset_aliases(markdown);
    for (alias, asset) in &manifest.assets {
        let exists = if !asset.resolved_path.is_empty() && !asset.resolved_path.starts_with("asset-stream://") {
            Path::new(&asset.resolved_path).is_file()
        } else if let Some(entries) = &archive_entries { entries.contains(&asset.relative_path) } else { root.join(&asset.relative_path).is_file() };
        if references.iter().any(|(reference, _)| reference == alias) && (!exists || asset.is_deleted) {
            missing.push(MissingAssetInfo { alias: alias.clone(), expected_relative_path: asset.relative_path.clone(), referenced_lines: references.iter().filter_map(|(reference, line)| (reference == alias).then_some(*line)).collect() });
        }
    }
    for (alias, lines) in references.iter().filter(|(alias, _)| !manifest.assets.contains_key(alias)).fold(std::collections::HashMap::<String, Vec<usize>>::new(), |mut result, (alias, line)| { result.entry(alias.clone()).or_default().push(*line); result }) {
        missing.push(MissingAssetInfo { alias, expected_relative_path: String::new(), referenced_lines: lines });
    }
    let warnings = Vec::new();
    Ok((missing, warnings))
}

/// [REQ-MD-03-031][REQ-MD-03-032] Recalculate referenced asset diagnostics.
pub fn recalculate_asset_state(session: &WorkspaceSession) -> Result<(Vec<MissingAssetInfo>, Vec<PackageWarning>), PackageError> {
    let root = session.payload.target_path.as_deref().map(Path::new).unwrap_or_else(|| Path::new(&session.payload.temp_dir_path));
    let archive_path = matches!(session.payload.target_type, crate::models::payload::TargetType::Archive)
        .then(|| Path::new(session.payload.target_path.as_deref().unwrap_or("")));
    inspect_assets(&session.payload.manifest, &session.payload.raw_content, root, archive_path)
}

/// [REQ-MD-03-020][REQ-MD-03-021] Find asset references and their line numbers.
pub fn referenced_asset_aliases(markdown: &str) -> Vec<(String, usize)> {
    markdown.lines().enumerate().flat_map(|(index, line)| {
        let mut result = Vec::new();
        let mut remainder = line;
        while let Some(start) = remainder.find("asset:") {
            let value = &remainder[start + 6..];
            let end = value.find(|character: char| character == ')' || character.is_whitespace()).unwrap_or(value.len());
            if end > 0 { result.push((value[..end].to_string(), index + 1)); }
            remainder = &value[end..];
            if end == 0 { break; }
        }
        result
    }).collect()
}

/// [REQ-MD-03-022][REQ-MD-04-040] Persist the local workspace manifest.
pub fn persist_manifest(session: &WorkspaceSession) -> Result<(), PackageError> {
    let path = Path::new(&session.payload.temp_dir_path).join("assets.json");
    let temporary_path = path.with_extension("json.tmp");
    let content = manifest::portable_json(&session.payload.manifest)?;
    let mut file = File::create(&temporary_path)?;
    file.write_all(content.as_bytes())?;
    file.flush()?;
    file.sync_all()?;
    fs::rename(temporary_path, path)?;
    Ok(())
}

/// [REQ-MD-02-023] Atomically write the local Markdown buffer.
pub fn write_markdown(session: &WorkspaceSession, markdown: &str) -> Result<(), PackageError> {
    let path = Path::new(&session.payload.temp_dir_path).join("main.md");
    let temporary_path = path.with_extension("md.tmp");
    let mut file = File::create(&temporary_path)?;
    file.write_all(markdown.as_bytes())?;
    file.flush()?;
    file.sync_all()?;
    fs::rename(temporary_path, path)?;
    Ok(())
}

/// [REQ-MD-05-020][REQ-MD-05-030] Clean local workspace files while retaining the lock.
pub fn cleanup_local_workspace(session: &WorkspaceSession) -> Result<(), PackageError> {
    let root = Path::new(&session.payload.temp_dir_path);
    for entry in fs::read_dir(root)? {
        let path = entry?.path();
        if path.file_name().and_then(|name| name.to_str()) == Some(".lock") { continue; }
        if path.is_dir() { fs::remove_dir_all(path)?; } else { fs::remove_file(path)?; }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::{create_new, open_archive, write_markdown, WorkspaceSession};
    use crate::models::payload::{AssetManifest, PackageStatePayload, TargetType};
    use std::fs::File;
    use std::io::Write;
    use zip::write::SimpleFileOptions;
    use zip::ZipWriter;

    #[test]
    fn new_workspace_scaffolds_empty_local_assets() {
        let base = std::env::temp_dir().join(format!("hasm-new-workspace-{}", uuid::Uuid::new_v4()));
        let session = create_new(&base).expect("workspace scaffold should succeed");
        let workspace = std::path::PathBuf::from(&session.payload.temp_dir_path);
        assert!(session.payload.is_loaded);
        assert!(matches!(session.payload.target_type, TargetType::Unbound));
        assert!(session.payload.target_path.is_none());
        assert_eq!(std::fs::read_to_string(workspace.join("main.md")).unwrap(), session.payload.raw_content);
        let manifest: AssetManifest = serde_json::from_slice(&std::fs::read(workspace.join("assets.json")).unwrap()).unwrap();
        assert!(manifest.assets.is_empty());
        assert_eq!(std::fs::read_dir(workspace.join("assets")).unwrap().count(), 0);
        session.close().unwrap();
        std::fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn new_workspace_rejects_file_as_base_without_modifying_it() {
        let base = std::env::temp_dir().join(format!("hasm-new-workspace-file-{}", uuid::Uuid::new_v4()));
        std::fs::write(&base, "preserve").unwrap();
        assert!(create_new(&base).is_err());
        assert_eq!(std::fs::read_to_string(&base).unwrap(), "preserve");
        std::fs::remove_file(base).unwrap();
    }

    #[test]
    fn open_archive_reports_not_found_without_creating_temp_workspace() {
        let base = std::env::temp_dir().join(format!("hasm-seq-md-01-{}", std::process::id()));
        let missing = base.join("missing.hasmmd");
        let result = open_archive(&base, &missing);
        assert!(result.is_err());
        assert_eq!(result.unwrap_err().to_string(), "NotFound");
        assert!(!base.join("missing.hasmmd").exists());
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn archive_import_extracts_metadata_only_and_resolves_stream_paths() {
        let base = std::env::temp_dir().join(format!("hasm-seq-md-01-selective-{}", std::process::id()));
        let archive_path = base.join("selective.hasmmd");
        std::fs::create_dir_all(&base).unwrap();
        let file = File::create(&archive_path).unwrap();
        let mut archive = ZipWriter::new(file);
        let options = SimpleFileOptions::default();
        archive.start_file("main.md", options).unwrap();
        archive.write_all(b"# Selective\n").unwrap();
        archive.start_file("assets.json", options).unwrap();
        archive.write_all(br#"{"version":"1","assets":{"hero":{"uuid":"hero.png","relativePath":"assets/hero.png"},"second":{"uuid":"second.png","relativePath":"assets/second.png"}}}"#).unwrap();
        archive.start_file("assets/hero.png", options).unwrap();
        archive.write_all(b"heavy-media").unwrap();
        archive.start_file("assets/second.png", options).unwrap();
        archive.write_all(b"second-media").unwrap();
        archive.finish().unwrap();

        let session = open_archive(&base, &archive_path).unwrap();
        let temp_dir = std::path::PathBuf::from(&session.payload.temp_dir_path);
        assert!(temp_dir.join("main.md").is_file());
        assert!(temp_dir.join("assets.json").is_file());
        assert!(!temp_dir.join("assets/hero.png").exists());
        assert_eq!(session.payload.manifest.assets["hero"].resolved_path, format!("asset-stream://{}/hero.png", session.payload.uuid));
        assert_eq!(session.payload.manifest.assets.len(), 2);
        session.close().unwrap();
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn local_autosave_atomically_replaces_utf8_markdown() {
        let base = std::env::temp_dir().join(format!("hasm-seq-md-02-atomic-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        let markdown_path = base.join("main.md");
        std::fs::write(&markdown_path, "old").unwrap();
        let session = WorkspaceSession {
            payload: PackageStatePayload {
                uuid: "test".to_string(),
                temp_dir_path: base.to_string_lossy().into_owned(),
                target_type: TargetType::Unbound,
                target_path: None,
                is_loaded: true,
                is_dirty: true,
                raw_content: "old".to_string(),
                last_saved_content: "old".to_string(),
                manifest: AssetManifest::default(),
                missing_assets: Vec::new(),
                warnings: Vec::new(),
            },
            lock_path: base.join(".lock"),
            handles: Vec::new(),
        };

        write_markdown(&session, "日本語\nasset:second").unwrap();

        assert_eq!(std::fs::read_to_string(&markdown_path).unwrap(), "日本語\nasset:second");
        assert!(!base.join("main.md.tmp").exists());
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn local_autosave_preserves_existing_markdown_when_temp_write_fails() {
        let base = std::env::temp_dir().join(format!("hasm-seq-md-02-failure-{}", std::process::id()));
        std::fs::create_dir_all(&base).unwrap();
        let markdown_path = base.join("main.md");
        std::fs::write(&markdown_path, "keep me").unwrap();
        std::fs::create_dir(base.join("main.md.tmp")).unwrap();
        let session = WorkspaceSession {
            payload: PackageStatePayload {
                uuid: "test".to_string(),
                temp_dir_path: base.to_string_lossy().into_owned(),
                target_type: TargetType::Unbound,
                target_path: None,
                is_loaded: true,
                is_dirty: true,
                raw_content: "keep me".to_string(),
                last_saved_content: "keep me".to_string(),
                manifest: AssetManifest::default(),
                missing_assets: Vec::new(),
                warnings: Vec::new(),
            },
            lock_path: base.join(".lock"),
            handles: Vec::new(),
        };

        assert!(write_markdown(&session, "new content").is_err());
        assert_eq!(std::fs::read_to_string(&markdown_path).unwrap(), "keep me");
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn folder_mount_keeps_assets_external_and_resolves_absolute_paths() {
        let base = std::env::temp_dir().join(format!("hasm-seq-md-01-folder-{}", std::process::id()));
        let folder = base.join("workspace");
        std::fs::create_dir_all(folder.join("assets")).unwrap();
        std::fs::write(folder.join("main.md"), "# Folder\n\n![note](asset:note)\n").unwrap();
        std::fs::write(folder.join("assets.json"), br#"{"version":"1","assets":{"note":{"uuid":"note.txt","relativePath":"assets/note.txt"}}}"#).unwrap();
        std::fs::write(folder.join("assets/note.txt"), "external asset\n").unwrap();

        let session = super::open_folder(&base, &folder).unwrap();
        let resolved = &session.payload.manifest.assets["note"].resolved_path;
        assert!(resolved.ends_with("assets/note.txt"));
        assert!(std::path::Path::new(resolved).is_absolute());
        assert!(!std::path::Path::new(&session.payload.temp_dir_path).join("assets/note.txt").exists());
        session.close().unwrap();
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn folder_mount_without_assets_json_opens_with_empty_manifest() {
        let base = std::env::temp_dir().join(format!("hasm-seq-md-01-no-manifest-{}", std::process::id()));
        let folder = base.join("FACT").join("entity");
        std::fs::create_dir_all(folder.join("assets")).unwrap();
        std::fs::write(folder.join("main.md"), "---\nentity_type: FACT\n---\n\nNotes\n").unwrap();

        let session = super::open_folder(&base.join("local"), &folder).unwrap();
        assert!(session.payload.manifest.assets.is_empty());
        assert!(session.payload.missing_assets.is_empty());
        assert_eq!(session.payload.raw_content, "---\nentity_type: FACT\n---\n\nNotes\n");
        assert!(!folder.join("assets.json").exists());
        session.close().unwrap();
        let _ = std::fs::remove_dir_all(base);
    }

    #[test]
    fn deleted_referenced_assets_are_missing_with_line_numbers() {
        let manifest = AssetManifest {
            version: "1".to_string(),
            assets: [("deleted".to_string(), crate::models::payload::RuntimeAssetMetadata {
                is_deleted: true,
                relative_path: "assets/deleted.png".to_string(),
                ..Default::default()
            })].into_iter().collect(),
        };
        let (missing, _) = super::inspect_assets(&manifest, "# Doc\n![asset](asset:deleted)\n", std::path::Path::new("."), None).unwrap();
        assert_eq!(missing[0].alias, "deleted");
        assert_eq!(missing[0].referenced_lines, vec![2]);
    }

    #[test]
    fn cleanup_local_workspace_removes_buffers_but_keeps_lock() {
        let base = std::env::temp_dir().join(format!("hasm-seq-md-05-cleanup-{}", std::process::id()));
        std::fs::create_dir_all(base.join("assets")).unwrap();
        std::fs::write(base.join("main.md"), "temporary").unwrap();
        std::fs::write(base.join("assets.json"), "{}").unwrap();
        std::fs::write(base.join(".lock"), "{}").unwrap();
        let session = WorkspaceSession {
            payload: PackageStatePayload { uuid: "cleanup".to_string(), temp_dir_path: base.to_string_lossy().into_owned(), target_type: TargetType::Unbound, target_path: None, is_loaded: true, is_dirty: false, raw_content: String::new(), last_saved_content: String::new(), manifest: AssetManifest::default(), missing_assets: Vec::new(), warnings: Vec::new() },
            lock_path: base.join(".lock"),
            handles: Vec::new(),
        };
        super::cleanup_local_workspace(&session).unwrap();
        assert!(base.join(".lock").exists());
        assert!(!base.join("main.md").exists());
        assert!(!base.join("assets").exists());
        let _ = std::fs::remove_dir_all(base);
    }
}
