import { describe, expect, it, vi } from 'vitest';

import { readImportFile } from '../read-import-file';

const LIMIT = 25 * 1024 * 1024;

function fileOfSize(size: number): File {
  const file = new File(['{}'], 'portfolio.json', { type: 'application/json' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('readImportFile', () => {
  it('refuses a file over 25 MB without reading it', async () => {
    const file = fileOfSize(LIMIT + 1);
    const read = vi.spyOn(file, 'arrayBuffer');

    expect(await readImportFile(file, 'json')).toEqual({ error: 'portfolio.json is larger than the 25 MB import limit.' });
    expect(read).not.toHaveBeenCalled();
  });

  it('reads a file of exactly 25 MB', async () => {
    expect(await readImportFile(fileOfSize(LIMIT), 'json')).toEqual({ text: '{}' });
  });

  it('reports a file the browser cannot read', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const file = fileOfSize(10);
    vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new DOMException('gone', 'NotReadableError'));

    expect(await readImportFile(file, 'json')).toEqual({ error: 'Could not read portfolio.json.' });
    expect(error).toHaveBeenCalledOnce();
  });

  it('refuses a damaged UTF-8 byte in a JSON backup before it can corrupt every other accent', async () => {
    const file = new File(['{"name":"Pâte ', new Uint8Array([0xe9]), '"}'], 'portfolio.json');
    expect(await readImportFile(file, 'json')).toEqual({ error: 'Could not read portfolio.json. JSON backups must use UTF-8.' });
  });

  it('keeps accents and removes a UTF-8 byte-order mark from a JSON backup', async () => {
    const text = '{"name":"Pâte à papier"}';
    expect(await readImportFile(new File(['\uFEFF', text], 'portfolio.json'), 'json')).toEqual({ text });
  });

  // Accents and units came out as "P\uFFFDte" without a word.
  it("reads the file Excel's plain CSV writes, in Windows-1252, as it does UTF-8", async () => {
    const text = 'Pâte à papier, Über-Film 50 µm, 10 €';
    const windows1252 = Uint8Array.from(text, (char) => (char === '€' ? 0x80 : char.charCodeAt(0)));

    expect(await readImportFile(new File([windows1252], 'excel.csv'), 'csv')).toEqual({ text });
    expect(await readImportFile(new File([text], 'utf-8.csv'), 'csv')).toEqual({ text });
    // The byte-order mark Excel puts before UTF-8 is no part of the first column's name.
    expect(await readImportFile(new File(['\uFEFF', text], 'utf-8-bom.csv'), 'csv')).toEqual({ text });
  });
});
