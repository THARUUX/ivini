import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn } from 'child_process';
import { promisify } from 'util';
import { execFile } from 'child_process';

const execFileAsync = promisify(execFile);

const UPSCAYL_BIN = '/var/lib/flatpak/app/org.upscayl.Upscayl/current/active/files/upscayl/resources/bin/upscayl-bin';
const UPSCAYL_MODELS = '/var/lib/flatpak/app/org.upscayl.Upscayl/current/active/files/upscayl/resources/models';
const EXPAND_SCRIPT = path.resolve(process.cwd(), 'server/expand_image.py');

async function saveInputToTemp(imageDataUrl) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ivini-'));
  const inputPath = path.join(tempDir, 'input.png');

  if (imageDataUrl.startsWith('data:')) {
    const base64Data = imageDataUrl.split(',')[1];
    fs.writeFileSync(inputPath, Buffer.from(base64Data, 'base64'));
  } else if (imageDataUrl.startsWith('http://') || imageDataUrl.startsWith('https://')) {
    const res = await fetch(imageDataUrl);
    if (!res.ok) throw new Error(`Failed to fetch sample image: ${res.status}`);
    const arrayBuffer = await res.arrayBuffer();
    fs.writeFileSync(inputPath, Buffer.from(arrayBuffer));
  } else {
    throw new Error('Unsupported image format');
  }

  return { tempDir, inputPath };
}

async function getImageDimensions(filePath) {
  try {
    const { stdout } = await execFileAsync('python3', [
      '-c',
      `from PIL import Image; import json; im=Image.open('${filePath.replace(/'/g, "\\'")}'); print(json.dumps({"width": im.width, "height": im.height}))`
    ]);
    return JSON.parse(stdout.trim());
  } catch {
    return { width: 0, height: 0 };
  }
}

export async function runUpscale({ imageDataUrl, modelId, scale = 4 }) {
  if (!fs.existsSync(UPSCAYL_BIN)) {
    throw new Error('upscayl-bin not found on system');
  }

  const startTime = Date.now();
  const { tempDir, inputPath } = await saveInputToTemp(imageDataUrl);
  const outputPath = path.join(tempDir, 'output.png');

  try {
    const origDims = await getImageDimensions(inputPath);
    const args = [
      '-i', inputPath,
      '-o', outputPath,
      '-m', UPSCAYL_MODELS,
      '-n', modelId || 'ultrasharp-4x',
      '-s', String(scale === 8 ? 4 : scale),
      '-t', '200', // Safe tile size for 2GB VRAM MX250
      '-f', 'png'
    ];

    await new Promise((resolve, reject) => {
      const child = spawn(UPSCAYL_BIN, args);
      let stderr = '';
      child.stderr.on('data', (chunk) => {
        stderr += chunk.toString();
      });
      child.on('close', (code) => {
        if (code === 0 && fs.existsSync(outputPath)) {
          resolve();
        } else {
          reject(new Error(`upscayl-bin exited with code ${code}: ${stderr.slice(-300)}`));
        }
      });
      child.on('error', reject);
    });

    // If 8x requested, run a lightweight 2x second pass
    if (scale === 8) {
      const pass2Out = path.join(tempDir, 'output_8x.png');
      await new Promise((resolve, reject) => {
        const child = spawn(UPSCAYL_BIN, [
          '-i', outputPath,
          '-o', pass2Out,
          '-m', UPSCAYL_MODELS,
          '-n', modelId || 'ultrasharp-4x',
          '-s', '2',
          '-t', '200',
          '-f', 'png'
        ]);
        child.on('close', (code) => {
          if (code === 0 && fs.existsSync(pass2Out)) {
            fs.renameSync(pass2Out, outputPath);
            resolve();
          } else {
            reject(new Error('Second pass 8x failed'));
          }
        });
        child.on('error', reject);
      });
    }

    const outDims = await getImageDimensions(outputPath);
    const outBuffer = fs.readFileSync(outputPath);
    const elapsedSec = Number(((Date.now() - startTime) / 1000).toFixed(2));

    return {
      resultDataUrl: `data:image/png;base64,${outBuffer.toString('base64')}`,
      elapsedSec,
      originalDimensions: origDims,
      targetDimensions: outDims,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

export async function runExpand({ imageDataUrl, topPercent = 0, bottomPercent = 0, leftPercent = 20, rightPercent = 20, featherPx = 32 }) {
  const startTime = Date.now();
  const { tempDir, inputPath } = await saveInputToTemp(imageDataUrl);
  const outputPath = path.join(tempDir, 'expanded.png');

  try {
    const { stdout } = await execFileAsync('python3', [
      EXPAND_SCRIPT,
      inputPath,
      outputPath,
      String(topPercent),
      String(bottomPercent),
      String(leftPercent),
      String(rightPercent),
      String(featherPx)
    ]);

    const stats = JSON.parse(stdout.trim());
    const outBuffer = fs.readFileSync(outputPath);
    const elapsedSec = Number(((Date.now() - startTime) / 1000).toFixed(2));

    return {
      resultDataUrl: `data:image/png;base64,${outBuffer.toString('base64')}`,
      elapsedSec,
      originalDimensions: { width: stats.orig_w, height: stats.orig_h },
      targetDimensions: { width: stats.new_w, height: stats.new_h },
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
