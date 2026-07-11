import {
  ALPN,
  createIrohRpcSession,
  IrohTransport,
  type IrohServer,
  listen,
} from "@cbj/iroh-capnweb-js-node";
import type * as Iroh from "@number0/iroh";
import { createRequire } from "node:module";
import type { BrowserCommand } from "vite-plus/test/node";
import { CameraTarget } from "./rpc-targets.ts";

interface NodePeer {
  server: IrohServer;
}

const peers = new Map<string, NodePeer>();
const { Endpoint, EndpointTicket } = createRequire(import.meta.url)("@number0/iroh") as typeof Iroh;

export const startNodePeer: BrowserCommand<[]> = async () => {
  const endpoint = await Endpoint.bind({ alpns: [ALPN] });
  await endpoint.online();

  const id = endpoint.id().toString();
  const server = listen(endpoint);
  server.addEventListener("connection", ({ connection }) => {
    createIrohRpcSession(new IrohTransport(connection), new CameraTarget("node-camera"));
  });

  peers.set(id, { server });
  return {
    id,
    ticket: EndpointTicket.fromAddr(endpoint.addr()).toString(),
  };
};

export const stopNodePeer: BrowserCommand<[id: string]> = async (_context, id) => {
  const peer = peers.get(id);
  if (!peer) return;

  peers.delete(id);
  await peer.server[Symbol.asyncDispose]();
};
