import type { Language } from '../api/types'

/**
 * The client's own texts: its chrome only (sign-in form, buttons, loading).
 * Everything the server owns (labels, messages, enum values, confirmations)
 * comes from the server in the user's language and is never translated here.
 */
const TEXTS = {
  appName: { fr: 'Stempy ERP', en: 'Stempy ERP' },
  loading: { fr: 'Chargement...', en: 'Loading...' },
  retry: { fr: 'Réessayer', en: 'Retry' },
  close: { fr: 'Fermer', en: 'Close' },
  toggleMenu: { fr: 'Afficher ou masquer le menu', en: 'Show or hide the menu' },
  menu: { fr: 'Menu', en: 'Menu' },
  home: { fr: 'Accueil', en: 'Home' },
  favourites: { fr: 'Favoris', en: 'Favourites' },
  favourite: { fr: 'Favori', en: 'Favourite' },
  addFavourite: { fr: 'Ajouter aux favoris', en: 'Add to favourites' },
  removeFavourite: { fr: 'Retirer des favoris', en: 'Remove from favourites' },
  noFavourites: {
    fr: "Aucun favori. Marquez une page avec l'étoile à côté de son titre.",
    en: 'No favourites yet. Mark a page with the star beside its title.'
  },
  customizeMenu: { fr: 'Personnaliser le menu', en: 'Customize menu' },
  customizeMenuHint: {
    fr: 'Cochez ce que le menu montre. Les pages masquées restent dans la recherche (Alt+Q).',
    en: 'Check what the menu shows. Hidden pages stay in the search (Alt+Q).'
  },
  resetMenu: { fr: 'Rétablir le menu', en: 'Reset menu' },
  moveUp: { fr: 'Monter', en: 'Move up' },
  moveDown: { fr: 'Descendre', en: 'Move down' },
  commandBarPlaceholder: {
    fr: 'Rechercher des pages et des commandes',
    en: 'Search pages and commands'
  },
  commandsThisPage: { fr: 'Cette page', en: 'This page' },
  commandsGoTo: { fr: 'Aller à', en: 'Go to' },
  commandsApp: { fr: 'Application', en: 'Application' },
  nothingMatches: { fr: 'Aucun résultat', en: 'Nothing matches' },
  pinMenu: { fr: 'Épingler le menu', en: 'Pin the menu' },
  unpinMenu: { fr: 'Détacher le menu', en: 'Unpin the menu' },
  restartToUpdate: { fr: 'Redémarrer pour mettre à jour', en: 'Restart to update' },
  updateReadyHint: {
    fr: 'La version {version} est téléchargée. Les modifications non enregistrées vous seront signalées.',
    en: 'Version {version} is downloaded. You will be told about anything not saved.'
  },
  updateDownloading: {
    fr: 'La version {version} est en cours de téléchargement...',
    en: 'Version {version} is downloading...'
  },
  connectIntro: {
    fr: 'À quel serveur cette application doit-elle se connecter?',
    en: 'Which server should this application connect to?'
  },
  serverInput: {
    fr: "Code d'entreprise ou adresse du serveur",
    en: 'Company code or server address'
  },
  serverInputHint: {
    fr: "Le code de votre entreprise (par exemple entreprise-a), ou l'adresse complète de son serveur.",
    en: "Your company's code (for example company-a), or the full address of its server."
  },
  connect: { fr: 'Continuer', en: 'Continue' },
  currentServer: { fr: 'Serveur actuel : {server}', en: 'Current server: {server}' },
  server: { fr: 'Serveur', en: 'Server' },
  changeServer: { fr: 'Changer de serveur', en: 'Change server' },
  connectInvalid: {
    fr: "Entrez un code d'entreprise (par exemple entreprise-a) ou l'adresse d'un serveur.",
    en: 'Enter a company code (for example company-a) or a server address.'
  },
  connectInsecure: {
    fr: 'Cette adresse utilise http://, qui enverrait votre mot de passe sans protection. Utilisez https://.',
    en: 'This address uses http://, which would send your password unprotected. Use https://.'
  },
  connectUnknownCode: {
    fr: "Aucun serveur Stempy n'a été trouvé pour le code {input}. Vérifiez le code.",
    en: 'No Stempy server was found for the code {input}. Check the code.'
  },
  connectUnreachable: {
    fr: "Le serveur ne répond pas. Vérifiez l'adresse et votre connexion Internet.",
    en: 'The server does not answer. Check the address and your internet connection.'
  },
  connectNotStempy: {
    fr: "Un serveur a répondu à cette adresse, mais ce n'est pas un serveur Stempy.",
    en: 'A server answered at this address, but it is not a Stempy server.'
  },
  signIn: { fr: 'Se connecter', en: 'Sign in' },
  staySignedIn: { fr: 'Rester connecté', en: 'Stay signed in' },
  signOut: { fr: 'Se déconnecter', en: 'Sign out' },
  userNo: { fr: "Code d'utilisateur", en: 'User number' },
  password: { fr: 'Mot de passe', en: 'Password' },
  changePassword: { fr: 'Changer le mot de passe', en: 'Change password' },
  thisComputer: { fr: 'Cet ordinateur', en: 'This computer' },
  pos: { fr: 'Point de vente', en: 'Point of sale' },
  posPrompt: {
    fr: "Entrez votre numéro d'employé et votre NIP.",
    en: 'Enter your staff ID and PIN.'
  },
  posStaffId: { fr: "Numéro d'employé", en: 'Staff ID' },
  posPin: { fr: 'NIP', en: 'PIN' },
  posEnded: {
    fr: "La session du point de vente a pris fin. Entrez de nouveau votre numéro d'employé et votre NIP.",
    en: 'The POS session has ended. Enter your staff ID and PIN again.'
  },
  posCashier: { fr: 'Caissier', en: 'Cashier' },
  posRole: { fr: 'Rôle', en: 'Role' },
  posStore: { fr: 'Magasin', en: 'Store' },
  posWorkstation: { fr: 'Poste', en: 'Workstation' },
  posSwitchCashier: { fr: 'Changer de caissier', en: 'Switch cashier' },
  posNoScreens: {
    fr: 'Les écrans de vente viendront ici.',
    en: 'The sale screens will come here.'
  },
  testPrinter: { fr: "Tester l'imprimante", en: 'Test printer' },
  testPrinterSent: {
    fr: 'Page de test envoyée à {printer}.',
    en: 'Test page sent to {printer}.'
  },
  testPrinterRuler: {
    fr: "La règle doit tenir sur une seule ligne. Si elle passe à la ligne, la largeur d'imprimante du poste est mauvaise.",
    en: "The ruler must fit on one line. If it wraps, the workstation's printer width is wrong."
  },
  testPrinterNone: {
    fr: "Ce poste n'a pas d'imprimante de reçus. Voici la page telle qu'elle s'imprimerait.",
    en: 'This workstation has no receipt printer. Here is the page as it would print.'
  },
  testPrinterFailed: {
    fr: "L'impression vers {printer} a échoué.",
    en: 'Printing to {printer} failed.'
  },
  thisComputerNotPaired: {
    fr: "Cet ordinateur n'est jumelé à aucun poste de travail dans cette société.",
    en: 'This computer is not paired to a workstation in this company.'
  },
  pairNoSecureStorage: {
    fr: "Cet ordinateur ne peut pas être jumelé : il n'a pas de trousseau sécurisé où garder sa clé.",
    en: 'This computer cannot be paired: it has no secure keychain to keep its key in.'
  },
  currentPassword: { fr: 'Mot de passe actuel', en: 'Current password' },
  newPassword: { fr: 'Nouveau mot de passe', en: 'New password' },
  confirmNewPassword: {
    fr: 'Confirmer le nouveau mot de passe',
    en: 'Confirm the new password'
  },
  passwordsDiffer: {
    fr: 'Les deux mots de passe ne sont pas identiques',
    en: 'The two passwords are not the same'
  },
  passwordChanged: {
    fr: 'Mot de passe changé. Vos autres sessions ont été fermées.',
    en: 'Password changed. Your other sessions were signed out.'
  },
  chooseCompany: { fr: 'Choisissez une entreprise', en: 'Choose a company' },
  company: { fr: 'Entreprise', en: 'Company' },
  /** The SYSTEM company, shown apart from the working ones (install administration). */
  administration: { fr: 'Administration', en: 'Administration' },
  language: { fr: 'Langue', en: 'Language' },
  languageCompanyDefault: { fr: "Celle de l'entreprise", en: "The company's" },
  languageFr: { fr: 'Français', en: 'Français' },
  languageEn: { fr: 'English', en: 'English' },
  requestId: { fr: 'No de requête', en: 'Request id' },
  serverUnreachable: {
    fr: 'Le serveur est injoignable.',
    en: 'The server cannot be reached.'
  },
  updateRequiredTitle: {
    fr: "Mise à jour de l'application requise",
    en: 'Application update required'
  },
  updateRequiredBody: {
    fr: "Le serveur utilise une version plus récente de l'API ({server}) que celle que cette application connaît ({client}). Installez la dernière version de l'application.",
    en: 'The server uses a newer API version ({server}) than this application knows ({client}). Install the latest version of the application.'
  },
  welcome: { fr: 'Bienvenue, {name}', en: 'Welcome, {name}' },
  welcomeHint: {
    fr: 'Choisissez un élément dans le menu.',
    en: 'Choose an item from the menu.'
  },
  notInMeta: {
    fr: "Cet élément n'existe pas ou vous n'y avez pas accès.",
    en: 'This item does not exist or you do not have access to it.'
  },
  screenPending: {
    fr: 'Cet écran arrive bientôt.',
    en: 'This screen is coming soon.'
  },
  yes: { fr: 'Oui', en: 'Yes' },
  no: { fr: 'Non', en: 'No' },

  // Lists
  search: { fr: 'Rechercher', en: 'Search' },
  refresh: { fr: 'Actualiser', en: 'Refresh' },
  previousRecord: { fr: 'Enregistrement précédent', en: 'Previous record' },
  nextRecord: { fr: 'Enregistrement suivant', en: 'Next record' },
  openInExcel: { fr: 'Ouvrir dans Excel', en: 'Open in Excel' },
  export: { fr: 'Exporter', en: 'Export' },
  'export.xlsx': { fr: 'Excel (.xlsx)...', en: 'Excel (.xlsx)...' },
  'export.csv': { fr: 'CSV (.csv)...', en: 'CSV (.csv)...' },
  'export.pdf': { fr: 'PDF (.pdf)...', en: 'PDF (.pdf)...' },
  printPreview: { fr: 'Aperçu avant impression', en: 'Print preview' },
  print: { fr: 'Imprimer', en: 'Print' },
  printLanguage: { fr: "Langue de l'impression", en: 'Language of the printout' },
  preview: { fr: 'Aperçu', en: 'Preview' },
  saveAsPdf: { fr: 'Enregistrer en PDF...', en: 'Save as PDF...' },
  exportNothing: { fr: 'Aucune fiche à exporter.', en: 'No records to export.' },
  fileSaved: { fr: 'Enregistré : {name}', en: 'Saved: {name}' },
  fileNotOpened: {
    fr: "{name} n'a pas pu être ouvert : {reason}",
    en: '{name} could not be opened: {reason}'
  },
  columns: { fr: 'Colonnes', en: 'Columns' },
  moveLeft: { fr: 'Vers la gauche', en: 'Move left' },
  moveRight: { fr: 'Vers la droite', en: 'Move right' },
  resetColumns: { fr: 'Rétablir les colonnes', en: 'Reset columns' },
  noRows: { fr: 'Aucune ligne', en: 'No rows' },
  rowsRange: { fr: 'Lignes {from} à {to}', en: 'Rows {from} to {to}' },
  rowsRangeOf: { fr: 'Lignes {from} à {to} sur {total}', en: 'Rows {from} to {to} of {total}' },
  rowsSelected: { fr: '{count} sélectionnée(s)', en: '{count} selected' },
  copyRow: { fr: 'Copier la ligne', en: 'Copy row' },
  copySelectedRows: {
    fr: 'Copier les lignes sélectionnées ({count})',
    en: 'Copy selected rows ({count})'
  },
  copyCell: { fr: 'Copier la cellule', en: 'Copy cell' },
  copyLink: { fr: 'Copier le lien', en: 'Copy link' },
  runReport: { fr: 'Exécuter', en: 'Run' },
  total: { fr: 'Total', en: 'Total' },
  reportNotRun: {
    fr: 'Remplissez les paramètres, puis exécutez le rapport.',
    en: 'Fill in the parameters, then run the report.'
  },
  openLink: { fr: 'Ouvrir le lien', en: 'Open link' },
  commandsLink: { fr: 'Lien', en: 'Link' },
  linkNoCompany: {
    fr: "Vous n'avez pas accès à l'entreprise {code}.",
    en: 'You have no access to company {code}.'
  },
  selectAllRows: { fr: 'Sélectionner toutes les lignes', en: 'Select all rows' },
  sortHint: {
    fr: 'Cliquer pour trier, Maj+clic pour ajouter un tri',
    en: 'Click to sort, Shift+click to add a sort'
  },

  // Records
  new: { fr: 'Nouveau', en: 'New' },
  creating: { fr: 'Création', en: 'New' },
  save: { fr: 'Enregistrer', en: 'Save' },
  saved: { fr: 'Enregistré', en: 'Saved' },
  saving: { fr: 'Enregistrement...', en: 'Saving...' },
  allSaved: { fr: 'Tout est enregistré', en: 'All changes saved' },
  notSaved: { fr: 'Non enregistré', en: 'Not saved' },
  cancel: { fr: 'Annuler', en: 'Cancel' },
  delete: { fr: 'Supprimer', en: 'Delete' },
  deleted: { fr: 'Supprimé', en: 'Deleted' },
  back: { fr: 'Retour', en: 'Back' },
  details: { fr: 'Détails', en: 'Details' },
  confirm: { fr: 'Confirmer', en: 'Confirm' },
  deleteTitle: { fr: 'Supprimer cet enregistrement ?', en: 'Delete this record?' },
  deleteBody: {
    fr: '{name} sera supprimé.',
    en: '{name} will be deleted.'
  },
  discardTitle: { fr: 'Abandonner les modifications ?', en: 'Discard your changes?' },
  discardBody: {
    fr: 'Les modifications non enregistrées seront perdues.',
    en: 'Changes that were not saved will be lost.'
  },
  discard: { fr: 'Abandonner', en: 'Discard' },
  keepEditing: { fr: 'Continuer', en: 'Keep editing' },
  editList: { fr: 'Modifier la liste', en: 'Edit list' },
  viewList: { fr: 'Afficher la liste', en: 'View list' },
  discardChanges: { fr: 'Abandonner les modifications', en: 'Discard changes' },
  rowsNotSaved: {
    fr: "Des lignes n'ont pas été enregistrées",
    en: 'Some rows were not saved'
  },
  conflictTitle: {
    fr: "Modifié par quelqu'un d'autre",
    en: 'Changed by someone else'
  },
  conflictBody: {
    fr: "Cet enregistrement a été modifié depuis que vous l'avez ouvert. Rechargez-le, ou gardez vos modifications pour les enregistrer par-dessus la nouvelle version.",
    en: 'This record changed since you opened it. Reload it, or keep your changes to save them over the new version.'
  },
  reload: { fr: 'Recharger', en: 'Reload' },
  keepMine: { fr: 'Garder mes modifications', en: 'Keep my changes' },
  saveFirst: {
    fr: "Enregistrez ou annulez vos modifications d'abord",
    en: 'Save or cancel your changes first'
  },
  warnings: { fr: 'Avertissements', en: 'Warnings' },
  toFix: { fr: "À corriger avant d'enregistrer", en: 'To fix before saving' },
  filledBy: { fr: 'Si vide : {value}', en: 'If left empty: {value}' },
  addLine: { fr: 'Ajouter une ligne', en: 'Add line' },
  removeLine: { fr: 'Retirer la ligne', en: 'Remove line' },
  copyLines: { fr: 'Copier les lignes', en: 'Copy lines' },
  openRecord: { fr: 'Ouvrir la fiche', en: 'Open record' },
  newOf: { fr: 'Nouveau : {label}', en: 'New {label}' },
  recent: { fr: 'Récents', en: 'Recent' },
  goBack: { fr: 'Précédent', en: 'Back' },
  goToField: { fr: 'Aller au champ', en: 'Go to the field' },
  display: { fr: 'Affichage', en: 'Display' },
  zoom: { fr: 'Zoom', en: 'Zoom' },
  zoomHint: {
    fr: 'Aussi Cmd/Ctrl + = , - et 0.',
    en: 'Also Cmd/Ctrl + = , - and 0.'
  },
  density: { fr: 'Densité', en: 'Density' },
  densityCompact: { fr: 'Compacte', en: 'Compact' },
  densityComfortable: { fr: 'Aérée', en: 'Comfortable' },
  dateFormat: { fr: 'Format des dates', en: 'Date format' },
  dateFormatLanguage: { fr: 'Selon la langue', en: 'As the language writes it' },
  dateFormatHint: {
    fr: 'Aussi à la saisie : t (aujourd’hui), t+3j, 15, et Alt+Bas pour le calendrier.',
    en: 'Also when typing: t (today), t+3d, 15, and Alt+Down for the calendar.'
  },
  calendar: { fr: 'Calendrier', en: 'Calendar' },
  dontShowAgain: { fr: 'Ne plus afficher', en: "Don't show again" },
  dismiss: { fr: 'Masquer', en: 'Dismiss' },
  showHiddenNotices: {
    fr: 'Réafficher les avertissements masqués',
    en: 'Show hidden warnings again'
  },
  goForward: { fr: 'Suivant', en: 'Forward' },
  filterSyntax: {
    fr: 'Filtre illisible : {text}. Mettez une valeur entre apostrophes pour la prendre telle quelle.',
    en: "Can't read this filter: {text}. Put a value in single quotes to take it as typed."
  },
  filterBadValue: {
    fr: '{text} : valeur invalide pour {field}',
    en: '{text} is not a valid {field}'
  },
  filterNotOffered: {
    fr: '{field} ne peut pas être filtré ainsi : {text}',
    en: '{field} cannot be filtered this way: {text}'
  },
  filterWildcard: {
    fr: '{text} : utilisez texte* (commence par) ou *texte* (contient), sur un champ texte',
    en: '{text}: use text* (starts with) or *text* (contains), on a text field'
  },
  filterTooManyMatches: {
    fr: 'Plus de {max} fiches correspondent à {text} : précisez le filtre.',
    en: 'More than {max} records match {text}: narrow the filter down.'
  },
  filterModeSimple: { fr: 'Simple', en: 'Simple' },
  filterModeAdvanced: { fr: 'Avancé', en: 'Advanced' },
  filterMode: { fr: 'Mode de saisie des filtres', en: 'How filters are entered' },
  editFilter: { fr: 'Modifier le filtre', en: 'Edit filter' },
  filterHelp: { fr: 'Syntaxe des filtres', en: 'Filter syntax' },
  keyboardShortcuts: { fr: 'Raccourcis clavier', en: 'Keyboard shortcuts' },
  copyDiagnostics: { fr: 'Copier les diagnostics', en: 'Copy diagnostics' },
  copyDetails: { fr: 'Copier les détails', en: 'Copy details' },
  diagnosticsCopied: {
    fr: 'Diagnostics copiés. Collez-les dans votre message au soutien.',
    en: 'Diagnostics copied. Paste them into your message to support.'
  },
  // A render error caught by an error boundary (shell/ErrorBoundary.tsx): one of the
  // crash.* titles at random, then the plain words.
  'crash.1': {
    fr: 'Oups, cette partie a trébuché sur ses lacets.',
    en: 'Oops, this part tripped over its own shoelaces.'
  },
  'crash.2': {
    fr: "Un lutin s'est glissé dans le grand livre.",
    en: 'A gremlin got into the ledger.'
  },
  'crash.3': {
    fr: 'Ça ne balance pas. Pas du tout, même.',
    en: "This doesn't balance. Not even close."
  },
  'crash.4': {
    fr: 'Cet écran a pris une pause café imprévue.',
    en: 'This screen took an unscheduled coffee break.'
  },
  'crash.5': {
    fr: 'Débit, crédit... et un bogue.',
    en: 'Debit, credit... and a bug.'
  },
  'crash.6': {
    fr: "Ce n'était pas censé arriver.",
    en: "Well, that wasn't supposed to happen."
  },
  crashBody: {
    fr: "Une erreur inattendue s'est produite ici. Le reste de l'application fonctionne toujours.",
    en: 'Something unexpected went wrong here. The rest of the application still works.'
  },
  crashBodyRecord: {
    fr: "Une erreur inattendue s'est produite dans cette fiche. Les modifications déjà enregistrées sont sauvegardées.",
    en: 'Something unexpected went wrong in this record. Changes already saved are safe.'
  },
  crashBodyWindow: {
    fr: "Une erreur inattendue s'est produite dans cette fenêtre. Rechargez-la pour continuer.",
    en: 'Something unexpected went wrong in this window. Reload it to carry on.'
  },
  tryAgain: { fr: 'Réessayer', en: 'Try again' },
  reloadWindow: { fr: 'Recharger la fenêtre', en: 'Reload the window' },
  openInNewWindow: { fr: 'Ouvrir dans une nouvelle fenêtre', en: 'Open in a new window' },
  openTableWindow: {
    fr: 'Ouvrir la table dans sa propre fenêtre',
    en: 'Open the table in its own window'
  },
  keepOnTop: { fr: 'Garder au premier plan', en: 'Keep on top' },
  stopKeepingOnTop: {
    fr: 'Ne plus garder au premier plan',
    en: 'Stop keeping on top'
  },
  modClickNewWindow: {
    fr: '{key}+clic : dans une nouvelle fenêtre',
    en: '{key}+click: in a new window'
  },
  pasteNotFound: {
    fr: 'Introuvable, laissé vide : {values}',
    en: 'Not found, left empty: {values}'
  },
  moreRows: {
    fr: 'Les {n} premières lignes sont affichées.',
    en: 'The first {n} rows are shown.'
  },

  // Custom tabs and screens (their words are the server's; these are the client's chrome)
  add: { fr: 'Ajouter', en: 'Add' },
  permissionsCount: { fr: '{n} sur {total}', en: '{n} of {total}' },
  permissionNotDeclared: {
    fr: "N'existe plus : décochez-la pour enregistrer",
    en: 'No longer exists: untick it to save'
  },

  // Record sections
  collapseSection: { fr: 'Réduire cette section', en: 'Collapse this section' },
  expandSection: { fr: 'Développer cette section', en: 'Expand this section' },
  showMore: { fr: 'Afficher plus', en: 'Show more' },
  showLess: { fr: 'Afficher moins', en: 'Show less' },

  // Role Center
  customizeHome: { fr: "Personnaliser l'accueil", en: 'Customize home' },
  resetHome: { fr: "Rétablir l'accueil", en: 'Reset home' },
  noCues: {
    fr: "Aucune tuile à afficher. Personnalisez l'accueil pour en afficher.",
    en: 'No tiles to show. Customize home to show some.'
  },

  // FactBoxes
  seeAll: { fr: 'Tout afficher', en: 'See all' },
  hideFactBoxes: { fr: 'Masquer le volet Récapitulatif', en: 'Hide the FactBox pane' },
  showFactBoxes: { fr: 'Afficher le volet Récapitulatif', en: 'Show the FactBox pane' },

  // History
  history: { fr: 'Historique', en: 'History' },
  loadMore: { fr: 'Afficher plus', en: 'Show more' },
  noHistory: { fr: 'Aucun historique', en: 'No history' },
  hiddenValue: { fr: '(masqué)', en: '(hidden)' },
  emptyValue: { fr: '(vide)', en: '(empty)' },
  linesAdded: { fr: '{n} ligne(s) ajoutée(s)', en: '{n} line(s) added' },
  linesChanged: { fr: '{n} ligne(s) modifiée(s)', en: '{n} line(s) changed' },
  linesRemoved: { fr: '{n} ligne(s) retirée(s)', en: '{n} line(s) removed' },

  // Filters
  filters: { fr: 'Filtres', en: 'Filters' },
  addFilter: { fr: 'Ajouter un filtre', en: 'Add filter' },
  removeFilter: { fr: 'Retirer ce filtre', en: 'Remove this filter' },
  noFilters: { fr: 'Aucun filtre', en: 'No filters' },
  showFilters: { fr: 'Afficher les filtres', en: 'Show filters' },
  hideFilters: { fr: 'Masquer les filtres', en: 'Hide filters' },
  filterOnValue: { fr: 'Filtrer sur cette valeur', en: 'Filter on this value' },
  clearFilters: { fr: 'Tout effacer', en: 'Clear all' },
  apply: { fr: 'Appliquer', en: 'Apply' },
  field: { fr: 'Champ', en: 'Field' },
  operator: { fr: 'Condition', en: 'Condition' },
  value: { fr: 'Valeur', en: 'Value' },
  valuesHint: { fr: 'Entrée après chaque valeur', en: 'Enter after each value' },
  invalidValue: { fr: 'Valeur invalide', en: 'Invalid value' },
  tooManyFilters: { fr: 'Au plus {max} filtres', en: 'At most {max} filters' },
  views: { fr: 'Vues', en: 'Views' },
  view: { fr: 'Vue', en: 'View' },
  allRecords: { fr: 'Tout', en: 'All' },
  viewModified: { fr: '(modifiée)', en: '(modified)' },
  viewName: { fr: 'Nom de la vue', en: 'View name' },
  saveView: { fr: 'Enregistrer', en: 'Save' },
  saveViewAs: { fr: 'Enregistrer sous...', en: 'Save as...' },
  renameView: { fr: 'Renommer', en: 'Rename' },
  deleteView: { fr: 'Supprimer', en: 'Delete' },
  deleteViewTitle: { fr: 'Supprimer la vue?', en: 'Delete the view?' },
  deleteViewBody: {
    fr: 'La vue « {name} » sera supprimée.',
    en: 'The view "{name}" will be deleted.'
  },
  tooManyViews: { fr: 'Au plus {max} vues', en: 'At most {max} views' },
  ok: { fr: 'OK', en: 'OK' },
  presets: { fr: 'Paramètres enregistrés', en: 'Saved parameters' },
  presetNone: { fr: 'Aucun', en: 'None' },
  presetName: { fr: 'Nom des paramètres', en: 'Name of the parameters' },
  deletePresetTitle: { fr: 'Supprimer ces paramètres?', en: 'Delete these parameters?' },
  deletePresetBody: {
    fr: 'Les paramètres « {name} » seront supprimés.',
    en: 'The parameters "{name}" will be deleted.'
  },
  tooManyPresets: { fr: 'Au plus {max} jeux de paramètres', en: 'At most {max} sets' },
  workDate: { fr: 'Date de travail', en: 'Work date' },
  followLink: { fr: 'Afficher', en: 'Show' },
  selectRowsFirst: {
    fr: 'Sélectionnez des lignes (Maj+clic, Ctrl+clic, Ctrl+A)',
    en: 'Select rows first (Shift+click, Ctrl+click, Ctrl+A)'
  },
  bulkRows: { fr: '{count} lignes sélectionnées', en: '{count} rows selected' },
  bulkProgress: { fr: '{done} sur {total}', en: '{done} of {total}' },
  bulkSummary: { fr: '{ok} réussies, {failed} refusées', en: '{ok} done, {failed} refused' },
  bulkStopped: {
    fr: 'Arrêté après {done} sur {total} : le reste n’a pas été envoyé.',
    en: 'Stopped after {done} of {total}: the rest was not sent.'
  },
  printSelected: { fr: 'Imprimer la sélection...', en: 'Print selected...' },
  printDocuments: { fr: '{count} documents en un PDF', en: '{count} documents in one PDF' },
  printTooMany: {
    fr: 'Au plus {max} documents à la fois : réduisez la sélection.',
    en: 'At most {max} documents at a time: select fewer rows.'
  },
  printing: {
    fr: 'Impression de {count} documents, environ {seconds} s...',
    en: 'Printing {count} documents, about {seconds} s...'
  },
  notPrinted: { fr: 'Non imprimés : {rows}', en: 'Not printed: {rows}' },
  notFound: { fr: 'introuvable', en: 'not found' },
  navigate: { fr: 'Naviguer', en: 'Navigate' },
  workDateShown: { fr: 'Date de travail : {date}', en: 'Work date: {date}' },
  setWorkDate: { fr: 'Date de travail...', en: 'Work date...' },
  workDateHint: {
    fr: "La date où commencent les nouveaux documents et les dates de report de cette session. Elle prend fin à la déconnexion. Aujourd'hui : {today}.",
    en: 'The date new documents and posting dates start at in this session. It ends when you sign out. Today: {today}.'
  },
  useToday: { fr: "Revenir à aujourd'hui", en: 'Back to today' },
  timeZone: { fr: 'Fuseau horaire', en: 'Time zone' },
  timeZoneMenu: { fr: 'Fuseau horaire...', en: 'Time zone...' },
  timeZoneCompanyDefault: { fr: "Celui de l'entreprise", en: "The company's" },
  timeZoneHint: {
    fr: 'Les heures sont affichées dans ce fuseau, ici et dans les PDF et les exportations. En vigueur : {zone}.',
    en: 'Times are shown in this zone, here and in PDFs and exports. In effect: {zone}.'
  },
  timeZonePick: { fr: 'Choisir un fuseau', en: 'Pick a zone' },
  'op.equals': { fr: 'est', en: 'is' },
  'op.notEquals': { fr: "n'est pas", en: 'is not' },
  'op.greaterThan': { fr: 'plus grand que', en: 'greater than' },
  'op.greaterThanOrEquals': { fr: 'au moins', en: 'at least' },
  'op.lessThan': { fr: 'plus petit que', en: 'less than' },
  'op.lessThanOrEquals': { fr: 'au plus', en: 'at most' },
  'op.in': { fr: "est l'un de", en: 'is one of' },
  'op.contains': { fr: 'contient', en: 'contains' },
  'op.startsWith': { fr: 'commence par', en: 'starts with' },
  'op.isEmpty': { fr: 'est vide', en: 'is empty' },
  'op.isNotEmpty': { fr: "n'est pas vide", en: 'is not empty' },
  // Dates and times read better as before / after.
  'op.date.greaterThan': { fr: 'après le', en: 'after' },
  'op.like': { fr: 'correspond au modèle', en: 'matches' },
  'op.date.greaterThanOrEquals': { fr: 'depuis le', en: 'on or after' },
  'op.date.lessThan': { fr: 'avant le', en: 'before' },
  'op.date.lessThanOrEquals': { fr: "jusqu'au", en: 'on or before' }
} as const satisfies Record<string, Record<Language, string>>

export type TextKey = keyof typeof TEXTS

export function text(
  language: Language,
  key: TextKey,
  params?: Record<string, string | number>
): string {
  let s: string = TEXTS[key][language]
  for (const [name, value] of Object.entries(params ?? {})) {
    s = s.replaceAll(`{${name}}`, String(value))
  }
  return s
}

/** Before sign-in: the first of fr / en among the OS's languages, else French (as the server). */
export function systemLanguage(): Language {
  for (const tag of navigator.languages) {
    const lang = tag.slice(0, 2).toLowerCase()
    if (lang === 'fr' || lang === 'en') return lang
  }
  return 'fr'
}

/** The Intl locale for a language (the server writes its own texts in the same ones). */
export function locale(language: Language): string {
  return language === 'en' ? 'en-CA' : 'fr-CA'
}
