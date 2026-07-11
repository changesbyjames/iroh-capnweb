import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rootPackage = readJson("package.json");
const coreName = "@cbj/iroh-capnweb-js-core";
const packages = [
  {
    directory: "packages/shared",
    name: coreName,
    required: ["src/index.ts"],
  },
  {
    directory: "packages/node",
    name: "@cbj/iroh-capnweb-js-node",
    required: ["src/index.ts"],
  },
  {
    directory: "packages/browser",
    name: "@cbj/iroh-capnweb-js-browser",
    required: [
      "src/index.ts",
      "src/wasm/capnweb_iroh_browser.js",
      "src/wasm/capnweb_iroh_browser_bg.wasm",
    ],
  },
];

for (const candidate of packages) {
  const manifest = readJson(`${candidate.directory}/package.json`);
  const jsr = readJson(`${candidate.directory}/deno.json`);

  assert(manifest.private === true, `${candidate.name} must be protected from npm publishing`);
  assert(manifest.name === candidate.name, `${candidate.directory} has an unexpected package name`);
  assert(jsr.name === candidate.name, `${candidate.directory}/deno.json has an unexpected name`);
  assert(jsr.version === rootPackage.version, `${candidate.name} has a mismatched JSR version`);
  assert(manifest.version === jsr.version, `${candidate.name} has mismatched manifest versions`);
  assert(jsr.exports === "./src/index.ts", `${candidate.name} must publish its TypeScript source`);

  if (candidate.name !== coreName) {
    assert(
      manifest.dependencies?.[coreName] === jsr.version,
      `${candidate.name} has a mismatched workspace core dependency`,
    );
    assert(
      jsr.imports?.[coreName] === `jsr:${coreName}@^${jsr.version}`,
      `${candidate.name} has a mismatched JSR core dependency`,
    );
    assert(
      readFileSync(resolve(root, candidate.directory, "src/index.ts"), "utf8").includes(
        `export * from "${coreName}";`,
      ),
      `${candidate.name} must re-export every core API`,
    );
  }

  for (const path of [
    "README.md",
    "LICENSE",
    "LICENSE-APACHE",
    "LICENSE-MIT",
    ...candidate.required,
  ]) {
    assert(
      existsSync(resolve(root, candidate.directory, path)),
      `${candidate.name} is missing ${path}`,
    );
  }

  execFileSync("vp", ["exec", "jsr", "publish", "--dry-run"], {
    cwd: resolve(root, candidate.directory),
    stdio: "inherit",
  });
  console.log(`✓ ${candidate.name}@${jsr.version} passes JSR publish verification`);
}

const releaseTag = process.argv[2] ?? process.env.RELEASE_TAG;
if (releaseTag) {
  assert(
    releaseTag === `v${rootPackage.version}`,
    `release tag ${releaseTag} does not match v${rootPackage.version}`,
  );
}

function readJson(path) {
  return JSON.parse(readFileSync(resolve(root, path), "utf8"));
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
