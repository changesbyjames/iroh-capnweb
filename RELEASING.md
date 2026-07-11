# Releasing to JSR

The repository publishes three JSR packages at one version:

- `@cbj/iroh-capnweb-js-core`
- `@cbj/iroh-capnweb-js-node`
- `@cbj/iroh-capnweb-js-browser`

The Node and browser packages depend on core and re-export its complete public API with `export *`.

JSR publishes the TypeScript entrypoints directly and generates documentation and npm-compatible packages from them. The Vite+ build remains part of the release gate because it validates the Node bundle and creates the browser's JavaScript/WASM glue.

## One-time setup

1. Create or confirm ownership of the `@cbj` scope on JSR.
2. Create all three packages on JSR.
3. In each package's JSR settings, link the permanent GitHub repository.
4. Set runtime compatibility in JSR:
   - `core`: Node.js and browsers supported.
   - `node`: Node.js supported; browsers and Deno unsupported.
   - `browser`: browsers supported; Node.js unsupported.

The linked repository authorizes secretless GitHub Actions publishing through OIDC. No registry token or GitHub secret is needed.

## Prepare a release

1. Choose one version and update it in the root, all three `package.json` and `deno.json` files, `e2e/package.json`, and `packages/browser/wasm/Cargo.toml`.
2. Update the core dependency version in the Node and browser manifests and import maps.
3. Run `vp install` to update `package-lock.json`, then build once to update the Rust lockfile if necessary.
4. Describe user-visible changes in the GitHub release notes.
5. Run the full release gate:

   ```sh
   vp run ready
   ```

`vp run jsr:check` runs JSR's own `publish --dry-run` verification for all three packages and verifies that both transports re-export every core API.

## Publish

Commit the version changes and create a GitHub release tagged `v<version>`, for example `v0.1.0`. Publishing the release starts `.github/workflows/release.yml`.

The workflow repeats all checks, confirms that the GitHub tag matches the package version, and publishes core before the two transports. JSR attaches provenance automatically to packages published through GitHub OIDC. Prerelease GitHub releases are intentionally not published.

After the workflow succeeds, verify all three JSR package pages, generated API documentation, README rendering, runtime compatibility, license, and provenance.
