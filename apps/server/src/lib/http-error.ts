import type { ErrorHandler } from 'hono'
import { HTTPException } from 'hono/http-exception'
import type { ContentfulStatusCode } from 'hono/utils/http-status'

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export const errorHandler: ErrorHandler = (err, c) => {
  if (err instanceof HttpError) {
    return c.json(
      { error: { code: err.code, message: err.message } },
      err.status as ContentfulStatusCode,
    )
  }
  if (err instanceof HTTPException) {
    return c.json(
      {
        error: {
          code: err.status === 413 ? 'too_large' : 'bad_request',
          message: err.message,
        },
      },
      err.status as ContentfulStatusCode,
    )
  }
  console.error(err)
  return c.json({ error: { code: 'internal', message: 'Lỗi máy chủ' } }, 500)
}
