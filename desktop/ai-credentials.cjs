'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { atomicWrite } = require('./storage.cjs');
const providers = ['groq', 'nvidia'];
function credentialStore(directory, safeStorage) {
  const filename = path.join(directory, 'ai-credentials.json');
  const available = () => {
    try { return !!safeStorage?.isEncryptionAvailable() && safeStorage.getSelectedStorageBackend?.() !== 'basic_text'; } catch { return false; }
  };
  function read() {
    if (!available()) return {};
    try {
      if (fs.statSync(filename).size > 20000) return {};
      const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
      if (saved.version !== 1 || typeof saved.encrypted !== 'string') return {};
      const value = JSON.parse(safeStorage.decryptString(Buffer.from(saved.encrypted, 'base64')));
      return Object.fromEntries(providers.filter(p => typeof value[p] === 'string' && value[p].length >= 8 && value[p].length <= 500 && !/[\s\u0000-\u001f]/.test(value[p])).map(p => [p, value[p]]));
    } catch { return {}; }
  }
  function configure(value) {
    if (!available()) return { ok: false, message: 'Unlock your Mac keychain to connect AI securely.' };
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(k => !providers.includes(k))) return { ok: false, message: 'Choose NVIDIA or Groq credentials.' };
    if (providers.some(p => value[p] !== undefined && (typeof value[p] !== 'string' || (value[p] !== '' && (value[p].length < 8 || value[p].length > 500 || /[\s\u0000-\u001f]/.test(value[p])))))) return { ok: false, message: 'Enter a valid API key.' };
    try {
      const updated = { ...read(), ...value };
      const encrypted = safeStorage.encryptString(JSON.stringify(updated)).toString('base64');
      fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
      atomicWrite(filename, JSON.stringify({ version: 1, encrypted }));
      fs.chmodSync(filename, 0o600);
      return { ok: true };
    } catch { return { ok: false, message: 'Could not save the AI connection securely. Please try again.' }; }
  }
  return { read, configure, available };
}
module.exports = { credentialStore };
