import { NextResponse } from 'next/server';
import { requirePermission, requireSameOrigin } from '@/app/api/dal/_helpers';
import { runByokPrismScore } from '@/composition/ai/prism-relay';
import { parseBody } from '@/composition/data/api/parse-body';
import { ByokScoreRequestSchema } from '@/modules/prism/model';
import { isAuthEnabled } from '@/platform/runtime/auth-flag';

export const runtime = 'nodejs';

const MAX_BYOK_BODY_BYTES = 128 * 1024;
const MAX_API_KEY_LENGTH = 512;
const NO_STORE = { 'Cache-Control': 'no-store' };

function jsonNoStore(body: unknown, status: number): NextResponse {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function POST(req: Request): Promise<NextResponse> {
  const crossOrigin = requireSameOrigin(req);
  if (crossOrigin) {
    return jsonNoStore(await crossOrigin.json(), crossOrigin.status);
  }

  if (isAuthEnabled()) {
    const { error } = await requirePermission(req, 'run:prism');
    if (error) {
      return jsonNoStore(await error.json(), error.status);
    }
  }

  const apiKey = req.headers.get('x-provider-api-key')?.trim() ?? '';
  if (!apiKey || apiKey.length > MAX_API_KEY_LENGTH) {
    return jsonNoStore({ error: 'Enter an API key for the selected provider.' }, 400);
  }

  const body = await parseBody(req, ByokScoreRequestSchema, MAX_BYOK_BODY_BYTES);
  if ('error' in body) {
    return jsonNoStore(await body.error.json(), body.error.status);
  }

  const result = await runByokPrismScore({
    provider: body.data.provider,
    model: body.data.model,
    prompt: body.data.prompt,
    apiKey,
  });

  if (!result.ok) {
    return jsonNoStore({ error: result.error }, result.status);
  }

  return jsonNoStore(result, 200);
}
