import { Storage } from '@apps-in-toss/web-framework';

const KEY = 'petgyebu.photoNoticeSeen';

// Same storage approach as token-store.web.ts: Toss Storage, with a localStorage fallback only in development.
export function createPhotoNotice(isDev: boolean = __DEV__) {
  const local = () => window.localStorage;
  return {
    hasSeenPhotoNotice: async (): Promise<boolean> => {
      try {
        return (await Storage.getItem(KEY)) === 'true';
      } catch {
        return isDev ? local().getItem(KEY) === 'true' : false;
      }
    },
    markPhotoNoticeSeen: async (): Promise<void> => {
      try {
        await Storage.setItem(KEY, 'true');
      } catch (error) {
        if (!isDev) throw error;
        local().setItem(KEY, 'true');
      }
    },
  };
}

export const { hasSeenPhotoNotice, markPhotoNoticeSeen } = createPhotoNotice();
