import { useText } from '../platform/useText'
import classes from './AppLayout.module.css'
import { UpdateButton } from './UpdateButton'

/**
 * The window's title bar on screens without the app header (sign-in, company
 * choice, loading): the same band, to drag the window by, under the window's own
 * controls (macOS traffic lights, the Windows buttons).
 */
export function TitleBand(): React.JSX.Element {
  const t = useText()
  return (
    <div className={`${classes.header} ${classes.titleBar} ${classes.titleBand}`}>
      <span className={classes.appName}>{t('appName')}</span>
      <span className={classes.titleBandEnd}>
        <UpdateButton />
      </span>
    </div>
  )
}
