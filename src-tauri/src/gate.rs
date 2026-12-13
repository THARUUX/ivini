use base64::{engine::general_purpose, Engine as _};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use std::process::Command;
use std::sync::Mutex;

pub const DEFAULT_GATE_URL: &str = "https://ivini.tharuux.lk/ivini-gate.json";
pub const DEFAULT_DOWNLOAD_URL: &str = "https://ivini.tharuux.lk/#download";
const APP_ID: &str = "com.ivini.studio";
const EXPECTED_SECURITY_KEY: &str = "IVINI-FREE-2026-V1";
const MIN_ISSUED_AT: u64 = 1765580000;

// Ed25519 public key (private signing key lives outside the app in scripts/sign-gate.mjs -> secrets/)
const PUBLIC_KEY_BYTES: [u8; 32] = [
    47, 209, 92, 53, 131, 91, 76, 182, 114, 133, 185, 30, 242, 210, 68, 210,
    15, 113, 5, 107, 138, 80, 1, 13, 180, 23, 6, 232, 18, 170, 84, 23,
];

pub struct AppGateState(pub Mutex<bool>);

impl Default for AppGateState {
    fn default() -> Self {
        Self(Mutex::new(false))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct GateManifest {
    app_id: String,
    security_key: String,
    min_version: String,
    latest_version: String,
    status: String,
    license_mode: String,
    message: String,
    download_url: String,
    issued_at: u64,
    signature: String,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GateStatusResponse {
    pub allowed: bool,
    pub reason: String,
    pub message: String,
    pub download_url: String,
    pub latest_version: String,
    pub current_version: String,
    pub license_mode: String,
}

fn parse_semver(v: &str) -> (u32, u32, u32) {
    let clean = v.trim().trim_start_matches('v');
    let mut parts = clean.split('.');
    let major = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let minor = parts.next().and_then(|s| s.parse().ok()).unwrap_or(0);
    let patch = parts
        .next()
        .and_then(|s| s.split('-').next())
        .and_then(|s| s.parse().ok())
        .unwrap_or(0);
    (major, minor, patch)
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (x, y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn is_trusted_download_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    let check_prefix = |base: &str| {
        if let Some(rest) = trimmed.strip_prefix(base) {
            rest.is_empty() || rest.starts_with('/') || rest.starts_with('#') || rest.starts_with('?')
        } else {
            false
        }
    };
    check_prefix("https://ivini.tharuux.lk") || check_prefix("https://github.com/THARUUX/ivini")
}

fn safe_download_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if is_trusted_download_url(trimmed) {
        trimmed.to_string()
    } else {
        DEFAULT_DOWNLOAD_URL.to_string()
    }
}

pub fn verify_manifest_json(json_str: &str, current_version: &str) -> GateStatusResponse {
    let blocked = |reason: &str, message: String, download_url: String, latest_version: String, license_mode: String| {
        GateStatusResponse {
            allowed: false,
            reason: reason.to_string(),
            message,
            download_url,
            latest_version,
            current_version: current_version.to_string(),
            license_mode,
        }
    };

    let Ok(manifest) = serde_json::from_str::<GateManifest>(json_str) else {
        return blocked(
            "invalid_manifest",
            "Security verification failed: invalid response from ivini.tharuux.lk. Please download the latest version.".into(),
            DEFAULT_DOWNLOAD_URL.into(),
            current_version.into(),
            "unknown".into(),
        );
    };

    // Never trust unverified URLs or messages before Ed25519 signature verification succeeds!
    let Ok(verifying_key) = VerifyingKey::from_bytes(&PUBLIC_KEY_BYTES) else {
        return blocked(
            "internal_key_error",
            "Internal verification key error.".into(),
            DEFAULT_DOWNLOAD_URL.into(),
            current_version.into(),
            "unknown".into(),
        );
    };

    let Ok(sig_bytes) = general_purpose::STANDARD.decode(manifest.signature.trim()) else {
        return blocked(
            "invalid_signature",
            "Security signature could not be decoded. Please download the latest official release.".into(),
            DEFAULT_DOWNLOAD_URL.into(),
            current_version.into(),
            "unknown".into(),
        );
    };

    let Ok(signature) = Signature::from_slice(&sig_bytes) else {
        return blocked(
            "invalid_signature",
            "Malformed cryptographic signature. Please download the latest official release.".into(),
            DEFAULT_DOWNLOAD_URL.into(),
            current_version.into(),
            "unknown".into(),
        );
    };

    let canonical = format!(
        "{}|{}|{}|{}|{}|{}|{}|{}|{}",
        manifest.app_id,
        manifest.security_key,
        manifest.min_version,
        manifest.latest_version,
        manifest.status,
        manifest.license_mode,
        manifest.message,
        manifest.download_url,
        manifest.issued_at
    );

    if verifying_key.verify(canonical.as_bytes(), &signature).is_err() {
        return blocked(
            "signature_mismatch",
            "Cryptographic signature verification failed. This build or server response cannot be trusted.".into(),
            DEFAULT_DOWNLOAD_URL.into(),
            current_version.into(),
            "unknown".into(),
        );
    }

    // Signature verified — safe to inspect signed fields
    let download_url = safe_download_url(&manifest.download_url);

    if manifest.app_id != APP_ID {
        return blocked(
            "app_id_mismatch",
            "Application ID mismatch. Please download the official build.".into(),
            download_url,
            manifest.latest_version,
            manifest.license_mode,
        );
    }

    if manifest.issued_at < MIN_ISSUED_AT {
        return blocked(
            "manifest_expired",
            "Security manifest is outdated. Please download the latest version.".into(),
            download_url,
            manifest.latest_version,
            manifest.license_mode,
        );
    }

    if !constant_time_eq(manifest.security_key.as_bytes(), EXPECTED_SECURITY_KEY.as_bytes()) {
        return blocked(
            "security_key_mismatch",
            manifest.message,
            download_url,
            manifest.latest_version,
            manifest.license_mode,
        );
    }

    if manifest.status != "active" {
        return blocked(
            "app_disabled",
            manifest.message,
            download_url,
            manifest.latest_version,
            manifest.license_mode,
        );
    }

    if parse_semver(current_version) < parse_semver(&manifest.min_version) {
        return blocked(
            "update_required",
            format!(
                "Version v{} is no longer supported (minimum required: v{}). Please download the latest version.",
                current_version, manifest.min_version
            ),
            download_url,
            manifest.latest_version,
            manifest.license_mode,
        );
    }

    GateStatusResponse {
        allowed: true,
        reason: "verified".into(),
        message: manifest.message,
        download_url,
        latest_version: manifest.latest_version,
        current_version: current_version.to_string(),
        license_mode: manifest.license_mode,
    }
}

fn gate_url() -> String {
    #[cfg(debug_assertions)]
    if let Ok(custom) = std::env::var("IVINI_GATE_URL") {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return trimmed.to_string();
        }
    }
    DEFAULT_GATE_URL.to_string()
}

fn apply_no_window(cmd: &mut Command) -> &mut Command {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

fn fetch_remote_manifest() -> Result<String, String> {
    let url = gate_url();

    #[cfg(not(debug_assertions))]
    let curl_args = ["-fsS", "--max-time", "8", "--proto", "=https", "--tlsv1.2", &url];
    #[cfg(debug_assertions)]
    let curl_args = ["-fsS", "--max-time", "8", &url];

    let mut last_err = String::new();
    let mut curl_cmd = Command::new("curl");
    curl_cmd.args(curl_args);
    apply_no_window(&mut curl_cmd);
    if let Ok(out) = curl_cmd.output() {
        if out.status.success() {
            return Ok(String::from_utf8_lossy(&out.stdout).to_string());
        }
        let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
        if !err.is_empty() {
            last_err = err;
        }
    }

    #[cfg(target_os = "windows")]
    {
        let ps_cmd = format!(
            "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; (Invoke-WebRequest -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 8 -Uri '{}').Content",
            url.replace('\'', "''")
        );
        let mut ps = Command::new("powershell");
        ps.args(["-NoProfile", "-Command", &ps_cmd]);
        apply_no_window(&mut ps);
        if let Ok(out) = ps.output() {
            if out.status.success() {
                return Ok(String::from_utf8_lossy(&out.stdout).to_string());
            }
        }
    }

    if last_err.is_empty() {
        Err("Could not reach ivini.tharuux.lk for security verification.".into())
    } else {
        Err(last_err)
    }
}

#[tauri::command]
pub async fn verify_app_gate(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppGateState>,
) -> Result<GateStatusResponse, String> {
    let current_version = app.package_info().version.to_string();
    let res = tauri::async_runtime::spawn_blocking(move || match fetch_remote_manifest() {
        Ok(body) => verify_manifest_json(&body, &current_version),
        Err(err) => GateStatusResponse {
            allowed: false,
            reason: "unreachable".into(),
            message: format!(
                "Unable to verify security key with ivini.tharuux.lk ({}). Connect to the internet or download the latest version.",
                err
            ),
            download_url: DEFAULT_DOWNLOAD_URL.into(),
            latest_version: current_version.clone(),
            current_version,
            license_mode: "unknown".into(),
        },
    })
    .await
    .map_err(|e| format!("Gate task failed: {}", e))?;

    if let Ok(mut guard) = state.0.lock() {
        *guard = res.allowed;
    }

    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_unsigned_or_tampered_manifest() {
        let bad = r#"{
            "appId": "com.ivini.studio",
            "securityKey": "IVINI-FREE-2026-V1",
            "minVersion": "1.1.0",
            "latestVersion": "1.1.0",
            "status": "active",
            "licenseMode": "free",
            "message": "Fake",
            "downloadUrl": "https://ivini.tharuux.lk.evil.com/payload.exe",
            "issuedAt": 1765580000,
            "signature": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=="
        }"#;
        let res = verify_manifest_json(bad, "1.1.0");
        assert!(!res.allowed);
        assert_eq!(res.reason, "signature_mismatch");
        assert_eq!(res.download_url, DEFAULT_DOWNLOAD_URL);
    }

    #[test]
    fn blocks_domain_prefix_bypass_urls() {
        assert!(is_trusted_download_url("https://ivini.tharuux.lk/#download"));
        assert!(is_trusted_download_url("https://github.com/THARUUX/ivini/releases"));
        assert!(!is_trusted_download_url("https://ivini.tharuux.lk.evil.com/bad.exe"));
        assert!(!is_trusted_download_url("https://github.com/THARUUX/ivini-evil"));
    }

    #[test]
    fn verifies_signed_manifest_from_public_repo() {
        let manifest_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../lumen-portfolio/public/ivini-gate.json");
        let raw = std::fs::read_to_string(manifest_path).expect("ivini-gate.json present");
        let res = verify_manifest_json(&raw, "1.1.0");
        assert!(res.allowed, "expected manifest to verify, got: {} - {}", res.reason, res.message);
    }

    #[test]
    fn rejects_outdated_client_version() {
        let manifest_path = concat!(env!("CARGO_MANIFEST_DIR"), "/../lumen-portfolio/public/ivini-gate.json");
        let raw = std::fs::read_to_string(manifest_path).expect("ivini-gate.json present");
        let res = verify_manifest_json(&raw, "1.0.0");
        assert!(!res.allowed);
        assert_eq!(res.reason, "update_required");
    }
}
