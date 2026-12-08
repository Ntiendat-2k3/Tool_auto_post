import { z } from 'zod'

/** `fbAppSecret` chỉ có chiều ghi; GET trả `hasAppSecret`. */
export const settingsSchema = z
  .object({
    fbAppId: z.string(),
    fbAppSecret: z.string().optional(),
    spacingMinMinutes: z.number().int().min(0),
    spacingMaxMinutes: z.number().int().min(0),
    missedGraceHours: z.number().int().min(1),
  })
  .refine((s) => s.spacingMaxMinutes >= s.spacingMinMinutes, {
    path: ['spacingMaxMinutes'],
    message: 'spacingMaxMinutes phải >= spacingMinMinutes',
  })
export type Settings = z.infer<typeof settingsSchema>

export const settingsResponseSchema = z.object({
  fbAppId: z.string(),
  hasAppSecret: z.boolean(),
  spacingMinMinutes: z.number().int(),
  spacingMaxMinutes: z.number().int(),
  missedGraceHours: z.number().int(),
})
export type SettingsResponse = z.infer<typeof settingsResponseSchema>
