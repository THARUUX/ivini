import { HardwareSpec, GateStatusResponse } from '../types';
import { invoke } from '@tauri-apps/api/core';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export const fallbackSystemSpecs: HardwareSpec = {
  platform: 'Detecting OS...',
  cpu: {
    model: 'Detecting CPU...',
    cores: 0,
    threads: 0,
  },
  gpus: [
    {
      name: 'Detecting GPU...',
      vendor: 'System',
      vramMb: 0,
      type: 'integrated',
      driver: 'Detecting...',
      vulkanVersion: '1.3+',
    },
  ],
  ram: {
    totalGb: 0,
    availableGb: 0,
  },
  recommendedTier: 'tier-1',
  tierReason: 'Probing your local CPU, RAM, and GPU capabilities...',
};

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('open_external_url', { url });
    return;
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function verifyAppGate(): Promise<GateStatusResponse> {
  if (isTauriRuntime()) {
    return await invoke<GateStatusResponse>('verify_app_gate');
  }
  return {
    allowed: true,
    reason: 'web_dev',
    message: 'Browser development preview',
    downloadUrl: 'https://ivini.tharuux.lk/#download',
    latestVersion: APP_VERSION,
    currentVersion: APP_VERSION,
    licenseMode: 'free',
  };
}

export async function fetchLiveSystemSpecs(): Promise<HardwareSpec> {
  try {
    if (isTauriRuntime()) {
      return await invoke<HardwareSpec>('probe_system_specs');
    }
    const res = await fetch('/api/specs');
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {
    console.warn('Using fallback specs:', e);
  }
  return fallbackSystemSpecs;
}

/** Fetches live GPU VRAM usage (used MB, total MB) from nvidia-smi via the backend. */
export async function fetchVramUsage(): Promise<{ usedMb: number; totalMb: number } | null> {
  try {
    if (isTauriRuntime()) {
      return await invoke<{ usedMb: number; totalMb: number }>('get_vram_usage');
    }
    const res = await fetch('/api/vram');
    if (res.ok) return await res.json();
  } catch (_) { }
  return null;
}

export const APP_VERSION = '1.1.0';

export async function getDefaultSaveDirectory(): Promise<string> {
  if (isTauriRuntime()) {
    try {
      return await invoke<string>('get_default_save_directory');
    } catch (_) { }
  }
  return 'Browser Downloads';
}

export async function pickSaveDirectory(currentDir?: string): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const chosen = await invoke<string>('pick_save_directory', { currentDir: currentDir || null });
  return chosen === 'cancelled' ? null : chosen;
}

/** Saves a data URL image to disk (native Save dialog or custom folder in Tauri, browser download in web). */
export async function exportImage(
  imageDataUrl: string,
  defaultName: string,
  customDir?: string | null
): Promise<string | null> {
  if (isTauriRuntime()) {
    const savedPath = await invoke<string>('save_exported_image', {
      imageDataUrl,
      defaultName,
      customDir: customDir || null,
    });
    return savedPath === 'cancelled' ? null : savedPath;
  }
  const link = document.createElement('a');
  link.href = imageDataUrl;
  link.download = defaultName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return defaultName;
}

/** Saves multiple processed images to a chosen/custom folder in Tauri, or triggers browser downloads. */
export async function exportBatchImages(
  items: Array<{ imageDataUrl: string; filename: string }>,
  customDir?: string | null
): Promise<string | null> {
  if (items.length === 0) return null;
  if (isTauriRuntime()) {
    const savedDir = await invoke<string>('save_batch_images', {
      items,
      customDir: customDir || null,
    });
    return savedDir === 'cancelled' ? null : savedDir;
  }
  for (const item of items) {
    const link = document.createElement('a');
    link.href = item.imageDataUrl;
    link.download = item.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
  return 'Downloads';
}

const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|webp|bmp|gif|tiff?|avif|jfif)$/i;

export function isSupportedImageFile(file: File): boolean {
  return file.type.startsWith('image/') || IMAGE_FILE_EXT_RE.test(file.name);
}

