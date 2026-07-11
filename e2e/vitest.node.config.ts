import { defineConfig } from "vite-plus/test/config";

export default defineConfig({
  test: {
    include: ["tests/node-node.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
