# `@cbj/iroh-capnweb-js-core`

Shared protocol constants and session setup for Cap'n Web over Iroh.

## Install

```sh
npx jsr add @cbj/iroh-capnweb-js-core
```

With native JSR support, use `deno add jsr:@cbj/iroh-capnweb-js-core` or the equivalent. This package is ESM-only and uses the npm package `capnweb` 0.10.

## Usage

Use `ALPN` when creating or connecting a native Iroh endpoint:

```ts
import { ALPN, createIrohRpcSession } from "@cbj/iroh-capnweb-js-core";
import { Endpoint } from "@number0/iroh";

const endpoint = await Endpoint.bind({ alpns: [ALPN] });
```

`createIrohRpcSession(transport, localMain?, options?)` creates a Cap'n Web `RpcSession` and returns its disposable remote-main `RpcStub` directly:

```ts
using remote = createIrohRpcSession<RemoteApi>(transport, localApi);
await remote.ping();
```

The versioned ALPN is the byte array for `capnweb/iroh/1`. Both transport packages re-export every API from this package.

## License

Licensed under Apache-2.0 or MIT, at your option.
