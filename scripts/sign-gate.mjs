#!/usr/bin/env node
/**
 * Generates (if absent) an Ed25519 keypair in ./secrets/gate-private-key.pem
 * and signs ./lumen-portfolio/public/ivini-gate.json for https://ivini.tharuux.lk/ivini-gate.json.
 *
 * Keep ./secrets/gate-private-key.pem private — ONLY the public key is embedded in the Rust binary.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = path.resolve(import.meta.dirname, '..');
const secretsDir = path.join(rootDir, 'secrets');
const privPath = path.join(secretsDir, 'gate-private-key.pem');
const pubPath = path.join(secretsDir, 'gate-public-key.pem');
const outPath = path.join(rootDir, 'lumen-portfolio', 'public', 'ivini-gate.json');

fs.mkdirSync(secretsDir, { recursive: true });
fs.mkdirSync(path.dirname(outPath), { recursive: true });

if (!fs.existsSync(privPath) || !fs.existsSync(pubPath)) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(privPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  fs.writeFileSync(pubPath, publicKey.export({ type: 'spki', format: 'pem' }));
  console.log('Generated new Ed25519 keypair in secrets/');
}

const privKey = crypto.createPrivateKey(fs.readFileSync(privPath, 'utf8'));
const pubKey = crypto.createPublicKey(fs.readFileSync(pubPath, 'utf8'));
const spkiDer = pubKey.export({ type: 'spki', format: 'der' });
const rawPubBytes = spkiDer.subarray(spkiDer.length - 32);

const payload = {
  appId: 'com.ivini.studio',
  securityKey: process.env.IVINI_SECURITY_KEY || 'IVINI-FREE-2026-V1',
  minVersion: process.env.IVINI_MIN_VERSION || '1.1.0',
  latestVersion: process.env.IVINI_LATEST_VERSION || '1.1.0',
  status: process.env.IVINI_STATUS || 'active',
  licenseMode: process.env.IVINI_LICENSE_MODE || 'free',
  message: process.env.IVINI_MESSAGE || 'IVINI Studio verified and active.',
  downloadUrl: process.env.IVINI_DOWNLOAD_URL || 'https://ivini.tharuux.lk/#download',
  issuedAt: Math.floor(Date.now() / 1000),
};

const canonicalMessage = [
  payload.appId,
  payload.securityKey,
  payload.minVersion,
  payload.latestVersion,
  payload.status,
  payload.licenseMode,
  payload.message,
  payload.downloadUrl,
  String(payload.issuedAt),
].join('|');

const signature = crypto.sign(null, Buffer.from(canonicalMessage, 'utf8'), privKey).toString('base64');

fs.writeFileSync(outPath, JSON.stringify({ ...payload, signature }, null, 2) + '\n');
console.log('Signed manifest written to:', outPath);
console.log('Raw Ed25519 public key (32 bytes hex):', rawPubBytes.toString('hex'));
