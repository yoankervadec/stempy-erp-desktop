import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron'
import { IPC, type MenuCommand, type UpdateState } from '../shared/bridge'
import { hasLayerOpen } from './windowLayers'

/**
 * The application menu (the macOS menu bar: Stempy ERP, File, Edit, View, Window).
 * Its own items are carried out by the window in front: the main process sends
 * it the item's command, the renderer runs it ("page:<id>" runs the page's
 * command with that id, as the command bar would). The editing and window items
 * are Electron's roles.
 */

const TEXTS = {
  en: {
    about: 'About Stempy ERP',
    checkUpdates: 'Check for Updates...',
    restartToUpdate: (v: string) => `Restart to Update to ${v}`,
    hide: 'Hide Stempy ERP',
    quit: 'Quit Stempy ERP',
    customizeMenu: 'Customize Menu...',
    changePassword: 'Change Password...',
    file: 'File',
    newWindow: 'New Window',
    closeWindow: 'Close',
    signOut: 'Sign Out',
    edit: 'Edit',
    copyLink: 'Copy Link',
    view: 'View',
    commandBar: 'Search Pages and Commands...',
    home: 'Home',
    go: 'Go',
    back: 'Back',
    forward: 'Forward',
    filters: 'Show or Hide Filters',
    refresh: 'Refresh',
    print: 'Print...',
    pinMenu: 'Pin or Unpin the Menu Bar',
    display: 'Display...',
    zoomIn: 'Zoom In',
    zoomOut: 'Zoom Out',
    zoomReset: 'Actual Size',
    devTools: 'Developer Tools',
    reload: 'Reload',
    window: 'Window',
    help: 'Help',
    shortcuts: 'Keyboard Shortcuts',
    filterSyntax: 'Filter Syntax',
    copyDiagnostics: 'Copy Diagnostics',
    showLogFile: 'Show Log File'
  },
  fr: {
    about: 'À propos de Stempy ERP',
    checkUpdates: 'Rechercher des mises à jour...',
    restartToUpdate: (v: string) => `Redémarrer pour passer à la version ${v}`,
    hide: 'Masquer Stempy ERP',
    quit: 'Quitter Stempy ERP',
    customizeMenu: 'Personnaliser le menu...',
    changePassword: 'Changer le mot de passe...',
    file: 'Fichier',
    newWindow: 'Nouvelle fenêtre',
    closeWindow: 'Fermer',
    signOut: 'Se déconnecter',
    edit: 'Édition',
    copyLink: 'Copier le lien',
    view: 'Présentation',
    commandBar: 'Rechercher des pages et des commandes...',
    home: 'Accueil',
    go: 'Aller',
    back: 'Précédent',
    forward: 'Suivant',
    filters: 'Afficher ou masquer les filtres',
    refresh: 'Actualiser',
    print: 'Imprimer...',
    pinMenu: 'Épingler ou détacher la barre de menus',
    display: 'Affichage...',
    zoomIn: 'Zoom avant',
    zoomOut: 'Zoom arrière',
    zoomReset: 'Taille réelle',
    devTools: 'Outils de développement',
    reload: 'Recharger',
    window: 'Fenêtre',
    help: 'Aide',
    shortcuts: 'Raccourcis clavier',
    filterSyntax: 'Syntaxe des filtres',
    copyDiagnostics: 'Copier les diagnostics',
    showLogFile: 'Afficher le fichier journal'
  }
} as const

const APP_NAME = 'Stempy ERP'

export interface MenuState {
  language: 'fr' | 'en'
  signedIn: boolean
  dev: boolean
  /** The app's own update: "Restart to Update" once one is downloaded. */
  update: UpdateState
  checkForUpdates: () => void
  installUpdate: () => void
  /** File > New Window: a full app window on its home page. */
  newWindow: () => void
  /** Help > Copy Diagnostics: works signed in or not, from any window. */
  copyDiagnostics: () => void
  showLogFile: () => void
}

/** Tells the window in front to run a command. */
function send(command: MenuCommand): void {
  BrowserWindow.getFocusedWindow()?.webContents.send(IPC.menuCommand, command)
}

