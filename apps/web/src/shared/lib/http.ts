import type { ZodType } from 'zod'
import { env } from '../config/env'

export class ApiError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

export async function http<T = unknown>(
  path: string,
  init?: RequestInit & { schema?: ZodType<T> },
): Promise<T> {
  const { schema, ...rest } = init ?? {}
  let res: Response
  try {
    res = await fetch(`${env.apiBase}${path}`, rest)
  } catch {
    throw new ApiError(0, 'network', 'Không kết nối được máy chủ')
  }

  const body: unknown = await res.json().catch(() => undefined)

  if (res.status >= 400) {
    const e = (
      body as { error?: { code?: string; message?: string } } | undefined
    )?.error
    throw new ApiError(
      res.status,
      e?.code ?? 'unknown',
      e?.message ?? res.statusText,
    )
  }
  return schema ? schema.parse(body) : (body as T)
}
