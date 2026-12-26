import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // Node's native test runner owns the shared handoff suite (run via npm test).
    exclude: [...configDefaults.exclude, 'scripts/agent-handoff-gate.test.mjs'],
  },
});
