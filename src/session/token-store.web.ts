import { Storage } from '@apps-in-toss/web-framework';

import type { TokenStore } from '@/api/client';

const REFRESH_TOKEN_KEY = 'petgyebu.refreshToken';

// The Apps in Toss mini app keeps the refresh token in the SDK's Storage (the web build of token-store.ts).
export const secureTokenStore: TokenStore = {
  getRefreshToken: async () => (await Storage.getItem(REFRESH_TOKEN_KEY)) || null,
  setRefreshToken: (token) => Storage.setItem(REFRESH_TOKEN_KEY, token),
  clear: () => Storage.removeItem(REFRESH_TOKEN_KEY),
};
