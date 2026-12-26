// @vitest-environment node
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { exportToJson } from '@/composition/data/import-export';
import { largePortfolio } from '@/composition/testing/fixtures/large-portfolio';
import { readExport } from '../read-export';

let folder: string;
const save = async (name: string, text: string, age: number) => {
  const file = path.join(folder, name);
  await writeFile(file, text);
  await utimes(file, Date.now() / 1000 - age, Date.now() / 1000 - age);
  return file;
};

beforeEach(async () => { folder = await mkdtemp(path.join(tmpdir(), 'pippin-mcp-')); });
afterEach(() => rm(folder, { recursive: true, force: true }));

describe('reading an export for the MCP server', () => {
  it("takes a folder's newest export, and leaves other files alone", async () => {
    await save('pippin-export-2026-01-01.json', exportToJson(largePortfolio(1)), 100);
    await save('pippin-export-2026-01-01 (1).json', exportToJson(largePortfolio(2)), 50);
    await save('notes.json', '{}', 0);
    const { data, asOf } = await readExport(folder);
    expect(data.projects).toHaveLength(2);
    expect(Date.parse(asOf)).not.toBeNaN();
  });

  // Skipping either name would answer from an older portfolio without saying so.
  it.each([['pippin', 'prismos'], ['prismos', 'pippin']])('takes the newest when it is a %s export beside a %s one', async (newer, older) => {
    await save(`${older}-export-2027-01-01.json`, exportToJson(largePortfolio(1)), 100);
    await save(`${newer}-export-2027-01-02.json`, exportToJson(largePortfolio(2)), 50);
    expect((await readExport(folder)).data.projects).toHaveLength(2);
  });

  it('says what to do about a folder without one, and a file that is not one', async () => {
    await expect(readExport(folder)).rejects.toThrow('use Export JSON and save the file there');
    const file = await save('other.json', '{"a":1}', 0);
    await expect(readExport(file)).rejects.toThrow('other.json cannot be read: it is not a Pippin export.');
  });

  it('reads a UTF-8 byte-order mark and reports the timestamp in the backup', async () => {
    const json = exportToJson(largePortfolio(1));
    const file = await save('portfolio.json', '\uFEFF' + json, 0);
    expect((await readExport(file)).asOf).toBe(JSON.parse(json).exportedAt);
  });

  it('refuses a damaged UTF-8 byte instead of changing a project name', async () => {
    const data = largePortfolio(1);
    const bytes = Buffer.from(exportToJson(data));
    bytes[bytes.indexOf(data.projects[0]!.name)] = 0xff;
    const file = path.join(folder, 'portfolio.json');
    await writeFile(file, bytes);
    await expect(readExport(file)).rejects.toThrow('Could not read portfolio.json. JSON backups must use UTF-8.');
  });
});
