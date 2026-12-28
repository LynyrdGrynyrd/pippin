import { unzlibSync, zlibSync } from 'fflate/browser';

// Keep the settings, revision and history together in one atomic setItem. Undo and
// the import size check must use the same representation as a portfolio save.
const PREFIX = 'zlib:';
const MAX_BYTES = 25 * 1024 * 1024; // The JSON import limit.

function pack(rows: unknown[]): unknown[] | string {
  const json = JSON.stringify(rows);
  if (json.length < 64 * 1024) return rows;
  const bytes = new TextEncoder().encode(json);
  if (bytes.length > MAX_BYTES) return rows;
  const compressed = zlibSync(bytes);
  // Spread in small chunks to stay below the browser's argument limit.
  let binary = '';
  for (let i = 0; i < compressed.length; i += 8192) {
    binary += String.fromCharCode(...compressed.subarray(i, i + 8192));
  }
  const packed = `${PREFIX}${bytes.length}:${btoa(binary)}`;
  return packed.length < json.length ? packed : rows;
}

function unpack(packed: string): unknown {
  const separator = packed.indexOf(':', PREFIX.length);
  const length = Number(packed.slice(PREFIX.length, separator));
  if (separator < 0 || !Number.isSafeInteger(length) || length <= 0 || length > MAX_BYTES) throw new Error('Invalid portfolio history length.');
  const binary = atob(packed.slice(separator + 1));
  const compressed = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  // Limit the output even if the stored length is damaged. One extra byte exposes truncation.
  const bytes = unzlibSync(compressed, { out: new Uint8Array(length + 1) });
  if (bytes.length !== length) throw new Error('Incomplete portfolio history.');
  // fflate doesn't check the zlib trailer. Check Adler-32 before accepting even valid-looking numbers.
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const expected = new DataView(compressed.buffer).getUint32(compressed.length - 4);
  if (b * 65536 + a !== expected) throw new Error('Damaged portfolio history.');
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

/** Browser records only. The normal export and server API always carry plain arrays. */
export function encodeBrowserHistory(value: unknown): string {
  return JSON.stringify(value, (key, field: unknown) => key === 'snapshots' && Array.isArray(field) ? pack(field) : field);
}

export function decodeBrowserHistory(raw: string): unknown {
  if (!raw.includes(PREFIX)) return JSON.parse(raw);
  return JSON.parse(raw, (key, field: unknown) =>
    key === 'snapshots' && typeof field === 'string' && field.startsWith(PREFIX) ? unpack(field) : field);
}
