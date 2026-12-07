import { Device, PermissionError } from '@apps-in-toss/web-framework';

import { PHOTO_PICKER_AVAILABLE, pickPhoto } from '@/lib/photo-picker.web';

jest.mock('@apps-in-toss/web-framework', () => {
  const withDialog = () =>
    Object.assign(jest.fn(), { getPermission: jest.fn(), openPermissionDialog: jest.fn() });
  class PermissionError extends Error {}
  return { PermissionError, Device: { getPhotos: withDialog(), openCamera: withDialog() } };
});

const device = jest.mocked(Device);

beforeEach(() => {
  for (const fn of [device.getPhotos, device.openCamera]) {
    fn.mockReset();
    jest.mocked(fn.getPermission).mockReset().mockResolvedValue('allowed');
    jest.mocked(fn.openPermissionDialog).mockReset();
  }
});

test('isAvailableOnWeb', () => {
  expect(PHOTO_PICKER_AVAILABLE).toBe(true);
});

test('albumReturnsTheBareBase64OfTheFirstPhoto', async () => {
  device.getPhotos.mockResolvedValue([{ id: '1', dataUri: 'data:image/jpeg;base64,QUJD' }] as never);
  expect(await pickPhoto('album')).toEqual({ base64: 'QUJD', mediaType: 'image/jpeg' });
  expect(device.getPhotos).toHaveBeenCalledWith({ maxCount: 1, maxWidth: 1280, base64: true });
});

test('pngPrefixSetsThePngMediaType', async () => {
  device.getPhotos.mockResolvedValue([{ id: '1', dataUri: 'data:image/png;base64,QUJD' }] as never);
  expect(await pickPhoto('album')).toEqual({ base64: 'QUJD', mediaType: 'image/png' });
});

test('lineWrapsInTheBase64AreRemoved', async () => {
  device.getPhotos.mockResolvedValue([{ id: '1', dataUri: 'data:image/jpeg;base64,QU\nJD\r\n' }] as never);
  expect((await pickPhoto('album'))?.base64).toBe('QUJD');
});

test('emptyAlbumResultMeansCanceled', async () => {
  device.getPhotos.mockResolvedValue([]);
  expect(await pickPhoto('album')).toBeNull();
});

test('cameraTakesAPhoto', async () => {
  device.openCamera.mockResolvedValue({ id: '1', dataUri: 'data:image/jpeg;base64,QUJD' } as never);
  expect(await pickPhoto('camera')).toEqual({ base64: 'QUJD', mediaType: 'image/jpeg' });
  expect(device.openCamera).toHaveBeenCalledWith({ maxWidth: 1280, base64: true });
});

test('cameraCancelReadsAsNull', async () => {
  device.openCamera.mockRejectedValue(Object.assign(new Error('canceled'), { code: 'CANCELED' }));
  expect(await pickPhoto('camera')).toBeNull();
});

test('otherCameraErrorsPropagate', async () => {
  device.openCamera.mockRejectedValue(new Error('boom'));
  await expect(pickPhoto('camera')).rejects.toThrow('boom');
});

test('deniedPermissionOpensTheDialogAndContinuesWhenAllowed', async () => {
  jest.mocked(device.getPhotos.getPermission).mockResolvedValue('denied');
  jest.mocked(device.getPhotos.openPermissionDialog).mockResolvedValue('allowed');
  device.getPhotos.mockResolvedValue([{ id: '1', dataUri: 'data:image/jpeg;base64,QUJD' }] as never);
  expect(await pickPhoto('album')).not.toBeNull();
  expect(device.getPhotos.openPermissionDialog).toHaveBeenCalledTimes(1);
});

test('stillDeniedAfterTheDialogReadsAsNull', async () => {
  jest.mocked(device.openCamera.getPermission).mockResolvedValue('denied');
  jest.mocked(device.openCamera.openPermissionDialog).mockResolvedValue('denied');
  expect(await pickPhoto('camera')).toBeNull();
  expect(device.openCamera).not.toHaveBeenCalled();
});

test('allowedPermissionSkipsTheDialog', async () => {
  device.getPhotos.mockResolvedValue([]);
  await pickPhoto('album');
  expect(device.getPhotos.openPermissionDialog).not.toHaveBeenCalled();
});

test.each(['album', 'camera'] as const)('%s: permission error from the SDK reads as null', async (source) => {
  const fn = source === 'album' ? device.getPhotos : device.openCamera;
  jest.mocked(fn.getPermission).mockResolvedValue('notDetermined');
  fn.mockRejectedValue(new (PermissionError as unknown as new () => Error)());
  expect(await pickPhoto(source)).toBeNull();
});

test('albumCancelErrorReadsAsNull', async () => {
  device.getPhotos.mockRejectedValue(Object.assign(new Error('x'), { code: 'CANCELED' }));
  expect(await pickPhoto('album')).toBeNull();
});

test('otherAlbumErrorsPropagate', async () => {
  device.getPhotos.mockRejectedValue(new Error('boom'));
  await expect(pickPhoto('album')).rejects.toThrow('boom');
});
