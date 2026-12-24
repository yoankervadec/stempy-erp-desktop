import { useState, type ReactNode } from 'react'
import { useFrame } from './frameContext'
import { BarInput, Big, Keys, PaneFrame, Tile } from './parts'
import classes from './Till.module.css'

/**
 * A staff ID (typed, or a badge scanned) then a PIN, in the input bar: signing in, or
 * a supervisor approving something. The PIN is shown as dots and forgotten after
 * every try; a refusal shows the server's words, which never say which one is wrong.
 */
export function StaffPin({
  title,
  idLabel,
  action,
  first,
  onSubmit,
  children
}: {
  title: string
  idLabel: string
  /** The green button, once the PIN is asked. */
  action: string
  first?: boolean
  /** The refusal to show; null: accepted. */
  onSubmit: (employeeNo: string, pin: string) => Promise<string | null>
  children?: ReactNode
}): React.JSX.Element {
  const { t } = useFrame()
  const [id, setId] = useState('')
  const [pin, setPin] = useState('')
  const [asking, setAsking] = useState<'id' | 'pin'>('id')
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const typed = asking === 'id' ? id : pin

  async function next(): Promise<void> {
    if (busy || !typed.trim()) return
    if (asking === 'id') return setAsking('pin')
    setBusy(true)
    setPin('')
    const message = await onSubmit(id.trim(), pin)
    // Accepted: whoever asked has already gone on to something else.
    if (message === null) return
    setBusy(false)
    setRefused(message)
  }
  const type = (v: string): void => {
    setRefused(null)
    if (asking === 'id') setId(v)
    else setPin(v)
  }
  return (
    <PaneFrame
      title={title}
      first={first}
      footer={
        <Big primary disabled={!typed.trim() || busy} onClick={() => void next()}>
          {asking === 'id' ? t('next') : action}
        </Big>
      }
    >
      <BarInput
        key={asking}
        label={asking === 'id' ? idLabel : t('pin')}
        value={typed}
        secret={asking === 'pin'}
        onChange={type}
        onEnter={() => void next()}
      />
      {children}
      {refused && (
        <p className={classes.refused} role="alert">
          {refused}
        </p>
      )}
      <div className={classes.tiles2}>
        <Tile
          label={t('staffId')}
          value={id || t('staffIdHint')}
          active={asking === 'id'}
          onClick={() => setAsking('id')}
        />
        <Tile
          label={t('pin')}
          value={'*'.repeat(pin.length) || '-'}
          active={asking === 'pin'}
          disabled={!id.trim()}
          onClick={() => setAsking('pin')}
        />
      </div>
      <Keys code value={typed} fresh={false} onChange={type} />
    </PaneFrame>
  )
}
