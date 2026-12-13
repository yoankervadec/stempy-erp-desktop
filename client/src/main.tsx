import '@mantine/core/styles.css'
import '@mantine/notifications/styles.css'
import '@mantine/dates/styles.css'
import './theme.css'

import { Center, MantineProvider } from '@mantine/core'
import { Notifications } from '@mantine/notifications'
import { QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { queryClient } from './platform/queryClient'
import { SessionProvider } from './platform/SessionProvider'
import { theme } from './theme'
import { systemLanguage, text } from './platform/i18n'
import { isMac } from './platform/hotkeys'
import { logRenderError } from './platform/diagnostics'
import { CrashPanel, ErrorBoundary } from './shell/ErrorBoundary'
import { installCloseFront } from './platform/closeFront'
import { installFieldRevert } from './platform/fieldRevert'

/** Outside the session, /meta's language is not known: the system's. */
const reloadLabel = (): string => text(systemLanguage(), 'reloadWindow')

// File > Close (Cmd+W): the front record, dialog or command bar first, then the window.
installCloseFront()
// Before any modal: it hears Escape first.
installFieldRevert()

// The title bar's layout differs: traffic lights on the left (macOS), buttons on the right.
document.documentElement.dataset.platform = isMac ? 'mac' : 'other'

// Every render error is logged once here, whichever boundary caught it (the router's too).
createRoot(document.getElementById('root')!, {
  onCaughtError: (error, info) => logRenderError(true, error, info),
  onUncaughtError: (error, info) => logRenderError(false, error, info)
}).render(
  <StrictMode>
    <MantineProvider theme={theme} defaultColorScheme="auto">
      <Notifications position="bottom-right" />
      <QueryClientProvider client={queryClient}>
        {/* The last resort: nothing around it is left to use, so it reloads the window. */}
        <ErrorBoundary
          scope="window"
          fallback={(error) => (
            <Center h="100vh" p="md">
              <CrashPanel
                error={error}
                kind="window"
                extra={{ label: reloadLabel(), onClick: () => window.location.reload() }}
              />
            </Center>
          )}
        >
          <SessionProvider>
            <App />
          </SessionProvider>
        </ErrorBoundary>
      </QueryClientProvider>
    </MantineProvider>
  </StrictMode>
)
