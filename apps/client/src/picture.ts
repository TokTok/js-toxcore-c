import { ImageFactory } from "nitro-ui-renderer/hybrids";

import { device } from "./device.ts";

/** Try these avatar sizes until the PNG is small enough. */
const AVATAR_PIXELS = [128, 96, 64];
const MAX_AVATAR = 64 * 1024;

function readAll(uri: string, size: number): ArrayBuffer {
  const handle = device.openRead(uri);
  try {
    return device.read(handle, 0, size);
  } finally {
    device.close(handle);
  }
}

/**
 * Let the user pick a picture, and crop and scale it to a PNG avatar. Returns
 * null if the user cancels or the file isn't a picture.
 */
export async function pickAvatar(): Promise<Uint8Array | null> {
  const [picked] = await device.pickFiles();
  if (picked === undefined) {
    return null;
  }
  let image;
  try {
    image = await ImageFactory.loadFromEncodedImageDataAsync(readAll(picked.uri, picked.size));
  } catch {
    return null;
  }
  const side = Math.min(image.width, image.height);
  const x = Math.floor((image.width - side) / 2);
  const y = Math.floor((image.height - side) / 2);
  const square = image.crop(x, y, x + side, y + side);
  for (const pixels of AVATAR_PIXELS) {
    const png = new Uint8Array(square.resize(pixels, pixels).toEncodedImageData("png").buffer);
    if (png.length <= MAX_AVATAR) {
      return png;
    }
  }
  return null;
}
