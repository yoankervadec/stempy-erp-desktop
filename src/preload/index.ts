import { contextBridge, ipcRenderer, webFrame } from 'electron'
import { IPC, type MenuCommand, type StempyBridge, type UpdateState } from '../shared/bridge'

/**
 * The only door between the renderer and the main process: a fixed set of
 * typed calls. ipcRenderer itself is never exposed.
 */
const bridge: StempyBridge = {
  server: {
    get: () => ipcRenderer.invoke(IPC.serverGet),
    connect: (input) => ipcRenderer.invoke(IPC.serverConnect, input)
  },
  session: {
    get: () => ipcRenderer.invoke(IPC.sessionGet),
    login: (userNo, password, staySignedIn) =>
      ipcRenderer.invoke(IPC.sessionLogin, userNo, password, staySignedIn === true),
    canStaySignedIn: () => ipcRenderer.invoke(IPC.sessionCanStaySignedIn),
    refreshCompanies: () => ipcRenderer.invoke(IPC.sessionRefreshCompanies),
    logout: () => ipcRenderer.invoke(IPC.sessionLogout),
    setCompany: (companyId) => ipcRenderer.invoke(IPC.sessionSetCompany, companyId),
    setLanguage: (language) => ipcRenderer.invoke(IPC.sessionSetLanguage, language),
    setTimeZone: (timeZone) => ipcRenderer.invoke(IPC.sessionSetTimeZone, timeZone),
    onEnded: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.sessionEnded, handler)
      return () => ipcRenderer.removeListener(IPC.sessionEnded, handler)
    },
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.sessionChanged, handler)
      return () => ipcRenderer.removeListener(IPC.sessionChanged, handler)
    }
  },
  updates: {
    get: () => ipcRenderer.invoke(IPC.updatesGet),
    onChanged: (listener) => {
      const handler = (_: unknown, state: UpdateState): void => listener(state)
      ipcRenderer.on(IPC.updatesChanged, handler)
      return () => ipcRenderer.removeListener(IPC.updatesChanged, handler)
    },
    check: () => ipcRenderer.invoke(IPC.updatesCheck),
    install: () => ipcRenderer.invoke(IPC.updatesInstall)
  },
  window: {
    open: (path, kind) => ipcRenderer.invoke(IPC.windowOpen, path, kind),
    setOnTop: (onTop) => ipcRenderer.send(IPC.windowOnTop, onTop === true),
    setLayerOpen: (open) => ipcRenderer.send(IPC.windowLayer, open === true)
  },
  display: {
    // Bounded: a page should never become unreadable from a stored value.
    setZoom: (factor) => {
      const zoom = Math.min(2, Math.max(0.5, Number(factor) || 1))
      webFrame.setZoomFactor(zoom)
      // The window's own controls (traffic lights, Windows buttons) follow the band.
      ipcRenderer.send(IPC.displayZoom, zoom)
    }
  },
  menu: {
    onCommand: (listener) => {
      const handler = (_: unknown, command: MenuCommand): void => listener(command)
      ipcRenderer.on(IPC.menuCommand, handler)
      return () => ipcRenderer.removeListener(IPC.menuCommand, handler)
    }
  },
  api: {
    request: (request) => ipcRenderer.invoke(IPC.apiRequest, request),
    download: (request, target) => ipcRenderer.invoke(IPC.apiDownload, request, target),
    fetchBytes: (request) => ipcRenderer.invoke(IPC.apiFetchBytes, request),
    upload: (request, body) => ipcRenderer.invoke(IPC.apiUpload, request, body)
  },
  workstation: {
    pair: (path, version) => ipcRenderer.invoke(IPC.workstationPair, path, version),
    current: () => ipcRenderer.invoke(IPC.workstationCurrent),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.workstationChanged, handler)
      return () => ipcRenderer.removeListener(IPC.workstationChanged, handler)
    }
  },
  printer: {
    print: (request) => ipcRenderer.invoke(IPC.printerPrint, request)
  },
  pos: {
    get: () => ipcRenderer.invoke(IPC.posGet),
    signIn: (employeeNo, pin) => ipcRenderer.invoke(IPC.posSignIn, employeeNo, pin),
    signOut: () => ipcRenderer.invoke(IPC.posSignOut),
    onEnded: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on(IPC.posEnded, handler)
      return () => ipcRenderer.removeListener(IPC.posEnded, handler)
    },
    openAtLaunch: () => ipcRenderer.invoke(IPC.posOpenAtLaunch)
  },
  localPreferences: {
    read: () => ipcRenderer.invoke(IPC.prefsRead),
    write: (key, value) => ipcRenderer.invoke(IPC.prefsWrite, key, value),
    clear: () => ipcRenderer.invoke(IPC.prefsClear)
  },
  clipboard: {
    write: (content) => ipcRenderer.invoke(IPC.clipboardWrite, content)
  },
  diagnostics: {
    setContext: (context) => ipcRenderer.send(IPC.diagnosticsContext, context),
    copy: (note) => ipcRenderer.invoke(IPC.diagnosticsCopy, note)
  }
}

contextBridge.exposeInMainWorld('stempy', bridge)
