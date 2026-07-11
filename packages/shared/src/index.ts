/**
 * Shared protocol constants and Cap'n Web session setup for Iroh transports.
 *
 * @module
 */

import {
  RpcSession,
  type RpcCompatible,
  type RpcSessionOptions,
  type RpcStub,
  type RpcTarget,
  type RpcTransport,
} from "capnweb";

/** ALPN used by every Cap'n Web over Iroh endpoint. */
export const ALPN: number[] = [99, 97, 112, 110, 119, 101, 98, 47, 105, 114, 111, 104, 47, 49];

/**
 * Create a Cap'n Web session and return its disposable remote main stub.
 *
 * @param transport The connected Iroh transport.
 * @param localMain An optional local capability exposed to the remote peer.
 * @param options Additional Cap'n Web session options.
 */
export function createIrohRpcSession<Remote extends RpcCompatible<Remote> = undefined>(
  transport: RpcTransport,
  localMain?: RpcTarget,
  options?: RpcSessionOptions,
): RpcStub<Remote> {
  return new RpcSession<Remote>(transport, localMain, options).getRemoteMain();
}
