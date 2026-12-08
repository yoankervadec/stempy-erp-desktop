import { app, BrowserWindow, dialog, shell, type WebContents } from 'electron'
import { mkdtemp, writeFile } from 'fs/promises'
import { join } from 'path'
import type { DownloadResult, DownloadTarget } from '../shared/bridge'
import { openableName } from './fileName'
import { log } from './log'
import { openPdfPreview } from './preview'

/** The folder the last file was saved in, for the next Save dialog (this run only). */
let lastFolder: string | null = null

/**
 * Puts a file the server answered where the user asked: through a Save dialog
 * over the window that asked, or into a folder of its own under the system's
 * temporary folder (so an earlier copy still open in Excel is not in the way),
 * then opened in its app, or (a PDF) in a preview window. Only the types the
 * server exports are opened, under the extension of their type: a file the
 * system would run instead (a .command, an .exe) is never written.
 */
export async function deliver(
  file: { name: string; contentType: string; bytes: Buffer },
  target: DownloadTarget,
  sender: WebContents,
  language: 'fr' | 'en'
): Promise<Omit<DownloadResult, 'response'>> {
  if (target === 'save') {
    const window = BrowserWindow.fromWebContents(sender)
    const defaultPath = join(lastFolder ?? app.getPath('downloads'), file.name)
    const choice = window
      ? await dialog.showSaveDialog(window, { defaultPath })
      : await dialog.showSaveDialog({ defaultPath })
    if (choice.canceled || !choice.filePath) return { outcome: 'canceled', fileName: file.name }
    await writeFile(choice.filePath, file.bytes)
    lastFolder = join(choice.filePath, '..')
    log('info', 'download', `saved ${file.bytes.length} bytes`)
    return { outcome: 'saved', fileName: file.name }
  }
  const name = openableName(file.name, file.contentType)
  if (!name) {
    log('warn', 'download', `refused to open a file of type ${file.contentType.slice(0, 100)}`)
    const openError =
      language === 'fr'
        ? "ce type de fichier n'est pas ouvert par Stempy"
        : 'Stempy does not open this type of file'
    return { outcome: 'opened', fileName: file.name, openError }
  }
  const pdf = file.contentType === 'application/pdf'
  const folder = await mkdtemp(join(app.getPath('temp'), 'stempy-'))
  const path = join(folder, name)
  await writeFile(path, file.bytes)
  if (target === 'preview' && pdf) {
    openPdfPreview(path, name, BrowserWindow.fromWebContents(sender))
    return { outcome: 'opened', fileName: name }
  }
  // An empty string when it opened; otherwise why not (no app for the type).
  const openError = await shell.openPath(path)
  if (openError) log('warn', 'download', `could not open a ${name.split('.').pop()}: ${openError}`)
  return { outcome: 'opened', fileName: name, ...(openError ? { openError } : {}) }
}
