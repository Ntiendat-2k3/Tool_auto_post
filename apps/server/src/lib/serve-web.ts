import { existsSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import type { Hono } from 'hono'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
}

function isFile(path: string) {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Phục vụ bản build của web; chỉ bật khi distDir tồn tại. */
export function serveWeb(app: Hono, distDir: string) {
  if (!existsSync(distDir)) return
  const root = resolve(distDir)

  app.on(['GET', 'HEAD'], '*', async (c, next) => {
    const path = c.req.path
    if (path === '/api' || path.startsWith('/api/')) return next()

    let rel: string
    try {
      rel = decodeURIComponent(path)
    } catch {
      rel = '/'
    }
    const candidate = resolve(join(root, rel))
    const inside = candidate === root || candidate.startsWith(root + sep)
    const file =
      inside && isFile(candidate) ? candidate : join(root, 'index.html')
    if (!isFile(file)) return next()

    const isIndex = file === join(root, 'index.html')
    const headers: Record<string, string> = {
      'content-type':
        MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': isIndex
        ? 'no-cache'
        : rel.startsWith('/assets/')
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
    }
    if (c.req.method === 'HEAD') return c.body(null, 200, headers)
    return c.body(await readFile(file), 200, headers)
  })
}
