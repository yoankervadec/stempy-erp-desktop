import type { ActionHandler } from '../actions/ActionDialog'
import { ApiError } from '../api/client'
import { queryClient } from '../platform/queryClient'
import { CURRENT_WORKSTATION_KEY } from '../pos/posWorkstation'

/**
 * A workstation's pair action, run on the computer being paired (API_GUIDE 13h):
 * the main process sends what it alone knows and keeps the device key; the
 * renderer gets the row back, as from any record action.
 */
export const pairWorkstation: ActionHandler = async ({ action, recordId, version, t }) => {
  if (recordId == null || version == null) throw new Error('A stored workstation is needed')
  const result = await window.stempy.workstation.pair(
    action.path.replace('{id}', String(recordId)),
    version
  )
  if (result.failure === 'noSecureStorage') throw new Error(t('pairNoSecureStorage'))
  const { response } = result
  if (response.status < 200 || response.status >= 300) throw new ApiError(response)
  // Paired to another row (a store, or none): the POS entry follows.
  void queryClient.invalidateQueries({ queryKey: CURRENT_WORKSTATION_KEY })
  return { status: response.status, body: response.body }
}
