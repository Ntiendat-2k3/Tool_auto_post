import { classifyGraphError, GraphError } from './graph-error'
import { GRAPH_VERSION } from './graph-version'

export type GraphClient = {
  get<T>(
    path: string,
    params: Record<string, string>,
    token: string,
  ): Promise<T>
  post<T>(
    path: string,
    body: Record<string, string> | FormData,
    token: string,
    opts?: { host?: 'graph' | 'graph-video'; timeoutMs?: number },
  ): Promise<T>
  postRaw<T>(
    url: string,
    body: BodyInit,
    headers: Record<string, string>,
    opts?: { timeoutMs?: number },
  ): Promise<T>
  delete<T>(path: string, token: string): Promise<T>
}

const HOSTS = {
  graph: `https://graph.facebook.com/${GRAPH_VERSION}`,
  'graph-video': `https://graph-video.facebook.com/${GRAPH_VERSION}`,
}

export function createGraphClient(
  deps: { fetch?: typeof fetch; timeoutMs?: number } = {},
): GraphClient {
  const doFetch = deps.fetch ?? fetch
  const timeoutMs = deps.timeoutMs ?? 120_000

  async function request<T>(
    url: string,
    init: RequestInit,
    secrets: string[] = [],
    callTimeoutMs?: number,
  ): Promise<T> {
    let res: Response
    try {
      res = await doFetch(url, {
        ...init,
        signal: AbortSignal.timeout(callTimeoutMs ?? timeoutMs),
      })
    } catch (e) {
      throw classifyGraphError({ networkError: e, redact: secrets })
    }
    let text: string
    try {
      text = await res.text()
    } catch (e) {
      // Timeout/abort khi đang đọc body: không biết server đã xử lý hay chưa.
      throw classifyGraphError({ networkError: e, redact: secrets })
    }
    let body: unknown
    let parseFailed = false
    if (text) {
      try {
        body = JSON.parse(text)
      } catch {
        parseFailed = true
      }
    }
    if (!res.ok)
      throw classifyGraphError({ status: res.status, body, redact: secrets })
    if (parseFailed || body === undefined) {
      throw new GraphError(
        'server',
        parseFailed
          ? 'Graph API trả về JSON không hợp lệ'
          : 'Graph API trả về body rỗng',
        { status: res.status },
      )
    }
    return body as T
  }

  return {
    get(path, params, token) {
      const qs = new URLSearchParams({ ...params, access_token: token })
      return request(`${HOSTS.graph}${path}?${qs}`, { method: 'GET' }, [token])
    },
    post(path, body, token, opts) {
      const url = `${HOSTS[opts?.host ?? 'graph']}${path}`
      if (body instanceof FormData) {
        body.set('access_token', token)
        return request(url, { method: 'POST', body }, [token], opts?.timeoutMs)
      }
      return request(
        url,
        {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            ...body,
            access_token: token,
          }).toString(),
        },
        [token],
        opts?.timeoutMs,
      )
    },
    postRaw(url, body, headers, opts) {
      return request(
        url,
        { method: 'POST', body, headers },
        [],
        opts?.timeoutMs,
      )
    },
    delete(path, token) {
      const qs = new URLSearchParams({ access_token: token })
      return request(`${HOSTS.graph}${path}?${qs}`, { method: 'DELETE' }, [
        token,
      ])
    },
  }
}

export { GraphError }