/** Reads dropped or selected browser File objects into base64 data URLs. */
export async function readImageFiles(
  fileList: FileList | File[] | null
): Promise<{ images: Array<{ url: string; name: string }>; skippedCount: number }> {
  if (!fileList) return { images: [], skippedCount: 0 };
  const files = Array.from(fileList);
  const valid = files.filter(isSupportedImageFile);
  const skippedCount = files.length - valid.length;
  if (valid.length === 0) return { images: [], skippedCount };

  const loaded = await Promise.all(
    valid.map(
      (file) =>
        new Promise<{ url: string; name: string } | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => {
            if (typeof reader.result === 'string' && reader.result) {
              resolve({ name: file.name, url: reader.result });
            } else {
              resolve(null);
            }
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        })
    )
  );

  const images = loaded.filter((x): x is { url: string; name: string } => x !== null);
  return {
    images,
    skippedCount: skippedCount + (loaded.length - images.length),
  };
}

export interface DroppedImagesResponse {
  images: Array<{ name: string; url: string }>;
  skippedCount: number;
}

/** Reads local image file paths dropped onto the Tauri window as data URLs. */
export async function readDroppedImages(paths: string[]): Promise<DroppedImagesResponse> {
  if (!isTauriRuntime() || paths.length === 0) {
    return { images: [], skippedCount: 0 };
  }
  return await invoke<DroppedImagesResponse>('read_dropped_images', { paths });
}

export interface ProcessResponse {
  resultDataUrl: string;
  elapsedSec: number;
  originalDimensions: { width: number; height: number };
  targetDimensions: { width: number; height: number };
}

export async function processUpscale(params: {
  imageDataUrl: string;
  modelId: string;
  scale: number;
  taskId?: string;
}): Promise<ProcessResponse> {
  if (isTauriRuntime()) {
    return await invoke<ProcessResponse>('run_upscale', {
      imageDataUrl: params.imageDataUrl,
      modelId: params.modelId,
      scale: params.scale,
      taskId: params.taskId || null,
    });
  }
  const res = await fetch('/api/upscale', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Server error ${res.status}`);
  }
  return await res.json();
}

export async function processExpand(params: {
  imageDataUrl: string;
  topPercent: number;
  bottomPercent: number;
  leftPercent: number;
  rightPercent: number;
  featherPx: number;
  taskId?: string;
}): Promise<ProcessResponse> {
  if (isTauriRuntime()) {
    return await invoke<ProcessResponse>('run_expand', {
      imageDataUrl: params.imageDataUrl,
      topPercent: params.topPercent,
      bottomPercent: params.bottomPercent,
      leftPercent: params.leftPercent,
      rightPercent: params.rightPercent,
      featherPx: params.featherPx,
      taskId: params.taskId || null,
    });
  }
  const res = await fetch('/api/expand', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || `Server error ${res.status}`);
  }
  return await res.json();
}

export const availableUpscaleModels = [
  {
    id: 'ultrasharp-4x',
    name: 'UltraSharp 4x',
    description: 'Best overall clarity, micro-texture recovery & edge sharpness',
    scaleFactors: [2, 4],
    category: 'photo' as const,
    vramRequiredMb: 450,
    engine: 'ncnn-vulkan' as const,
  },
  {
    id: 'upscayl-standard-4x',
    name: 'Real-ESRGAN Standard',
    description: 'Faithful general upscaler for photos and complex scenes',
    scaleFactors: [2, 4],
    category: 'general' as const,
    vramRequiredMb: 400,
    engine: 'ncnn-vulkan' as const,
  },
  {
    id: 'digital-art-4x',
    name: 'Digital Art & Anime',
    description: 'Clean line-art enhancement, zero artifacts, de-noised colors',
    scaleFactors: [2, 4],
    category: 'anime' as const,
    vramRequiredMb: 350,
    engine: 'ncnn-vulkan' as const,
  },
  {
    id: 'remacri-4x',
    name: 'Remacri Detail',
    description: 'Preserves fine grain, fabric weaves and natural skin details',
    scaleFactors: [2, 4],
    category: 'photo' as const,
    vramRequiredMb: 480,
    engine: 'ncnn-vulkan' as const,
  },
  {
    id: 'upscayl-lite-4x',
    name: 'Lite Turbo',
    description: 'Ultra-fast lightweight model. Instant preview speed.',
    scaleFactors: [2, 4],
    category: 'fast' as const,
    vramRequiredMb: 200,
    engine: 'ncnn-vulkan' as const,
  }
];
