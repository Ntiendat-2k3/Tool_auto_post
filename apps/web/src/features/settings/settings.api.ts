import {
  type SettingsInput,
  type SettingsResponse,
  settingsResponseSchema,
} from '@tap/shared'
import { http } from '../../shared/lib/http'

export function fetchSettings(): Promise<SettingsResponse> {
  return http('/api/settings', { schema: settingsResponseSchema })
}

export function saveSettings(input: SettingsInput): Promise<SettingsResponse> {
  return http('/api/settings', {
    method: 'PUT',
    json: input,
    schema: settingsResponseSchema,
  })
}
