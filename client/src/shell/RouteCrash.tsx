import { Alert, Box } from '@mantine/core'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { isTableWindow } from '../platform/windowKind'
import { useText } from '../platform/useText'
import { CrashPanel } from './ErrorBoundary'
import { Splash } from './Splash'
import { TitleBand } from './TitleBand'

/** The router's error component for a page: the error in the page's place. */
export function PageCrash({ error, reset }: ErrorComponentProps): React.JSX.Element {
  return (
    <Box p="md">
      <CrashPanel error={error} kind="part" onReset={reset} />
    </Box>
  )
}

/** The root route's: the app's frame failed, so the window can only start again. */
export function WindowCrash({ error, reset }: ErrorComponentProps): React.JSX.Element {
  const t = useText()
  return (
    <>
      {!isTableWindow && <TitleBand />}
      <Splash>
        <CrashPanel
          error={error}
          kind="window"
          onReset={reset}
          extra={{ label: t('reloadWindow'), onClick: () => window.location.reload() }}
        />
      </Splash>
    </>
  )
}

/** A route the app does not have (an old link): said in the user's language, not the router's. */
export function PageNotFound(): React.JSX.Element {
  const t = useText()
  return (
    <Box p="md">
      <Alert color="gray">{t('notInMeta')}</Alert>
    </Box>
  )
}
