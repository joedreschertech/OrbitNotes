'use strict';
const { createHash } = require('node:crypto');

// Local, bounded working memory only. Keys are hashes of the complete sanitized
// source, never note IDs: edits and different selections cannot use stale context.
function createContextCache({ maxEntries = 256, maxBytes = 2 * 1024 * 1024 } = {}) {
  let entries = new Map(), bytes = 0;
  function key(scope, source) {
    return createHash('sha256').update('joenotes-context-v1\0').update(scope).update('\0').update(source).digest('hex');
  }
  function get(scope, source) {
    const id = key(scope, source), value = entries.get(id);
    if (value === undefined) return undefined;
    entries = new Map([...entries].filter(([entry]) => entry !== id).concat([[id, value]]));
    return value;
  }
  function set(scope, source, text) {
    const size = Buffer.byteLength(text, 'utf8');
    if (size > maxBytes) return;
    const id = key(scope, source), previous = entries.get(id);
    bytes += size - (previous === undefined ? 0 : Buffer.byteLength(previous, 'utf8'));
    entries = new Map([...entries].filter(([entry]) => entry !== id).concat([[id, text]]));
    while (entries.size > maxEntries || bytes > maxBytes) {
      const [oldest, value] = entries.entries().next().value;
      bytes -= Buffer.byteLength(value, 'utf8');
      entries = new Map([...entries].filter(([entry]) => entry !== oldest));
    }
  }
  return { get, set };
}
module.exports = { createContextCache };
