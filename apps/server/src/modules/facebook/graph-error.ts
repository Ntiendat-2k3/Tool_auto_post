export type GraphErrorKind =
  | 'network'
  | 'server'
  | 'rate_limit'
  | 'transient'
  | 'token'
  | 'permission'
  | 'other'

export class GraphError extends Error {
  kind: GraphErrorKind
  code?: number
  subcode?: number
  status?: number
  fbMessage?: string

  constructor(
    kind: GraphErrorKind,
    message: string,
    extra: {
      code?: number
      subcode?: number
      status?: number
      fbMessage?: string
    } = {},
  ) {
    super(message)
    this.name = 'GraphError'
    this.kind = kind
    this.code = extra.code
    this.subcode = extra.subcode
    this.status = extra.status
    this.fbMessage = extra.fbMessage
  }
}

/** Xoá access_token (và giá trị token đã biết) khỏi chuỗi trước khi đưa vào message. */
export function scrubToken(s: string, secrets: string[] = []): string {
  let out = s.replace(
    /(access_token|client_secret|fb_exchange_token|input_token)=[^&\s"'<>]*/gi,
    '$1=***',
  )
  for (const secret of secrets) if (secret) out = out.split(secret).join('***')
  return out
}

const RATE_LIMIT = new Set([4, 17, 32, 341, 613])
const TRANSIENT = new Set([1, 2])
const TOKEN = new Set([190, 102])

function kindForCode(code: number): GraphErrorKind {
  if (RATE_LIMIT.has(code)) return 'rate_limit'
  if (TRANSIENT.has(code)) return 'transient'
  if (TOKEN.has(code)) return 'token'
  if (code === 10 || (code >= 200 && code <= 299)) return 'permission'
  return 'other'
}

export function classifyGraphError(input: {
  status?: number
  body?: unknown
  networkError?: unknown
  redact?: string[]
}): GraphError {
  if (input.networkError !== undefined) {
    const raw =
      input.networkError instanceof Error
        ? input.networkError.message
        : String(input.networkError)
    return new GraphError(
      'network',
      scrubToken(`Lỗi mạng: ${raw}`.trim(), input.redact),
    )
  }
  const { status } = input
  const err =
    input.body && typeof input.body === 'object'
      ? (input.body as { error?: Record<string, unknown> }).error
      : undefined
  const code = typeof err?.code === 'number' ? err.code : undefined
  const subcode =
    typeof err?.error_subcode === 'number' ? err.error_subcode : undefined
  const fbMessage =
    typeof err?.message === 'string'
      ? scrubToken(err.message, input.redact)
      : undefined
  const extra = { code, subcode, status, fbMessage }

  let kind: GraphErrorKind
  if (code === undefined) {
    if (status === 429) kind = 'rate_limit'
    else kind = status !== undefined && status >= 500 ? 'server' : 'other'
  } else {
    kind = kindForCode(code)
    if (kind === 'other' || kind === 'transient') {
      if (status === 429) kind = 'rate_limit'
      else if (status !== undefined && status >= 500) kind = 'server'
    }
  }

  const message =
    fbMessage ??
    `Graph API lỗi${status !== undefined ? ` (HTTP ${status})` : ''}`
  return new GraphError(kind, message, extra)
}
