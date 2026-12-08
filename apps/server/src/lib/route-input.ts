import type { z } from 'zod'
import { HttpError } from './http-error'

export async function readJson(
  c: { req: { text(): Promise<string> } },
  opts: { emptyOk?: boolean } = {},
): Promise<unknown> {
  const raw = await c.req.text()
  if (opts.emptyOk && raw.trim() === '') return {}
  try {
    return JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'invalid_input', 'Nội dung JSON không hợp lệ')
  }
}

export function parse<T extends z.ZodType>(
  schema: T,
  input: unknown,
): z.infer<T> {
  const r = schema.safeParse(input)
  if (!r.success) {
    throw new HttpError(
      400,
      'invalid_input',
      r.error.issues.map((i) => i.message).join('; '),
    )
  }
  return r.data
}
