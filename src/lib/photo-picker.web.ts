import { Device, PermissionError } from '@apps-in-toss/web-framework';

import type { PhotoSource, PickedPhoto } from './photo-picker';

export type { PhotoSource, PickedPhoto } from './photo-picker';

export const PHOTO_PICKER_AVAILABLE = true;

const MAX_WIDTH = 1280;
const DATA_URI_PREFIX = /^data:(image\/[a-z0-9.+-]+);base64,/i;

// The server wants raw base64: no `data:` prefix and no line wraps.
function toPickedPhoto(dataUri: string): PickedPhoto {
  const match = DATA_URI_PREFIX.exec(dataUri);
  const mediaType = match?.[1].toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
  const base64 = (match ? dataUri.slice(match[0].length) : dataUri).replace(/\s+/g, '');
  return { base64, mediaType };
}

function isCanceled(error: unknown): boolean {
  const e = error as { code?: unknown; message?: unknown } | null;
  return e?.code === 'CANCELED' || (typeof e?.message === 'string' && e.message.includes('CANCELED'));
}

// Asks for permission again when the user denied it earlier; false means the user still says no.
async function ensurePermission(fn: typeof Device.getPhotos | typeof Device.openCamera): Promise<boolean> {
  if ((await fn.getPermission()) !== 'denied') return true;
  return (await fn.openPermissionDialog()) === 'allowed';
}

// A refused permission or a canceled picker both mean "no photo"; anything else is a real failure.
function isNoPhoto(error: unknown): boolean {
  return error instanceof PermissionError || isCanceled(error);
}

// null means the user canceled (or refused permission), which is not an error.
export async function pickPhoto(source: PhotoSource): Promise<PickedPhoto | null> {
  const fn = source === 'album' ? Device.getPhotos : Device.openCamera;
  try {
    if (!(await ensurePermission(fn))) return null;
    if (source === 'album') {
      const [first] = await Device.getPhotos({ maxCount: 1, maxWidth: MAX_WIDTH, base64: true });
      return first ? toPickedPhoto(first.dataUri) : null;
    }
    const photo = await Device.openCamera({ maxWidth: MAX_WIDTH, base64: true });
    return toPickedPhoto(photo.dataUri);
  } catch (error) {
    if (isNoPhoto(error)) return null;
    throw error;
  }
}
