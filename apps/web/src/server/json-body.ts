import type { z } from 'zod';
import { ApiError } from './api-error';

const MAX_BODY_BYTES = 4096;

/** Przerywa czytanie po przekroczeniu limitu, więc nie ufa nagłówkowi Content-Length. */
async function readText(request: Request): Promise<string> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new ApiError(413, 'PAYLOAD_TOO_LARGE');
    }
    text += decoder.decode(value, { stream: true });
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, 'INVALID_REQUEST');
  }
}

export async function readJsonBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const body = schema.safeParse(parseJson(await readText(request)));
  if (!body.success) throw new ApiError(400, 'INVALID_REQUEST');
  return body.data;
}
