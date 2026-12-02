import { Storage } from '@apps-in-toss/web-framework';

import type { TokenStore } from '@/api/client';

const REFRESH_TOKEN_KEY = 'petgyebu.refreshToken';

// The Apps in Toss mini app keeps the refresh token in the SDK's Storage (the web build of token-store.ts).
// Outside the Toss WebView the SDK throws; reads then mean "signed out" so the intro screen still shows.
// Only development builds fall back to localStorage, so the web build can be tried in a plain browser.
export function createTokenStore(isDev: boolean = __DEV__): TokenStore {
  const local = () => window.localStorage;
  return {
    getRefreshToken: async () => {
      try {
        return (await Storage.getItem(REFRESH_TOKEN_KEY)) || null;
      } catch {
        return isDev ? local().getItem(REFRESH_TOKEN_KEY) || null : null;
      }
    },
    setRefreshToken: async (token) => {
      try {
        await Storage.setItem(REFRESH_TOKEN_KEY, token);
      } catch (error) {
        if (!isDev) throw error;
        local().setItem(REFRESH_TOKEN_KEY, token);
      }
    },
    clear: async () => {
      try {
        await Storage.removeItem(REFRESH_TOKEN_KEY);
      } catch {
        if (isDev) local().removeItem(REFRESH_TOKEN_KEY);
      }
    },
  };
}

export const secureTokenStore: TokenStore = createTokenStore();
