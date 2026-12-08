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
    opts?: { host?: 'graph' | 'graph-video' },
  ): Promise<T>
  postRaw<T>(
    url: string,
    body: BodyInit,
    headers: Record<string, string>,
  ): Promise<T>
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

  async function request<T>(url: string, init: RequestInit): Promise<T> {
    let res: Response
    try {
      res = await doFetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (e) {
      throw classifyGraphError({ networkError: e })
    }
    let body: unknown
    try {
      const text = await res.text()
      body = text ? JSON.parse(text) : undefined
    } catch {
      body = undefined
    }
    if (!res.ok) throw classifyGraphError({ status: res.status, body })
    return body as T
  }

  return {
    get(path, params, token) {
      const qs = new URLSearchParams({ ...params, access_token: token })
      return request(`${HOSTS.graph}${path}?${qs}`, { method: 'GET' })
    },
    post(path, body, token, opts) {
      const url = `${HOSTS[opts?.host ?? 'graph']}${path}`
      if (body instanceof FormData) {
        body.set('access_token', token)
        return request(url, { method: 'POST', body })
      }
      return request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ ...body, access_token: token }).toString(),
      })
    },
    postRaw(url, body, headers) {
      return request(url, { method: 'POST', body, headers })
    },
  }
}

export { GraphError }
