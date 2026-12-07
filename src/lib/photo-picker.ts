export type PickedPhoto = { base64: string; mediaType: 'image/jpeg' | 'image/png' };
export type PhotoSource = 'album' | 'camera';

// Photo input exists only in the Apps in Toss mini app (photo-picker.web.ts); the native app has no photo button.
export const PHOTO_PICKER_AVAILABLE = false;

export async function pickPhoto(_source: PhotoSource): Promise<PickedPhoto | null> {
  return null;
}
