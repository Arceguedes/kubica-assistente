import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Os arquivos usam o mesmo Postgres e aplicam as migrações: um por vez.
    fileParallelism: false,
  },
});
