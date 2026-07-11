import {
  createCapnWebEndpoint,
  createIrohRpcSession,
  getAddressFromString,
  IrohTransport,
  listen,
} from "@cbj/iroh-capnweb-js-browser";
import { afterAll, expect, test } from "vite-plus/test";
import { commands } from "vite-plus/test/browser";
import { type CameraApi, CameraTarget, ViewerTarget } from "../rpc-targets.ts";

interface NodeCommands {
  startNodePeer(): Promise<{ id: string; ticket: string }>;
  stopNodePeer(id: string): Promise<void>;
}

const nodeCommands = commands as typeof commands & NodeCommands;
const nodePeerIds = new Set<string>();

afterAll(async () => {
  await Promise.all([...nodePeerIds].map((id) => nodeCommands.stopNodePeer(id)));
});

test("Browser client calls Camera and Browser server calls Viewer over Iroh", async () => {
  const clientEndpoint = await createCapnWebEndpoint();
  const serverEndpoint = await createCapnWebEndpoint();

  const serverListener = listen(serverEndpoint);
  serverListener.addEventListener("connection", ({ connection }) => {
    createIrohRpcSession(new IrohTransport(connection), new CameraTarget("browser-camera"));
  });

  try {
    const serverTicket = await serverEndpoint.ticket();
    const clientConnection = await clientEndpoint.connect(await getAddressFromString(serverTicket));
    using camera = createIrohRpcSession<CameraApi>(new IrohTransport(clientConnection));
    const viewer = new ViewerTarget("browser-viewer");

    await expect(camera.info()).resolves.toEqual({
      name: "browser-camera",
      width: 1920,
      height: 1080,
    });
    await expect(camera.takePhoto("landscape", viewer)).resolves.toBe(
      "landscape:captured-by:browser-camera:shown-by:browser-viewer",
    );
  } finally {
    await Promise.all([clientEndpoint.close(), serverListener[Symbol.asyncDispose]()]);
  }
});

test("Browser client calls Node Camera and receives its Viewer callback over Iroh", async () => {
  const node = await nodeCommands.startNodePeer();
  nodePeerIds.add(node.id);
  const browserEndpoint = await createCapnWebEndpoint();

  try {
    const connection = await browserEndpoint.connect(await getAddressFromString(node.ticket));
    using camera = createIrohRpcSession<CameraApi>(new IrohTransport(connection));
    const viewer = new ViewerTarget("browser-viewer");

    await expect(camera.info()).resolves.toEqual({
      name: "node-camera",
      width: 1920,
      height: 1080,
    });
    await expect(camera.takePhoto("browser-photo", viewer)).resolves.toBe(
      "browser-photo:captured-by:node-camera:shown-by:browser-viewer",
    );
  } finally {
    await browserEndpoint.close();
    await nodeCommands.stopNodePeer(node.id);
    nodePeerIds.delete(node.id);
  }
});
