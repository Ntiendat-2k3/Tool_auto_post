import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { fakeGraph } from './fake-graph'
import { postComment } from './post-comment'
import { UPLOAD_TIMEOUT_MS } from './types'

const dir = mkdtempSync(join(tmpdir(), 'pc-'))
const mkImg = (name: string) => {
  const p = join(dir, name)
  writeFileSync(p, 'img-bytes')
  return p
}

describe('postComment', () => {
  it('POST /{objectId}/comments {message} và trả { id }', async () => {
    const { graph, calls } = fakeGraph(() => ({ id: 'c' }))
    const res = await postComment(graph, 'O1', 'tok', 'hello')
    expect(res).toEqual({ id: 'c' })
    expect(calls).toEqual([
      {
        method: 'post',
        path: '/O1/comments',
        body: { message: 'hello' },
        token: 'tok',
        opts: undefined,
      },
    ])
  })

  it('gửi ảnh + chữ qua FormData source + message với UPLOAD_TIMEOUT_MS', async () => {
    const { graph, calls } = fakeGraph(() => ({ id: 'c_img' }))
    const imgPath = mkImg('comment-1.jpg')
    const res = await postComment(graph, 'O1', 'tok', {
      message: 'xem ảnh nhé',
      mediaPath: imgPath,
    })
    expect(res).toEqual({ id: 'c_img' })
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({
      method: 'post',
      path: '/O1/comments',
      token: 'tok',
      opts: { timeoutMs: UPLOAD_TIMEOUT_MS },
    })
    const form = calls[0]?.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('source')).toBeInstanceOf(Blob)
    expect(form.get('message')).toBe('xem ảnh nhé')
  })

  it('chỉ gửi ảnh (message rỗng) thì bỏ trường message trong FormData', async () => {
    const { graph, calls } = fakeGraph(() => ({ id: 'c_silent' }))
    const imgPath = mkImg('silent.jpg')
    const res = await postComment(graph, 'O1', 'tok', {
      message: '   ',
      mediaPath: imgPath,
    })
    expect(res).toEqual({ id: 'c_silent' })
    const form = calls[0]?.body as FormData
    expect(form).toBeInstanceOf(FormData)
    expect(form.get('source')).toBeInstanceOf(Blob)
    expect(form.has('message')).toBe(false)
  })

  it('chặn sớm khi cả message và mediaPath đều rỗng', async () => {
    const { graph, calls } = fakeGraph(() => ({ id: 'c' }))
    await expect(postComment(graph, 'O1', 'tok', '   ')).rejects.toThrow()
    await expect(postComment(graph, 'O1', 'tok', {})).rejects.toThrow()
    await expect(
      postComment(graph, 'O1', 'tok', { message: '', mediaPath: '' }),
    ).rejects.toThrow()
    expect(calls).toHaveLength(0)
  })
})
