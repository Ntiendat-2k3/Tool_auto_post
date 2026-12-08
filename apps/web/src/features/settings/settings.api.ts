import {
  type Settings,
  type SettingsResponse,
  settingsResponseSchema,
} from '@tap/shared'
import { http } from '../../shared/lib/http'

export function fetchSettings(): Promise<SettingsResponse> {
  return http('/api/settings', { schema: settingsResponseSchema })
}

export function saveSettings(input: Settings): Promise<SettingsResponse> {
  return http('/api/settings', {
    method: 'PUT',
    json: input,
    schema: settingsResponseSchema,
  })
}
