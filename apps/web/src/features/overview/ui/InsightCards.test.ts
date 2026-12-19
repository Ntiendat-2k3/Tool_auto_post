import { expect, it } from 'vitest'
import { viewsByKind } from './InsightCards'
import { postFixture } from './test-fixtures'

it('loại bài không có số theo dõi thì không vẽ thành 100% chưa theo dõi', () => {
  const [reel] = viewsByKind([
    postFixture({
      views: 10,
      viewsFromFollowers: null,
      viewsFromNonFollowers: null,
    }),
  ])
  expect(reel).toMatchObject({
    share: 100,
    followers: null,
    nonFollowers: null,
  })
})
