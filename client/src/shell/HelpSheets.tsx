import { Code, Group, Kbd, Modal, ScrollArea, Stack, Table, Text } from '@mantine/core'
import { useHotkeys } from '@mantine/hooks'
import { useContext, useEffect, useState } from 'react'
import type { Language } from '../api/types'
import { CommandContext, type Command } from '../platform/commands'
import {
  BACK_HOTKEY,
  DELETE_HOTKEY,
  FORWARD_HOTKEY,
  formatHotkey,
  isMac,
  LINE_DELETE_HOTKEY,
  LINE_INSERT_HOTKEY
} from '../platform/hotkeys'
import { HELP_EVENT, openHelp, type HelpSheet } from '../platform/help'
import { useLanguage } from '../platform/meta'
import { useText } from '../platform/useText'
import classes from './HelpSheets.module.css'
import { useIsTopModal } from '../platform/modalStack'

/**
 * The two cheatsheets: keyboard shortcuts, and the syntax of typed filters. Opened
 * from the Help menu, the command bar, Cmd/Ctrl+/ (shortcuts) and the filter
 * pane's "?" (filters). Client chrome only, so its texts live here in both
 * languages.
 */

type Texts = Record<Language, string>
const T = (fr: string, en: string): Texts => ({ fr, en })

/** A row: the keys (hotkeys in Mantine's notation, or words), and what they do. */
interface KeyRow {
  keys: string[]
  /** Keys are words to show as they are ("Shift+Click"), not hotkeys to format. */
  literal?: boolean
  label: Texts
}

interface Section<R> {
  title: Texts
  rows: R[]
}

const MOD_CLICK = `${isMac ? 'Cmd' : 'Ctrl'}+Click`

