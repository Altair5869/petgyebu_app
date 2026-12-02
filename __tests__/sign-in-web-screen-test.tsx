import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { openBrowserAsync } from 'expo-web-browser';

import { ApiError } from '@/api/client';
import SignInWebScreen from '@/app/sign-in.web';
import { SocialLoginCancelledError, SocialLoginUnavailableError } from '@/session/social-login-errors';

const mockSignIn = jest.fn();

jest.mock('@/session/session-provider', () => ({
  useSession: () => ({ signIn: mockSignIn }),
}));

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));

beforeEach(() => jest.clearAllMocks());

test('startCallsTossSignIn', async () => {
  mockSignIn.mockReturnValue(new Promise(() => {}));
  await render(<SignInWebScreen />);

  await fireEvent.press(screen.getByRole('button', { name: '시작하기' }));

  expect(mockSignIn).toHaveBeenCalledTimes(1);
  expect(mockSignIn).toHaveBeenCalledWith('toss');
});

test('showsAgeNoticeAndPolicyLink', async () => {
  await render(<SignInWebScreen />);

  screen.getByText('만 14세 미만은 가입할 수 없어요.');
  await fireEvent.press(screen.getByRole('link', { name: '개인정보처리방침' }));
  expect(openBrowserAsync).toHaveBeenCalledWith('https://altair5869.github.io/petgyebu-policy/privacy');
  expect(screen.queryByText('카카오 로그인')).toBeNull();
  expect(screen.queryByText('심사용 로그인')).toBeNull();
  expect(screen.queryByRole('button', { name: '심사용 로그인' })).toBeNull();
});

test('locksWhileSigningIn', async () => {
  mockSignIn.mockReturnValue(new Promise(() => {}));
  await render(<SignInWebScreen />);

  const button = screen.getByRole('button', { name: '시작하기' });
  await fireEvent.press(button);
  await fireEvent.press(button);

  expect(mockSignIn).toHaveBeenCalledTimes(1);
});

test('showsUnavailableMessageWhenSdkFails', async () => {
  mockSignIn.mockRejectedValue(new SocialLoginUnavailableError('toss'));
  await render(<SignInWebScreen />);

  await fireEvent.press(screen.getByRole('button', { name: '시작하기' }));

  await screen.findByText('지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.');
});

test('showsFailedMessageOn401', async () => {
  mockSignIn.mockRejectedValue(new ApiError(401, 'SOCIAL_LOGIN_FAILED'));
  await render(<SignInWebScreen />);

  await fireEvent.press(screen.getByRole('button', { name: '시작하기' }));

  await screen.findByText('로그인에 실패했어요. 다시 시도해 주세요.');
});

test('retriesAfterFailureAndStaysQuietOnCancel', async () => {
  mockSignIn.mockRejectedValueOnce(new SocialLoginCancelledError());
  mockSignIn.mockReturnValue(new Promise(() => {}));
  await render(<SignInWebScreen />);

  await fireEvent.press(screen.getByRole('button', { name: '시작하기' }));
  await waitFor(() => expect(screen.getByRole('button', { name: '시작하기' })).toBeEnabled());
  expect(screen.queryByText('로그인에 실패했어요. 다시 시도해 주세요.')).toBeNull();

  await fireEvent.press(screen.getByRole('button', { name: '시작하기' }));
  expect(mockSignIn).toHaveBeenCalledTimes(2);
});

test('doesNotSignInOnMount', async () => {
  await render(<SignInWebScreen />);
  expect(mockSignIn).not.toHaveBeenCalled();
});
