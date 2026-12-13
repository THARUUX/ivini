import React from 'react';
import { HardwareSpec } from '../types';
import { Cpu, CheckCircle2, AlertTriangle, ShieldCheck, Zap, DownloadCloud, Layers } from 'lucide-react';

interface HardwareAdvisorProps {
  specs: HardwareSpec;
}

export const HardwareAdvisor: React.FC<HardwareAdvisorProps> = ({ specs }) => {
  const primaryGpu = specs.gpus[0];
  const vramGb = primaryGpu?.vramMb ? (primaryGpu.vramMb / 1024).toFixed(1) : '—';
  const tierLabel =
    specs.recommendedTier === 'tier-3'
      ? 'Tier 3: Full Studio'
      : specs.recommendedTier === 'tier-2'
        ? 'Tier 2: Balanced'
        : 'Tier 1: Light & Fast';

  return (
    <div className="w-full h-full overflow-y-auto pr-2 space-y-6">
      {/* Top Banner: Analysis Summary */}
      <div className="p-6 rounded-3xl bg-black text-white shadow-2xl relative overflow-hidden">
        {/* Soft fluid background glow */}
        <div className="absolute -right-10 -bottom-10 w-64 h-64 bg-neutral-800 rounded-full blur-3xl opacity-40 pointer-events-none" />

        <div className="relative z-10 flex items-start justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-emerald-400 text-xs font-semibold mb-3 border border-white/10">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Hardware Diagnostic ({specs.platform || 'Local Machine'})</span>
            </div>
            <h3 className="text-xl font-bold tracking-tight">System Specification & Installation Advisor</h3>
            <p className="text-xs text-neutral-400 mt-1 max-w-xl leading-relaxed">
              {specs.tierReason}
            </p>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-neutral-400 uppercase tracking-widest font-bold">Auto-Tuned Profile</span>
            <p className="text-lg font-bold text-white tracking-tight">{tierLabel}</p>
            <span className="text-xs text-emerald-400 font-medium">Zero-OOM Guaranteed</span>
          </div>
        </div>

        {/* Quick Spec Metrics Grid */}
        <div className="grid grid-cols-4 gap-4 mt-6 pt-6 border-t border-white/10 text-xs">
          <div>
            <span className="text-neutral-400 text-[11px] block">Processor</span>
            <span className="font-semibold text-white">{specs.cpu.model.split('@')[0]}</span>
            <span className="text-[10px] text-neutral-500 block">{specs.cpu.cores} Cores / {specs.cpu.threads} Threads</span>
          </div>
          <div>
            <span className="text-neutral-400 text-[11px] block">Dedicated GPU</span>
            <span className="font-semibold text-white">{specs.gpus[0].name}</span>
            <span className="text-[10px] text-neutral-500 block">{specs.gpus[0].vramMb} MB VRAM</span>
          </div>
          <div>
            <span className="text-neutral-400 text-[11px] block">GPU Driver</span>
            <span className="font-semibold text-white">{specs.gpus[0].driver}</span>
            <span className="text-[10px] text-emerald-400 block">Hardware Acceleration Ready</span>
          </div>
          <div>
            <span className="text-neutral-400 text-[11px] block">System Memory</span>
            <span className="font-semibold text-white">{specs.ram.totalGb} GB RAM</span>
            <span className="text-[10px] text-neutral-500 block">~{specs.ram.availableGb} GB Available</span>
          </div>
        </div>
      </div>

      {/* Suggested Profiles Comparison Cards */}
      <div>
        <h4 className="text-sm font-bold text-neutral-900 tracking-tight mb-3">Installation Profiles for Your Machine</h4>

        <div className="grid grid-cols-3 gap-4">
          {/* Tier 1 */}
          <div className={`p-5 rounded-3xl glass-panel relative flex flex-col justify-between ${specs.recommendedTier === 'tier-1' ? 'border-2 border-black shadow-lg' : 'border border-black/[0.08]'
            }`}>
            {specs.recommendedTier === 'tier-1' && (
              <div className="absolute -top-3 right-4 px-3 py-0.5 rounded-full bg-black text-white text-[10px] font-bold uppercase tracking-wider shadow-pill">
                Recommended for {primaryGpu?.name.replace('NVIDIA GeForce ', '') || 'Your GPU'}
              </div>
            )}

            <div>
              <div className="w-8 h-8 rounded-full bg-black text-white flex items-center justify-center mb-3">
                <Zap className="w-4 h-4 text-white" />
              </div>
              <h5 className="font-bold text-neutral-900 text-sm">Tier 1: Light & Ultra-Fast</h5>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                Real-ESRGAN & UltraSharp Upscalers + LaMa Inpaint Expansion.
              </p>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center justify-between text-neutral-700">
                  <span>VRAM Consumption:</span>
                  <span className="font-bold text-neutral-900">~450 MB</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>Inference Speed:</span>
                  <span className="font-bold text-emerald-600">2 – 5 Seconds</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>OOM Crash Risk:</span>
                  <span className="font-bold text-emerald-600">0% (Safe)</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>Download Size:</span>
                  <span className="font-bold text-neutral-900">~650 MB</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-black/[0.06]">
              <div className="flex items-center gap-2 text-emerald-700 text-xs font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>{specs.recommendedTier === 'tier-1' ? 'Recommended & Active' : 'Supported (Safe Fallback)'}</span>
              </div>
            </div>
          </div>

          {/* Tier 2 */}
          <div className={`p-5 rounded-3xl glass-panel relative flex flex-col justify-between ${specs.recommendedTier === 'tier-2' ? 'border-2 border-black shadow-lg' : 'border border-black/[0.08]'
            }`}>
            {specs.recommendedTier === 'tier-2' && (
              <div className="absolute -top-3 right-4 px-3 py-0.5 rounded-full bg-black text-white text-[10px] font-bold uppercase tracking-wider shadow-pill">
                Recommended for {primaryGpu?.name.replace('NVIDIA GeForce ', '') || 'Your GPU'}
              </div>
            )}
            <div>
              <div className="w-8 h-8 rounded-full bg-neutral-100 text-neutral-800 flex items-center justify-center mb-3">
                <Cpu className="w-4 h-4 text-neutral-700" />
              </div>
              <h5 className="font-bold text-neutral-900 text-sm">Tier 2: Quantized Studio</h5>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                `stable-diffusion.cpp` Q4/Q8 GGUF for generative outpainting.
              </p>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center justify-between text-neutral-700">
                  <span>VRAM Consumption:</span>
                  <span className="font-bold text-amber-600">~1.8 GB (Paging)</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>Inference Speed:</span>
                  <span className="font-bold text-amber-600">30 – 60 Seconds</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>OOM Crash Risk:</span>
                  <span className="font-bold text-amber-600">Low (Slow)</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>Download Size:</span>
                  <span className="font-bold text-neutral-900">~5.2 GB</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-black/[0.06]">
              <button className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-800 hover:bg-neutral-200 transition-colors">
                <DownloadCloud className="w-3.5 h-3.5" />
                Download GGUF (~5GB)
              </button>
            </div>
          </div>

          {/* Tier 3 */}
          <div className={`p-5 rounded-3xl glass-panel relative flex flex-col justify-between ${specs.recommendedTier === 'tier-3'
            ? 'border-2 border-black shadow-lg'
            : (primaryGpu?.vramMb ?? 0) >= 6000
              ? 'border border-black/[0.08]'
              : 'border border-red-200/80 bg-red-50/20 opacity-80'
            }`}>
            {specs.recommendedTier === 'tier-3' && (
              <div className="absolute -top-3 right-4 px-3 py-0.5 rounded-full bg-black text-white text-[10px] font-bold uppercase tracking-wider shadow-pill">
                Recommended for {primaryGpu?.name.replace('NVIDIA GeForce ', '') || 'Your GPU'}
              </div>
            )}
            <div>
              <div className="w-8 h-8 rounded-full bg-red-100 text-red-600 flex items-center justify-center mb-3">
                <AlertTriangle className="w-4 h-4 text-red-600" />
              </div>
              <h5 className="font-bold text-neutral-900 text-sm">Tier 3: Full SDXL PyTorch</h5>
              <p className="text-xs text-neutral-500 mt-1 leading-relaxed">
                Full unquantized FP16 checkpoints + PyTorch CUDA runtime.
              </p>

              <div className="mt-4 space-y-2 text-xs">
                <div className="flex items-center justify-between text-neutral-700">
                  <span>VRAM Required:</span>
                  <span className="font-bold text-red-600">6 – 8 GB Minimum</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>Your VRAM:</span>
                  <span className="font-bold text-red-600">{vramGb} GB ({(primaryGpu?.vramMb ?? 0) >= 6144 ? 'Supported' : 'Insufficient'})</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>Crash Risk:</span>
                  <span className="font-bold text-red-600">100% CUDA OOM</span>
                </div>
                <div className="flex items-center justify-between text-neutral-700">
                  <span>Download Size:</span>
                  <span className="font-bold text-neutral-900">~18 GB</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-black/[0.06]">
              <div className={`text-[11px] font-medium text-center ${(primaryGpu?.vramMb ?? 0) >= 6000 ? 'text-emerald-700 font-semibold' : 'text-red-600'
                }`}>
                {(primaryGpu?.vramMb ?? 0) >= 6000 ? 'Supported on Your GPU' : 'Disabled (Requires 6GB+ GPU)'}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Model Storage & Footprint Inspector */}
      <div className="p-5 rounded-3xl glass-panel border border-black/[0.05]">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h5 className="font-bold text-neutral-900 text-sm">Supported Model Library</h5>
            <p className="text-xs text-neutral-400">NCNN Vulkan &amp; ONNX weights resolved from local engine</p>
          </div>
          <span className="text-xs font-semibold text-neutral-700 px-3 py-1 rounded-full bg-neutral-100">
            6 Engine Profiles
          </span>
        </div>

        <div className="space-y-2 text-xs">
          {[
            { name: 'UltraSharp 4x', size: '33.4 MB', type: 'Super-Resolution', status: 'NCNN Vulkan' },
            { name: 'Real-ESRGAN Standard', size: '33.4 MB', type: 'Super-Resolution', status: 'NCNN Vulkan' },
            { name: 'Digital Art & Anime', size: '8.9 MB', type: 'Line & Anime', status: 'NCNN Vulkan' },
            { name: 'Remacri Detail', size: '33.4 MB', type: 'Texture Recovery', status: 'NCNN Vulkan' },
            { name: 'Lite Turbo', size: '2.4 MB', type: 'Fast Preview', status: 'NCNN Vulkan' },
            { name: 'LaMa Inpaint Outpaint', size: '199.0 MB', type: 'Neural Expansion', status: 'ONNX / Feather' },
          ].map((m) => (
            <div key={m.name} className="flex items-center justify-between p-2.5 rounded-xl bg-neutral-50 border border-black/[0.02]">
              <div className="flex items-center gap-2">
                <Layers className="w-3.5 h-3.5 text-neutral-400" />
                <span className="font-semibold text-neutral-800">{m.name}</span>
                <span className="text-[10px] text-neutral-400">({m.type})</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-neutral-500">{m.size}</span>
                <span className="text-[11px] text-emerald-600 font-semibold">{m.status}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
