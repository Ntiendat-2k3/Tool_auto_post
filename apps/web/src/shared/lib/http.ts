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
  init?: RequestInit & { schema?: ZodType<T>; json?: unknown },
): Promise<T> {
  const { schema, json, ...rest } = init ?? {}
  if (json !== undefined) {
    const headers = new Headers(rest.headers)
    headers.set('Content-Type', 'application/json')
    rest.headers = headers
    rest.body = JSON.stringify(json)
  }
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
  if (!schema) return body as T
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw new ApiError(
      res.status,
      'invalid_response',
      'Phản hồi máy chủ không hợp lệ',
    )
  }
  return parsed.data
}
