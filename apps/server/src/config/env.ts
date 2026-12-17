import { z } from 'zod'

const envSchema = z.object({
  GEMINI_API_KEY: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined),
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  TOKEN_ENC_KEY: z
    .string()
    .refine((v) => Buffer.from(v, 'base64').length === 32, {
      message: 'phải là 32 byte mã hoá base64 (chạy pnpm run setup)',
    }),
  MEDIA_DIR: z.string().min(1).default('data/media'),
})

export type Env = z.infer<typeof envSchema>

export function parseEnv(raw: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(raw)
  if (!result.success) {
    const details = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')
    throw new Error(
      `Biến môi trường không hợp lệ: ${details} (sao chép .env.example thành .env ở thư mục gốc)`,
    )
  }
  return result.data
}
