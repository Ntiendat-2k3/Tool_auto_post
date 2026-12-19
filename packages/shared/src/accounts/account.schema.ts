import { z } from 'zod'

/** Trạng thái user token của tài khoản; chỉ `disabled` loại tài khoản khỏi vòng xoay. */
export const ACCOUNT_STATUSES = ['active', 'token_invalid', 'disabled'] as const
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number]

export const PAGE_TOKEN_STATUSES = ['active', 'invalid'] as const
export type PageTokenStatus = (typeof PAGE_TOKEN_STATUSES)[number]

export const accountDto = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(ACCOUNT_STATUSES),
  pageCount: z.number().int(),
  activePageCount: z.number().int(),
  lastCheckedAt: z.string().nullable(),
  hasUserToken: z.boolean(),
})
export type AccountDto = z.infer<typeof accountDto>
