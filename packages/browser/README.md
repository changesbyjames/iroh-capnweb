# `@cbj/iroh-capnweb-js-browser`

Iroh 1.0 browser endpoint and Cap'n Web transport, backed by WebAssembly.

## Install

```sh
npx jsr add @cbj/iroh-capnweb-js-browser
```

With native JSR support, use `deno add jsr:@cbj/iroh-capnweb-js-browser` or the equivalent. This package is ESM-only and uses the npm package `capnweb` 0.10. The generated module loads its adjacent `.wasm` file through `import.meta.url`; modern bundlers should copy it as an asset automatically.

## Client

```ts
import {
  createCapnWebEndpoint,
  createIrohRpcSession,
  getAddressFromString,
  IrohTransport,
} from "@cbj/iroh-capnweb-js-browser";

const endpoint = await createCapnWebEndpoint();
const address = await getAddressFromString(ticket);
const connection = await endpoint.connect(address);

using remote = createIrohRpcSession<RemoteApi>(new IrohTransport(connection));
await remote.ping();

await endpoint.close();
```

WebAssembly initialization is lazy. Call `init()` when you want to preload it.

## Endpoint options

The default uses Iroh's production relay configuration. Staging, custom relays, and a stable 32-byte secret key are also supported:

```ts
await createCapnWebEndpoint({ relay: "staging" });
await createCapnWebEndpoint({ relay: { urls: ["https://relay.example.com"] } });
await createCapnWebEndpoint({ secretKey });
```

Use `endpoint.ticket()` to create a dialable endpoint ticket. A browser endpoint can accept connections directly with `endpoint.accept()`, or through an endpoint-owning server:

```ts
import { createIrohRpcSession, IrohTransport, listen } from "@cbj/iroh-capnweb-js-browser";

const endpoint = await createCapnWebEndpoint();
await using server = listen(endpoint);

server.addEventListener("connection", ({ connection }) => {
  createIrohRpcSession(new IrohTransport(connection), new Api());
});
```

## API

- `ALPN` is the byte array for `capnweb/iroh/1`.
- `init()` initializes the WebAssembly module once.
- `createCapnWebEndpoint(options?)` creates an Iroh endpoint.
- `getAddressFromString(ticket)` parses an Iroh endpoint ticket.
- `CapnWebEndpoint` exposes `connect`, `accept`, `ticket`, and `close`.
- `IrohTransport(connection)` implements Cap'n Web's `RpcTransport`.
- `createIrohRpcSession(transport, localMain?, options?)` returns the remote main stub.
- `listen(endpoint)` returns an async-disposable `IrohServer`.

Messages use UTF-8 JSON with a four-byte big-endian length prefix and a 32 MiB maximum.

## License

Licensed under Apache-2.0 or MIT, at your option.
