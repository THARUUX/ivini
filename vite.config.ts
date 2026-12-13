import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { probeLinuxSpecs, probeVramUsage } from './server/system-probe.js';
import { runUpscale, runExpand } from './server/image-processor.js';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'linux-hardware-and-ai-api',
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (req.url === '/api/specs' && req.method === 'GET') {
            try {
              const specs = await probeLinuxSpecs();
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(specs));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }

          if (req.url === '/api/vram' && req.method === 'GET') {
            try {
              const vram = await probeVramUsage();
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(vram));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }

          if (req.url === '/api/upscale' && req.method === 'POST') {
            try {
              const payload = await readJsonBody(req);
              const result = await runUpscale(payload);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(result));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }

          if (req.url === '/api/expand' && req.method === 'POST') {
            try {
              const payload = await readJsonBody(req);
              const result = await runExpand(payload);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(result));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
            return;
          }

          next();
        });
      }
    }
  ],
  server: {
    port: 5173,
    host: true
  }
});