const SHORTCUTS: Section<KeyRow>[] = [
  {
    title: T('Partout', 'Everywhere'),
    rows: [
      {
        keys: ['alt+q', 'mod+k'],
        label: T('Rechercher des pages et des commandes', 'Search pages and commands')
      },
      {
        keys: ['mod+/'],
        label: T('Raccourcis clavier (cette fiche)', 'Keyboard shortcuts (this sheet)')
      },
      {
        keys: [BACK_HOTKEY, FORWARD_HOTKEY],
        label: T('Page précédente, page suivante', 'Back, forward')
      },
      { keys: ['mod+shift+h'], label: T('Accueil', 'Home') },
      { keys: ['mod+shift+n'], label: T('Nouvelle fenêtre', 'New window') },
      {
        keys: [MOD_CLICK],
        literal: true,
        label: T(
          'Sur un lien, une page du menu : dans une nouvelle fenêtre',
          'On a link or a menu page: in a new window'
        )
      },
      {
        keys: ['mod+=', 'mod+-', 'mod+0'],
        label: T('Zoom avant, arrière, taille réelle', 'Zoom in, out, actual size')
      },
      {
        keys: ['mod+v'],
        label: T(
          "Coller un lien Stempy (hors d'un champ) : l'ouvre",
          'Paste a Stempy link (outside a field): opens it'
        )
      },
      {
        keys: ['escape'],
        label: T('Fermer la fiche au premier plan', 'Close the record in front')
      },
      {
        keys: ['mod+w'],
        label: T(
          'Fermer la fiche au premier plan, sinon la fenêtre',
          'Close the record in front, else the window'
        )
      }
    ]
  },
  {
    title: T('Listes', 'Lists'),
    rows: [
      {
        keys: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'],
        label: T('Se déplacer de cellule en cellule', 'Move from cell to cell')
      },
      { keys: ['pageup', 'pagedown'], label: T('Une page plus haut, plus bas', 'A page up, down') },
      { keys: ['home', 'end'], label: T('Première, dernière colonne', 'First, last column') },
      { keys: ['ctrl+home', 'ctrl+end'], label: T('Première, dernière ligne', 'First, last row') },
      {
        keys: ['enter'],
        label: T(
          'Ouvrir la ligne (en modification : ligne suivante)',
          'Open the row (when editing: next row)'
        )
      },
      {
        keys: ['shift+arrowup', 'shift+arrowdown'],
        label: T('Sélectionner des lignes', 'Select rows')
      },
      {
        keys: ['Shift+Click', MOD_CLICK],
        literal: true,
        label: T(
          "Sélectionner jusqu'ici, ajouter ou retirer une ligne",
          'Select up to here, add or remove a row'
        )
      },
      { keys: ['mod+a'], label: T('Tout sélectionner', 'Select all') },
      {
        keys: ['mod+c'],
        label: T(
          'Copier les lignes sélectionnées (tableau) ou la cellule',
          'Copy the selected rows (as a table) or the cell'
        )
      },
      { keys: ['escape'], label: T('Annuler la sélection', 'Clear the selection') },
      {
        keys: ['shift+f3'],
        label: T('Afficher ou masquer les filtres', 'Show or hide the filters')
      },
      {
        keys: ['alt+f3'],
        label: T('Filtrer sur la valeur de la cellule', "Filter on the cell's value")
      },
      { keys: ['f5'], label: T('Actualiser', 'Refresh') },
      { keys: ['mod+n'], label: T('Nouveau', 'New') },
      {
        keys: ['mod+e'],
        label: T('Modifier la liste, revenir à la consultation', 'Edit the list, back to viewing')
      }
    ]
  },
  {
    title: T('Fiches', 'Records'),
    rows: [
      {
        keys: ['enter', 'shift+enter'],
        label: T(
          'Champ suivant, précédent (enregistre en sortant)',
          'Next, previous field (saves as you leave it)'
        )
      },
      {
        keys: ['escape'],
        label: T(
          "Dans un champ modifié : remettre la valeur qu'il avait en y entrant",
          'In a changed field: put back the value it had when you entered it'
        )
      },
      {
        keys: ['escape'],
        label: T('Fermer (enregistre ce qui reste)', 'Close (saves what is left)')
      },
      { keys: [DELETE_HOTKEY], label: T('Supprimer la fiche', 'Delete the record') }
    ]
  },
  {
    title: T('Lignes de document', 'Document lines'),
    rows: [
      {
        keys: ['arrowup', 'arrowdown'],
        label: T('Ligne précédente, suivante', 'Previous, next line')
      },
      {
        keys: ['enter', 'shift+enter'],
        label: T(
          "Cellule suivante, précédente (une ligne s'ajoute à la fin)",
          'Next, previous cell (a line is added at the end)'
        )
      },
      {
        keys: [LINE_INSERT_HOTKEY],
        label: T('Insérer une ligne sous celle-ci', 'Insert a line below this one')
      },
      { keys: [LINE_DELETE_HOTKEY], label: T('Retirer la ligne', 'Remove the line') },
      {
        keys: ['mod+v'],
        label: T("Coller des cellules d'un tableur", 'Paste cells from a spreadsheet')
      }
    ]
  },
  {
    title: T('Rapports', 'Reports'),
    rows: [{ keys: ['mod+enter'], label: T('Exécuter le rapport', 'Run the report') }]
  }
]

/** A row of the filter sheet: what to type, what it means, an example. */
interface SyntaxRow {
  /** What to type: the same in both languages, or each language's own words. */
  syntax: string | Texts
  label: Texts
  example?: Texts
}

