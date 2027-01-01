import * as z from '@/shared/lib/zod';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';
import { SHORTCUTS_KEY } from '@/platform/storage/client-storage';
import { pipelineQuery, readPipelineView } from '@/modules/projects/ui/pipeline-view';

export const MAX_LINKS = 12;
const linksSchema = z.object({
  pins: z.array(z.string()).max(MAX_LINKS),
  recent: z.array(z.string()).max(5),
  views: z.array(z.object({ title: z.string().trim().min(1).max(60), query: z.string().max(2048) })).max(MAX_LINKS),
});
export type Links = z.output<typeof linksSchema>;

export function pipelineLink(search: string) {
  const query = pipelineQuery(readPipelineView(new URLSearchParams(search)));
  return query ? '/pipeline?' + query : '/pipeline';
}

export function remember(id: string, recent: string[]) {
  return [id, ...recent.filter(previous => previous !== id)].slice(0, 5);
}

const empty = (): Links => ({ pins: [], recent: [], views: [] });

export function decodeLinks(raw: string | null, scope: string): Links {
  try {
    const value: unknown = JSON.parse(raw ?? 'null');
    const parsed = linksSchema.extend({ scope: z.literal(scope) }).parse(value);
    return { pins: parsed.pins, views: parsed.views, recent: parsed.recent };
  } catch { return empty(); }
}

const storage = () => isAuthEnabled() ? window.sessionStorage : window.localStorage;

export function readLinks(scope: string) {
  try { return decodeLinks(storage().getItem(SHORTCUTS_KEY), scope); }
  catch { return empty(); }
}

export function writeLinks(scope: string, links: Links) {
  try {
    storage().setItem(SHORTCUTS_KEY, JSON.stringify({ scope, ...linksSchema.parse(links) }));
    return true;
  } catch { return false; }
}
