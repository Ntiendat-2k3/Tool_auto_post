import { describe, expect, it } from 'vitest'
import { fakeGraph } from './fake-graph'
import { postComment } from './post-comment'

describe('postComment', () => {
  it('POST /{objectId}/comments {message}', async () => {
    const { graph, calls } = fakeGraph(() => ({ id: 'c' }))
    await postComment(graph, 'O1', 'tok', 'hello')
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
})
