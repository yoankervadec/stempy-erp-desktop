import { defineConfig } from 'vitest/config'

/**
 * Unit tests: the client's own logic (formats, paste, save bodies, links,
 * autosave timing), next to the code as *.test.ts. jsdom gives them a window
 * (navigator.language, location). The app itself is tested by e2e/ (Playwright).
 */
export default defineConfig({
  test: {
    include: ['client/src/**/*.test.ts', 'src/**/*.test.ts'],
    environment: 'jsdom',
    restoreMocks: true
  }
})
