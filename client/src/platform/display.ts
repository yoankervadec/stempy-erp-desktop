import { useCallback, useEffect } from 'react'
import { isDateFormat, type DateFormat } from './dateFormat'
import { usePreference } from './preferences'

/** Zoom levels, as the app's whole page scales (text, controls and grids together). */
export const ZOOM_STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.5] as const
/** Compact: NAV-dense (the default). Comfortable: taller rows and controls, same text. */
export const DENSITIES = ['compact', 'comfortable'] as const
export type Density = (typeof DENSITIES)[number]

const isZoom = (v: unknown): v is number =>
  typeof v === 'number' && (ZOOM_STEPS as readonly number[]).includes(v)
const isDensity = (v: unknown): v is Density => DENSITIES.includes(v as Density)

/** The user's display settings (zoom, density, date format), kept with their preferences. */
export function useDisplay(): {
  zoom: number
  density: Density
  dateFormat: DateFormat
  setZoom: (zoom: number) => void
  setDensity: (density: Density) => void
  setDateFormat: (format: DateFormat) => void
  /** One step up (1) or down (-1); 0 back to 100 %. */
  stepZoom: (step: -1 | 0 | 1) => void
} {
  const [zoom, setZoom] = usePreference('display.zoom', 1, isZoom)
  const [density, setDensity] = usePreference<Density>('display.density', 'compact', isDensity)
  const [dateFormat, setDateFormat] = usePreference<DateFormat>(
    'display.dateFormat',
    'language',
    isDateFormat
  )
  const stepZoom = useCallback(
    (step: -1 | 0 | 1) =>
      setZoom((z) => {
        if (step === 0) return 1
        const i = ZOOM_STEPS.indexOf(z as (typeof ZOOM_STEPS)[number])
        return ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + step))]
      }),
    [setZoom]
  )
  return { zoom, density, dateFormat, setZoom, setDensity, setDateFormat, stepZoom }
}

/**
 * Applies the signed-in user's display settings to this window: the zoom through
 * Electron, the density as html[data-density] (theme.css). Back to the defaults
 * when the user signs out, for the sign-in form.
 */
export function useApplyDisplay(): void {
  const { zoom, density } = useDisplay()
  useEffect(() => {
    window.stempy.display.setZoom(zoom)
    // For what must keep its real size (the gap left for the traffic lights).
    document.documentElement.style.setProperty('--app-zoom', String(zoom))
  }, [zoom])
  useEffect(() => {
    document.documentElement.dataset.density = density
  }, [density])
  useEffect(
    () => () => {
      window.stempy.display.setZoom(1)
      document.documentElement.style.setProperty('--app-zoom', '1')
      document.documentElement.dataset.density = 'compact'
    },
    []
  )
}
