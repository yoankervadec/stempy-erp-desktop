import { useCallback } from 'react'
import type { Language } from '../api/types'
import { useLanguage } from '../platform/meta'

/**
 * The till's own chrome: its buttons, headings and prompts. The POS is this
 * client's screen, not one drawn from /meta, so these are its texts; the names of
 * tender types, reasons and products, and every refusal, are the server's.
 */
const TEXTS = {
  actions: { fr: 'Actions', en: 'Actions' },
  accountBalance: { fr: 'Solde du compte', en: 'Account balance' },
  accountPayment: { fr: 'Paiement au compte', en: 'Payment on account' },
  accountPaymentAlone: {
    fr: 'Paiement au compte : encaissez-le, ou annulez-le. Les produits vont dans un autre panier.',
    en: 'Payment on account: take it, or void it. Products go in another cart.'
  },
  accountPayments: { fr: 'Paiements au compte', en: 'Payments on account' },
  add: { fr: 'Ajouter', en: 'Add' },
  addToCart: { fr: 'Ajouter au panier', en: 'Add to the cart' },
  added: { fr: '{quantity} x {name}', en: '{quantity} x {name}' },
  againstLast: { fr: 'Contre la dernière fermeture', en: 'Against the last closing' },
  adjustLines: { fr: 'Ajuster {count} ligne(s)', en: 'Adjust {count} line(s)' },
  adjustHint: {
    fr: 'Choisissez ce dont le prix a baissé : la différence est rendue sur ce que le client a encore. Rien ne revient en magasin.',
    en: 'Choose what has a lower price now: the difference is given back on what the customer still has. No goods come back.'
  },
  adjustedFixed: {
    fr: 'Un ajustement de prix porte sur tout ce que le client a encore : la quantité ne change pas.',
    en: 'A price adjustment is for all the customer still has: its quantity does not change.'
  },
  allCategories: { fr: 'Toutes', en: 'All' },
  amount: { fr: 'Montant', en: 'Amount' },
  apply: { fr: 'Appliquer', en: 'Apply' },
  approval: { fr: "Approbation d'un responsable", en: 'Manager approval' },
  approvalLimit: {
    fr: 'Demandé : {value} %. Limite : {limit} %.',
    en: 'Asked: {value} %. Limit: {limit} %.'
  },
  approve: { fr: 'Approuver', en: 'Approve' },
  approved: { fr: 'Approuvé.', en: 'Approved.' },
  approvedTag: { fr: 'Approuvé', en: 'Approved' },
  approverId: { fr: "Numéro d'employé du responsable", en: "Approver's staff ID" },
  back: { fr: 'Retour', en: 'Back' },
  backToSale: { fr: 'Revenir à la vente', en: 'Back to the sale' },
  balance: { fr: 'Solde', en: 'Balance' },
  bank: { fr: 'Banque', en: 'Bank' },
  approvalCode: { fr: "Code d'autorisation", en: 'Approval code' },
  arrowsEnter: { fr: 'Flèches, puis Entrée', en: 'Arrows, then Enter' },
  billsOf: { fr: 'Combien de billets de {value}', en: 'How many {value} bills' },
  broughtBack: { fr: 'Retourné', en: 'Brought back' },
  cancel: { fr: 'Annuler', en: 'Cancel' },
  card: { fr: 'Crédit/débit', en: 'Credit/debit' },
  cancelOnTerminal: { fr: 'Annuler le paiement', en: 'Cancel the payment' },
  cardDeclined: { fr: 'Carte refusée ({amount}).', en: 'Card declined ({amount}).' },
  cardLast4: { fr: '4 derniers chiffres', en: 'Last 4 digits' },
  cardNoAnswer: {
    fr: "Le terminal n'a pas répondu ({amount}).",
    en: 'The terminal did not answer ({amount}).'
  },
  cardTestMode: {
    fr: "Mode test : aucune carte n'est débitée.",
    en: 'Test mode: no card is charged.'
  },
  cart: { fr: 'Panier', en: 'Cart' },
  cartDiscount: { fr: 'Rabais sur le panier', en: 'Cart discount' },
  cartHeld: {
    fr: 'Panier en attente. Retrouvez-le avec F3.',
    en: 'Cart on hold. Find it again with F3.'
  },
  cartNote: { fr: 'Note du panier', en: 'Cart note' },
  cartVoided: { fr: 'Panier annulé.', en: 'Cart voided.' },
  cash: { fr: 'Comptant', en: 'Cash' },
  cashCounted: { fr: 'Comptant compté', en: 'Cash counted' },
  cashExpected: { fr: 'Comptant attendu', en: 'Cash expected' },
  cashOverShort: { fr: 'Écart de comptant', en: 'Cash over / short' },
  cashWhole: { fr: 'Taper plutôt le total', en: 'Type the cash total instead' },
  cashByPiece: { fr: 'Compter billets et pièces', en: 'Count bills and coins' },
  changeCustomer: { fr: 'Changer de client', en: 'Change the customer' },
  changeQuantity: { fr: 'Changer la quantité', en: 'Change the quantity' },
  change: { fr: 'Monnaie à rendre', en: 'Change' },
  checkThenClose: { fr: 'Vérifiez, puis F9 pour fermer.', en: 'Check, then F9 to close.' },
  checkThenOpen: { fr: 'Vérifiez le total, puis F9.', en: 'Check the total, then F9.' },
  chequeNumber: { fr: 'Numéro du chèque', en: 'Cheque number' },
  chosen: { fr: 'Choisis ({count})', en: 'Selected ({count})' },
  chooseCustomer: { fr: 'Choisir ce client', en: 'Choose this customer' },
  chooseExemption: { fr: "Genre d'exemption", en: 'Kind of exemption' },
  chooseTender: { fr: 'Mode de paiement', en: 'How it is paid' },
  closeTill: { fr: 'Fermer la caisse', en: 'Close the till' },
  closeCount: { fr: 'Fermeture : compter', en: 'Close: count' },
  closeCountHint: {
    fr: "Comptez sans chercher un chiffre : ce qui était attendu s'affiche une fois la caisse fermée.",
    en: 'Count without looking for a figure: what was expected shows once the till is closed.'
  },
  closeFinal: {
    fr: 'Une caisse fermée ne se rouvre pas : la prochaine ouverture commence une nouvelle session.',
    en: 'A closed till is not opened again: the next opening starts a new session.'
  },
  closeFloat: { fr: 'Fermeture : le fonds', en: 'Close: the float' },
  closing: { fr: 'Fermeture', en: 'Closing' },
  coinsOf: { fr: 'Combien de pièces de {value}', en: 'How many {value} coins' },
  complete: { fr: 'Terminer', en: 'Complete' },
  counted: { fr: 'Compté', en: 'Counted' },
  customer: { fr: 'Client', en: 'Customer' },
  customerNo: { fr: 'Numéro', en: 'Number' },
  customers: { fr: 'Clients', en: 'Customers' },
  customerSearchHint: {
    fr: 'Tapez au moins 2 caractères du nom, du téléphone ou du numéro.',
    en: 'Type 2 characters or more of the name, phone or number.'
  },
  customerSearch: { fr: 'Nom, téléphone ou numéro', en: 'Name, phone or number' },
  city: { fr: 'Ville', en: 'City' },
  date: { fr: 'Date', en: 'Date' },
  discount: { fr: 'Rabais', en: 'Discount' },
  dismiss: { fr: 'Toucher pour enlever', en: 'Tap to put away' },
  done: { fr: 'Terminé', en: 'Done' },
  drawerAndReports: { fr: 'Tiroir et rapports', en: 'Drawer and reports' },
  drawerToday: { fr: "Tiroir aujourd'hui", en: 'Drawer today' },
  drawerStuck: {
    fr: "Le tiroir ne s'est pas ouvert : {error}",
    en: 'The drawer did not open: {error}'
  },
  drop: { fr: 'Dépôt au coffre', en: 'Cash drop' },
  emptyCart: { fr: 'Balayez un produit pour commencer.', en: 'Scan a product to start.' },
  enterToGoOn: { fr: 'Entrée pour continuer', en: 'Enter to go on' },
  erase: { fr: 'Effacer', en: 'Erase' },
  everything: { fr: 'Tout', en: 'Everything' },
  exit: { fr: 'Quitter', en: 'Exit' },
  expected: { fr: 'Attendu', en: 'Expected' },
  find: { fr: 'Trouver', en: 'Find' },
  finishCartFirst: {
    fr: "Terminez, mettez en attente ou annulez d'abord le panier.",
    en: 'Finish, hold or void the cart first.'
  },
  floatLeft: { fr: 'Laissé dans le tiroir', en: 'Left in the drawer' },
  floatNext: { fr: 'Reste pour la prochaine ouverture', en: 'Stays for the next opening' },
  fromSales: { fr: 'Total, avec taxes', en: 'Total, with taxes' },
  givenBack: { fr: 'Remboursé', en: 'Given back' },
  giftReceipt: { fr: 'Reçu-cadeau', en: 'Gift receipt' },
  held: { fr: 'En attente', en: 'Held' },
  hold: { fr: 'En attente', en: 'Hold' },
  inStock: { fr: 'En stock', en: 'In stock' },
  inDrawer: { fr: 'Dans le tiroir', en: 'In the drawer' },
  items: { fr: 'Lignes', en: 'Lines' },
  lastReport: { fr: 'Dernier rapport de fermeture', en: 'Last closing report' },
  lastLeft: {
    fr: 'La dernière fermeture a laissé {amount}.',
    en: 'The last closing left {amount}.'
  },
  lateReturn: {
    fr: 'Passé le délai de retour : un responsable devra peut-être approuver.',
    en: 'Past the return days: a manager may have to approve.'
  },
  leftToPay: { fr: 'Reste à payer', en: 'Left to pay' },
  lineDiscount: { fr: 'Rabais sur la ligne', en: 'Line discount' },
  linesCount: { fr: '{count} ligne(s)', en: '{count} line(s)' },
  listPrice: { fr: 'Prix courant {amount}.', en: 'List price {amount}.' },
  backToList: { fr: 'Revenir au prix courant', en: 'Back to the list price' },
  lost: { fr: 'Connexion au serveur perdue', en: 'Connection to the server lost' },
  lostHint: {
    fr: "Rien n'est perdu : la dernière action reprendra d'elle-même, une seule fois.",
    en: 'Nothing is lost: the last action goes on by itself, once only.'
  },
  name: { fr: 'Nom', en: 'Name' },
  newUnitPrice: { fr: 'Nouveau prix unitaire', en: 'New unit price' },
  nextReceipt: { fr: 'Prochain arrivage', en: 'Next receipt' },
  nextReceiptDays: {
    fr: "{days} jour(s) si commandé aujourd'hui",
    en: '{days} day(s) if ordered today'
  },
  next: { fr: 'Suivant : NIP', en: 'Next: PIN' },
  nextOne: { fr: 'Suivant', en: 'Next' },
  nextCustomer: { fr: 'Client suivant', en: 'Next customer' },
  nextFloat: { fr: 'Suivant : le fonds', en: 'Next: the float' },
  noReceipt: { fr: 'Sans reçu', en: 'No receipt' },
  noReceiptReturn: { fr: 'Retour sans reçu', en: 'Return without a receipt' },
  noReceiptHint: {
    fr: 'Balayez ou touchez ce qui revient. Le prix est fixé pour vous : le plus bas de la période récente.',
    en: 'Scan or tap what comes back. The price is set for you: the lowest recent one.'
  },
  noReturnLeft: { fr: 'Déjà tout retourné', en: 'All returned already' },
  noSale: { fr: 'Ouvrir le tiroir', en: 'Open the drawer' },
  none: { fr: 'Aucun', en: 'None' },
  notANumber: {
    fr: "Ce n'est pas un nombre valide ici. Rien n'a changé.",
    en: 'Not a valid number here. Nothing changed.'
  },
  notCounted: { fr: 'Non compté', en: 'Not counted' },
  notOnReceipt: { fr: 'Pas sur ce reçu : {code}', en: 'Not on this receipt: {code}' },
  nothingMatches: { fr: 'Aucun résultat.', en: 'Nothing matches.' },
  note: { fr: 'Note', en: 'Note' },
  noteHint: {
    fr: 'Tapez la note dans la barre du haut.',
    en: 'Type the note in the bar at the top.'
  },
  opened: { fr: 'Ouverte', en: 'Opened' },
  openTill: { fr: 'Ouvrir la caisse', en: 'Open the till' },
  openTillFirst: { fr: "Ouvrez d'abord la caisse.", en: 'Open the till first.' },
  openTillHint: {
    fr: "Comptez l'argent du tiroir pour l'ouvrir.",
    en: 'Count the cash in the drawer to open it.'
  },
  openTillNoDrawer: {
    fr: "Cette caisse n'a pas de tiroir : rien à compter.",
    en: 'This till has no cash drawer: nothing to count.'
  },
  openTillNotYou: {
    fr: "Votre rôle n'ouvre pas la caisse. Quelqu'un qui le peut doit se connecter.",
    en: 'Your role does not open the till. Someone who may has to sign in.'
  },
  openingFloat: { fr: "Fonds d'ouverture", en: 'Opening float' },
  onAccount: { fr: 'Porté au compte', en: 'Charged to accounts' },
  onTerminal: { fr: 'Sur le terminal', en: 'On the terminal' },
  otherTender: { fr: 'Autre mode', en: 'Other method' },
  overShort: { fr: 'Écart', en: 'Over / short' },
  paid: { fr: 'Payé', en: 'Paid' },
  paidEnter: { fr: 'Payé : Entrée pour terminer', en: 'Paid: Enter to complete' },
  paidIn: { fr: "Entrée d'argent", en: 'Paid in' },
  paidOut: { fr: "Sortie d'argent", en: 'Paid out' },
  pay: { fr: 'Payer', en: 'Pay' },
  payment: { fr: 'Paiement', en: 'Payment' },
  paymentComplete: { fr: 'Paiement terminé', en: 'Payment complete' },
  pastPrice: { fr: "Prix d'une autre date", en: 'Past price' },
  pastPriceDate: { fr: 'Date du prix', en: 'Date of the price' },
  pastPriceHint: {
    fr: 'Tapez la date, choisissez-la au calendrier, ou utilisez les flèches.',
    en: 'Type the date, pick it in the calendar, or use the arrows.'
  },
  payments: { fr: 'Paiements', en: 'Payments' },
  percent: { fr: 'Pourcentage', en: 'Percent' },
  phone: { fr: 'Téléphone', en: 'Phone' },
  pin: { fr: 'NIP', en: 'PIN' },
  pos: { fr: 'Point de vente', en: 'Point of sale' },
  poNumber: { fr: 'Bon de commande du client', en: "Customer's purchase order" },
  postVoid: { fr: 'Annuler la vente', en: 'Void the sale' },
  postVoidHint: {
    fr: 'Une vente faite par erreur, à cette caisse, avant sa fermeture : tout revient et se rembourse. Sinon, faites un retour.',
    en: 'For a sale made by mistake at this till, before it closes: all of it comes back and is refunded. Otherwise, do a return.'
  },
  postVoidLocked: {
    fr: "Annulation d'une vente : remboursez-la, ou annulez le panier. Rien d'autre ne change.",
    en: 'Voiding a sale: refund it, or void the cart. Nothing else changes.'
  },
  postVoidRefund: {
    fr: 'Remboursez comme la vente a été payée.',
    en: 'Refund it the way the sale was paid.'
  },
  priceAdjustment: { fr: 'Ajustement de prix', en: 'Price adjustment' },
  priceAdjustments: { fr: 'Ajustements de prix', en: 'Price adjustments' },
  priceOf: { fr: 'Prix du {date}', en: 'Price of {date}' },
  priceToday: { fr: "Prix d'aujourd'hui", en: "Today's price" },
  price: { fr: 'Prix', en: 'Price' },
  print: { fr: 'Imprimer', en: 'Print' },
  printAgain: { fr: 'Imprimer une copie', en: 'Print a copy' },
  printFailed: { fr: "L'impression a échoué : {error}", en: 'Printing failed: {error}' },
  printNone: {
    fr: "Ce poste n'a pas d'imprimante. Voici le texte.",
    en: 'This workstation has no printer. Here is the text.'
  },
  printRetry: { fr: 'Réessayer', en: 'Try again' },
  printSent: { fr: 'Envoyé à {printer}.', en: 'Sent to {printer}.' },
  printing: { fr: 'Impression...', en: 'Printing...' },
  products: { fr: 'Produits', en: 'Products' },
  productSearch: { fr: 'Chercher un produit', en: 'Search products' },
  productsShown: {
    fr: '{shown} sur {total} : précisez la recherche.',
    en: '{shown} of {total}: search for more.'
  },
  productsHint: {
    fr: 'Touchez un produit pour le choisir, de nouveau pour le retirer (Maj+Entrée au clavier).',
    en: 'Tap a product to select it, again to deselect it (Shift+Enter on the keyboard).'
  },
  quantity: { fr: 'Quantité', en: 'Quantity' },
  quantityFixed: {
    fr: "La quantité d'une commande existante ne change pas : retirez la ligne et ajoutez-en une autre.",
    en: 'The quantity on an existing order does not change: remove the line and add another.'
  },
  reasonThenVoid: { fr: 'Choisissez le motif, puis F9.', en: 'Choose the reason, then F9.' },
  reason: { fr: 'Motif', en: 'Reason' },
  reasonNone: { fr: 'Aucun motif actif de ce type.', en: 'No enabled reason of this kind.' },
  receipt: { fr: 'Reçu', en: 'Receipt' },
  receipts: { fr: 'Reçus', en: 'Receipts' },
  recorded: { fr: 'Enregistré.', en: 'Recorded.' },
  refund: { fr: 'Rembourser', en: 'Refund' },
  refundComplete: { fr: 'Remboursement terminé', en: 'Refund complete' },
  refundable: { fr: 'À rendre', en: 'Gives back' },
  remaining: { fr: 'Reste', en: 'Left' },
  remove: { fr: 'Retirer', en: 'Remove' },
  resume: { fr: 'Reprendre ce panier', en: 'Resume this cart' },
  retakeOnAccount: {
    fr: "Annulez le paiement au compte, puis reprenez-le avec l'approbation d'un superviseur.",
    en: "Void the payment on account, then take it again with a supervisor's approval."
  },
  returnItems: { fr: 'Retourner des articles', en: 'Return items' },
  returnLines: { fr: 'Retourner {count} ligne(s)', en: 'Return {count} line(s)' },
  returnTooMany: {
    fr: '{name} : il en reste {left} à retourner.',
    en: '{name}: {left} left to return.'
  },
  returnTile: { fr: 'Retour', en: 'Return' },
  returnsTotal: { fr: 'Retours', en: 'Returns' },
  saleComplete: { fr: 'Vente terminée', en: 'Sale complete' },
  sales: { fr: 'Ventes', en: 'Sales' },
  salesperson: { fr: 'Vendeur', en: 'Salesperson' },
  salespersonChoose: { fr: 'Choisir ce vendeur', en: 'Choose this salesperson' },
  salespersonHint: {
    fr: 'La vente compte pour cette personne. Le caissier ne change pas.',
    en: 'The sale counts for this person. The cashier does not change.'
  },
  salespersonSearch: { fr: "Nom ou numéro d'employé, ou badge", en: 'Name, staff ID or badge' },
  scan: { fr: 'Balayer ou chercher', en: 'Scan or search' },
  scanAgain: {
    fr: 'Le reçu arrivait encore : balayez {code} de nouveau.',
    en: 'The receipt was still loading: scan {code} again.'
  },
  scanHint: {
    fr: 'Balayer ou chercher un produit, un reçu (3* pour trois)',
    en: 'Scan or search: product, receipt (3* for three)'
  },
  scanAdjust: { fr: 'Balayer ou chercher sur le reçu', en: 'Scan or search the receipt' },
  scanReturn: {
    fr: 'Balayer ce qui revient (2* pour deux)',
    en: 'Scan what comes back (2* for two)'
  },
  searchCarts: { fr: 'Client ou note', en: 'Customer or note' },
  searchDrawer: { fr: 'Chercher au tiroir', en: 'Search the drawer' },
  searchReceipts: { fr: 'Numéro du reçu ou client', en: 'Receipt number or customer' },
  session: { fr: 'Session', en: 'Session' },
  sessionEnded: {
    fr: "La session du point de vente a pris fin. Entrez de nouveau votre numéro d'employé et votre NIP.",
    en: 'The POS session has ended. Enter your staff ID and PIN again.'
  },
  signIn: { fr: 'Ouvrir une session', en: 'Sign in' },
  soFar: { fr: "Jusqu'ici aujourd'hui", en: 'So far today' },
  staffId: { fr: "Numéro d'employé", en: 'Staff ID' },
  staffIdHint: { fr: 'À taper, ou badge', en: 'Type it or scan a badge' },
  stillToCount: {
    fr: "Reste à compter : {name}. Tapez 0 s'il n'y en a pas.",
    en: 'Still to count: {name}. Type 0 when there is none.'
  },
  subtotal: { fr: 'Sous-total', en: 'Subtotal' },
  switchCashier: { fr: 'Changer de caissier', en: 'Switch cashier' },
  taxCharged: { fr: 'Taxes normales', en: 'Charge the taxes' },
  taxExempt: { fr: 'Exempté de taxes', en: 'Tax exempt' },
  taxExemptHint: {
    fr: "Le nom est requis pour un client de passage, ou si la carte n'est pas celle du client.",
    en: "The name is needed for a walk-in, or when the card is not the customer's own."
  },
  taxExemptSales: { fr: 'Exemptées de taxes, avant taxes', en: 'Tax exempt, before tax' },
  taxHolder: { fr: 'Nom sur la carte', en: 'Name on the card' },
  taxNumber: { fr: 'Numéro de la carte', en: 'Card number' },
  taxGst: { fr: 'TPS', en: 'GST' },
  taxHst: { fr: 'TVH', en: 'HST' },
  taxPst: { fr: 'TVP', en: 'PST' },
  taxQst: { fr: 'TVQ', en: 'QST' },
  testPrinter: { fr: "Tester l'imprimante", en: 'Test printer' },
  till: { fr: 'Caisse', en: 'Till' },
  tillClosed: { fr: 'La caisse est fermée', en: 'The till is closed' },
  tillIsClosed: { fr: 'La caisse est fermée.', en: 'The till is closed.' },
  tillIsOpen: { fr: 'La caisse est ouverte.', en: 'The till is open.' },
  toGiveBack: { fr: 'À rembourser', en: 'To give back' },
  toSafe: { fr: 'Au coffre', en: 'To the safe' },
  total: { fr: 'Total', en: 'Total' },
  transactions: { fr: 'Transactions', en: 'Transactions' },
  tryAgain: { fr: 'Réessayer', en: 'Try again' },
  unit: { fr: 'Unité', en: 'Unit' },
  unitPrice: { fr: 'Prix unitaire', en: 'Unit price' },
  void: { fr: 'Annuler', en: 'Void' },
  voidCart: { fr: 'Annuler le panier', en: 'Void the cart' },
  voidHint: {
    fr: "Pour servir quelqu'un d'autre d'abord, utilisez En attente : le panier reste tel quel.",
    en: 'To serve someone else first, use Hold: the cart is kept as it is.'
  },
  tenderFirst: {
    fr: "Choisissez d'abord le mode : le montant est demandé ensuite.",
    en: 'Choose how it is paid first: the amount is asked next.'
  },
  voidPaymentsFirst: { fr: "Annulez d'abord les paiements.", en: 'Void the payments first.' },
  waitForTerminal: {
    fr: 'Un paiement est sur le terminal : attendez-le ou annulez-le.',
    en: 'A payment is on the terminal: wait for it, or cancel it.'
  },
  waitingForTerminal: { fr: 'En attente du terminal...', en: 'Waiting for the terminal...' },
  walkIn: { fr: 'Client de passage', en: 'Walk-in customer' },
  whole: { fr: 'En tout, fonds compris', en: 'All of it, float included' },
  xReport: { fr: 'Rapport X', en: 'X report' },
  zReport: { fr: 'Rapport de fermeture (Z)', en: 'Closing report (Z)' }
} as const satisfies Record<string, Record<Language, string>>

export type PosText = keyof typeof TEXTS
export type PosTranslate = (key: PosText, params?: Record<string, string | number>) => string

export function usePosText(): PosTranslate {
  const language = useLanguage()
  return useCallback(
    (key, params) =>
      Object.entries(params ?? {}).reduce<string>(
        (s, [name, value]) => s.replaceAll(`{${name}}`, String(value)),
        TEXTS[key][language]
      ),
    [language]
  )
}
