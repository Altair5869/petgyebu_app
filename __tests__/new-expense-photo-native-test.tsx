import { render, screen } from '@testing-library/react-native';

import NewExpenseScreen from '@/app/expenses/new';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'k1' }));
jest.mock('@/session/session-provider', () => ({ useSession: () => ({ api: {} }) }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
jest.mock('@expo/ui/community/datetime-picker', () => ({ __esModule: true, default: () => null }));

// The real photo-picker.ts (native) is used: the picker is unavailable there.
test('native has no photo button', async () => {
  await render(<NewExpenseScreen />);
  expect(screen.getByLabelText('지출 금액')).toBeTruthy();
  expect(screen.queryByRole('button', { name: '사진으로 채우기' })).toBeNull();
});
