import { describe, expect, it } from 'vitest'
import { distribute } from './distribute'

describe('distribute', () => {
  it('5 file cho 2 trang pending 0 và 2: trang đầu 4 file, trang sau 1 file', () => {
    const out = distribute(
      ['1', '2', '3', '4', '5'],
      [
        { id: 'a', pending: 0 },
        { id: 'b', pending: 2 },
      ],
    )
    expect(out.a).toHaveLength(4)
    expect(out.b).toHaveLength(1)
  })
})
