import { Storage } from '@apps-in-toss/web-framework';

import { createPhotoNotice } from '@/lib/photo-notice.web';

jest.mock('@apps-in-toss/web-framework', () => ({
  Storage: { getItem: jest.fn(), setItem: jest.fn() },
}));

const storage = jest.mocked(Storage);

beforeEach(() => {
  storage.getItem.mockReset();
  storage.setItem.mockReset();
});

test('isUnseenAtFirstAndSeenAfterMarking', async () => {
  const data = new Map<string, string>();
  storage.getItem.mockImplementation(async (k) => data.get(k) ?? null);
  storage.setItem.mockImplementation(async (k, v) => void data.set(k, v));
  const notice = createPhotoNotice(false);
  expect(await notice.hasSeenPhotoNotice()).toBe(false);
  await notice.markPhotoNoticeSeen();
  expect(storage.setItem).toHaveBeenCalledWith('petgyebu.photoNoticeSeen', 'true');
  expect(await notice.hasSeenPhotoNotice()).toBe(true);
});

describe('outside the Toss WebView (Storage throws)', () => {
  const memory = new Map<string, string>();
  const original = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    memory.clear();
    const fail = () => {
      throw new Error('apps-in-toss webview required');
    };
    storage.getItem.mockImplementation(fail);
    storage.setItem.mockImplementation(fail);
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => memory.get(k) ?? null,
        setItem: (k: string, v: string) => void memory.set(k, v),
      },
    };
  });
  afterAll(() => {
    (globalThis as { window?: unknown }).window = original;
  });

  test('productionReadsAsUnseen', async () => {
    expect(await createPhotoNotice(false).hasSeenPhotoNotice()).toBe(false);
  });

  test('developmentFallsBackToLocalStorage', async () => {
    const notice = createPhotoNotice(true);
    await notice.markPhotoNoticeSeen();
    expect(memory.get('petgyebu.photoNoticeSeen')).toBe('true');
    expect(await notice.hasSeenPhotoNotice()).toBe(true);
  });
});
