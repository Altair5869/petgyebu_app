import { Storage } from '@apps-in-toss/web-framework';

import { secureTokenStore } from '@/session/token-store.web';

jest.mock('@apps-in-toss/web-framework', () => ({
  Storage: { getItem: jest.fn(), setItem: jest.fn(), removeItem: jest.fn() },
}));

const storage = jest.mocked(Storage);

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
