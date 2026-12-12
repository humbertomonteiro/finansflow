import { defineConfig } from "vitest/config";

/**
 * Config separada dos testes de regras do Firestore: eles exigem o
 * emulador e rodam via `npm run test:rules`, fora do `npm test`.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
