/**
 * Checks the e2e variables once, before any test. A test that needs the server
 * skips itself without credentials (so a machine without a server runs green),
 * which also hides a typo: `STEMPY_2E2_PASSWORD` would skip nearly everything
 * and still pass. So half a setup fails the run, as does a STEMPY_ variable the
 * tests do not read. See docs/TESTING.md.
 */
const KNOWN = ['STEMPY_E2E_USER', 'STEMPY_E2E_PASSWORD', 'STEMPY_E2E_WRITE']

export default function globalSetup(): void {
  const problems: string[] = []
  const unknown = Object.keys(process.env).filter(
    (name) => name.startsWith('STEMPY_') && !KNOWN.includes(name)
  )
  for (const name of unknown) {
    problems.push(`${name} is not a variable the tests read (they read ${KNOWN.join(', ')}).`)
  }
  const user = !!process.env.STEMPY_E2E_USER
  const password = !!process.env.STEMPY_E2E_PASSWORD
  if (user !== password) {
    problems.push(
      `${user ? 'STEMPY_E2E_PASSWORD' : 'STEMPY_E2E_USER'} is missing: set both, or neither to skip the tests that sign in.`
    )
  }
  const write = process.env.STEMPY_E2E_WRITE
  if (write !== undefined && write !== '1') {
    problems.push(`STEMPY_E2E_WRITE is "${write}": only 1 turns on the tests that write.`)
  }
  if (write === '1' && !user) {
    problems.push('STEMPY_E2E_WRITE=1 needs STEMPY_E2E_USER and STEMPY_E2E_PASSWORD.')
  }
  if (problems.length > 0) {
    throw new Error(`e2e setup:\n- ${problems.join('\n- ')}`)
  }
}
