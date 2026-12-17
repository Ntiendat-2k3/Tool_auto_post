import { z } from 'zod'
import { poolStrategySchema } from './pool.schema'

export const videoCaptionBody = z.object({
  mediaId: z.string().uuid(),
  prompt: z.string().trim().max(1000).default(''),
  generateHashtags: z.boolean().default(true),
})
export type VideoCaptionInput = z.infer<typeof videoCaptionBody>
export const videoCaptionResponse = z.object({
  mediaId: z.string().uuid(),
  text: z.string().trim().min(1).max(2200),
})

export const CAPTION_TEXT_CASES = ['preserve', 'AA', 'Aa', 'aa'] as const
export type CaptionTextCase = (typeof CAPTION_TEXT_CASES)[number]

export const CAPTION_AI_SUPPORTED_POOL_KINDS = [
  'caption',
  'comment',
  'bio',
] as const

export const generateCaptionsBody = z.object({
  poolId: z.string().uuid().optional(),
  prompt: z.string().trim().min(1).max(1000),
  sample: z.string().trim().max(600).optional(),
  textCase: z.enum(CAPTION_TEXT_CASES).default('preserve'),
  count: z.number().int().min(1).max(100).default(20),
  generateHashtags: z.boolean().default(false),
  allowSpintax: z.boolean().default(false),
  maxLength: z.number().int().min(20).max(5000).optional(),
})
export type GenerateCaptionsBody = z.infer<typeof generateCaptionsBody>
export type GenerateCaptionsInput = z.input<typeof generateCaptionsBody>

export const captionAiStatusDto = z.object({
  ready: z.boolean(),
  source: z.enum(['settings', 'env', 'none']),
  model: z.string(),
})
export type CaptionAiStatusDto = z.infer<typeof captionAiStatusDto>

export const captionAiPoolContextDto = z.object({
  poolId: z.string(),
  kind: z.enum(CAPTION_AI_SUPPORTED_POOL_KINDS),
  strategy: poolStrategySchema,
  existingCount: z.number().int().nonnegative(),
  nextSeq: z.number().int().positive().nullable(),
  maxLength: z.number().int().positive().nullable(),
})
export type CaptionAiPoolContextDto = z.infer<typeof captionAiPoolContextDto>

export const generatedCaptionCandidateDto = z.object({
  text: z.string(),
  hasSpintax: z.boolean(),
  duplicateRisk: z.boolean(),
  overLimit: z.boolean(),
})
export type GeneratedCaptionCandidate = z.infer<
  typeof generatedCaptionCandidateDto
>

export const generateCaptionsResponseDto = z.object({
  candidates: z.array(generatedCaptionCandidateDto),
  duplicateRiskCount: z.number().int().nonnegative(),
  nextSeq: z.number().int().positive().nullable(),
  model: z.string(),
})
export type GenerateCaptionsResponseDto = z.infer<
  typeof generateCaptionsResponseDto
>
