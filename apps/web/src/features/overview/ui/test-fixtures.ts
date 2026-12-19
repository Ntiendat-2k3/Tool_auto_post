import type { ContentPost, OverviewPage } from '@tap/shared'

const m = (value: number | null, previous: number | null) => ({
  value,
  previous,
})

export function pageFixture(over: Partial<OverviewPage> = {}): OverviewPage {
  return {
    id: 'p1',
    name: 'Auto reel',
    pictureUrl: null,
    status: 'active',
    publishMode: 'tool',
    followers: 10,
    followersChange: 0,
    views: m(29, 18),
    reach: m(5, 4),
    engagements: m(1, 0),
    viewsSeries: [0, 21, 2, 6],
    newFollows: m(0, 0),
    unfollows: m(0, 0),
    followsSeries: [0, 0, 0, 0],
    unfollowsSeries: [0, 0, 0, 0],
    views3s: m(4, 5),
    viewTimeMs: m(73000, 44000),
    views30s: m(0, 0),
    views3sSeries: [0, 1, 0, 3],
    viewTimeSeries: [0, 12375, 0, 60625],
    views30sSeries: [0, 0, 0, 0],
    viewsFromFollowers: m(0, 0),
    viewsFromNonFollowers: m(29, 18),
    bestFormat: { kind: 'reel', lift: 4 },
    published: 2,
    posts: [],
    best: null,
    kinds: [],
    upcoming: [],
    queued: 0,
    failed: 0,
    nextAt: null,
    emptyDaysAhead: 0,
    syncedAt: null,
    syncError: null,
    ...over,
  }
}

export function postFixture(over: Partial<ContentPost> = {}): ContentPost {
  return {
    id: 'p1_9',
    pageId: 'p1',
    pageName: 'Auto reel',
    createdTime: '2026-12-19T10:54:00.000Z',
    message: 'Khung cảnh tuyệt đẹp của hồ nước',
    picture: null,
    permalink: 'https://fb.com/p1_9',
    kind: 'reel',
    views: 10,
    reactions: 1,
    comments: 0,
    shares: 0,
    byTool: true,
    lengthSec: 15,
    viewers: 1,
    plays: 3,
    replays: 1,
    followsGained: 0,
    viewTimeMs: 60625,
    avgWatchMs: 18000,
    views3s: 3,
    views60s: 0,
    retention: [1, 1, 0.68, 0.35],
    viewsFromFollowers: 0,
    viewsFromNonFollowers: 6,
    viewsByDistribution: { page_owned: 3 },
    viewTimeByAgeGender: { 'M.18-24': 1000 },
    viewTimeByCountry: null,
    reactionsByType: { like: 1 },
    clicks: 0,
    snapshots: [
      { at: '2026-12-19T11:54:00.000Z', views: 6, viewers: 1 },
      { at: '2026-12-19T16:54:00.000Z', views: 10, viewers: 1 },
    ],
    est3s: null,
    est60s: null,
    distribution: null,
    updatedAt: '2026-12-19T18:00:00.000Z',
    ...over,
  }
}

export function stubMatchMedia() {
  return (q: string) => ({
    matches: false,
    media: q,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  })
}