export function installMenu(state: MenuState): void {
  const t = TEXTS[state.language]
  const mac = process.platform === 'darwin'
  const item = (
    label: string,
    command: MenuCommand,
    extra: Partial<MenuItemConstructorOptions> = {}
  ): MenuItemConstructorOptions => ({ label, click: () => send(command), ...extra })
  const signedIn = { enabled: state.signedIn }
  // Where each system puts it: the app menu on macOS, the Help menu elsewhere.
  const updateItem: MenuItemConstructorOptions =
    state.update.status === 'ready'
      ? { label: t.restartToUpdate(state.update.version), click: state.installUpdate }
      : { label: t.checkUpdates, click: state.checkForUpdates }

  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            // Named here, not with app.setName(): that would move the app's data folder.
            label: APP_NAME,
            submenu: [
              { role: 'about', label: t.about },
              updateItem,
              { type: 'separator' },
              item(t.customizeMenu, 'customizeMenu', signedIn),
              item(t.changePassword, 'changePassword', signedIn),
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide', label: t.hide },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit', label: t.quit }
            ] as MenuItemConstructorOptions[]
          }
        ]
      : []),
    {
      label: t.file,
      submenu: [
        { label: t.newWindow, accelerator: 'CmdOrCtrl+Shift+N', click: state.newWindow },
        { type: 'separator' },
        // The page's own print: a list's or report's preview, a record's print dialog.
        item(t.print, 'page:print', { ...signedIn, accelerator: 'CmdOrCtrl+P' }),
        { type: 'separator' },
        {
          label: t.closeWindow,
          accelerator: 'CmdOrCtrl+W',
          // Over a record, a dialog or the command bar: the front one closes, not the window.
          click: () => {
            const window = BrowserWindow.getFocusedWindow()
            if (!window) return
            if (hasLayerOpen(window.webContents.id)) {
              window.webContents.send(IPC.menuCommand, 'closeFront' satisfies MenuCommand)
            } else window.close()
          }
        },
        { type: 'separator' },
        item(t.signOut, 'signOut', signedIn),
        ...(mac
          ? []
          : ([
              { type: 'separator' },
              { role: 'quit', label: t.quit }
            ] as MenuItemConstructorOptions[]))
      ]
    },
    {
      label: t.edit,
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'delete' },
        { role: 'selectAll' },
        { type: 'separator' },
        item(t.copyLink, 'page:copyLink', signedIn)
      ]
    },
    {
      label: t.view,
      submenu: [
        item(t.commandBar, 'commandBar', { ...signedIn, accelerator: 'CmdOrCtrl+K' }),
        { type: 'separator' },
        item(t.filters, 'page:filters', { ...signedIn, accelerator: 'Shift+F3' }),
        item(t.refresh, 'page:refresh', { ...signedIn, accelerator: 'F5' }),
        { type: 'separator' },
        item(t.pinMenu, 'pinMenu', signedIn),
        // The user's zoom, kept with their preferences (Electron's own is not kept).
        item(t.display, 'display', signedIn),
        { type: 'separator' },
        item(t.zoomReset, 'zoomReset', { ...signedIn, accelerator: 'CmdOrCtrl+0' }),
        item(t.zoomIn, 'zoomIn', { ...signedIn, accelerator: 'CmdOrCtrl+=' }),
        item(t.zoomOut, 'zoomOut', { ...signedIn, accelerator: 'CmdOrCtrl+-' }),
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(state.dev
          ? ([
              { type: 'separator' },
              { role: 'reload', label: t.reload },
              { role: 'toggleDevTools', label: t.devTools }
            ] as MenuItemConstructorOptions[])
          : [])
      ]
    },
    {
      // Back and forward through the pages, with each system's browser keys.
      label: t.go,
      submenu: [
        item(t.back, 'back', { ...signedIn, accelerator: mac ? 'Cmd+[' : 'Alt+Left' }),
        item(t.forward, 'forward', { ...signedIn, accelerator: mac ? 'Cmd+]' : 'Alt+Right' }),
        { type: 'separator' },
        item(t.home, 'home', { ...signedIn, accelerator: 'CmdOrCtrl+Shift+H' })
      ]
    },
    { role: 'windowMenu', label: t.window },
    {
      role: 'help',
      label: t.help,
      submenu: [
        item(t.shortcuts, 'shortcuts', { ...signedIn, accelerator: 'CmdOrCtrl+/' }),
        item(t.filterSyntax, 'filterSyntax', signedIn),
        { type: 'separator' },
        { label: t.copyDiagnostics, click: state.copyDiagnostics },
        { label: t.showLogFile, click: state.showLogFile },
        ...(mac ? [] : ([{ type: 'separator' }, updateItem] as MenuItemConstructorOptions[]))
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