const FILTERS: Section<SyntaxRow>[] = [
  {
    title: T('Combiner', 'Combining'),
    rows: [
      {
        syntax: 'A|B|C',
        label: T("l'un ou l'autre", 'any of these'),
        example: T('Ville : Québec|Montréal', 'City: Québec|Montréal')
      },
      {
        syntax: 'A&B',
        label: T('les deux à la fois', 'both at once'),
        example: T('Montant : >100&<500', 'Amount: >100&<500')
      },
      {
        syntax: '<>A',
        label: T('tout sauf', 'anything but'),
        example: T('Statut : <>Annulée', 'Status: <>Void')
      },
      {
        syntax: '(A|B)&C',
        label: T('regrouper', 'grouping'),
        example: T('Code : (A*|B*)&<>BOLT', 'Code: (A*|B*)&<>BOLT')
      }
    ]
  },
  {
    title: T('Comparer', 'Comparing'),
    rows: [
      { syntax: '10..20', label: T('de... à, bornes incluses', 'from... to, both included') },
      { syntax: '..20', label: T("jusqu'à", 'up to') },
      { syntax: '10..', label: T('à partir de', 'from') },
      {
        syntax: '>10  >=10',
        label: T('plus grand, plus grand ou égal', 'greater, greater or equal')
      },
      { syntax: '<10  <=10', label: T('plus petit, plus petit ou égal', 'less, less or equal') }
    ]
  },
  {
    title: T('Texte', 'Text'),
    rows: [
      { syntax: '*bolt*', label: T('contient', 'contains') },
      { syntax: 'bolt*', label: T('commence par', 'starts with') },
      {
        syntax: '*ood  w*od  wo?d',
        label: T(
          "n'importe où (* plusieurs caractères, ? un seul)",
          'anywhere (* any characters, ? exactly one)'
        )
      },
      { syntax: "''", label: T('vide', 'empty') },
      { syntax: "<>''", label: T('non vide', 'not empty') },
      {
        syntax: "'A|B'",
        label: T(
          'tel quel : | & * ( ) .. perdent leur sens',
          'as typed: | & * ( ) .. lose their meaning'
        ),
        example: T("'O''Brien' pour une apostrophe", "'O''Brien' for an apostrophe")
      }
    ]
  },
  {
    title: T('Dates', 'Dates'),
    rows: [
      { syntax: 't', label: T("aujourd'hui", 'today') },
      {
        syntax: T('t-7  t+2s  t-1m  t+1a', 't-7  t+2w  t-1m  t+1y'),
        label: T(
          "jours, semaines, mois, années depuis aujourd'hui",
          'days, weeks, months, years from today'
        ),
        example: T('aussi en anglais : t+2w, t+1y', 'also in French: t+2s, t+1a')
      },
      {
        syntax: T('sc  mc  ac', 'cw  cm  cy'),
        label: T(
          'cette semaine (dim. à sam.), ce mois, cette année (aussi cw, cm, cy en anglais)',
          'this week (Sun to Sat), month, year (also sc, mc, ac in French)'
        )
      },
      {
        syntax: '2026-12-24',
        label: T('une date', 'a date'),
        example: T(
          'ou dans votre format de date (Affichage) : 24/12/2026',
          'or in your date format (Display): 12/24/2026'
        )
      },
      {
        syntax: '2026-12  2026',
        label: T('un mois, une année entière', 'a whole month, a whole year')
      },
      {
        syntax: '12-24  15',
        label: T('un jour de cette année, de ce mois', 'a day this year, this month'),
        example: T(
          'le jour et le mois dans l’ordre de votre format de date',
          'the day and month in the order of your date format'
        )
      },
      { syntax: 't-30..t', label: T('les 30 derniers jours', 'the last 30 days') },
      { syntax: '..t-1', label: T("avant aujourd'hui", 'before today') },
      {
        syntax: '2026-12-01 14:30',
        label: T('une minute précise (date et heure)', 'an exact minute (date and time)'),
        example: T('une date seule couvre toute la journée', 'a date alone covers the whole day')
      }
    ]
  },
  {
    title: T('Valeurs', 'Values'),
    rows: [
      {
        syntax: '1,5  1.5',
        label: T('nombres, avec virgule ou point', 'numbers, with a comma or a point')
      },
      {
        syntax: T('oui  non', 'yes  no'),
        label: T('cases à cocher (aussi yes, no, 1, 0)', 'check boxes (also oui, non, 1, 0)')
      },
      {
        syntax: T('Payée', 'Paid'),
        label: T('une liste de choix : son libellé ou son code', 'a choice: its label or its code')
      },
      {
        syntax: 'CA000001',
        label: T(
          'une référence (client, catégorie) : son numéro ou son code',
          'a reference (customer, category): its number or code'
        ),
        example: T('au plus 100 fiches trouvées', 'at most 100 records found')
      }
    ]
  }
]

function Keys({ keys, literal }: { keys: string[]; literal?: boolean }): React.JSX.Element {
  return (
    <Group gap={4} wrap="nowrap">
      {keys.map((k, i) => (
        <Kbd key={i} size="xs">
          {literal ? k : formatHotkey(k)}
        </Kbd>
      ))}
    </Group>
  )
}

