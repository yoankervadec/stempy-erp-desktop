/**
 * The command bar's panel, while it is open. A modal locks the window's scrolling to
 * itself (Mantine's RemoveScroll cancels the wheel anywhere else); the bar hangs over
 * the modals from the header, so the theme lets its list scroll too (theme.ts).
 */
export const commandBarShard: { current: HTMLElement | null } = { current: null }
