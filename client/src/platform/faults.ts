/**
 * Forced failures, for the e2e tests of the error boundaries (e2e/crash.spec.ts):
 * a test sets `window.stempyFaults = ['tab:company.logo']` and that boundary's
 * content throws when it next draws. Nothing sets it in the app; from the
 * renderer's devtools it can only break the renderer, which they can anyway.
 */
declare global {
  interface Window {
    stempyFaults?: string[]
  }
}

export class ForcedFault extends Error {
  constructor(scope: string) {
    super(`Forced failure in ${scope} (test)`)
    this.name = 'ForcedFault'
  }
}

/** Throws a ForcedFault when a test asked `scope` to fail. */
export function checkFault(scope: string): void {
  if (window.stempyFaults?.includes(scope)) throw new ForcedFault(scope)
}
