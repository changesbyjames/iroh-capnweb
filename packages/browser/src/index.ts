/**
 * Browser Iroh endpoint and Cap'n Web transport backed by WebAssembly.
 *
 * @module
 */

import initWasm, {
  CapnWebAddress as WasmAddress,
  CapnWebConnection as WasmConnection,
  CapnWebEndpoint as WasmEndpoint,
  createEndpoint,
  getAddressFromString as parseAddress,
} from "./wasm/capnweb_iroh_browser.js";
import type { RpcTransport } from "capnweb";

export * from "@cbj/iroh-capnweb-js-core";

// JSR's npm declaration transform preserves identifier-based computed keys.
const symbolDispose: typeof Symbol.dispose = Symbol.dispose;
const symbolAsyncDispose: typeof Symbol.asyncDispose = Symbol.asyncDispose;

/** Relay configuration used when creating a browser endpoint. */
export type BrowserRelay = "default" | "staging" | { urls: readonly string[] };

/** Options for {@link createCapnWebEndpoint}. */
export interface CapnWebEndpointOptions {
  /** Production relays by default, staging relays, or a custom relay list. */
  relay?: BrowserRelay;
  /** Optional stable 32-byte Iroh secret key. */
  secretKey?: Uint8Array;
}

let initialization: Promise<void> | undefined;

/** Initialize the browser WebAssembly module. Safe to call more than once. */
export function init(): Promise<void> {
  initialization ??= initWasm().then(() => undefined);
  return initialization;
}

const addresses = new WeakMap<CapnWebAddress, WasmAddress>();
const connections = new WeakMap<CapnWebConnection, WasmConnection>();
const endpoints = new WeakMap<CapnWebEndpoint, WasmEndpoint>();

/** An address parsed from an Iroh endpoint ticket. */
export class CapnWebAddress {
  private constructor() {}
}

/** An established Iroh connection using the Cap'n Web ALPN. */
export class CapnWebConnection {
  private constructor() {}
}

function wrapAddress(inner: WasmAddress): CapnWebAddress {
  const address = Object.create(CapnWebAddress.prototype) as CapnWebAddress;
  addresses.set(address, inner);
  return address;
}

function wrapConnection(inner: WasmConnection): CapnWebConnection {
  const connection = Object.create(CapnWebConnection.prototype) as CapnWebConnection;
  connections.set(connection, inner);
  return connection;
}

function wrapEndpoint(inner: WasmEndpoint): CapnWebEndpoint {
  const endpoint = Object.create(CapnWebEndpoint.prototype) as CapnWebEndpoint;
  endpoints.set(endpoint, inner);
  return endpoint;
}

/** A browser Iroh endpoint configured for the Cap'n Web ALPN. */
export class CapnWebEndpoint {
  private constructor() {}

  /** Connect to a parsed remote endpoint address. */
  async connect(address: CapnWebAddress): Promise<CapnWebConnection> {
    const endpoint = endpoints.get(this);
    const innerAddress = addresses.get(address);
    if (!endpoint || !innerAddress) throw new TypeError("Invalid Cap'n Web endpoint or address");
    return wrapConnection(await endpoint.connect(innerAddress));
  }

  /** Wait for and accept the next inbound connection. */
  async accept(): Promise<CapnWebConnection> {
    const endpoint = endpoints.get(this);
    if (!endpoint) throw new TypeError("Invalid Cap'n Web endpoint");
    return wrapConnection(await endpoint.accept());
  }

  /** Return a dialable ticket for this endpoint. */
  ticket(): Promise<string> {
    const endpoint = endpoints.get(this);
    if (!endpoint) return Promise.reject(new TypeError("Invalid Cap'n Web endpoint"));
    return endpoint.ticket();
  }

  /** Close the endpoint and stop accepting connections. */
  close(): Promise<void> {
    const endpoint = endpoints.get(this);
    if (!endpoint) return Promise.reject(new TypeError("Invalid Cap'n Web endpoint"));
    return endpoint.close();
  }
}

/** Create and bind a browser Iroh endpoint configured for Cap'n Web. */
export async function createCapnWebEndpoint(
  options: CapnWebEndpointOptions = {},
): Promise<CapnWebEndpoint> {
  await init();
  const relay = options.relay ?? "default";
  const mode = typeof relay === "string" ? relay : "custom";
  const urls = typeof relay === "string" ? [] : [...relay.urls];
  return wrapEndpoint(await createEndpoint(mode, urls, options.secretKey));
}

/** Parse an Iroh endpoint ticket into a browser address. */
export async function getAddressFromString(ticket: string): Promise<CapnWebAddress> {
  await init();
  return wrapAddress(parseAddress(ticket));
}

/** A Cap'n Web transport over one bidirectional stream of a browser Iroh connection. */
export class IrohTransport implements RpcTransport {
  readonly #connection: WasmConnection;

  constructor(connection: CapnWebConnection) {
    const inner = connections.get(connection);
    if (!inner) throw new TypeError("Invalid Cap'n Web connection");
    this.#connection = inner;
  }

  send(message: string): Promise<void> {
    return this.#connection.send(message);
  }

  receive(): Promise<string> {
    return this.#connection.receive();
  }

  abort(_reason: unknown): void {
    this.#connection.abort();
  }

  [symbolDispose](): void {
    this.abort(new Error("Iroh transport disposed"));
  }
}

/** Connection event emitted by {@link IrohServer}. */
export class IrohConnectionEvent extends Event {
  readonly connection: CapnWebConnection;

  constructor(connection: CapnWebConnection) {
    super("connection");
    this.connection = connection;
  }
}

type IrohConnectionListener = (event: IrohConnectionEvent) => void;

/** An endpoint-owning Iroh connection server created by {@link listen}. */
export class IrohServer extends EventTarget implements AsyncDisposable {
  readonly #endpoint: CapnWebEndpoint;
  readonly #connections = new Set<WasmConnection>();
  #loop: Promise<void> | undefined;
  #stopping = false;
  #error: unknown;
  #disposal: Promise<void> | undefined;

  constructor(endpoint: CapnWebEndpoint) {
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
    super.addEventListener(type, callback as EventListener | EventListenerObject | null, options);
    if (type === "connection" && callback !== null) this.#start();
  }

  [symbolAsyncDispose](): Promise<void> {
    this.#disposal ??= this.#dispose();
    return this.#disposal;
  }

  async #run(): Promise<void> {
    while (!this.#stopping) {
      let connection: CapnWebConnection;
      try {
        connection = await this.#endpoint.accept();
      } catch (error) {
        if (this.#stopping) return;
        throw error;
      }

      const inner = connections.get(connection);
      if (inner) {
        this.#connections.add(inner);
        void inner.closed().then(
          () => this.#connections.delete(inner),
          () => this.#connections.delete(inner),
        );
      }
      this.dispatchEvent(new IrohConnectionEvent(connection));
    }
  }

  #start(): void {
    this.#loop ??= this.#run().catch((error: unknown) => {
      if (!this.#stopping) this.#error = error;
    });
  }

  async #dispose(): Promise<void> {
    this.#stopping = true;
    const closing = this.#endpoint.close();
    for (const connection of this.#connections) connection.abort();

    await closing;
    await this.#loop;

    if (this.#error !== undefined) throw this.#error;
  }
}

/** Create an endpoint-owning server which starts accepting on its first connection listener. */
export function listen(endpoint: CapnWebEndpoint): IrohServer {
  return new IrohServer(endpoint);
}
