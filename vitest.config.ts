import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Nest loads reflect-metadata at runtime; tests that import decorated
    // classes without Nest need it too.
    setupFiles: ['reflect-metadata'],
    include: ['**/*.spec.ts'],
  },
});
