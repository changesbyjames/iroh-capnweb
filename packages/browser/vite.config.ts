import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { defineConfig } from "vite-plus";

const clang =
  process.env.CC_wasm32_unknown_unknown ??
  ["/opt/homebrew/opt/llvm/bin/clang", "/usr/local/opt/llvm/bin/clang"].find(existsSync);

function buildWasm(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(
      "wasm-pack",
      [
        "build",
        "wasm",
        "--target",
        "web",
        "--out-dir",
        "../src/wasm",
        "--out-name",
        "capnweb_iroh_browser",
        "--release",
        "--no-pack",
      ],
      {
        cwd: import.meta.dirname,
        env: {
          ...process.env,
          CARGO_TARGET_DIR: "../../target",
          ...(clang ? { CC_wasm32_unknown_unknown: clang } : {}),
        },
        stdio: "inherit",
      },
    );

    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`wasm-pack exited with code ${code ?? "unknown"}`));
    });
  });
}

export default defineConfig({
  pack: {
    hooks: {
      "build:prepare": buildWasm,
    },
    copy: ["src/wasm/capnweb_iroh_browser_bg.wasm"],
    dts: {
      tsgo: true,
    },
    exports: false,
  },
  lint: {
    options: {
      typeAware: true,
      typeCheck: true,
    },
  },
  fmt: {},
});
