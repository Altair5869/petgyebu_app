import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { Keyboard, ScrollView } from 'react-native';

import { ApiError } from '@/api/client';
import SignInScreen from '@/app/sign-in';
import { isAppleSignInSupported } from '@/session/social-credential';
import { SocialLoginCancelledError } from '@/session/social-login-errors';

const mockSignIn = jest.fn();

jest.mock('@/session/session-provider', () => ({
  useSession: () => ({ signIn: mockSignIn }),
}));

jest.mock('@/session/social-credential', () => ({ isAppleSignInSupported: jest.fn() }));

jest.mock('expo-apple-authentication', () => {
  const { Pressable } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return {
    AppleAuthenticationButtonType: { SIGN_IN: 0 },
    AppleAuthenticationButtonStyle: { BLACK: 2 },
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) =>
      createElement(Pressable, { accessibilityRole: 'button', accessibilityLabel: 'Apple로 로그인', onPress }),
  };
});

jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve()) }));

beforeEach(() => {
  jest.clearAllMocks();
  (isAppleSignInSupported as jest.Mock).mockResolvedValue(false);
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

describe('Sign in with Apple', () => {
  beforeEach(() => {
    (isAppleSignInSupported as jest.Mock).mockResolvedValue(true);
  });

  test('showsAppleButtonFirstWhenSupported', async () => {
    await render(<SignInScreen />);

    await screen.findByRole('button', { name: 'Apple로 로그인' });
    const names = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
    expect(names).toEqual(['Apple로 로그인', '카카오 로그인', 'Google로 로그인', '심사용 로그인']);
  });

  test('hidesAppleButtonWhenUnsupported', async () => {
    (isAppleSignInSupported as jest.Mock).mockResolvedValue(false);
    await render(<SignInScreen />);

    await waitFor(() => expect(isAppleSignInSupported).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Apple로 로그인' })).toBeNull();
  });

  test('appleButtonSignsInWithApple', async () => {
    mockSignIn.mockReturnValue(new Promise(() => {}));
    await render(<SignInScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Apple로 로그인' }));

    expect(mockSignIn).toHaveBeenCalledWith('apple');
  });

  test('appleCancelShowsNoError', async () => {
    mockSignIn.mockRejectedValue(new SocialLoginCancelledError());
    await render(<SignInScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Apple로 로그인' }));

    await waitFor(() => expect(screen.getByRole('button', { name: '카카오 로그인' })).toBeEnabled());
    expect(screen.queryByText('로그인에 실패했어요. 다시 시도해 주세요.')).toBeNull();
    screen.getByRole('button', { name: 'Apple로 로그인' });
  });

  test('otherButtonsDisabledWhileApplePending', async () => {
    mockSignIn.mockReturnValue(new Promise(() => {}));
    await render(<SignInScreen />);

    await fireEvent.press(await screen.findByRole('button', { name: 'Apple로 로그인' }));

    expect(screen.getByRole('button', { name: '카카오 로그인' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Google로 로그인' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Apple로 로그인' })).toBeDisabled();
  });
});

describe('reviewer login', () => {
  const openForm = async () => {
    await render(<SignInScreen />);
    await fireEvent.press(screen.getByRole('button', { name: '심사용 로그인' }));
  };

  test('reviewLinkOpensAndClosesForm', async () => {
    await render(<SignInScreen />);
    expect(screen.queryByLabelText('심사용 비밀번호')).toBeNull();

    const link = screen.getByRole('button', { name: '심사용 로그인' });
    await fireEvent.press(link);
    screen.getByLabelText('심사용 비밀번호');
    screen.getByText('앱 심사용 계정이에요. 비밀번호가 있을 때만 쓸 수 있어요.');
    expect(screen.getByRole('button', { name: '심사용 로그인' })).toBeExpanded();

    await fireEvent.press(screen.getByRole('button', { name: '심사용 로그인' }));
    expect(screen.queryByLabelText('심사용 비밀번호')).toBeNull();
  });

  test('submitDisabledForBlankPassword', async () => {
    await openForm();
    expect(screen.getByRole('button', { name: '로그인' })).toBeDisabled();

    await fireEvent.changeText(screen.getByLabelText('심사용 비밀번호'), '   ');
    expect(screen.getByRole('button', { name: '로그인' })).toBeDisabled();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  test('demoLoginTrimsPassword', async () => {
    mockSignIn.mockReturnValue(new Promise(() => {}));
    await openForm();

    await fireEvent.changeText(screen.getByLabelText('심사용 비밀번호'), '  pw  ');
    await fireEvent.press(screen.getByRole('button', { name: '로그인' }));

    expect(mockSignIn).toHaveBeenCalledWith('demo', 'pw');
  });

  test('demoUnavailableShowsMessage', async () => {
    mockSignIn.mockRejectedValue(new ApiError(503, 'SOCIAL_LOGIN_UNAVAILABLE'));
    await openForm();

    await fireEvent.changeText(screen.getByLabelText('심사용 비밀번호'), 'pw');
    await fireEvent.press(screen.getByRole('button', { name: '로그인' }));

    await screen.findByText('지금은 로그인할 수 없어요. 잠시 후 다시 시도해 주세요.');
    screen.getByLabelText('심사용 비밀번호');
  });

  test('otherButtonsDisabledWhileDemoPending', async () => {
    (isAppleSignInSupported as jest.Mock).mockResolvedValue(true);
    mockSignIn.mockReturnValue(new Promise(() => {}));
    await openForm();
    const apple = await screen.findByRole('button', { name: 'Apple로 로그인' });

    await fireEvent.changeText(screen.getByLabelText('심사용 비밀번호'), 'pw');
    await fireEvent.press(screen.getByRole('button', { name: '로그인' }));

    expect(screen.getByRole('button', { name: '카카오 로그인' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Google로 로그인' })).toBeDisabled();
    // Apple's system button has no disabled prop; the wrapper blocks touches instead, so check the effect.
    await fireEvent.press(apple);
    expect(mockSignIn).toHaveBeenCalledTimes(1);
    expect(mockSignIn).toHaveBeenCalledWith('demo', 'pw');
  });

  test('reviewLinkLockedWhileDemoPending', async () => {
    mockSignIn.mockReturnValue(new Promise(() => {}));
    await openForm();

    await fireEvent.changeText(screen.getByLabelText('심사용 비밀번호'), 'pw');
    await fireEvent.press(screen.getByRole('button', { name: '로그인' }));

    const link = screen.getByRole('button', { name: '심사용 로그인' });
    expect(link).toBeDisabled();
    await fireEvent.press(link);
    screen.getByLabelText('심사용 비밀번호');
  });

  test('demoRejectedShowsFailureAndKeepsForm', async () => {
    mockSignIn.mockRejectedValue(new ApiError(401, 'SOCIAL_LOGIN_FAILED'));
    await openForm();

    await fireEvent.changeText(screen.getByLabelText('심사용 비밀번호'), 'wrong');
    await fireEvent.press(screen.getByRole('button', { name: '로그인' }));

    await screen.findByText('로그인에 실패했어요. 다시 시도해 주세요.');
    screen.getByLabelText('심사용 비밀번호');
    await waitFor(() => expect(screen.getByRole('button', { name: '로그인' })).toBeEnabled());
  });

  test('demoButtonDisabledWhileSocialPending', async () => {
    mockSignIn.mockReturnValue(new Promise(() => {}));
    await openForm();
    await fireEvent.changeText(screen.getByLabelText('심사용 비밀번호'), 'pw');

    await fireEvent.press(screen.getByRole('button', { name: '카카오 로그인' }));

    expect(screen.getByRole('button', { name: '로그인' })).toBeDisabled();
  });

  describe('keeping the form above the keyboard', () => {
    const removeListener = jest.fn();
    const listeners: (() => void)[] = [];
    const hideListeners: (() => void)[] = [];

    beforeEach(() => {
      jest.useFakeTimers();
      removeListener.mockClear();
      listeners.length = 0;
      hideListeners.length = 0;
      jest.spyOn(Keyboard, 'addListener').mockImplementation((event, listener) => {
        if (event === 'keyboardDidHide') hideListeners.push(listener as () => void);
        if (event !== 'keyboardDidShow') return { remove: jest.fn() } as never;
        listeners.push(listener as () => void);
        return { remove: removeListener } as never;
      });
    });

    async function layoutScrollView() {
      await fireEvent(screen.getByTestId('sign-in-scroll'), 'layout', {
        nativeEvent: { layout: { x: 0, y: 0, width: 400, height: 500 } },
      });
    }

    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    async function renderScreen(open: boolean) {
      const scrollToEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
      await render(<SignInScreen />);
      if (open) {
        await fireEvent.press(screen.getByRole('button', { name: '심사용 로그인' }));
        // Flush the 100ms open-time scroll so only the keyboard listener can scroll afterwards.
        await act(async () => {
          jest.advanceTimersByTime(100);
        });
      }
      scrollToEnd.mockClear();
      return scrollToEnd;
    }

    test('scrollsToFormWhenKeyboardShows', async () => {
      const scrollToEnd = await renderScreen(true);
      expect(listeners).toHaveLength(1);
      listeners.forEach((listener) => listener());
      expect(scrollToEnd).toHaveBeenCalledTimes(1);
    });

    // Android: keyboardDidShow fires before KeyboardAvoidingView shrinks the view.
    test('scrollsAgainWhenViewShrinksWithKeyboardUp', async () => {
      const scrollToEnd = await renderScreen(true);
      listeners.forEach((listener) => listener());
      scrollToEnd.mockClear();
      await layoutScrollView();
      expect(scrollToEnd).toHaveBeenCalledTimes(1);
    });

    test('leavesScrollAloneOnLayoutWithoutKeyboard', async () => {
      const scrollToEnd = await renderScreen(true);
      await layoutScrollView();
      expect(scrollToEnd).not.toHaveBeenCalled();
    });

    test('leavesScrollAloneOnLayoutAfterKeyboardHides', async () => {
      const scrollToEnd = await renderScreen(true);
      listeners.forEach((listener) => listener());
      hideListeners.forEach((listener) => listener());
      scrollToEnd.mockClear();
      await layoutScrollView();
      expect(scrollToEnd).not.toHaveBeenCalled();
    });

    test('leavesScrollAloneOnLayoutAfterFormCloses', async () => {
      const scrollToEnd = await renderScreen(true);
      listeners.forEach((listener) => listener());
      await fireEvent.press(screen.getByRole('button', { name: '심사용 로그인' }));
      scrollToEnd.mockClear();
      await layoutScrollView();
      expect(scrollToEnd).not.toHaveBeenCalled();
    });

    test('leavesScrollAloneWhenFormClosed', async () => {
      const scrollToEnd = await renderScreen(false);
      expect(listeners).toHaveLength(0);
      expect(scrollToEnd).not.toHaveBeenCalled();
    });

    test('removesListenerWhenFormCloses', async () => {
      await renderScreen(true);
      expect(removeListener).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole('button', { name: '심사용 로그인' }));
      expect(removeListener).toHaveBeenCalledTimes(1);
    });

    test('removesListenerOnUnmount', async () => {
      await renderScreen(true);
      await screen.unmount();
      expect(removeListener).toHaveBeenCalledTimes(1);
    });

    test('cancelsOpenScrollTimerOnUnmount', async () => {
      const scrollToEnd = jest.spyOn(ScrollView.prototype, 'scrollToEnd');
      await render(<SignInScreen />);
      await fireEvent.press(screen.getByRole('button', { name: '심사용 로그인' }));
      scrollToEnd.mockClear();
      await screen.unmount();
      jest.advanceTimersByTime(200);
      expect(scrollToEnd).not.toHaveBeenCalled();
    });
  });

  test('privacyLinkStillPresent', async () => {
    await render(<SignInScreen />);
    screen.getByRole('link', { name: '개인정보처리방침' });
    screen.getByRole('button', { name: '심사용 로그인' });
  });
});