function ShortcutsSheet({ page }: { page: Command[] }): React.JSX.Element {
  const language = useLanguage()
  const sections: Section<KeyRow>[] = [
    ...(page.length > 0
      ? [
          {
            title: T('Sur cette page', 'On this page'),
            rows: page.map((c) => ({ keys: [c.hotkey!], label: T(c.label, c.label) }))
          }
        ]
      : []),
    ...SHORTCUTS
  ]
  return (
    <div className={classes.columns}>
      {sections.map((s) => (
        <div key={s.title.en} className={classes.section}>
          <Text className={classes.sectionTitle}>{s.title[language]}</Text>
          <Table withRowBorders={false} verticalSpacing={2} horizontalSpacing={6} fz="sm">
            <Table.Tbody>
              {s.rows.map((r, i) => (
                <Table.Tr key={i}>
                  <Table.Td className={classes.keys}>
                    <Keys keys={r.keys} literal={r.literal} />
                  </Table.Td>
                  <Table.Td>{r.label[language]}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </div>
      ))}
    </div>
  )
}

function FiltersSheet(): React.JSX.Element {
  const language = useLanguage()
  return (
    <Stack gap="sm">
      <Text size="sm">
        {
          T(
            'Dans le volet Filtres, mode Avancé : chaque filtre se tape comme du texte, comme dans NAV. Entrée applique, un filtre vide se retire.',
            'In the Filters pane, Advanced mode: each filter is typed as text, as in NAV. Enter applies it; an empty filter goes away.'
          )[language]
        }
      </Text>
      <div className={classes.columns}>
        {FILTERS.map((s) => (
          <div key={s.title.en} className={classes.section}>
            <Text className={classes.sectionTitle}>{s.title[language]}</Text>
            <Table withRowBorders={false} verticalSpacing={2} horizontalSpacing={6} fz="sm">
              <Table.Tbody>
                {s.rows.map((r) => (
                  <Table.Tr key={typeof r.syntax === 'string' ? r.syntax : r.syntax.en}>
                    <Table.Td className={classes.keys}>
                      <Code>{typeof r.syntax === 'string' ? r.syntax : r.syntax[language]}</Code>
                    </Table.Td>
                    <Table.Td>
                      {r.label[language]}
                      {r.example && (
                        <Text size="xs" c="dimmed">
                          {r.example[language]}
                        </Text>
                      )}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </div>
        ))}
      </div>
    </Stack>
  )
}

/**
 * The cheatsheets of this window, opened by openHelp(). The shortcuts sheet also
 * lists the front-most screen's own (a record's over its list's).
 */
export function HelpSheets(): React.JSX.Element {
  const t = useText()
  const commands = useContext(CommandContext)
  const [sheet, setSheet] = useState<HelpSheet | null>(null)
  const [page, setPage] = useState<Command[]>([])
  // One of the modals: Escape and File > Close (Cmd+W) close it alone, not a record under it.
  const top = useIsTopModal(sheet !== null)
  // Inside fields too; the physical key, wherever a layout puts "/". The page
  // handling it keeps the menu's accelerator from running it a second time.
  useHotkeys([['mod+/', () => openHelp('shortcuts'), { usePhysicalKeys: true }]], [])
  useEffect(() => {
    const onOpen = (e: Event): void => {
      const which = (e as CustomEvent<HelpSheet>).detail
      // Read as it opens: the commands of what is on screen now.
      setPage((commands?.current() ?? []).filter((c) => c.hotkey && !c.disabled))
      setSheet(which)
    }
    window.addEventListener(HELP_EVENT, onOpen)
    return () => window.removeEventListener(HELP_EVENT, onOpen)
  }, [commands])
  return (
    <Modal
      opened={sheet !== null}
      onClose={() => setSheet(null)}
      closeOnEscape={top}
      title={
        <Text fw={600} size="lg">
          {sheet === 'filters' ? t('filterHelp') : t('keyboardShortcuts')}
        </Text>
      }
      size="80rem"
      scrollAreaComponent={ScrollArea.Autosize}
    >
      {sheet === 'filters' ? <FiltersSheet /> : <ShortcutsSheet page={page} />}
    </Modal>
  )
}
