import * as z from '@/shared/lib/zod';
import { PROMPT_RECORD_MAX } from '@/modules/projects/model';

export const ByokProviderIdSchema = z.enum(['anthropic', 'openai', 'gemini', 'deepseek', 'perplexity']);
export type ByokProviderId = z.output<typeof ByokProviderIdSchema>;

export const BYOK_MODEL_PATTERN = /^[a-zA-Z0-9._:/-]{1,80}$/;
export const BYOK_GEMINI_MODEL_PATTERN = /^[a-zA-Z0-9._-]{1,80}$/;

export interface ByokProviderDefinition {
  id: ByokProviderId;
  label: string;
  juryModel: string;
  defaultModel: string;
  keyHint: string;
}

export const BYOK_PROVIDERS: readonly ByokProviderDefinition[] = [
  { id: 'anthropic', label: 'Claude (Anthropic)', juryModel: 'Claude', defaultModel: 'claude-sonnet-4-6', keyHint: 'sk-ant-...' },
  { id: 'openai', label: 'ChatGPT (OpenAI)', juryModel: 'ChatGPT', defaultModel: 'gpt-4.1', keyHint: 'sk-...' },
  { id: 'gemini', label: 'Gemini (Google)', juryModel: 'Gemini', defaultModel: 'gemini-2.5-pro', keyHint: 'AIza...' },
  { id: 'deepseek', label: 'DeepSeek', juryModel: 'DeepSeek', defaultModel: 'deepseek-chat', keyHint: 'sk-...' },
  { id: 'perplexity', label: 'Perplexity Pro', juryModel: 'Perplexity Pro', defaultModel: 'sonar-pro', keyHint: 'pplx-...' },
] as const;

export const ByokScoreRequestSchema = z.object({
  provider: ByokProviderIdSchema,
  model: z.string().trim().min(1).max(80).regex(BYOK_MODEL_PATTERN),
  prompt: z.string().trim().min(1).max(PROMPT_RECORD_MAX),
});
export type ByokScoreRequest = z.output<typeof ByokScoreRequestSchema>;

/**
 * Pulls the structured PRISM JSON object out of an LLM response that may include narrative prose
 * or fenced markdown blocks. Prefers the last fenced block containing `"scores"`.
 */
export function extractJsonFromAiResponse(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return '';

  const fences = [...trimmed.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
  for (let i = fences.length - 1; i >= 0; i -= 1) {
    const inner = fences[i]?.[1]?.trim() ?? '';
    if (inner.includes('"scores"')) return inner;
  }

  if (trimmed.startsWith('{')) return trimmed;

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1).trim();
  }

  return trimmed;
}
