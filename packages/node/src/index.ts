/**
 * Cap'n Web transport for native Iroh 1.0 Node.js connections.
 *
 * @module
 */

import type {
  BiStream,
  Connection,
  Endpoint,
  Incoming,
  RecvStream,
  SendStream,
} from "@number0/iroh";
import type { RpcTransport } from "capnweb";

export * from "@cbj/iroh-capnweb-js-core";

const HEADER_SIZE = 4;
const MAX_MESSAGE_SIZE = 32 * 1024 * 1024;
const CLOSE_ERROR_CODE = 1n;
const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });
// JSR's npm declaration transform preserves identifier-based computed keys.
const symbolDispose: typeof Symbol.dispose = Symbol.dispose;
const symbolAsyncDispose: typeof Symbol.asyncDispose = Symbol.asyncDispose;

/** A Cap'n Web transport over one bidirectional stream of an Iroh connection. */
export class IrohTransport implements RpcTransport {
  readonly #connection: Connection;
  readonly #streams: Promise<BiStream>;
  #sendTail: Promise<void> = Promise.resolve();
  #receiveTail: Promise<void> = Promise.resolve();
  #failure: unknown;

  constructor(connection: Connection) {
    this.#connection = connection;
    this.#streams = connection.side() === "Client" ? connection.openBi() : connection.acceptBi();
  }

  send(message: string): Promise<void> {
    if (this.#failure !== undefined) return Promise.reject(this.#failure);

    const payload = encoder.encode(message);
    if (payload.byteLength > MAX_MESSAGE_SIZE) {
      const error = new RangeError(`Cap'n Web message exceeds ${MAX_MESSAGE_SIZE} bytes`);
      this.#fail(error);
      return Promise.reject(error);
    }

    const frame = new Uint8Array(HEADER_SIZE + payload.byteLength);
    new DataView(frame.buffer).setUint32(0, payload.byteLength);
    frame.set(payload, HEADER_SIZE);

    const operation = this.#sendTail.then(async () => {
      const stream: SendStream = (await this.#streams).send;
      await stream.writeAll(Array.from(frame));
    });
    this.#sendTail = operation.catch((error: unknown) => {
      this.#fail(error);
    });
    return operation;
  }

  receive(): Promise<string> {
    if (this.#failure !== undefined) return Promise.reject(this.#failure);

    const operation = this.#receiveTail.then(async () => {
      const stream: RecvStream = (await this.#streams).recv;
      const header = await stream.readExact(HEADER_SIZE);
      const length = new DataView(Uint8Array.from(header).buffer).getUint32(0);

      if (length > MAX_MESSAGE_SIZE) {
        throw new RangeError(`Cap'n Web message exceeds ${MAX_MESSAGE_SIZE} bytes`);
      }

      return decoder.decode(Uint8Array.from(await stream.readExact(length)));
    });
    this.#receiveTail = operation.then(
      () => undefined,
      (error: unknown) => {
        this.#fail(error);
      },
    );
    return operation;
  }

  abort(reason: unknown): void {
    this.#fail(reason);
  }

  [symbolDispose](): void {
    this.abort(new Error("Iroh transport disposed"));
  }

  #fail(reason: unknown): void {
    if (this.#failure !== undefined) return;
    this.#failure = reason instanceof Error ? reason : new Error(String(reason));

    void this.#sendTail.finally(() => {
      try {
        this.#connection.close(CLOSE_ERROR_CODE, []);
      } catch {
        // The connection is already closed.
      }
    });
  }
}

/** Connection event emitted by {@link IrohServer}. */
export class IrohConnectionEvent extends Event {
  readonly connection: Connection;

  /** Create an event for an accepted native Iroh connection. */
  constructor(connection: Connection) {
    super("connection");
    this.connection = connection;
  }
}

type IrohConnectionListener = (event: IrohConnectionEvent) => void;

/** An endpoint-owning Iroh connection server created by {@link listen}. */
export class IrohServer extends EventTarget implements AsyncDisposable {
  readonly #endpoint: Endpoint;
  readonly #connections = new Set<Connection>();
  readonly #tasks = new Set<Promise<void>>();
  #loop: Promise<void> | undefined;
  #stopping = false;
  #error: unknown;
  #disposal: Promise<void> | undefined;

  constructor(endpoint: Endpoint) {
    super();
    this.#endpoint = endpoint;
  }

  addEventListener(
    type: "connection",
    callback: IrohConnectionListener | null,
    options?: AddEventListenerOptions | boolean,
  ): void;
  override addEventListener(
    type: string,
    callback: EventListener | EventListenerObject | null,
    options?: AddEventListenerOptions | boolean,
  ): void;
  override addEventListener(
    type: string,
    callback: EventListener | EventListenerObject | IrohConnectionListener | null,
    options?: AddEventListenerOptions | boolean,
  ): void {
    super.addEventListener(type, callback as EventListener | EventListenerObject, options);
    if (type === "connection" && callback !== null) this.#start();
  }

  [symbolAsyncDispose](): Promise<void> {
    this.#disposal ??= this.#dispose();
    return this.#disposal;
  }

  async #run(): Promise<void> {
    while (!this.#stopping) {
      const incoming = await this.#endpoint.acceptNext();
      if (!incoming) return;
      this.#track(this.#accept(incoming));
    }
  }

  async #accept(incoming: Incoming): Promise<void> {
    try {
      const connection = await (await incoming.accept()).connect();
      if (this.#stopping) {
        connection.close(CLOSE_ERROR_CODE, []);
        return;
      }

      this.#connections.add(connection);
      void connection.closed().then(
        () => this.#connections.delete(connection),
        () => this.#connections.delete(connection),
      );
      this.dispatchEvent(new IrohConnectionEvent(connection));
    } catch {
      // A failed handshake only rejects that incoming connection.
    }
  }

  #start(): void {
    this.#loop ??= this.#run().catch((error: unknown) => {
      if (!this.#stopping) this.#error = error;
    });
  }

  #track(task: Promise<void>): void {
    const tracked = task.finally(() => this.#tasks.delete(tracked));
    this.#tasks.add(tracked);
  }

  async #dispose(): Promise<void> {
    this.#stopping = true;
    const closing = this.#endpoint.close();
    for (const connection of this.#connections) {
      try {
        connection.close(CLOSE_ERROR_CODE, []);
      } catch {
        // The connection is already closed.
      }
    }

    await closing;
    await this.#loop;
    await Promise.all(this.#tasks);

    if (this.#error !== undefined) throw this.#error;
  }
}

/** Create an endpoint-owning server which starts accepting on its first connection listener. */
export function listen(endpoint: Endpoint): IrohServer {
  return new IrohServer(endpoint);
}
