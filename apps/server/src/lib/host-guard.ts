import type { MiddlewareHandler } from 'hono'

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function originHost(origin: string): string | null {
  try {
    return new URL(origin).host
  } catch {
    return null
  }
}

/**
 * API không có đăng nhập: chỉ chấp nhận Host đã biết (chống DNS rebinding)
 * và, với request ghi, Origin đã biết (chống trang web lạ gửi POST từ trình duyệt).
 */
export function hostGuard(opts: { allowedHosts: string[] }): MiddlewareHandler {
  const allowed = new Set(opts.allowedHosts)
  return async (c, next) => {
    const host = c.req.header('host')
    if (!host || !allowed.has(host)) {
      return c.json(
        { error: { code: 'forbidden_host', message: 'Host không được phép' } },
        403,
      )
    }
    if (WRITE_METHODS.has(c.req.method)) {
      const origin = c.req.header('origin')
      if (origin !== undefined) {
        const h = originHost(origin)
        if (h === null || !allowed.has(h)) {
          return c.json(
            {
              error: {
                code: 'forbidden_origin',
                message: 'Origin không được phép',
              },
            },
            403,
          )
        }
      }
    }
    await next()
  }
}
