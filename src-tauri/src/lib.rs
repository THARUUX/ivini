mod gate;

use base64::{engine::general_purpose, Engine as _};
use gate::{is_trusted_download_url, verify_app_gate, AppGateState, DEFAULT_DOWNLOAD_URL};
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Read;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use tauri::Emitter;

const EXPAND_PY: &str = r#"
import sys, os, json, numpy as np
from PIL import Image, ImageFilter

in_p, out_p = sys.argv[1], sys.argv[2]
t, b, l, r = float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6])
f = int(sys.argv[7]) if len(sys.argv) > 7 else 32

img = Image.open(in_p).convert("RGB")
w, h = img.size
pt, pb = int(round(h * t / 100.0)), int(round(h * b / 100.0))
pl, pr = int(round(w * l / 100.0)), int(round(w * r / 100.0))
nw, nh = w + pl + pr, h + pt + pb

if nw == w and nh == h:
    img.save(out_p, quality=95)
    print(json.dumps({"orig_w": w, "orig_h": h, "new_w": nw, "new_h": nh}))
    sys.exit(0)

arr = np.array(img, dtype=np.float32)
padded = np.pad(arr, ((pt, pb), (pl, pr), (0, 0)), mode="edge")
base_canvas = Image.fromarray(np.clip(padded, 0, 255).astype(np.uint8))

mask_arr = np.zeros((nh, nw), dtype=np.uint8)
mask_arr[:, :] = 255
mask_arr[pt:pt + h, pl:pl + w] = 0
mask_img = Image.fromarray(mask_arr, mode="L")

def resolve_lama_model():
    candidates = [
        os.path.expanduser("~/.local/share/ivini/models/lama_fp32.onnx"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "ivini", "models", "lama_fp32.onnx"),
        os.path.expanduser("~/Library/Application Support/ivini/models/lama_fp32.onnx"),
    ]
    for p in candidates:
        if p and os.path.exists(p):
            return p
    return ""

