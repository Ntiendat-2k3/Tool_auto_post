import { resolve } from 'node:path'
import type { Env } from './config/env'
import { createDb } from './db/client'
import { createCipher } from './lib/crypto'
import { createGraphClient } from './modules/facebook/graph-client'
import { createGroupsRepository } from './modules/groups/groups.repository'
import { createGroupsService } from './modules/groups/groups.service'
import { createPagesRepository } from './modules/pages/pages.repository'
import { createPagesService } from './modules/pages/pages.service'
import { createPoolsRepository } from './modules/pools/pools.repository'
import { createPoolsService } from './modules/pools/pools.service'
import { createPostsRepository } from './modules/posts/posts.repository'
import { createPublishRepository } from './modules/posts/publish.repository'
import { createRulesRepository } from './modules/rules/rules.repository'
import { createRulesService } from './modules/rules/rules.service'
import { createSettingsRepository } from './modules/settings/settings.repository'
import { createSettingsService } from './modules/settings/settings.service'

/** Dựng phần dùng chung cho API (index.ts) và worker (worker.ts). */
export function createContainer(env: Env) {
  const { db, pool, ping } = createDb(env.DATABASE_URL)
  const cipher = createCipher(env.TOKEN_ENC_KEY)
  const graph = createGraphClient()
  const settings = createSettingsService({
    repo: createSettingsRepository(db),
    cipher,
  })
  const rulesRepo = createRulesRepository(db)
  const pagesRepo = createPagesRepository(db)
  const groupsRepo = createGroupsRepository(db)
  const pages = createPagesService({
    repo: pagesRepo,
    rules: rulesRepo,
    graph,
    cipher,
    settings,
  })
  return {
    db,
    pool,
    ping,
    cipher,
    graph,
    settings,
    pages,
    postsRepo: createPostsRepository(db),
    publishRepo: createPublishRepository(db),
    rulesRepo,
    rules: createRulesService({
      repo: rulesRepo,
      existingOwnerIds: async (type, ids) => {
        if (type === 'page')
          return (await pagesRepo.getMany(ids)).map((p) => p.id)
        const all = await groupsRepo.list()
        return all.map((g) => g.id).filter((i) => ids.includes(i))
      },
    }),
    pools: createPoolsService({
      repo: createPoolsRepository(db),
      existingOwnerIds: async (type, ids) => {
        if (type === 'page')
          return (await pagesRepo.getMany(ids)).map((p) => p.id)
        const all = await groupsRepo.list()
        return all.map((g) => g.id).filter((i) => ids.includes(i))
      },
    }),
    groups: createGroupsService({
      repo: groupsRepo,
      existingPageIds: async (ids) =>
        (await pagesRepo.getMany(ids)).map((p) => p.id),
    }),
    mediaDir: resolve(env.MEDIA_DIR),
  }
}
