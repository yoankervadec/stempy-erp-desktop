import type {
  ApiRequest,
  DownloadResult,
  DownloadTarget,
  UploadBody
} from '../../../src/shared/bridge'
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

/** A small file's bytes (a logo). A failed call throws an ApiError. */
export async function fetchBytes(
  request: ApiRequest
): Promise<{ contentType: string; bytes: Uint8Array }> {
  const result = await window.stempy.api.fetchBytes(request)
  const { status } = result.response
  if (status < 200 || status >= 300 || !result.file) throw new ApiError(result.response)
  return result.file
}

/** A call whose body is a file (PUT a logo): its JSON answer, or an ApiError. */
export async function upload(request: ApiRequest, body: UploadBody): Promise<unknown> {
  const response = await window.stempy.api.upload(request, body)
  if (response.status < 200 || response.status >= 300) throw new ApiError(response)
  return response.body
}