model_path = resolve_lama_model()
if model_path:
    try:
        import onnxruntime as ort
        sess = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
        img_512 = base_canvas.resize((512, 512), Image.Resampling.LANCZOS)
        mask_512 = mask_img.resize((512, 512), Image.Resampling.NEAREST)
        img_in = np.transpose(np.asarray(img_512, dtype=np.float32) / 255.0, (2, 0, 1))[None, ...]
        mask_in = (np.asarray(mask_512, dtype=np.float32) > 127).astype(np.float32)[None, None, ...]
        out = sess.run(["output"], {"image": img_in, "mask": mask_in})[0]
        out_hwc = np.transpose(np.clip(out[0], 0, 255), (1, 2, 0)).astype(np.uint8)
        inpainted = Image.fromarray(out_hwc).resize((nw, nh), Image.Resampling.LANCZOS)
        blend_mask = mask_img.filter(ImageFilter.GaussianBlur(radius=max(4, min(32, f // 2))))
        res = Image.composite(inpainted, base_canvas, blend_mask)
        res.paste(img, (pl, pt))
    except Exception:
        res = base_canvas
        res.paste(img, (pl, pt))
else:
    blurred = base_canvas.filter(ImageFilter.GaussianBlur(radius=max(8, min(28, f))))
    feather_mask = mask_img.filter(ImageFilter.GaussianBlur(radius=max(4, f // 2)))
    res = Image.composite(blurred, base_canvas, feather_mask)
    res.paste(img, (pl, pt))

res.save(out_p, quality=95)
print(json.dumps({"orig_w": w, "orig_h": h, "new_w": nw, "new_h": nh}))
"#;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CpuSpec {
    model: String,
    cores: u32,
    threads: u32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct GpuSpec {
    name: String,
    vendor: String,
    vram_mb: u32,
    #[serde(rename = "type")]
    gpu_type: String,
    driver: String,
    vulkan_version: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RamSpec {
    total_gb: f64,
    available_gb: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HardwareSpec {
    platform: String,
    cpu: CpuSpec,
    gpus: Vec<GpuSpec>,
    ram: RamSpec,
    recommended_tier: String,
    tier_reason: String,
}

#[derive(Serialize, Deserialize)]
pub struct Dimensions {
    width: u32,
    height: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessResult {
    result_data_url: String,
    elapsed_sec: f64,
    original_dimensions: Dimensions,
    target_dimensions: Dimensions,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProcessProgressEvent {
    task_id: String,
    progress: u32,
    stage: String,
}

fn emit_progress(app: &tauri::AppHandle, task_id: Option<&str>, progress: u32, stage: &str) {
    if let Some(id) = task_id {
        let _ = app.emit(
            "process-progress",
            ProcessProgressEvent {
                task_id: id.to_string(),
                progress: progress.min(100),
                stage: stage.to_string(),
            },
        );
    }
}

fn make_temp_dir() -> Result<PathBuf, String> {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("ivini-{}", ts));
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn apply_no_window(cmd: &mut Command) -> &mut Command {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    cmd
}

fn python_bin() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        "python"
    }
    #[cfg(not(target_os = "windows"))]
    {
        "python3"
    }
}

fn save_input_image(data_url: &str, dest: &PathBuf) -> Result<(), String> {
    if data_url.starts_with("data:") {
        let b64 = data_url
            .split_once(',')
            .ok_or("Invalid data URL")?
            .1;
        let bytes = general_purpose::STANDARD
            .decode(b64)
            .map_err(|e| format!("Base64 decode error: {}", e))?;
        fs::write(dest, bytes).map_err(|e| e.to_string())?;
        Ok(())
    } else if data_url.starts_with("http://") || data_url.starts_with("https://") {
        let mut cmd = Command::new("curl");
        cmd.args(["-sL", data_url, "-o", dest.to_str().unwrap_or("")]);
        apply_no_window(&mut cmd);
        let status = cmd
            .status()
            .map_err(|e| format!("curl error: {}", e))?;
        if !status.success() {
            return Err("Failed to fetch remote sample image".into());
        }
        Ok(())
    } else {
        Err("Unsupported image source format".into())
    }
}

fn get_dimensions(path: &PathBuf) -> Dimensions {
    let script = "from PIL import Image; import sys, json; im=Image.open(sys.argv[1]); print(json.dumps({'width': im.width, 'height': im.height}))";
    let mut cmd = Command::new(python_bin());
    cmd.args(["-c", script, path.to_str().unwrap_or("")]);
    apply_no_window(&mut cmd);
    if let Ok(out) = cmd.output() {
        if let Ok(dims) = serde_json::from_slice::<Dimensions>(&out.stdout) {
            return dims;
        }
    }
    Dimensions { width: 0, height: 0 }
}

fn resolve_upscayl_paths() -> Result<(PathBuf, PathBuf), String> {
    if let (Ok(bin), Ok(models)) = (
        std::env::var("IVINI_UPSCAYL_BIN"),
        std::env::var("IVINI_UPSCAYL_MODELS"),
    ) {
        let bp = PathBuf::from(bin);
        let mp = PathBuf::from(models);
        if bp.is_file() && mp.is_dir() {
            return Ok((bp, mp));
        }
    }

    let bin_name = if cfg!(target_os = "windows") {
        "upscayl-bin.exe"
    } else {
        "upscayl-bin"
    };

    let mut candidates: Vec<(PathBuf, PathBuf)> = Vec::new();

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push((dir.join(bin_name), dir.join("models")));
            candidates.push((
                dir.join("resources").join("bin").join(bin_name),
                dir.join("resources").join("models"),
            ));
            if let Some(parent) = dir.parent() {
                candidates.push((
                    parent.join("Resources").join("bin").join(bin_name),
                    parent.join("Resources").join("models"),
                ));
            }
        }
    }

    #[cfg(target_os = "linux")]
    {
        let home = std::env::var("HOME").unwrap_or_default();
        candidates.push((
            PathBuf::from("/var/lib/flatpak/app/org.upscayl.Upscayl/current/active/files/upscayl/resources/bin/upscayl-bin"),
            PathBuf::from("/var/lib/flatpak/app/org.upscayl.Upscayl/current/active/files/upscayl/resources/models"),
        ));
        if !home.is_empty() {
            candidates.push((
                PathBuf::from(&home).join(".local/share/flatpak/app/org.upscayl.Upscayl/current/active/files/upscayl/resources/bin/upscayl-bin"),
                PathBuf::from(&home).join(".local/share/flatpak/app/org.upscayl.Upscayl/current/active/files/upscayl/resources/models"),
            ));
        }
        candidates.push((
            PathBuf::from("/opt/Upscayl/resources/bin/upscayl-bin"),
            PathBuf::from("/opt/Upscayl/resources/models"),
        ));
    }

    #[cfg(target_os = "windows")]
    {
        if let Ok(pf) = std::env::var("ProgramFiles") {
            candidates.push((
                PathBuf::from(&pf).join("Upscayl\\resources\\bin\\upscayl-bin.exe"),
                PathBuf::from(&pf).join("Upscayl\\resources\\models"),
            ));
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            candidates.push((
                PathBuf::from(&local).join("Programs\\Upscayl\\resources\\bin\\upscayl-bin.exe"),
                PathBuf::from(&local).join("Programs\\Upscayl\\resources\\models"),
            ));
        }
    }

    #[cfg(target_os = "macos")]
    {
        candidates.push((
            PathBuf::from("/Applications/Upscayl.app/Contents/Resources/bin/upscayl-bin"),
            PathBuf::from("/Applications/Upscayl.app/Contents/Resources/models"),
        ));
    }

    for (b, m) in candidates {
        if b.is_file() && m.is_dir() {
            return Ok((b, m));
        }
    }

    Err(format!(
        "{} and AI models folder were not found. Install Upscayl or set IVINI_UPSCAYL_BIN & IVINI_UPSCAYL_MODELS.",
        bin_name
    ))
}

fn platform_label() -> String {
    let os = match std::env::consts::OS {
        "linux" => "Linux",
        "windows" => "Windows",
        "macos" => "macOS",
        other => other,
    };
    format!("{} {}", os, std::env::consts::ARCH)
}

fn nvidia_smi_bin() -> &'static str {
    #[cfg(target_os = "windows")]
    {
        if PathBuf::from(r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe").exists() {
            return r"C:\Program Files\NVIDIA Corporation\NVSMI\nvidia-smi.exe";
        }
        "nvidia-smi"
    }
    #[cfg(not(target_os = "windows"))]
    {
        "nvidia-smi"
    }
}

fn infer_vendor(name: &str) -> String {
    let lower = name.to_ascii_lowercase();
    if lower.contains("nvidia") || lower.contains("geforce") || lower.contains("rtx") || lower.contains("gtx") || lower.contains("quadro") {
        "NVIDIA".into()
    } else if lower.contains("amd") || lower.contains("radeon") {
        "AMD".into()
    } else if lower.contains("intel") || lower.contains("arc") || lower.contains("uhd") || lower.contains("iris") {
        "Intel".into()
    } else if lower.contains("apple") {
        "Apple".into()
    } else {
        "System".into()
    }
}

#[tauri::command]
fn probe_system_specs() -> HardwareSpec {
    let threads = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(4);
    let mut cores = (threads / 2).max(1);
    let mut cpu_model = format!("{} Processor", platform_label());
    let mut total_gb = 8.0;
    let mut available_gb = 4.0;
    let mut gpus: Vec<GpuSpec> = Vec::new();

    // 1. Cross-platform CPU & RAM probe
    #[cfg(target_os = "linux")]
    {
        if let Ok(out) = Command::new("lscpu").env("LC_ALL", "C").output() {
            let s = String::from_utf8_lossy(&out.stdout);
            let mut sockets = 1u32;
            let mut cps = 0u32;
            for line in s.lines() {
                if let Some(val) = line.strip_prefix("Model name:") {
                    let t = val.trim();
                    if !t.is_empty() {
                        cpu_model = t.to_string();
                    }
                } else if let Some(val) = line.strip_prefix("Core(s) per socket:") {
                    if let Ok(c) = val.trim().parse::<u32>() {
                        cps = c;
                    }
                } else if let Some(val) = line.strip_prefix("Socket(s):") {
                    if let Ok(sk) = val.trim().parse::<u32>() {
                        sockets = sk;
                    }
                }
            }
            if cps > 0 {
                cores = cps * sockets;
            }
        }
        if let Ok(meminfo) = fs::read_to_string("/proc/meminfo") {
            let mut mem_total_kb = 0f64;
            let mut mem_avail_kb = 0f64;
            for line in meminfo.lines() {
                if let Some(rest) = line.strip_prefix("MemTotal:") {
                    mem_total_kb = rest.split_whitespace().next().and_then(|v| v.parse().ok()).unwrap_or(0.0);
                } else if let Some(rest) = line.strip_prefix("MemAvailable:") {
                    mem_avail_kb = rest.split_whitespace().next().and_then(|v| v.parse().ok()).unwrap_or(0.0);
                }
            }
            if mem_total_kb > 0.0 {
                total_gb = (mem_total_kb / (1024.0 * 1024.0) * 10.0).round() / 10.0;
            }
            if mem_avail_kb > 0.0 {
                available_gb = (mem_avail_kb / (1024.0 * 1024.0) * 10.0).round() / 10.0;
            }
        }
    }

    #[cfg(target_os = "windows")]
    {
        let ps = r#"$c = Get-CimInstance Win32_Processor | Select-Object -First 1; $o = Get-CimInstance Win32_OperatingSystem; "$($c.Name)|$($c.NumberOfCores)|$($c.NumberOfLogicalProcessors)|$($o.TotalVisibleMemorySize)|$($o.FreePhysicalMemory)""#;
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-Command", ps]);
        apply_no_window(&mut cmd);
        if let Ok(out) = cmd.output() {
            let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let parts: Vec<&str> = s.split('|').collect();
            if parts.len() >= 5 {
                if !parts[0].trim().is_empty() {
                    cpu_model = parts[0].trim().to_string();
                }
                if let Ok(c) = parts[1].trim().parse::<u32>() {
                    if c > 0 { cores = c; }
                }
                if let Ok(tot_kb) = parts[3].trim().parse::<f64>() {
                    total_gb = (tot_kb / (1024.0 * 1024.0) * 10.0).round() / 10.0;
                }
                if let Ok(free_kb) = parts[4].trim().parse::<f64>() {
                    available_gb = (free_kb / (1024.0 * 1024.0) * 10.0).round() / 10.0;
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        if let Ok(out) = Command::new("sysctl").args(["-n", "machdep.cpu.brand_string"]).output() {
            let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !s.is_empty() {
                cpu_model = s;
            }
        }
        if let Ok(out) = Command::new("sysctl").args(["-n", "hw.physicalcpu"]).output() {
            if let Ok(c) = String::from_utf8_lossy(&out.stdout).trim().parse::<u32>() {
                if c > 0 { cores = c; }
            }
        }
        if let Ok(out) = Command::new("sysctl").args(["-n", "hw.memsize"]).output() {
            if let Ok(bytes) = String::from_utf8_lossy(&out.stdout).trim().parse::<f64>() {
                total_gb = (bytes / (1024.0 * 1024.0 * 1024.0) * 10.0).round() / 10.0;
            }
        }
        if let Ok(out) = Command::new("vm_stat").output() {
            let s = String::from_utf8_lossy(&out.stdout);
            let page_size = 4096.0;
            let mut free_pages = 0f64;
            for line in s.lines() {
                if line.starts_with("Pages free:") || line.starts_with("Pages inactive:") || line.starts_with("Pages speculative:") {
                    if let Some(num) = line.split(':').nth(1).and_then(|v| v.trim().trim_end_matches('.').parse::<f64>().ok()) {
                        free_pages += num;
                    }
                }
            }
            if free_pages > 0.0 {
                available_gb = ((free_pages * page_size) / (1024.0 * 1024.0 * 1024.0) * 10.0).round() / 10.0;
            } else {
                available_gb = (total_gb * 0.5 * 10.0).round() / 10.0;
            }
        }
    }

    // 2. Discrete NVIDIA GPU probe (Linux & Windows)
    let mut nvi_cmd = Command::new(nvidia_smi_bin());
    nvi_cmd.args([
        "--query-gpu=name,memory.total,driver_version",
        "--format=csv,noheader,nounits",
    ]);
    apply_no_window(&mut nvi_cmd);
    if let Ok(out) = nvi_cmd.output()
    {
        if out.status.success() {
            let s = String::from_utf8_lossy(&out.stdout);
            for line in s.lines() {
                let parts: Vec<&str> = line.trim().split(", ").collect();
                if parts.len() >= 3 {
                    gpus.push(GpuSpec {
                        name: parts[0].to_string(),
                        vendor: "NVIDIA".into(),
                        vram_mb: parts[1].trim().parse::<u32>().unwrap_or(2048),
                        gpu_type: "discrete".into(),
                        driver: parts[2].to_string(),
                        vulkan_version: "1.3+".into(),
                    });
                }
            }
        }
    }

    // 3. Fallback non-NVIDIA GPU probe per OS (preferring discrete over integrated)
    #[cfg(target_os = "linux")]
    if gpus.is_empty() {
        if let Ok(out) = Command::new("sh")
            .args(["-c", "lspci | grep -iE 'vga|3d|display'"])
            .output()
        {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let mut fallback_gpu: Option<GpuSpec> = None;
            for line in stdout.lines() {
                if let Some((_, desc)) = line.split_once(':') {
                    let clean = desc.split(':').last().unwrap_or(desc).trim().to_string();
                    if clean.is_empty() {
                        continue;
                    }
                    let vendor = infer_vendor(&clean);
                    let is_discrete = vendor == "NVIDIA" || vendor == "AMD" || clean.to_ascii_lowercase().contains("arc");
                    let spec = GpuSpec {
                        name: clean,
                        vendor,
                        vram_mb: ((total_gb * 512.0) as u32).max(2048),
                        gpu_type: if is_discrete { "discrete".into() } else { "integrated".into() },
                        driver: "Mesa / System Driver".into(),
                        vulkan_version: "1.3+".into(),
                    };
                    if is_discrete {
                        gpus.push(spec);
                        break;
                    } else if fallback_gpu.is_none() {
                        fallback_gpu = Some(spec);
                    }
                }
            }
            if gpus.is_empty() {
                if let Some(fg) = fallback_gpu {
                    gpus.push(fg);
                }
            }
        }
    }

    #[cfg(target_os = "windows")]
    if gpus.is_empty() {
        // Query 64-bit HardwareInformation.qwMemorySize (avoids 32-bit 4GB AdapterRAM cap) + Win32_VideoController
        let ps = r#"
$reg = Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}\0*' -ErrorAction SilentlyContinue
Get-CimInstance Win32_VideoController | ForEach-Object {
  $n = $_.Name
  $qw = ($reg | Where-Object { $_.DriverDesc -eq $n } | Select-Object -First 1).'HardwareInformation.qwMemorySize'
  $vram = if ($qw -and $qw -gt 0) { [math]::Round($qw / 1MB) } else { [math]::Round($_.AdapterRAM / 1MB) }
  "$n|$vram|$($_.DriverVersion)"
}"#;
        let mut cmd = Command::new("powershell");
        cmd.args(["-NoProfile", "-Command", ps]);
        apply_no_window(&mut cmd);
        if let Ok(out) = cmd.output() {
            let s = String::from_utf8_lossy(&out.stdout);
            let mut fallback_gpu: Option<GpuSpec> = None;
            for line in s.lines() {
                let parts: Vec<&str> = line.trim().split('|').collect();
                if parts.len() >= 3 && !parts[0].trim().is_empty() {
                    let name = parts[0].trim().to_string();
                    let vendor = infer_vendor(&name);
                    let is_discrete = vendor == "NVIDIA" || vendor == "AMD" || name.to_ascii_lowercase().contains("arc");
                    let vram_mb = parts[1].trim().parse::<u32>().unwrap_or(0);
                    let safe_vram = if vram_mb > 0 { vram_mb } else { ((total_gb * 512.0) as u32).max(2048) };
                    let spec = GpuSpec {
                        gpu_type: if is_discrete { "discrete".into() } else { "integrated".into() },
                        name,
                        vendor,
                        vram_mb: safe_vram,
                        driver: parts[2].trim().to_string(),
                        vulkan_version: "1.3+".into(),
                    };
                    if is_discrete {
                        gpus.push(spec);
                        break;
                    } else if fallback_gpu.is_none() {
                        fallback_gpu = Some(spec);
                    }
                }
            }
            if gpus.is_empty() {
                if let Some(fg) = fallback_gpu {
                    gpus.push(fg);
                }
            }
        }
    }

    #[cfg(target_os = "macos")]
    if gpus.is_empty() {
        if let Ok(out) = Command::new("system_profiler").args(["SPDisplaysDataType"]).output() {
            let s = String::from_utf8_lossy(&out.stdout);
            let mut candidates: Vec<GpuSpec> = Vec::new();
            for line in s.lines() {
                let trimmed = line.trim();
                if let Some(val) = trimmed.strip_prefix("Chipset Model:") {
                    let gpu_name = val.trim().to_string();
                    let vendor = infer_vendor(&gpu_name);
                    let is_discrete = vendor == "AMD" || vendor == "NVIDIA";
                    candidates.push(GpuSpec {
                        gpu_type: if is_discrete { "discrete".into() } else { "integrated".into() },
                        name: gpu_name,
                        vendor,
                        vram_mb: ((total_gb * 768.0) as u32).max(4096),
                        driver: "Apple Metal / MoltenVK".into(),
                        vulkan_version: "1.3 (MoltenVK)".into(),
                    });
                }
            }
            if let Some(discrete) = candidates.iter().find(|g| g.gpu_type == "discrete").cloned() {
                gpus.push(discrete);
            } else if let Some(first) = candidates.into_iter().next() {
                gpus.push(first);
            }
        }
    }

    if gpus.is_empty() {
        gpus.push(GpuSpec {
            name: "Vulkan-Compatible GPU".into(),
            vendor: "System".into(),
            vram_mb: 2048,
            gpu_type: "integrated".into(),
            driver: "System Driver".into(),
            vulkan_version: "1.3+".into(),
        });
    }

    let vram = gpus[0].vram_mb;
    let (recommended_tier, tier_reason) = if vram <= 2500 {
        (
            "tier-1".to_string(),
            format!(
                "{} ({} MB VRAM) detected. Tier 1 (Vulkan NCNN + 200px Tiling) is recommended to avoid Out-Of-Memory crashes.",
                gpus[0].name, vram
            ),
        )
    } else if vram < 6000 {
        (
            "tier-2".to_string(),
            format!(
                "{} ({} MB VRAM) detected. Tier 2 (Balanced Studio) enabled.",
                gpus[0].name, vram
            ),
        )
    } else {
        (
            "tier-3".to_string(),
            format!(
                "{} ({} MB VRAM) detected. High-VRAM Studio profile enabled.",
                gpus[0].name, vram
            ),
        )
    };

    HardwareSpec {
        platform: platform_label(),
        cpu: CpuSpec {
            model: cpu_model,
            cores,
            threads,
        },
        gpus,
        ram: RamSpec {
            total_gb,
            available_gb,
        },
        recommended_tier,
        tier_reason,
    }
}

#[tauri::command]
fn probe_linux_specs() -> HardwareSpec {
    probe_system_specs()
}

fn parse_percent_from_line(line: &str) -> Option<u32> {
    let trimmed = line.trim();
    let pct_pos = trimmed.find('%')?;
    let before = trimmed[..pct_pos].trim();
    let num_str = before
        .rsplit(|c: char| !c.is_ascii_digit() && c != '.')
        .next()?;
    let val = num_str.parse::<f32>().ok()?;
    if (0.0..=100.0).contains(&val) {
        Some(val.round() as u32)
    } else {
        None
    }
}

fn run_upscayl_pass_with_progress(
    app: &tauri::AppHandle,
    task_id: Option<&str>,
    bin: &PathBuf,
    models: &PathBuf,
    input: &PathBuf,
    output: &PathBuf,
    model: &str,
    scale: u32,
    range_start: u32,
    range_end: u32,
    stage_label: &str,
) -> Result<(), String> {
    let mut cmd = Command::new(bin);
    cmd.args([
        "-i",
        input.to_str().unwrap_or(""),
        "-o",
        output.to_str().unwrap_or(""),
        "-m",
        models.to_str().unwrap_or(""),
        "-n",
        model,
        "-s",
        &scale.to_string(),
        "-t",
        "200",
        "-f",
        "png",
    ])
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());
    apply_no_window(&mut cmd);
    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to spawn upscayl-bin: {}", e))?;

    let (tx, rx) = mpsc::channel::<String>();

    fn spawn_reader<R: Read + Send + 'static>(mut reader: R, sender: mpsc::Sender<String>) {
        std::thread::spawn(move || {
            let mut buf = [0u8; 512];
            let mut acc = String::new();
            while let Ok(n) = reader.read(&mut buf) {
                if n == 0 {
                    break;
                }
                let chunk = String::from_utf8_lossy(&buf[..n]);
                for ch in chunk.chars() {
                    if ch == '\n' || ch == '\r' {
                        if !acc.trim().is_empty() {
                            let _ = sender.send(acc.clone());
                        }
                        acc.clear();
                    } else {
                        acc.push(ch);
                    }
                }
            }
            if !acc.trim().is_empty() {
                let _ = sender.send(acc);
            }
        });
    }

    if let Some(stdout) = child.stdout.take() {
        spawn_reader(stdout, tx.clone());
    }
    if let Some(stderr) = child.stderr.take() {
        spawn_reader(stderr, tx.clone());
    }
    drop(tx);

    let mut last_emitted = range_start;
    let mut logs = Vec::new();
    for line in rx {
        if let Some(pct) = parse_percent_from_line(&line) {
            let scaled = range_start + ((range_end.saturating_sub(range_start)) * pct) / 100;
            if scaled > last_emitted {
                last_emitted = scaled;
                emit_progress(app, task_id, scaled, stage_label);
            }
        } else if logs.len() < 30 {
            logs.push(line);
        }
    }

    let status = child
        .wait()
        .map_err(|e| format!("Failed waiting on upscayl-bin: {}", e))?;
    if !status.success() || !output.exists() {
        return Err(format!("upscayl-bin failed: {}", logs.join(" | ")));
    }
    Ok(())
}

fn ensure_gate_verified(gate: &tauri::State<'_, AppGateState>) -> Result<(), String> {
    let allowed = gate
        .0
        .lock()
        .map(|g| *g)
        .unwrap_or(false);
    if !allowed {
        return Err(format!(
            "Security verification with ivini.tharuux.lk is required. Please download the latest version at {}",
            DEFAULT_DOWNLOAD_URL
        ));
    }
    Ok(())
}

#[tauri::command]
async fn run_upscale(
    app: tauri::AppHandle,
    gate: tauri::State<'_, AppGateState>,
    image_data_url: String,
    model_id: Option<String>,
    scale: Option<u32>,
    task_id: Option<String>,
) -> Result<ProcessResult, String> {
    ensure_gate_verified(&gate)?;

    tauri::async_runtime::spawn_blocking(move || {
        let (bin, models) = resolve_upscayl_paths()?;
        let start = Instant::now();
        let temp_dir = make_temp_dir()?;
        let input_path = temp_dir.join("input.png");
        let output_path = temp_dir.join("output.png");
        let tid = task_id.as_deref();

        let res = (|| {
            emit_progress(&app, tid, 2, "Decoding input image");
            save_input_image(&image_data_url, &input_path)?;
            let orig_dims = get_dimensions(&input_path);
            let model = model_id.unwrap_or_else(|| "ultrasharp-4x".into());
            let target_scale = scale.unwrap_or(4);
            let pass1_scale = if target_scale == 8 { 4 } else { target_scale };

            if target_scale == 8 {
                emit_progress(&app, tid, 5, "Pass 1 (4x Vulkan tiles)");
                run_upscayl_pass_with_progress(
                    &app,
                    tid,
                    &bin,
                    &models,
                    &input_path,
                    &output_path,
                    &model,
                    pass1_scale,
                    5,
                    68,
                    "Pass 1 (4x Vulkan tiles)",
                )?;

                let pass2_path = temp_dir.join("output_8x.png");
                emit_progress(&app, tid, 70, "Pass 2 (8x refinement)");
                run_upscayl_pass_with_progress(
                    &app,
                    tid,
                    &bin,
                    &models,
                    &output_path,
                    &pass2_path,
                    &model,
                    2,
                    70,
                    96,
                    "Pass 2 (8x refinement)",
                )?;
                fs::rename(&pass2_path, &output_path).map_err(|e| e.to_string())?;
            } else {
                emit_progress(&app, tid, 5, "Computing Vulkan tiles");
                run_upscayl_pass_with_progress(
                    &app,
                    tid,
                    &bin,
                    &models,
                    &input_path,
                    &output_path,
                    &model,
                    pass1_scale,
                    5,
                    96,
                    "Computing Vulkan tiles",
                )?;
            }

            emit_progress(&app, tid, 98, "Encoding output PNG");
            let target_dims = get_dimensions(&output_path);
            let bytes = fs::read(&output_path).map_err(|e| e.to_string())?;
            let b64 = general_purpose::STANDARD.encode(bytes);
            let elapsed = (start.elapsed().as_secs_f64() * 100.0).round() / 100.0;
            emit_progress(&app, tid, 100, "Completed");

            Ok(ProcessResult {
                result_data_url: format!("data:image/png;base64,{}", b64),
                elapsed_sec: elapsed,
                original_dimensions: orig_dims,
                target_dimensions: target_dims,
            })
        })();

        let _ = fs::remove_dir_all(&temp_dir);
        res
    })
    .await
    .map_err(|e| format!("Upscale task panicked: {}", e))?
}

#[tauri::command]
async fn run_expand(
    app: tauri::AppHandle,
    gate: tauri::State<'_, AppGateState>,
    image_data_url: String,
    top_percent: Option<f64>,
    bottom_percent: Option<f64>,
    left_percent: Option<f64>,
    right_percent: Option<f64>,
    feather_px: Option<u32>,
    task_id: Option<String>,
) -> Result<ProcessResult, String> {
    ensure_gate_verified(&gate)?;

    tauri::async_runtime::spawn_blocking(move || {
        let start = Instant::now();
        let temp_dir = make_temp_dir()?;
        let input_path = temp_dir.join("input.png");
        let output_path = temp_dir.join("expanded.png");
        let script_path = temp_dir.join("expand.py");
        let tid = task_id.as_deref();

        let res = (|| {
            emit_progress(&app, tid, 10, "Preparing canvas");
            save_input_image(&image_data_url, &input_path)?;
            fs::write(&script_path, EXPAND_PY).map_err(|e| e.to_string())?;

            emit_progress(&app, tid, 35, "Running LaMa neural outpaint");
            let mut cmd = Command::new(python_bin());
            cmd.args([
                script_path.to_str().unwrap_or(""),
                input_path.to_str().unwrap_or(""),
                output_path.to_str().unwrap_or(""),
                &top_percent.unwrap_or(0.0).to_string(),
                &bottom_percent.unwrap_or(0.0).to_string(),
                &left_percent.unwrap_or(20.0).to_string(),
                &right_percent.unwrap_or(20.0).to_string(),
                &feather_px.unwrap_or(32).to_string(),
            ]);
            apply_no_window(&mut cmd);
            let out = cmd
                .output()
                .map_err(|e| format!("Failed to run {} expand: {}", python_bin(), e))?;

            if !out.status.success() || !output_path.exists() {
                return Err(format!(
                    "Expand failed: {}",
                    String::from_utf8_lossy(&out.stderr)
                ));
            }

            emit_progress(&app, tid, 90, "Encoding output PNG");
            #[derive(Deserialize)]
            struct PyStats {
                orig_w: u32,
                orig_h: u32,
                new_w: u32,
                new_h: u32,
            }
            let stats: PyStats = serde_json::from_slice(&out.stdout)
                .map_err(|e| format!("Parse stats error: {}", e))?;

            let bytes = fs::read(&output_path).map_err(|e| e.to_string())?;
            let b64 = general_purpose::STANDARD.encode(bytes);
            let elapsed = (start.elapsed().as_secs_f64() * 100.0).round() / 100.0;
            emit_progress(&app, tid, 100, "Completed");

            Ok(ProcessResult {
                result_data_url: format!("data:image/png;base64,{}", b64),
                elapsed_sec: elapsed,
                original_dimensions: Dimensions {
                    width: stats.orig_w,
                    height: stats.orig_h,
                },
                target_dimensions: Dimensions {
                    width: stats.new_w,
                    height: stats.new_h,
                },
            })
        })();

        let _ = fs::remove_dir_all(&temp_dir);
        res
    })
    .await
    .map_err(|e| format!("Expand task panicked: {}", e))?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VramUsage {
    used_mb: u32,
    total_mb: u32,
}

#[tauri::command]
fn get_vram_usage() -> Option<VramUsage> {
    let mut cmd = Command::new(nvidia_smi_bin());
    cmd.args([
        "--query-gpu=memory.used,memory.total",
        "--format=csv,noheader,nounits",
    ]);
    apply_no_window(&mut cmd);
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let s = String::from_utf8_lossy(&out.stdout);
    let parts: Vec<&str> = s.trim().split(',').collect();
    if parts.len() >= 2 {
        let used_mb = parts[0].trim().parse::<u32>().ok()?;
        let total_mb = parts[1].trim().parse::<u32>().ok()?;
        return Some(VramUsage { used_mb, total_mb });
    }
    None
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !is_trusted_download_url(&url) {
        return Err("Blocked untrusted external URL".into());
    }
    #[cfg(target_os = "linux")]
    {
        Command::new("xdg-open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }
    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("cmd");
        cmd.args(["/C", "start", "", &url]);
        apply_no_window(&mut cmd);
        cmd.spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("Failed to open browser: {}", e))?;
    }
    Ok(())
}

fn default_downloads_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    let base = std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\Users\\Public".into());
    #[cfg(not(target_os = "windows"))]
    let base = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
    PathBuf::from(base).join("Downloads")
}

#[tauri::command]
fn get_default_save_directory() -> String {
    default_downloads_dir().to_string_lossy().to_string()
}

#[tauri::command]
fn pick_save_directory(current_dir: Option<String>) -> Result<String, String> {
    let start_dir = current_dir
        .filter(|d| !d.trim().is_empty())
        .unwrap_or_else(|| default_downloads_dir().to_string_lossy().to_string());

    #[cfg(target_os = "linux")]
    {
        let out = Command::new("zenity")
            .args([
                "--file-selection",
                "--directory",
                "--title=Choose Default Save Folder",
                &format!("--filename={}/", start_dir),
            ])
            .output()
            .map_err(|e| format!("Failed to open folder picker: {}", e))?;

        if out.status.success() {
            let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
            return Ok(if chosen.is_empty() { "cancelled".into() } else { chosen });
        }
        if out.status.code() == Some(1) {
            return Ok("cancelled".into());
        }
        return Err("Folder picker closed unexpectedly".into());
    }

    #[cfg(target_os = "windows")]
    {
        let ps = format!(
            "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.SelectedPath = '{}'; if ($d.ShowDialog() -eq 'OK') {{ $d.SelectedPath }}",
            start_dir.replace('\'', "''")
        );
        let out = Command::new("powershell")
            .args(["-NoProfile", "-Command", &ps])
            .output()
            .map_err(|e| format!("Failed to open folder picker: {}", e))?;
        let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Ok(if chosen.is_empty() { "cancelled".into() } else { chosen });
    }

    #[cfg(target_os = "macos")]
    {
        let out = Command::new("osascript")
            .args(["-e", "POSIX path of (choose folder with prompt \"Choose Default Save Folder\")"])
            .output()
            .map_err(|e| format!("Failed to open folder picker: {}", e))?;
        if !out.status.success() {
            return Ok("cancelled".into());
        }
        let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Ok(if chosen.is_empty() { "cancelled".into() } else { chosen });
    }
}

#[tauri::command]
fn save_exported_image(
    image_data_url: String,
    default_name: String,
    custom_dir: Option<String>,
) -> Result<String, String> {
    let b64 = image_data_url
        .split_once(',')
        .map(|(_, data)| data)
        .unwrap_or(&image_data_url);
    let bytes = general_purpose::STANDARD
        .decode(b64)
        .map_err(|e| format!("Base64 decode error: {}", e))?;

    let target_path = if let Some(dir) = custom_dir.filter(|d| !d.trim().is_empty()) {
        let dir_path = PathBuf::from(&dir);
        fs::create_dir_all(&dir_path).map_err(|e| format!("Failed to create folder: {}", e))?;
        dir_path.join(&default_name)
    } else {
        let default_dir = default_downloads_dir();
        let _ = fs::create_dir_all(&default_dir);
        let suggested = default_dir.join(&default_name);

        #[cfg(target_os = "linux")]
        {
            if let Ok(out) = Command::new("zenity")
                .args([
                    "--file-selection",
                    "--save",
                    "--confirm-overwrite",
                    "--title=Save Upscaled Image",
                    &format!("--filename={}", suggested.display()),
                    "--file-filter=PNG Image (*.png) | *.png",
                ])
                .output()
            {
                if out.status.success() {
                    let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if chosen.is_empty() {
                        return Ok("cancelled".into());
                    }
                    PathBuf::from(chosen)
                } else if out.status.code() == Some(1) {
                    return Ok("cancelled".into());
                } else {
                    suggested
                }
            } else {
                suggested
            }
        }

        #[cfg(target_os = "windows")]
        {
            let ps = format!(
                "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.SaveFileDialog; $d.Title = 'Save Upscaled Image'; $d.Filter = 'PNG Image (*.png)|*.png'; $d.FileName = '{}'; $d.InitialDirectory = '{}'; if ($d.ShowDialog() -eq 'OK') {{ $d.FileName }}",
                default_name.replace('\'', "''"),
                default_dir.to_string_lossy().replace('\'', "''")
            );
            let mut cmd = Command::new("powershell");
            cmd.args(["-NoProfile", "-Command", &ps]);
            apply_no_window(&mut cmd);
            if let Ok(out) = cmd.output() {
                let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if chosen.is_empty() {
                    return Ok("cancelled".into());
                }
                PathBuf::from(chosen)
            } else {
                suggested
            }
        }

        #[cfg(target_os = "macos")]
        {
            let script = format!(
                "POSIX path of (choose file name with prompt \"Save Upscaled Image\" default name \"{}\")",
                default_name.replace('"', "\\\"")
            );
            if let Ok(out) = Command::new("osascript").args(["-e", &script]).output() {
                if out.status.success() {
                    let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if chosen.is_empty() {
                        return Ok("cancelled".into());
                    }
                    PathBuf::from(chosen)
                } else {
                    return Ok("cancelled".into());
                }
            } else {
                suggested
            }
        }
    };

    fs::write(&target_path, bytes).map_err(|e| format!("Failed to write file: {}", e))?;
    Ok(target_path.to_string_lossy().to_string())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchSaveItem {
    image_data_url: String,
    filename: String,
}

#[tauri::command]
fn save_batch_images(
    items: Vec<BatchSaveItem>,
    custom_dir: Option<String>,
) -> Result<String, String> {
    if items.is_empty() {
        return Err("No completed images to save".into());
    }

    let target_dir = if let Some(dir) = custom_dir.filter(|d| !d.trim().is_empty()) {
        PathBuf::from(dir)
    } else {
        let downloads = default_downloads_dir();
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let fallback_dir = downloads.join(format!("IVINI_Batch_{}", ts));

        #[cfg(target_os = "linux")]
        {
            if let Ok(out) = Command::new("zenity")
                .args([
                    "--file-selection",
                    "--directory",
                    "--title=Select Folder for Batch Export",
                    &format!("--filename={}/", downloads.display()),
                ])
                .output()
            {
                if out.status.success() {
                    let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if chosen.is_empty() {
                        return Ok("cancelled".into());
                    }
                    PathBuf::from(chosen)
                } else if out.status.code() == Some(1) {
                    return Ok("cancelled".into());
                } else {
                    fallback_dir
                }
            } else {
                fallback_dir
            }
        }

        #[cfg(target_os = "windows")]
        {
            let ps = format!(
                "Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = 'Select Folder for Batch Export'; $d.SelectedPath = '{}'; if ($d.ShowDialog() -eq 'OK') {{ $d.SelectedPath }}",
                downloads.to_string_lossy().replace('\'', "''")
            );
            let mut cmd = Command::new("powershell");
            cmd.args(["-NoProfile", "-Command", &ps]);
            apply_no_window(&mut cmd);
            if let Ok(out) = cmd.output() {
                let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
                if chosen.is_empty() {
                    return Ok("cancelled".into());
                }
                PathBuf::from(chosen)
            } else {
                fallback_dir
            }
        }

        #[cfg(target_os = "macos")]
        {
            if let Ok(out) = Command::new("osascript")
                .args(["-e", "POSIX path of (choose folder with prompt \"Select Folder for Batch Export\")"])
                .output()
            {
                if out.status.success() {
                    let chosen = String::from_utf8_lossy(&out.stdout).trim().to_string();
                    if chosen.is_empty() {
                        return Ok("cancelled".into());
                    }
                    PathBuf::from(chosen)
                } else {
                    return Ok("cancelled".into());
                }
            } else {
                fallback_dir
            }
        }
    };

    fs::create_dir_all(&target_dir).map_err(|e| format!("Failed to create folder: {}", e))?;

    for item in items {
        let b64 = item
            .image_data_url
            .split_once(',')
            .map(|(_, data)| data)
            .unwrap_or(&item.image_data_url);
        let bytes = general_purpose::STANDARD
            .decode(b64)
            .map_err(|e| format!("Base64 decode error for {}: {}", item.filename, e))?;
        let dest = target_dir.join(&item.filename);
        fs::write(&dest, bytes).map_err(|e| format!("Failed to write {}: {}", item.filename, e))?;
    }

    Ok(target_dir.to_string_lossy().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DroppedImageFile {
    name: String,
    url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadDroppedImagesResult {
    images: Vec<DroppedImageFile>,
    skipped_count: usize,
}

fn image_mime_from_ext(ext: &str) -> Option<&'static str> {
    match ext {
        "png" => Some("image/png"),
        "jpg" | "jpeg" | "jfif" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        "bmp" => Some("image/bmp"),
        "gif" => Some("image/gif"),
        "tif" | "tiff" => Some("image/tiff"),
        "avif" => Some("image/avif"),
        _ => None,
    }
}

#[tauri::command]
async fn read_dropped_images(paths: Vec<String>) -> ReadDroppedImagesResult {
    let mut images = Vec::new();
    let mut skipped_count = 0;

    for raw_path in paths {
        let path = PathBuf::from(&raw_path);
        if !path.is_file() {
            skipped_count += 1;
            continue;
        }
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .unwrap_or_default();
        let Some(mime) = image_mime_from_ext(&ext) else {
            skipped_count += 1;
            continue;
        };
        let Ok(bytes) = fs::read(&path) else {
            skipped_count += 1;
            continue;
        };
        let name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("image.png")
            .to_string();
        let encoded = general_purpose::STANDARD.encode(&bytes);
        images.push(DroppedImageFile {
            name,
            url: format!("data:{};base64,{}", mime, encoded),
        });
    }

    ReadDroppedImagesResult {
        images,
        skipped_count,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppGateState::default())
        .invoke_handler(tauri::generate_handler![
            verify_app_gate,
            open_external_url,
            probe_system_specs,
            probe_linux_specs,
            get_vram_usage,
            run_upscale,
            run_expand,
            get_default_save_directory,
            pick_save_directory,
            save_exported_image,
            save_batch_images,
            read_dropped_images
        ])
        .run(tauri::generate_context!())
        .expect("error while running IVINI Studio");
}
