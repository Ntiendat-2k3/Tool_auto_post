import type { GraphClient } from '../graph-client'

export type Call = {
  method: 'get' | 'post' | 'postRaw' | 'delete'
  path: string
  body?: unknown
  token?: string
  opts?: unknown
  blob?: unknown
}

/** GraphClient giả: ghi lại lời gọi; handler trả về giá trị hoặc ném lỗi. */
export function fakeGraph(
  handler: (call: Call, index: number) => unknown = () => ({}),
) {
  const calls: Call[] = []
  const run = (call: Call) => {
    const i = calls.length
    calls.push(call)
    return Promise.resolve().then(() => handler(call, i))
  }
  const graph = {
    get: (path: string, params: unknown, token: string) =>
      run({ method: 'get', path, body: params, token }),
    post: (path: string, body: unknown, token: string, opts?: unknown) =>
      run({ method: 'post', path, body, token, opts }),
    postRaw: (url: string, body: unknown, headers: unknown, opts?: unknown) =>
      run({ method: 'postRaw', path: url, body: headers, opts, blob: body }),
    delete: (path: string, token: string) =>
      run({ method: 'delete', path, token }),
  } as unknown as GraphClient
  return { graph, calls }
}
