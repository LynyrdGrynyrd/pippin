// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PRISM_CRITERIA } from '@/modules/prism/model';

const authState = vi.hoisted(() => ({
  enabled: false,
  user: { userId: 'u1', name: 'Eva', role: 'evaluator' } as { userId: string; name: string; role: string } | null,
}));

vi.mock('@/platform/runtime/auth-flag', () => ({
  isAuthEnabled: () => authState.enabled,
}));

vi.mock('@/platform/auth/auth-session', () => ({
  getAuthenticatedUser: vi.fn(async () => authState.user),
}));

import { POST } from './route';
import { runByokPrismScore } from '@/composition/ai/prism-relay';

const ALL_SCORES = Object.fromEntries(
  PRISM_CRITERIA.flatMap((c) => c.subFactors.map((sf) => [sf.id, 7])),
);
const AI_JSON_WITH_FAKE_PS = JSON.stringify({ scores: ALL_SCORES, ps: 99, totalScore: 99, recommendation: 'Go' });

function post(body: unknown, headers: Record<string, string> = {}) {
  return POST(
    new Request('https://pippin.example.test/api/ai/prism-score', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://pippin.example.test',
        'x-provider-api-key': 'sk-test-secret-key-123',
        ...headers,
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
}

afterEach(() => {
  authState.enabled = false;
  authState.user = { userId: 'u1', name: 'Eva', role: 'evaluator' };
  vi.restoreAllMocks();
});

describe('POST /api/ai/prism-score', () => {
  it('refuses cross-origin requests with 403 and no-store', async () => {
    const res = await post(
      { provider: 'openai', model: 'gpt-4.1', prompt: 'score' },
      { origin: 'https://evil.example.test' },
    );
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('requires application/json (415) and an API key header (400)', async () => {
    const wrongType = await POST(
      new Request('https://pippin.example.test/api/ai/prism-score', {
        method: 'POST',
        headers: { 'content-type': 'text/plain', origin: 'https://pippin.example.test', 'x-provider-api-key': 'sk-1' },
        body: '{}',
      }),
    );
    expect(wrongType.status).toBe(415);

    const noKey = await POST(
      new Request('https://pippin.example.test/api/ai/prism-score', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'https://pippin.example.test' },
        body: JSON.stringify({ provider: 'openai', model: 'gpt-4.1', prompt: 'score' }),
      }),
    );
    expect(noKey.status).toBe(400);
    expect(noKey.headers.get('cache-control')).toBe('no-store');
  });

  it('enforces session and run:prism permission in DB mode', async () => {
    authState.enabled = true;
    authState.user = null;
    expect((await post({ provider: 'openai', model: 'gpt-4.1', prompt: 'score' })).status).toBe(401);

    authState.user = { userId: 'v1', name: 'Vic', role: 'viewer' };
    expect((await post({ provider: 'openai', model: 'gpt-4.1', prompt: 'score' })).status).toBe(403);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ choices: [{ message: { content: AI_JSON_WITH_FAKE_PS } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    authState.user = { userId: 'e1', name: 'Eva', role: 'evaluator' };
    const allowed = await post({ provider: 'openai', model: 'gpt-4.1', prompt: 'score' });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get('cache-control')).toBe('no-store');
  });

  it('supports all five hardcoded providers and strips LLM-computed ps/totalScore', async () => {
    const cases = [
      {
        provider: 'anthropic' as const,
        model: 'claude-sonnet-4-6',
        expectedUrl: 'https://api.anthropic.com/v1/messages',
        body: { content: [{ type: 'text', text: `\`\`\`json\n${AI_JSON_WITH_FAKE_PS}\n\`\`\`` }] },
      },
      {
        provider: 'openai' as const,
        model: 'gpt-4.1',
        expectedUrl: 'https://api.openai.com/v1/chat/completions',
        body: { choices: [{ message: { content: AI_JSON_WITH_FAKE_PS } }] },
      },
      {
        provider: 'gemini' as const,
        model: 'gemini-2.5-pro',
        expectedUrl: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent',
        body: { candidates: [{ content: { parts: [{ text: AI_JSON_WITH_FAKE_PS }] } }] },
      },
      {
        provider: 'deepseek' as const,
        model: 'deepseek-chat',
        expectedUrl: 'https://api.deepseek.com/chat/completions',
        body: { choices: [{ message: { content: AI_JSON_WITH_FAKE_PS } }] },
      },
      {
        provider: 'perplexity' as const,
        model: 'sonar-pro',
        expectedUrl: 'https://api.perplexity.ai/chat/completions',
        body: { choices: [{ message: { content: `Analysis:\n\`\`\`json\n${AI_JSON_WITH_FAKE_PS}\n\`\`\`` } }] },
      },
    ];

    for (const c of cases) {
      const fetchMock = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
        expect(String(url)).toBe(c.expectedUrl);
        if (c.provider === 'gemini') {
          expect(String(url)).not.toContain('sk-test-secret-key-123');
          expect(new Headers(init?.headers).get('x-goog-api-key')).toBe('sk-test-secret-key-123');
        }
        return new Response(JSON.stringify(c.body), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      });

      const result = await runByokPrismScore({
        provider: c.provider,
        model: c.model,
        prompt: 'score project',
        apiKey: 'sk-test-secret-key-123',
        fetchImpl: fetchMock as typeof fetch,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.count).toBe(20);
        expect(result.ignored).toEqual(['ps', 'totalScore']);
        expect(result.output.recommendation).toBe('Go');
        expect(result.output).not.toHaveProperty('ps');
        expect(result.output).not.toHaveProperty('totalScore');
      }
    }
  });

  it('rejects Gemini path-traversal model names before fetching', async () => {
    const fetchMock = vi.fn();
    const res = await runByokPrismScore({
      provider: 'gemini',
      model: 'foo/../../bar',
      prompt: 'score',
      apiKey: 'sk-secret',
      fetchImpl: fetchMock as typeof fetch,
    });
    expect(res).toEqual({ ok: false, status: 400, error: 'Invalid Gemini model name.' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('maps 401, 429, and timeout failures cleanly without echoing the API key', async () => {
    const secret = 'sk-never-leak-this-key';
    const r401 = await runByokPrismScore({
      provider: 'openai',
      model: 'gpt-4.1',
      prompt: 'score',
      apiKey: secret,
      fetchImpl: (async () => new Response(`bad key ${secret}`, { status: 401 })) as typeof fetch,
    });
    expect(r401).toEqual({ ok: false, status: 401, error: 'Provider rejected the API key.' });
    expect(JSON.stringify(r401)).not.toContain(secret);

    const r429 = await runByokPrismScore({
      provider: 'anthropic',
      model: 'claude-sonnet-4-6',
      prompt: 'score',
      apiKey: secret,
      fetchImpl: (async () => new Response('rate limit', { status: 429 })) as typeof fetch,
    });
    expect(r429).toEqual({ ok: false, status: 429, error: 'Provider rate limit reached. Try again shortly.' });

    const rTimeout = await runByokPrismScore({
      provider: 'deepseek',
      model: 'deepseek-chat',
      prompt: 'score',
      apiKey: secret,
      fetchImpl: (async () => {
        const err = new Error(`timed out ${secret}`);
        err.name = 'TimeoutError';
        throw err;
      }) as typeof fetch,
    });
    expect(rTimeout).toEqual({ ok: false, status: 504, error: 'Provider timed out before returning scores.' });
    expect(JSON.stringify(rTimeout)).not.toContain(secret);
  });
});
