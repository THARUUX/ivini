export type ToolMode = 'upscale' | 'expand' | 'specs' | 'history';

export interface AppNotification {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  message: string;
}

export interface GateStatusResponse {
  allowed: boolean;
  reason: string;
  message: string;
  downloadUrl: string;
  latestVersion: string;
  currentVersion: string;
  licenseMode: string;
}

export interface BatchItem {
  id: string;
  filename: string;
  sourceUrl: string;
  resultUrl?: string;
  status: 'queued' | 'processing' | 'completed' | 'error';
  progress?: number;
  stage?: string;
  elapsedSec?: number;
  originalDimensions?: { width: number; height: number };
  targetDimensions?: { width: number; height: number };
  error?: string;
}

export interface HardwareSpec {
  platform?: string;
  cpu: {
    model: string;
    cores: number;
    threads: number;
  };
  gpus: Array<{
    name: string;
    vendor: string;
    vramMb: number;
    type: 'discrete' | 'integrated';
    driver: string;
    vulkanVersion: string;
  }>;
  ram: {
    totalGb: number;
    availableGb: number;
  };
  recommendedTier: 'tier-1' | 'tier-2' | 'tier-3';
  tierReason: string;
}

export interface UpscaleModel {
  id: string;
  name: string;
  description: string;
  scaleFactors: number[];
  category: 'general' | 'photo' | 'anime' | 'fast';
  vramRequiredMb: number;
  engine: 'ncnn-vulkan' | 'onnx';
}

export interface ExpandSettings {
  topPercent: number;
  bottomPercent: number;
  leftPercent: number;
  rightPercent: number;
  aspectPreset: 'custom' | '1:1' | '16:9' | '4:3' | '9:16';
  featherPx: number;
  model: 'lama-fourier' | 'mat-inpainting' | 'quantized-sd';
}

export interface ProcessTask {
  id: string;
  mode: 'upscale' | 'expand';
  filename: string;
  sourceUrl: string;
  resultUrl?: string;
  progress: number;
  stage?: string;
  status: 'idle' | 'processing' | 'completed' | 'error';
  elapsedSec: number;
  originalDimensions?: { width: number; height: number };
  targetDimensions?: { width: number; height: number };
  modelUsed: string;
  gpuUsed: string;
}
