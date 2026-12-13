# IVINI Studio — Next-Gen AI Image Upscaler & Expander (Linux Native)

A luxury, minimalist, high-contrast desktop application built for Linux first, engineered to deliver ultra-fast AI Super-Resolution and Neural Outpainting without Python or PyTorch bloat.

Inspired by modern Swiss/Dieter Rams industrial aesthetics and high-contrast dark/porcelain design.

---

## Key Features

1. **Precision Super-Resolution (Upscale):**
   - 2x, 4x, and 8x (double-pass) upscaling.
   - High-precision split-screen comparison slider (Original vs AI Enhanced) with fluid drag control.
   - Built for standalone NCNN Vulkan weights (`UltraSharp 4x`, `Real-ESRGAN`, `Digital Art & Anime`, `Remacri Detail`, `Turbo Lite`).

2. **Neural Canvas Expansion (Outpaint / Uncrop):**
   - Directional boundary expansion (drag top, bottom, left, right handles).
   - Instant aspect ratio presets (`1:1 Square`, `16:9 Cinema`, `4:3 Standard`, `9:16 Story`).
   - Powered by LaMa Fourier Inpainting for seamless edge-blending with 0% CUDA out-of-memory risk.

3. **Hardware Spec & Installation Advisor:**
   - Automatically probes Linux `/sys`, `nvidia-smi`, `lscpu`, and `vulkaninfo`.
   - Real-time VRAM and hardware capability analysis.
   - Automatically recommends **Tier 1 (Vulkan NCNN + LaMa)** for 2 GB GPUs (e.g. GeForce MX250) to prevent CUDA OOM crashes and guarantee sub-5-second processing.

---

## Tech Stack

- **UI Layer:** React 19 + TypeScript + Vite 6
- **Styling:** Tailwind CSS v4 + Plus Jakarta Sans + Frosted Glassmorphism
- **Animations:** Framer Motion spring physics
- **Icons:** Lucide React
- **Hardware Integration:** Linux `/api/specs` probe (NVIDIA SMI + Vulkan 1.4 DRI)
- **Deployment Target:** Standalone Linux App (Tauri v2 / Web Desktop)

---

## Quick Start

```bash
cd /home/tharuux/Documents/Projects/IVINI
npm run dev
```

Visit: `http://localhost:5173`
