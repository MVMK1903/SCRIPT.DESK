'use strict';

const MODEL = process.env.SD_AI_MODEL || 'gemini-3.8-flash';

const allowedModels = new Set([
  'gemini-3.8-flash',
  'gemini-3.1-flash-lite'
]);

if (!allowedModels.has(MODEL)) {
  throw new Error('Unsupported AI model.');
}

let active = 0;
let requests = [];

const fail = (code, message) => ({
  error: { code, message }
});

async function generate(data, signal) {
  const key = process.env.GEMINI_API_KEY;

  if (!key) {
    return fail('no_key', 'Configure Gemini on the local server.');
  }

  if (!data || typeof data.prompt !== 'string' ||
      !data.prompt.trim() ||
      Buffer.byteLength(data.prompt) > 262144) {
    return fail('prompt_too_large', 'Invalid or oversized prompt.');
  }

  const images = data.images || [];

  if (!Array.isArray(images) || images.length > 4) {
    return fail('upstream_error', 'Too many images.');
  }

  const parts = [];
  let imageSize = 0;

  for (const image of images) {
    if (!image ||
        !['image/png', 'image/jpeg'].includes(image.mime) ||
        typeof image.data !== 'string' ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)) {
      return fail('upstream_error', 'Invalid image.');
    }

    imageSize += Buffer.byteLength(image.data, 'base64');

    if (imageSize > 12 * 1024 * 1024) {
      return fail('prompt_too_large', 'Images are too large.');
    }

    parts.push({
      inline_data: {
        mime_type: image.mime,
        data: image.data
      }
    });
  }

  parts.push({ text: data.prompt });

  const now = Date.now();

  requests = requests.filter(t => now - t < 86400000);

  if (active >= 2 ||
      requests.length >= 100 ||
      requests.filter(t => now - t < 60000).length >= 20) {
    return fail('rate_limited', 'Local AI usage limit reached.');
  }

  active++;
  requests.push(now);

  try {
    const generationConfig = {
      maxOutputTokens: Math.max(
        1024,
        Math.min(16384, Number(data.maxOut) || 16384)
      ),
      temperature: 0.2
    };

    if (data.json === true) {
      generationConfig.responseMimeType = 'application/json';
    }

    const response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' +
      MODEL + ':generateContent',
      {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(120000)
        ]),
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig
        })
      }
    );

    if (!response.ok) {
      if (response.status === 429)
        return fail('rate_limited', 'Gemini quota reached.');

      if ([401, 403].includes(response.status))
        return fail('bad_key', 'Gemini access was denied.');

      if (response.status === 404)
        return fail('bad_model', 'Gemini model unavailable.');

      return fail(
        'upstream_error',
        'Gemini request failed: HTTP ' + response.status
      );
    }

    const result = await response.json();

    const candidate = result.candidates?.[0];

    if (result.promptFeedback?.blockReason ||
        candidate?.finishReason === 'SAFETY') {
      return fail('refused', 'Gemini blocked this request.');
    }

    const text = (candidate?.content?.parts || [])
      .filter(p => !p.thought && typeof p.text === 'string')
      .map(p => p.text)
      .join('');

    if (!text.trim()) {
      return fail('empty_completion', 'Gemini returned no text.');
    }

    return {
      text,
      truncated: candidate.finishReason === 'MAX_TOKENS',
      model: MODEL
    };

  } catch (e) {
    return fail(
      signal.aborted ? 'cancelled' : 'upstream_error',
      'AI request interrupted or unavailable.'
    );
  } finally {
    active--;
  }
}

module.exports = { generate };
