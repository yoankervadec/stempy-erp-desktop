import type { MetaReport } from '../api/types'

/**
 * Saved parameter sets of a report ("Q1 2026", "Store 012 this year"): named
 * values for its parameters, as the URL carries them (text by name). Kept as the
 * preference "reportPresets.<reportKey>@<companyId>": a parameter can name a
 * company's own data (an account, a dimension value), so presets are per company.
 */

export interface ReportPreset {
  id: string
  name: string
  /** The parameters' values, as text; an empty one is left out. */
  params: Record<string, string>
}

export interface ReportPresets {
  presets: ReportPreset[]
}

export const EMPTY_PRESETS: ReportPresets = { presets: [] }
export const MAX_PRESETS = 30
export const MAX_PRESET_NAME = 60

export function presetsKey(reportKey: string, companyId: number): string {
  return `reportPresets.${reportKey}@${companyId}`
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isReportPresets(value: unknown): value is ReportPresets {
  return isObject(value) && Array.isArray(value.presets)
}

/**
 * The presets as the report is now: unreadable entries are dropped, and so is
 * a value of a parameter the report no longer has.
 */
export function readPresets(report: MetaReport, stored: ReportPresets): ReportPreset[] {
  const names = new Set(report.params.map((p) => p.name))
  const presets: ReportPreset[] = []
  for (const p of stored.presets) {
    if (!isObject(p) || typeof p.id !== 'string' || typeof p.name !== 'string') continue
    const params: Record<string, string> = {}
    if (isObject(p.params)) {
      for (const [k, v] of Object.entries(p.params)) {
        if (names.has(k) && typeof v === 'string') params[k] = v
      }
    }
    presets.push({ id: p.id, name: p.name, params })
  }
  return presets
}

/** Whether a preset holds exactly these values. */
export function samePreset(preset: ReportPreset, params: Record<string, string>): boolean {
  const keys = Object.keys(preset.params)
  return (
    keys.length === Object.keys(params).length && keys.every((k) => preset.params[k] === params[k])
  )
}

export function newPresetId(): string {
  return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
}
