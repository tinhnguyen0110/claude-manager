/**
 * flag-helpers.ts — field value get/set + env conversion helpers (Sprint 74 T74-1 extraction).
 * Extracted from SettingsFeatureFlags.tsx.
 */
import type { components } from '@ccm/contracts/generated/api-types'
import type { FlagField } from './flag-config'

type SettingsKnown = components['schemas']['SettingsKnown']

export function boolToEnv(v: boolean): string {
  return v ? '1' : '0'
}

export function envToBool(v: string | undefined): boolean {
  return v === '1' || v === 'true'
}

export function getFieldValue(
  field: FlagField,
  envState: Record<string, string>,
  knownState: Partial<SettingsKnown>,
  unknownState: Record<string, unknown>,
): string | boolean | number {
  if (field.bucket === 'env') {
    const raw = envState[field.key]
    if (field.type === 'toggle') return envToBool(raw)
    if (field.type === 'number')
      return raw != null ? Number(raw) : ((field.defaultValue as number) ?? 0)
    if (field.type === 'slider')
      return raw != null ? Number(raw) : ((field.defaultValue as number) ?? 0)
    return raw ?? (field.defaultValue as string) ?? ''
  }
  if (field.bucket === 'known') {
    const v = (knownState as Record<string, unknown>)[field.key]
    if (v !== undefined) return v as string | boolean | number
    return (
      (field.defaultValue as string | boolean | number) ?? (field.type === 'toggle' ? false : '')
    )
  }
  const v = unknownState[field.key]
  if (v !== undefined) return v as boolean | string
  return (field.defaultValue as boolean) ?? false
}

export function setFieldValue(
  field: FlagField,
  value: string | boolean | number,
  setEnvState: React.Dispatch<React.SetStateAction<Record<string, string>>>,
  setKnownState: React.Dispatch<React.SetStateAction<Partial<SettingsKnown>>>,
  setUnknownState: React.Dispatch<React.SetStateAction<Record<string, unknown>>>,
) {
  if (field.bucket === 'env') {
    const strVal = typeof value === 'boolean' ? boolToEnv(value) : String(value)
    setEnvState((prev) => ({ ...prev, [field.key]: strVal }))
  } else if (field.bucket === 'known') {
    setKnownState((prev: Partial<SettingsKnown>) => ({ ...prev, [field.key]: value }))
  } else {
    setUnknownState((prev) => ({ ...prev, [field.key]: value }))
  }
}
