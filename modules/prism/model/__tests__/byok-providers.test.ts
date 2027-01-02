import { describe, expect, it } from 'vitest';
import {
  BYOK_GEMINI_MODEL_PATTERN,
  BYOK_MODEL_PATTERN,
  ByokScoreRequestSchema,
  extractJsonFromAiResponse,
} from '../byok-providers';

describe('byok-providers', () => {
  it('extracts the last fenced JSON block containing scores from prose', () => {
    const text = [
      'Here is an example: ```json\n{"example": true}\n```',
      'And here is the PRISM evaluation:',
      '```json',
      '{"scores":{"PA1":8},"recommendation":"Go"}',
      '```',
    ].join('\n');
    expect(extractJsonFromAiResponse(text)).toBe('{"scores":{"PA1":8},"recommendation":"Go"}');
  });

  it('handles raw JSON, prose-wrapped braces, and empty input', () => {
    expect(extractJsonFromAiResponse('  {"scores":{"PA1":7}}  ')).toBe('{"scores":{"PA1":7}}');
    expect(extractJsonFromAiResponse('Summary first. {"scores":{"PA1":6}} Done.')).toBe('{"scores":{"PA1":6}}');
    expect(extractJsonFromAiResponse('   ')).toBe('');
  });

  it('validates provider requests and guards Gemini model names against path segments', () => {
    expect(
      ByokScoreRequestSchema.safeParse({ provider: 'anthropic', model: 'claude-sonnet-4-6', prompt: 'score this' }).success,
    ).toBe(true);
    expect(
      ByokScoreRequestSchema.safeParse({ provider: 'openai', model: 'gpt-4.1', prompt: '' }).success,
    ).toBe(false);
    expect(BYOK_MODEL_PATTERN.test('provider/model:v1')).toBe(true);
    expect(BYOK_GEMINI_MODEL_PATTERN.test('gemini-2.5-pro')).toBe(true);
    expect(BYOK_GEMINI_MODEL_PATTERN.test('models/../../evil')).toBe(false);
  });
});
