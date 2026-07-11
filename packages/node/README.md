# `@cbj/iroh-capnweb-js-node`

Cap'n Web transport for the native Iroh 1.0 Node.js bindings.

## Install

```sh
npx jsr add @cbj/iroh-capnweb-js-node
```

This package is ESM-only, requires Node.js 20.3 or newer, and uses the npm package `@number0/iroh` 1.0. Declare Iroh directly when your application imports its classes.

## Client

```ts
import { createIrohRpcSession, IrohTransport } from "@cbj/iroh-capnweb-js-node";
import { ALPN } from "@cbj/iroh-capnweb-js-node";
import { Endpoint, EndpointTicket } from "@number0/iroh";

const endpoint = await Endpoint.bind({ alpns: [ALPN] });
const address = EndpointTicket.fromString(ticket).endpointAddr();
const connection = await endpoint.connect(address, ALPN);

using remote = createIrohRpcSession<RemoteApi>(new IrohTransport(connection));
await remote.ping();

await endpoint.close();
```

`IrohTransport` selects `openBi()` for the client side and `acceptBi()` for the server side. It serializes concurrent sends and receives over one bidirectional stream.

## Server

`listen()` creates an async-disposable server that owns the endpoint. Its accept loop starts when the first `connection` listener is attached.

```ts
import { ALPN, createIrohRpcSession, IrohTransport, listen } from "@cbj/iroh-capnweb-js-node";
import { Endpoint } from "@number0/iroh";

const endpoint = await Endpoint.bind({ alpns: [ALPN] });
await using server = listen(endpoint);

server.addEventListener("connection", ({ connection }) => {
  createIrohRpcSession(new IrohTransport(connection), new Api());
});
```

Disposing the server stops the accept loop and closes the endpoint and active connections.

## API

- `IrohTransport(connection)` implements Cap'n Web's `RpcTransport`.
- `ALPN` is the byte array for `capnweb/iroh/1`.
- `createIrohRpcSession(transport, localMain?, options?)` returns the remote main stub.
- `listen(endpoint)` returns an `IrohServer`.
- `IrohServer` emits `IrohConnectionEvent` objects with a native `connection` property.

Messages use UTF-8 JSON with a four-byte big-endian length prefix and a 32 MiB maximum.

## License

Licensed under Apache-2.0 or MIT, at your option.
