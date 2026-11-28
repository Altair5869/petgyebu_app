import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { openBrowserAsync } from 'expo-web-browser';

import { ApiError } from '@/api/client';
import SignInScreen from '@/app/sign-in';
import { SocialLoginCancelledError } from '@/session/social-login-errors';

const mockSignIn = jest.fn();

jest.mock('@/session/session-provider', () => ({
  useSession: () => ({ signIn: mockSignIn }),
}));

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));

beforeEach(() => {
  jest.clearAllMocks();
});

test('ignores a second press while sign-in is pending', async () => {
  mockSignIn.mockReturnValue(new Promise(() => {}));
  await render(<SignInScreen />);

  // The label is replaced by a spinner while pending, so keep the element from before the first press.
  const button = screen.getByRole('button', { name: '카카오 로그인' });
  await fireEvent.press(button);
  await fireEvent.press(button);

  expect(mockSignIn).toHaveBeenCalledTimes(1);
});

test('shows the failure message when the social login is rejected', async () => {
  mockSignIn.mockRejectedValue(new ApiError(401, 'SOCIAL_LOGIN_FAILED'));
  await render(<SignInScreen />);

  await fireEvent.press(screen.getByRole('button', { name: '카카오 로그인' }));

  await screen.findByText('로그인에 실패했어요. 다시 시도해 주세요.');
});

test('shows the unavailable message when the server has no login configured', async () => {
  mockSignIn.mockRejectedValue(new ApiError(503, 'SOCIAL_LOGIN_UNAVAILABLE'));
  await render(<SignInScreen />);

  await fireEvent.press(screen.getByRole('button', { name: '카카오 로그인' }));

  await screen.findByText('지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.');
});

test('starts Google sign-in from the Google button', async () => {
  mockSignIn.mockReturnValue(new Promise(() => {}));
  await render(<SignInScreen />);

  await fireEvent.press(screen.getByRole('button', { name: 'Google로 로그인' }));

  expect(mockSignIn).toHaveBeenCalledWith('google');
});

test('stays quiet and lets the user retry after cancelling the login window', async () => {
  mockSignIn.mockRejectedValueOnce(new SocialLoginCancelledError());
  mockSignIn.mockReturnValue(new Promise(() => {}));
  await render(<SignInScreen />);

  await fireEvent.press(screen.getByRole('button', { name: '카카오 로그인' }));

  await waitFor(() => expect(screen.getByRole('button', { name: '카카오 로그인' })).toBeEnabled());
  expect(screen.getByRole('button', { name: 'Google로 로그인' })).toBeEnabled();
  expect(screen.queryByText('로그인에 실패했어요. 다시 시도해 주세요.')).toBeNull();
  expect(screen.queryByText('지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.')).toBeNull();
  expect(screen.queryByText('서버에 연결할 수 없어요. 다시 시도해 주세요.')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: '카카오 로그인' }));
  expect(mockSignIn).toHaveBeenCalledTimes(2);
});

test('tells users under 14 that they cannot sign up and opens the privacy policy', async () => {
  await render(<SignInScreen />);

  screen.getByText('만 14세 미만은 가입할 수 없어요.');
  await fireEvent.press(screen.getByRole('link', { name: '개인정보처리방침' }));

  expect(openBrowserAsync).toHaveBeenCalledWith('https://altair5869.github.io/petgyebu-policy/privacy');
});
