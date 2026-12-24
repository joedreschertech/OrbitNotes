'use strict';

const GROQ_COMPLETIONS = 'https://api.groq.com/openai/v1/chat/completions';
const RETRY_WITH_ANOTHER_KEY = new Set([401, 403, 429]);

function readGroqKeys(environment) {
  let additional = [];
  try {
    const value = JSON.parse(environment.GROQ_API_KEYS || '[]');
    if (Array.isArray(value)) additional = value;
  } catch {
    // The single-key setting still works if the key list is malformed.
  }
  const usable = [...additional.slice(0, 8), environment.GROQ_API_KEY]
    .filter(key => typeof key === 'string' && key.length >= 8 && key.length <= 500 && !/[\s\u0000-\u001f]/.test(key));
  return [...new Set(usable)];
}

function createGroqTransport(keys, fetchImpl) {
  let preferred = 0;
  return async (url, options) => {
    if (url !== GROQ_COMPLETIONS || keys.length === 0) return fetchImpl(url, options);
    const first = preferred;
    for (let attempt = 0; attempt < keys.length; attempt++) {
      const index = (first + attempt) % keys.length;
      const response = await fetchImpl(url, {
        ...options,
        headers: { ...options.headers, Authorization: 'Bearer ' + keys[index] },
      });
      if (!RETRY_WITH_ANOTHER_KEY.has(response.status) || attempt === keys.length - 1 || options.signal?.aborted) {
        if (response.ok) preferred = index;
        return response;
      }
      await response.body?.cancel().catch(() => {});
    }
  };
}

module.exports = {readGroqKeys, createGroqTransport};
