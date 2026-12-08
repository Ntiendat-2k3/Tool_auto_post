import { z } from 'zod'

export const ALERT_SEVERITIES = ['blocking', 'major', 'minor'] as const
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number]

export const alertDto = z.object({
  id: z.string(),
  code: z.string(),
  severity: z.enum(ALERT_SEVERITIES),
  message: z.string(),
  fixHint: z.string(),
  fixPath: z.string(),
  firstSeen: z.string(),
  lastSeen: z.string(),
  count: z.number().int(),
  dismissed: z.boolean(),
})
export type AlertDto = z.infer<typeof alertDto>
