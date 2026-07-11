import { ALPN, createIrohRpcSession, IrohTransport, listen } from "@cbj/iroh-capnweb-js-node";
import { Endpoint, RelayMode } from "@number0/iroh";
import { expect, test } from "vite-plus/test";
import { type CameraApi, CameraTarget, ViewerTarget } from "../rpc-targets.ts";

test("Node client calls Camera and Node server calls Viewer over Iroh", async () => {
  const server = await Endpoint.bind({ alpns: [ALPN] }, RelayMode.disabled());
  const client = await Endpoint.bind(undefined, RelayMode.disabled());

  const serverListener = listen(server);
  serverListener.addEventListener("connection", ({ connection }) => {
    createIrohRpcSession(new IrohTransport(connection), new CameraTarget("node-camera"));
  });

  try {
    const clientConnection = await client.connect(server.addr(), ALPN);
    using camera = createIrohRpcSession<CameraApi>(new IrohTransport(clientConnection));
    const viewer = new ViewerTarget("node-viewer");

    await expect(camera.info()).resolves.toEqual({
      name: "node-camera",
      width: 1920,
      height: 1080,
    });
    await expect(camera.takePhoto("portrait", viewer)).resolves.toBe(
      "portrait:captured-by:node-camera:shown-by:node-viewer",
    );

    const calls = Array.from({ length: 32 }, (_, index) =>
      camera.takePhoto(`concurrent-${index}`, viewer),
    );
    await expect(Promise.all(calls)).resolves.toEqual(
      Array.from(
        { length: 32 },
        (_, index) => `concurrent-${index}:captured-by:node-camera:shown-by:node-viewer`,
      ),
    );
  } finally {
    await Promise.all([client.close(), serverListener[Symbol.asyncDispose]()]);
  }

  expect(server.isClosed()).toBe(true);
});
