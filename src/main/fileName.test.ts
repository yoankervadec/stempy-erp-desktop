import { describe, expect, it } from 'vitest'
import { fileNameFrom, openableName } from './fileName'

describe('fileNameFrom', () => {
  it('prefers filename* (UTF-8, accents) to filename', () => {
    expect(
      fileNameFrom(
        `attachment; filename="Produits 2026-12-03.xlsx"; filename*=UTF-8''Balance%20de%20v%C3%A9rification%202026-12-03.xlsx`
      )
    ).toBe('Balance de vérification 2026-12-03.xlsx')
  })
  it('falls back to filename, quoted or not', () => {
    expect(fileNameFrom('attachment; filename="Produits 2026-12-03.xlsx"')).toBe(
      'Produits 2026-12-03.xlsx'
    )
    expect(fileNameFrom('inline; filename=Facture.pdf')).toBe('Facture.pdf')
  })
  it('never names a folder or a character a file system refuses', () => {
    expect(fileNameFrom(`attachment; filename*=UTF-8''..%2F..%2Fetc%2Fpasswd`)).toBe('passwd')
    expect(fileNameFrom('attachment; filename="a:b*c?.csv"')).toBe('a_b_c_.csv')
    expect(fileNameFrom('attachment; filename=".."')).toBeUndefined()
  })
  it('gives nothing without a name', () => {
    expect(fileNameFrom(null)).toBeUndefined()
    expect(fileNameFrom('attachment')).toBeUndefined()
  })
})

describe('openableName', () => {
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  it('keeps a name whose extension matches its type', () => {
    expect(openableName('Produits 2026-12-03.xlsx', XLSX)).toBe('Produits 2026-12-03.xlsx')
    expect(openableName('Facture.PDF', 'application/pdf')).toBe('Facture.PDF')
    expect(openableName('Pieces.csv', 'text/csv')).toBe('Pieces.csv')
  })
  it('gives the extension of the type, whatever the name says', () => {
    expect(openableName('export', XLSX)).toBe('export.xlsx')
    expect(openableName('run.command', 'application/pdf')).toBe('run.command.pdf')
    expect(openableName('setup.exe', 'text/csv')).toBe('setup.exe.csv')
  })
  it('refuses any other type', () => {
    expect(openableName('run.command', 'application/octet-stream')).toBeNull()
    expect(openableName('page.html', 'text/html')).toBeNull()
    expect(openableName('export.xlsx', '')).toBeNull()
  })
})
