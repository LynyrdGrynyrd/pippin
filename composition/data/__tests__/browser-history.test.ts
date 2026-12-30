import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { setDAL } from '@/composition/store/dal-provider';
import { capturePortfolio, comparePortfolios } from '@/modules/portfolio/model/portfolio-snapshot';
import { isActiveProject } from '@/modules/projects/model';
import { DATA_FORMAT_KEY, PREVIOUS_DATA_KEY, STORAGE_KEYS } from '@/platform/storage/client-storage';
import { newId } from '@/shared/lib/new-id';
import { BROWSER_FORMAT } from '../data-format';
import { getStorageFailures, localStorageDAL as dal, resetStorageFailuresForTests } from '../dal-client';
import { exportToJson, importFromJson } from '../import-export';
import { hasRoomForCopy, readPreviousData } from '../previous-data';
import { replaceAll } from '../replace-all';
import { emptySnapshot, ReplaceAllSnapshotSchema } from '../replace-all-snapshot';

const base = ReplaceAllSnapshotSchema.parse(emptySnapshot(MATERIALS_SET.portfolio.settings));
function portfolio(count: number, months: number) {
  const open = MATERIALS_SET.projects.filter(isActiveProject);
  const projects = Array.from({ length: count }, (_, i) => ({
    ...open[i % open.length]!, id: newId(), name: `Research Δ ${i} 🧪`,
  }));
  const snapshots = Array.from({ length: months }, (_, i) =>
    capturePortfolio(projects, `Review ${i + 1}`, newId(), new Date(Date.UTC(2024, i, 1)).toISOString()));
  return { ...base, projects, portfolio: { ...base.portfolio, snapshots } };
}

beforeEach(() => {
  window.localStorage.clear();
  resetStorageFailuresForTests();
  setDAL(dal);
});
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  resetStorageFailuresForTests();
});

describe('browser portfolio history', () => {
  it('saves 25 months on 300 projects, edits settings and restores the full JSON and Undo copy', async () => {
    vi.spyOn(navigator, 'vendor', 'get').mockReturnValue('Google Inc.');
    const data = portfolio(300, 25);
    const snapshots = data.portfolio.snapshots;
    expect(JSON.stringify(data).length).toBeGreaterThan(5_000_000);
    await replaceAll({ ...data, portfolio: { ...data.portfolio, snapshots: snapshots.slice(0, 24) } });
    await dal.portfolio.upsert(data.portfolio);
    const stored = (await dal.portfolio.get())!;
    await dal.portfolio.upsert({ ...stored, settings: { ...stored.settings, gridlockThreshold: 350 } });
    resetStorageFailuresForTests();
    const loaded = (await dal.portfolio.get())!;
    expect(loaded.settings.gridlockThreshold).toBe(350);
    expect(comparePortfolios(loaded.snapshots![0]!, loaded.snapshots![24]!)).toMatchObject({ added: 0, removed: 0, ecvChange: 0 });
    const json = exportToJson({ ...data, portfolio: loaded });
    expect(JSON.parse(json).portfolio.snapshots).toHaveLength(25);
    const result = importFromJson(json);
    if ('error' in result || !result.data.portfolio) throw new Error('Backing up the portfolio failed');
    const restored = { ...result.data, portfolio: result.data.portfolio };
    expect(hasRoomForCopy(restored)).toBe(true);
    await dal.portfolio.upsert({ ...loaded, snapshots: snapshots.slice(1) });
    await replaceAll(restored, { replacedBy: 'restore.json' });
    const previous = readPreviousData();
    if (!previous || 'writes' in previous) throw new Error('Missing Undo copy');
    expect(JSON.stringify(previous.snapshot.portfolio.snapshots)).toEqual(JSON.stringify(snapshots.slice(1)));
    expect(JSON.stringify((await dal.portfolio.get())!.snapshots)).toEqual(JSON.stringify(snapshots));
  }, 30_000);

  it('reads existing plain history, keeps the newer tab’s copy and refuses damaged history', async () => {
    const data = portfolio(60, 4);
    const raw = JSON.stringify(data.portfolio);
    localStorage.setItem(STORAGE_KEYS.portfolio, raw);
    const loaded = (await dal.portfolio.get())!;
    expect(loaded.snapshots).toEqual(data.portfolio.snapshots);
    await dal.portfolio.upsert(loaded);
    const compressed = localStorage.getItem(STORAGE_KEYS.portfolio)!;
    expect(compressed.length).toBeLessThan(raw.length);
    expect(localStorage.getItem(DATA_FORMAT_KEY)).toBe(BROWSER_FORMAT);
    const record = JSON.parse(compressed);
    const changed = JSON.stringify({ ...record, updatedAt: '2026-06-01T10:00:00.000Z' });
    localStorage.setItem(STORAGE_KEYS.portfolio, changed);
    await expect(dal.portfolio.upsert(loaded)).rejects.toMatchObject({ status: 409 });
    expect(localStorage.getItem(STORAGE_KEYS.portfolio)).toBe(changed);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Flip a byte in the checksum without changing the compressed content.
    const [prefix, length, encoded] = record.snapshots.split(':');
    const bytes = atob(encoded);
    const damagedBytes = bytes.slice(0, -1) + String.fromCharCode(bytes.charCodeAt(bytes.length - 1) ^ 1);
    const damaged = JSON.stringify({ ...record, snapshots: [prefix, length, btoa(damagedBytes)].join(':') });
    localStorage.setItem(STORAGE_KEYS.portfolio, damaged);
    expect(await dal.portfolio.get()).toBeNull();
    expect(getStorageFailures()).toMatchObject([{ key: STORAGE_KEYS.portfolio, raw: damaged }]);
    await expect(dal.portfolio.upsert(loaded)).rejects.toThrow(/could not be read/);
    expect(localStorage.getItem(STORAGE_KEYS.portfolio)).toBe(damaged);
  });

  it('keeps the previous capture if saving a larger history runs out of space', async () => {
    const data = portfolio(60, 8);
    await replaceAll({ ...data, portfolio: { ...data.portfolio, snapshots: data.portfolio.snapshots.slice(0, 4) } });
    const before = localStorage.getItem(STORAGE_KEYS.portfolio);
    // Fill jsdom's 5,000,000 code-unit allowance up to the last character.
    const used = Object.entries(localStorage).reduce((sum, [key, value]) => sum + key.length + value.length, 0);
    localStorage.setItem('pad', ' '.repeat(5_000_000 - used - 3));
    await expect(dal.portfolio.upsert(data.portfolio)).rejects.toThrow(/storage is full/);
    expect(localStorage.getItem(STORAGE_KEYS.portfolio)).toBe(before);
    expect((await dal.portfolio.get())!.snapshots).toHaveLength(4);
  });

  it('restores the prior snapshot bytes when the last write of a replace fails', async () => {
    const data = portfolio(60, 4);
    await replaceAll(data);
    const before = localStorage.getItem(STORAGE_KEYS.portfolio);
    const original = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === PREVIOUS_DATA_KEY) throw new DOMException('Quota exceeded', 'QuotaExceededError');
      original.call(this, key, value);
    });
    await expect(replaceAll(base, { replacedBy: 'Clear' })).rejects.toThrow(/storage is full/);
    expect(localStorage.getItem(STORAGE_KEYS.portfolio)).toBe(before);
    expect((await dal.portfolio.get())!.snapshots).toEqual(data.portfolio.snapshots);
    expect(await dal.projects.list()).toHaveLength(60);
  });
});
