/** Several times the largest export: a full browser holds about 5 million characters, 10 MB at most in a file. */
const IMPORT_LIMIT_MB = 25;

/**
 * The text of a file chosen for import, or the error to show. The size is
 * checked before reading, so an oversized file never reaches memory.
 */
export async function readImportFile(file: File, kind: 'json' | 'csv'): Promise<{ text: string } | { error: string }> {
  if (file.size > IMPORT_LIMIT_MB * 1024 * 1024) return { error: `${file.name} is larger than the ${IMPORT_LIMIT_MB} MB import limit.` };
  let bytes: ArrayBuffer;
  try {
    bytes = await file.arrayBuffer();
  } catch (err) {
    console.error('[import] Could not read the file.', err);
    return { error: `Could not read ${file.name}.` };
  }
  return decodeImportFile(bytes, file.name, kind);
}

/** The browser and the MCP reader must interpret the same backup identically. */
export function decodeImportFile(bytes: ArrayBuffer | Uint8Array, name: string, kind: 'json' | 'csv'): { text: string } | { error: string } {
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    // Excel's plain CSV uses Windows-1252. Applying it to a damaged JSON backup would change every accent.
    if (kind === 'csv') return { text: new TextDecoder('windows-1252').decode(bytes) };
    return { error: `Could not read ${name}. JSON backups must use UTF-8.` };
  }
}
