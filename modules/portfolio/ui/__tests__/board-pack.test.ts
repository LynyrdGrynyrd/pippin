import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { MATERIALS_SET } from '@/composition/demo/materials-set';
import { boardPack } from '../board-pack';
import { presentation } from '../board-presentation';

const demo = MATERIALS_SET;
const day = demo.gateReviews[0]!.reviewDate;
const options = {
  name: 'Materials & <Products>', projects: demo.projects, reviews: demo.gateReviews, today: '2026-12-31', day,
  plan: demo.portfolio.settings.capacityPlan, flagged: [], excluded: new Set<string>(),
};
describe('Board pack', () => {
  it('separates the live totals, a proposed exclusion and recorded decisions on the chosen day', () => {
    const copy = structuredClone(demo.projects);
    const deck = boardPack({ ...options, excluded: new Set(['proj-laser-mark','proj-hffr-pa6']) });
    expect(deck.metrics.map(entry => entry.value)).toEqual(['9','$22.9M','1','3']);
    expect(deck.groups.find(g => g.title === 'What if')?.rows[1]!.value).toBe('$14.5M');
    expect(deck.groups.find(g => g.title === 'Decisions')?.rows).toHaveLength(demo.gateReviews.filter(r => r.reviewDate === day).length);
    expect(deck.groups.find(g => g.title === 'Open actions')?.rows).toHaveLength(3);
    expect(demo.projects).toEqual(copy);
  });
  it('keeps absent figures blank and excludes decisions on a different day', () => {
    const deck = boardPack({ ...options, projects: [], day: '2030-01-01', plan: undefined });
    expect(deck.metrics.map(entry => entry.value)).toEqual(['0','—','—','0']);
    expect(deck.groups.some(g => g.title === 'Decisions')).toBe(false);
  });
  it('generates editable Office slides, escaping input and preserving long text in notes', async () => {
    const text = 'Council <A&B> ' + 'long record '.repeat(60);
    const deck = boardPack({ ...options, reviews: [{...demo.gateReviews[0]!, rationale: text }] });
    const files = unzipSync(new Uint8Array(await presentation(deck)));
    const xml = Object.entries(files).filter(([k]) => /^ppt\/slides\/slide\d+.xml$/.test(k)).map(([,v]) => strFromU8(v)).join('');
    expect(xml).toContain('Materials &amp; &lt;Products&gt;');
    expect(xml).toContain('Council &lt;A&amp;B&gt;');
    expect(xml).toContain('$22.9M');
    const notes = Object.entries(files).filter(([k])=>k.startsWith('ppt/notesSlides/notesSlide')).map(([,v])=>strFromU8(v)).join('');
    expect(notes).toContain('long record '.repeat(58));
  });
});
