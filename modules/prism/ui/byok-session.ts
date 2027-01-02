import type { ByokProviderId } from '@/modules/prism/model';
import { BYOK_KEYS_SESSION_KEY } from '@/platform/storage/client-storage';

export type ByokKeyMap = Partial<Record<ByokProviderId, string>>;

/** Reads provider API keys stored only in this browser tab's sessionStorage (never localStorage or backups). */
export function readSessionByokKeys(): ByokKeyMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.sessionStorage.getItem(BYOK_KEYS_SESSION_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const next: ByokKeyMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'string' && value.length > 0) {
        if (key === 'anthropic' || key === 'openai' || key === 'gemini' || key === 'deepseek' || key === 'perplexity') {
          next[key] = value;
        }
      }
    }
    return next;
  } catch {
    return {};
  }
}

export function writeSessionByokKey(provider: ByokProviderId, apiKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readSessionByokKeys();
    const trimmed = apiKey.trim();
    if (trimmed) current[provider] = trimmed;
    else delete current[provider];
    if (Object.keys(current).length === 0) window.sessionStorage.removeItem(BYOK_KEYS_SESSION_KEY);
    else window.sessionStorage.setItem(BYOK_KEYS_SESSION_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors in private browsing or restricted contexts.
  }
}

export function clearSessionByokKeys(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(BYOK_KEYS_SESSION_KEY);
  } catch {
    // Ignore storage errors in private browsing or restricted contexts.
  }
}
