import { defineConfig } from 'vitest/config'

// Pure-logic unit tests only — no Electron, no DOM. The modules under test
// must stay importable in plain Node (see HARDENING_PLAN.md, Task 3).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node'
  }
})
