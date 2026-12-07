import { render } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import RootLayout from '@/app/_layout';

type ScreenOptions = { headerBackVisible?: boolean; headerLeft?: () => ReactNode };

const mockStackProps: { screenOptions?: ScreenOptions }[] = [];
const mockShowHeaderBack = { value: false };

jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-router', () => {
  const Stack = (props: { screenOptions?: ScreenOptions }) => {
    mockStackProps.push(props);
    return null;
  };
  Stack.Protected = () => null;
  Stack.Screen = () => null;
  return { SplashScreen: { preventAutoHideAsync: jest.fn(), hide: jest.fn() }, Stack };
});
jest.mock('@/config', () => ({ apiBaseUrl: 'http://localhost:8080/api/v1' }));
jest.mock('@/lib/header-back', () => ({
  get SHOW_HEADER_BACK() {
    return mockShowHeaderBack.value;
  },
}));
jest.mock('@/session/session-provider', () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({ state: { status: 'signedIn', stage: 'ready' }, retry: jest.fn() }),
}));

beforeEach(() => {
  mockStackProps.length = 0;
});

// Apps in Toss rejects the mini app when our header back button sits under Toss's own one.
test('the web header draws no back button of its own', async () => {
  mockShowHeaderBack.value = false;
  await render(<RootLayout />);

  const options = mockStackProps.at(-1)?.screenOptions;
  expect(options?.headerBackVisible).toBe(false);
  expect(options?.headerLeft?.()).toBeNull();
});

test('native headers keep the default back button', async () => {
  mockShowHeaderBack.value = true;
  await render(<RootLayout />);

  const options = mockStackProps.at(-1)?.screenOptions;
  expect(options?.headerBackVisible).toBeUndefined();
  expect(options?.headerLeft).toBeUndefined();
});
