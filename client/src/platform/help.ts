/** The cheatsheets (shell/HelpSheets.tsx): keyboard shortcuts, the syntax of typed filters. */
export type HelpSheet = 'shortcuts' | 'filters'

export const HELP_EVENT = 'stempy:help'

/** Opens a cheatsheet in this window (from anywhere: a menu, a pane, a command). */
export function openHelp(sheet: HelpSheet): void {
  window.dispatchEvent(new CustomEvent<HelpSheet>(HELP_EVENT, { detail: sheet }))
}
