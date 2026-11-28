// Kept free of main-process imports: the CLI's offline settings writer uses it too.

/** Off for new profiles, on for existing ones; never in defaults, which writers spread into saved settings. */
export const NEW_PROFILE_OFF_SETTINGS = [
  'nativeChatMarkNewMessages',
  'nativeChatComposerDetails'
] as const

/** Secondary profiles start with only the install's telemetry consent, before their first load. */
export function isTelemetryOnlyProfile(
  profile: unknown
): profile is { settings: { telemetry: Record<string, unknown> } } {
  const settings = isRecord(profile) ? profile.settings : undefined
  return (
    isRecord(profile) &&
    Object.keys(profile).length === 1 &&
    isRecord(settings) &&
    Object.keys(settings).length === 1 &&
    isRecord(settings.telemetry)
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
