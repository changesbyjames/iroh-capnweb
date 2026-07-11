import { defineConfig } from "vite-plus/test/config";
import { playwright } from "vite-plus/test/browser-playwright";
import { startNodePeer, stopNodePeer } from "./browser-commands.ts";

export default defineConfig({
  test: {
    include: ["tests/browser.test.ts"],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      instances: [{ browser: "chromium" }],
      commands: {
        startNodePeer,
        stopNodePeer,
      },
    },
  },
});
