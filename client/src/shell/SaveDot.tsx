import { useText } from '../platform/useText'
import type { SaveState } from '../platform/saveStatus'
import classes from './SaveDot.module.css'

/**
 * The autosave's state as a dot beside a modal's title: green when everything is
 * saved, yellow while a change waits, is being saved, or was refused. The words
 * are in its tooltip.
 */
export function SaveDot({ state }: { state: SaveState }): React.JSX.Element {
  const t = useText()
  const label = state === 'saved' ? t('allSaved') : state === 'saving' ? t('saving') : t('notSaved')
  return (
    <span
      className={classes.dot}
      data-state={state}
      role="status"
      aria-label={label}
      title={label}
    />
  )
}
