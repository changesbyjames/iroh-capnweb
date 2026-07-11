import { RpcTarget, type RpcStub } from "capnweb";

export interface CameraInfo {
  name: string;
  width: number;
  height: number;
}

/** API exposed by the server-side camera target. */
export interface CameraApi extends RpcTarget {
  info(): CameraInfo;
  takePhoto(subject: string, viewer: RpcStub<ViewerApi>): Promise<string>;
}

/** API exposed by the client so the camera can deliver a photo back to it. */
export interface ViewerApi extends RpcTarget {
  show(frame: string): string;
}

export class CameraTarget extends RpcTarget implements CameraApi {
  readonly #name: string;

  constructor(name: string) {
    super();
    this.#name = name;
  }

  info(): CameraInfo {
    return { name: this.#name, width: 1920, height: 1080 };
  }

  async takePhoto(subject: string, viewer: RpcStub<ViewerApi>): Promise<string> {
    return await viewer.show(`${subject}:captured-by:${this.#name}`);
  }
}

export class ViewerTarget extends RpcTarget implements ViewerApi {
  readonly #name: string;

  constructor(name: string) {
    super();
    this.#name = name;
  }

  show(frame: string): string {
    return `${frame}:shown-by:${this.#name}`;
  }
}
