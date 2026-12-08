import { resolve } from 'node:path'
import type { Env } from './config/env'
import { createDb } from './db/client'
import { createCipher } from './lib/crypto'
import { createGraphClient } from './modules/facebook/graph-client'
import { createPageSlotsRepository } from './modules/pages/page-slots.repository'
import { createPagesRepository } from './modules/pages/pages.repository'
import { createPagesService } from './modules/pages/pages.service'
import { createPostsRepository } from './modules/posts/posts.repository'
import { createPublishRepository } from './modules/posts/publish.repository'
import { createRulesRepository } from './modules/rules/rules.repository'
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
  const pages = createPagesService({
    repo: createPagesRepository(db),
    slotsRepo: createPageSlotsRepository(db),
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
    rulesRepo: createRulesRepository(db),
    mediaDir: resolve(env.MEDIA_DIR),
  }
}
