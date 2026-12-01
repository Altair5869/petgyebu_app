import { Storage } from '@apps-in-toss/web-framework';

import { createTokenStore, secureTokenStore } from '@/session/token-store.web';

jest.mock('@apps-in-toss/web-framework', () => ({
  Storage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
}));

const storage = jest.mocked(Storage);

beforeEach(() => {
  storage.getItem.mockReset();
  storage.setItem.mockReset();
  storage.removeItem.mockReset();
});

test('readsBackTheSavedToken', async () => {
  storage.getItem.mockResolvedValueOnce('r1');
  await secureTokenStore.setRefreshToken('r1');
  expect(storage.setItem).toHaveBeenCalledWith('petgyebu.refreshToken', 'r1');
  expect(await secureTokenStore.getRefreshToken()).toBe('r1');
  expect(storage.getItem).toHaveBeenCalledWith('petgyebu.refreshToken');
});

test('clearRemovesTheToken', async () => {
  await secureTokenStore.clear();
  expect(storage.removeItem).toHaveBeenCalledWith('petgyebu.refreshToken');
});

test.each([undefined, '', null])('emptyValue %p reads as null', async (value) => {
  storage.getItem.mockResolvedValueOnce(value as never);
  expect(await secureTokenStore.getRefreshToken()).toBeNull();
});

describe('outside the Toss WebView (Storage throws)', () => {
  const fail = () => {
    throw new Error('apps-in-toss webview required');
  };
  const memory = new Map<string, string>();
  const original = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    memory.clear();
    storage.getItem.mockImplementation(fail);
    storage.setItem.mockImplementation(fail);
    storage.removeItem.mockImplementation(fail);
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        getItem: (k: string) => memory.get(k) ?? null,
        setItem: (k: string, v: string) => void memory.set(k, v),
        removeItem: (k: string) => void memory.delete(k),
      },
    };
  });
  afterAll(() => {
    (globalThis as { window?: unknown }).window = original;
  });

  test('productionReadsAsSignedOutAndClearIsSilent', async () => {
    const store = createTokenStore(false);
    expect(await store.getRefreshToken()).toBeNull();
    await expect(store.clear()).resolves.toBeUndefined();
  });

  test('productionStillRejectsAFailedSave', async () => {
    await expect(createTokenStore(false).setRefreshToken('r1')).rejects.toThrow('webview');
    expect(memory.size).toBe(0);
  });

  test('developmentFallsBackToLocalStorage', async () => {
    const store = createTokenStore(true);
    await store.setRefreshToken('r1');
    expect(memory.get('petgyebu.refreshToken')).toBe('r1');
    expect(await store.getRefreshToken()).toBe('r1');
    await store.clear();
    expect(await store.getRefreshToken()).toBeNull();
  });

  test('rejectedStorageAlsoReadsAsSignedOut', async () => {
    storage.getItem.mockRejectedValue(new Error('x'));
    expect(await createTokenStore(false).getRefreshToken()).toBeNull();
  });
});
