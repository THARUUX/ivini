import http from 'http';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

export async function probeLinuxSpecs() {
  const specs = {
    cpu: { model: 'Unknown', cores: 4, threads: 8 },
    gpus: [],
    ram: { totalGb: 12, availableGb: 4 },
    recommendedTier: 'tier-1',
    tierReason: ''
  };

  try {
    // Probe CPU
    const { stdout: cpuOut } = await execAsync('lscpu | grep "Model name:"');
    specs.cpu.model = cpuOut.replace('Model name:', '').trim();
  } catch (e) {}

  try {
    // Probe RAM
    const { stdout: memOut } = await execAsync('free -m | grep "Mem:"');
    const parts = memOut.split(/\s+/);
    specs.ram.totalGb = Math.round((parseInt(parts[1], 10) / 1024) * 10) / 10;
    specs.ram.availableGb = Math.round((parseInt(parts[6], 10) / 1024) * 10) / 10;
  } catch (e) {}

  try {
    // Probe NVIDIA GPU if present
    const { stdout: nviOut } = await execAsync('nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader,nounits');
    const [name, memory, driver] = nviOut.trim().split(', ');
    specs.gpus.push({
      name: name || 'NVIDIA GPU',
      vendor: 'NVIDIA',
      vramMb: parseInt(memory, 10) || 2048,
      type: 'discrete',
      driver: driver || 'Proprietary',
      vulkanVersion: '1.4'
    });
  } catch (e) {
    // Fallback to Vulkan/LSPCI
  }

  // Auto-evaluation logic
  const primaryGpu = specs.gpus[0];
  if (primaryGpu && primaryGpu.vramMb <= 2500) {
    specs.recommendedTier = 'tier-1';
    specs.tierReason = `${primaryGpu.name} (${primaryGpu.vramMb} MB VRAM) detected. Tier 1 (Vulkan NCNN + Reflect-Pad Expansion) is strictly recommended to avoid Out-Of-Memory crashes.`;
  } else if (primaryGpu && primaryGpu.vramMb < 6000) {
    specs.recommendedTier = 'tier-2';
    specs.tierReason = `${primaryGpu.name} (${primaryGpu.vramMb} MB VRAM) detected. Tier 2 (Quantized Diffusion Q4/Q8) enabled.`;
  } else {
    specs.recommendedTier = 'tier-3';
    specs.tierReason = 'High VRAM detected. Full generative studio enabled.';
  }

  return specs;
}

export async function probeVramUsage() {
  try {
    const { stdout } = await execAsync('nvidia-smi --query-gpu=memory.used,memory.total --format=csv,noheader,nounits');
    const [used, total] = stdout.trim().split(',').map((s) => parseInt(s.trim(), 10));
    if (!Number.isNaN(used) && !Number.isNaN(total)) {
      return { usedMb: used, totalMb: total };
    }
  } catch (e) {}
  return null;
}
