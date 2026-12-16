import { expect, it, vi } from 'vitest'
import { GraphError } from '../graph-error'
import { fetchPageAbout, updatePageAbout } from './page-bio'

it('distinguishes empty from unreadable and propagates other errors', async () => {
  const get = vi
    .fn()
    .mockResolvedValueOnce({})
    .mockRejectedValueOnce(new GraphError('permission', 'denied'))
    .mockRejectedValueOnce(new GraphError('token', 'invalid'))
  expect(await fetchPageAbout({ get }, '1', 't')).toBe('')
  expect(get).toHaveBeenCalledWith('/1', { fields: 'about' }, 't')
  expect(await fetchPageAbout({ get }, '1', 't')).toBeNull()
  await expect(fetchPageAbout({ get }, '1', 't')).rejects.toThrow('invalid')
  const post = vi.fn().mockResolvedValue({ success: true })
  await updatePageAbout({ post }, '1', 't', '')
  expect(post).toHaveBeenCalledWith('/1', { about: '' }, 't')
})
