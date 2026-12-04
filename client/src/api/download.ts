import type { ApiRequest, DownloadResult, DownloadTarget } from '../../../src/shared/bridge'
import { ApiError } from './client'

/**
 * A call that answers a file (an export): the main process saves it (Save
 * dialog) or opens it. A failed call throws an ApiError, as call() does; a
 * cancelled Save dialog is not an error (outcome "canceled").
 */
export async function download(
  request: ApiRequest,
  target: DownloadTarget
): Promise<DownloadResult> {
  const result = await window.stempy.api.download(request, target)
  const { status } = result.response
  if (status < 200 || status >= 300) throw new ApiError(result.response)
  return result
}
