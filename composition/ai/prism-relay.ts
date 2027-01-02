import {
  BYOK_GEMINI_MODEL_PATTERN,
  extractJsonFromAiResponse,
  parseAiScoresPaste,
  type ByokProviderId,
} from '@/modules/prism/model';
import { AI_RUN_PASTE_MAX, type AiRunOutput } from '@/modules/projects/model';

const SYSTEM_PROMPT =
  'You are an independent NPD portfolio analyst applying Cooper\'s PRISM framework. Score all 20 sub-factors from 0 to 10 based on the project context and your own evaluation. Return ONLY valid JSON matching the requested schema (with "scores", "reasoning", "factorSd", "totalSd", "strengths", "weaknesses", "bearCase", "risks", "nextSteps", and "recommendation"). Do not include "totalScore" or "ps".';

const REQUEST_TIMEOUT_MS = 90_000;

export interface ByokRelayInput {
  provider: ByokProviderId;
  model: string;
  prompt: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

export type ByokRelayResult =
  | {
      ok: true;
      provider: ByokProviderId;
      model: string;
      rawOutput: string;
      scores: Record<string, number>;
      count: number;
      output: AiRunOutput;
      dropped: string[];
      ignored: string[];
    }
  | {
      ok: false;
      status: 400 | 401 | 422 | 429 | 502 | 504;
      error: string;
    };

function mapUpstreamStatus(status: number): { status: 401 | 429 | 502; error: string } {
  if (status === 401 || status === 403) {
    return { status: 401, error: 'Provider rejected the API key.' };
  }
  if (status === 429) {
    return { status: 429, error: 'Provider rate limit reached. Try again shortly.' };
  }
  return { status: 502, error: 'Provider returned an error.' };
}

function extractText(provider: ByokProviderId, json: unknown): string {
  if (typeof json !== 'object' || json === null) return '';

  if (provider === 'anthropic') {
    const content = 'content' in json ? json.content : undefined;
    if (!Array.isArray(content)) return '';
    return content
      .map((block) => {
        if (typeof block === 'object' && block !== null && 'type' in block && block.type === 'text' && 'text' in block && typeof block.text === 'string') {
          return block.text;
        }
        return '';
      })
      .join('\n')
      .trim();
  }

  if (provider === 'gemini') {
    const candidates = 'candidates' in json ? json.candidates : undefined;
    const first = Array.isArray(candidates) ? candidates[0] : undefined;
    const content = typeof first === 'object' && first !== null && 'content' in first ? first.content : undefined;
    const parts = typeof content === 'object' && content !== null && 'parts' in content ? content.parts : undefined;
    if (!Array.isArray(parts)) return '';
    return parts
      .map((part) => (typeof part === 'object' && part !== null && 'text' in part && typeof part.text === 'string' ? part.text : ''))
      .join('\n')
      .trim();
  }

  // OpenAI-compatible: openai, deepseek, perplexity
  const choices = 'choices' in json ? json.choices : undefined;
  const first = Array.isArray(choices) ? choices[0] : undefined;
  const message = typeof first === 'object' && first !== null && 'message' in first ? first.message : undefined;
  const content = typeof message === 'object' && message !== null && 'content' in message ? message.content : undefined;
  return typeof content === 'string' ? content.trim() : '';
}

function buildProviderRequest(provider: ByokProviderId, model: string, prompt: string, apiKey: string): { url: string; init: RequestInit } | { error: string } {
  switch (provider) {
    case 'anthropic':
      return {
        url: 'https://api.anthropic.com/v1/messages',
        init: {
          method: 'POST',
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model,
            max_tokens: 4096,
            system: SYSTEM_PROMPT,
            messages: [{ role: 'user', content: prompt }],
          }),
        },
      };

    case 'openai':
      return {
        url: 'https://api.openai.com/v1/chat/completions',
        init: {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
          }),
        },
      };

    case 'deepseek':
      return {
        url: 'https://api.deepseek.com/chat/completions',
        init: {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
          }),
        },
      };

    case 'perplexity':
      return {
        url: 'https://api.perplexity.ai/chat/completions',
        init: {
          method: 'POST',
          headers: {
            authorization: `Bearer ${apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
          }),
        },
      };

    case 'gemini':
      if (!BYOK_GEMINI_MODEL_PATTERN.test(model) || model.includes('..')) {
        return { error: 'Invalid Gemini model name.' };
      }
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        init: {
          method: 'POST',
          headers: {
            'x-goog-api-key': apiKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        },
      };
  }
}

/**
 * Stateless server-side relay for BYOK AI-PRISM scoring.
 * Never persists, caches, or logs the caller's API key; only contacts hardcoded provider hosts.
 */
export async function runByokPrismScore({
  provider,
  model,
  prompt,
  apiKey,
  fetchImpl = fetch,
}: ByokRelayInput): Promise<ByokRelayResult> {
  const built = buildProviderRequest(provider, model, prompt, apiKey);
  if ('error' in built) {
    return { ok: false, status: 400, error: built.error };
  }

  let response: Response;
  try {
    response = await fetchImpl(built.url, {
      ...built.init,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const isTimeout = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return isTimeout
      ? { ok: false, status: 504, error: 'Provider timed out before returning scores.' }
      : { ok: false, status: 502, error: 'Could not reach the provider.' };
  }

  if (!response.ok) {
    const mapped = mapUpstreamStatus(response.status);
    return { ok: false, status: mapped.status, error: mapped.error };
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { ok: false, status: 502, error: 'Provider returned an unreadable response.' };
  }

  const text = extractText(provider, payload);
  const jsonText = extractJsonFromAiResponse(text);
  const rawOutput = jsonText.slice(0, AI_RUN_PASTE_MAX);
  const parsed = parseAiScoresPaste(rawOutput);
  if (parsed.kind === 'error') {
    return { ok: false, status: 422, error: parsed.message };
  }

  return {
    ok: true,
    provider,
    model,
    rawOutput,
    scores: parsed.scores,
    count: parsed.count,
    output: parsed.output,
    dropped: parsed.dropped,
    ignored: parsed.ignored,
  };
}
