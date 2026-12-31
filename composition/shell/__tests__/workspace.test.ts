import { describe, expect, it } from 'vitest';
import { decodeLinks, pipelineLink, remember } from '../workspace';

describe('workspace shortcuts', () => {
  it('retains only pipeline filters and sorting', () => {
    expect(pipelineLink('?status=all&q=metal&sort=ecv&dir=desc&ref=private')).toBe('/pipeline?q=metal&status=all&sort=ecv&dir=desc');
    expect(pipelineLink('https://example.org')).toBe('/pipeline');
  });
  it('scopes bookmarks to the current workspace and ignores invalid data', () => {
    const links = {recent:['a'], pins:['b'], views:[{title:'Mine', query:'?q=lead'}]};
    const raw = JSON.stringify({scope:'alice',...links});
    expect(decodeLinks(raw, 'alice')).toEqual(links);
    expect(decodeLinks(raw, 'bob').pins).toEqual([]);
    expect(decodeLinks('{', 'alice').views).toEqual([]);
    expect(decodeLinks(JSON.stringify({scope:'alice',...links,pins:[{}]}),'alice').pins).toEqual([]);
  });
  it('remembers the last five unique projects in order', () => {
    expect(remember('c', ['a','b','c','d','e'])).toEqual(['c','a','b','d','e']);
    expect(remember('f', ['a','b','c','d','e'])).toEqual(['f','a','b','c','d']);
  });
});
