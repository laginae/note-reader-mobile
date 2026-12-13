'use strict';

const core = require('@laginae/note-reader-core');
const { uniqueReadingSuffix, normalizeAnchorText, MAX_AUDIO_CHECKPOINT_CHARS } = core;

// Reconstruct a split made under a different network load. The core validates
// the checkpoint; the mobile plan only adds a bounded character limit.
function keepBridge(checkpoint, raw) {
  if (checkpoint && raw?.audioId === checkpoint.audioId && raw.digest === checkpoint.digest
    && Number.isInteger(raw.bridge) && raw.bridge >= 132 && raw.bridge <= 190) checkpoint.bridge = raw.bridge;
  return checkpoint;
}

function normalizeReadingPositions(positions, update) {
  const result = update ? core.upsertReadingPosition(positions, update) : core.normalizeReadingPositions(positions);
  for (const [path, entry] of Object.entries(result)) {
    const raw = update?.filePath === path ? update : positions[path];
    keepBridge(entry.cachedAudio, raw?.cachedAudio);
  }
  return result;
}

async function chunkDigest(text) {
  if (!text || text.length > MAX_AUDIO_CHECKPOINT_CHARS || !globalThis.crypto?.subtle) return null;
  const bytes = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}

async function restorePreparedChunks(chunks, position) {
  const spans = [];
  let source = '';
  for (const chunk of chunks) {
    const text = normalizeAnchorText(typeof chunk === 'string' ? chunk : chunk.text);
    if (!text) continue;
    if (source) source += ' ';
    spans.push({ start: source.length, end: source.length + text.length, metadata: chunk.metadata || null });
    source += text;
  }
  const found = uniqueReadingSuffix(source, normalizeAnchorText(position?.anchor));
  if (!found) return null;
  const checkpoint = keepBridge(core.normalizeAudioCheckpoint(position.cachedAudio), position.cachedAudio);
  let exact = false;
  if (checkpoint) {
    try { exact = await chunkDigest(found.text.slice(0, checkpoint.length)) === checkpoint.digest; } catch {}
  }
  const span = spans.find(s => s.end > found.index);
  const firstEnd = exact ? found.index + checkpoint.length : span.end;
  const output = [{ text: source.slice(found.index, firstEnd), metadata: span.metadata }];
  for (const s of spans) if (s.end > firstEnd) {
    const text = source.slice(Math.max(s.start, firstEnd), s.end).trim();
    if (text) output.push({ text, metadata: s.metadata });
  }
  return { chunks: output, checkpoint: exact ? checkpoint : null };
}

function audioCheckpoint(audio) {
  if (!audio || audio.seeking || !(audio.duration > audio.currentTime + .25)) return null;
  return keepBridge(core.normalizeAudioCheckpoint({ ...audio.noteReaderCheckpoint, audioTime: audio.currentTime }),
    audio.noteReaderCheckpoint);
}

module.exports = { chunkDigest, restorePreparedChunks, audioCheckpoint, normalizeReadingPositions };
