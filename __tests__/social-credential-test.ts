import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { isAvailableAsync, signInAsync } from 'expo-apple-authentication';
import {
  login as kakaoLogin,
  logout as kakaoLogout,
  unlink as kakaoUnlink,
} from '@react-native-seoul/kakao-login';

import {
  getAppleReauthCode,
  getSocialCredential,
  hasGoogleClientIds,
  isAppleSignInSupported,
  signOutSocial,
  unlinkSocial,
} from '@/session/social-credential';
import { SocialLoginCancelledError, SocialLoginUnavailableError } from '@/session/social-login-errors';

jest.mock('@react-native-seoul/kakao-login', () => ({ login: jest.fn(), logout: jest.fn(), unlink: jest.fn() }));
jest.mock('@react-native-google-signin/google-signin', () => ({
  GoogleSignin: {
    configure: jest.fn(),
    signIn: jest.fn(),
    signOut: jest.fn(),
    revokeAccess: jest.fn(),
    hasPreviousSignIn: jest.fn(),
    signInSilently: jest.fn(),
  },
}));
jest.mock('expo-apple-authentication', () => ({ signInAsync: jest.fn(), isAvailableAsync: jest.fn() }));
jest.mock('@/config', () => ({
  devLoginId: null,
  kakaoNativeAppKey: 'kakao-key',
  googleIosClientId: 'ios-client',
  googleWebClientId: 'web-client',
}));

const kakao = jest.mocked(kakaoLogin);
const googleSignIn = jest.mocked(GoogleSignin.signIn);

// Found in node_modules/@react-native-seoul/kakao-login/ios/RNKakaoLogins/RNKakaoLogins.swift:
// every iOS failure rejects with code "RNKakaoLogins"; a cancel is only visible in the message.
const kakaoCancel = Object.assign(new Error('ClientFailed(Cancelled): user cancelled'), {
  code: 'RNKakaoLogins',
});

const appleSignIn = jest.mocked(signInAsync);
const appleAvailable = jest.mocked(isAvailableAsync);
const appleCancel = Object.assign(new Error('The user canceled the authorization attempt'), {
  code: 'ERR_REQUEST_CANCELED',
});

beforeEach(() => jest.clearAllMocks());

test('uses the fake credential in development when a dev id is set', async () => {
  await expect(getSocialCredential('kakao', true, 'u1')).resolves.toBe('ok:u1');
  expect(kakao).not.toHaveBeenCalled();
  expect(googleSignIn).not.toHaveBeenCalled();
});

test.each([null, ''])('opens the real Kakao login in development with dev id %p', async (devId) => {
  kakao.mockResolvedValue({ accessToken: 'kakao-access' } as never);
  await expect(getSocialCredential('kakao', true, devId)).resolves.toBe('kakao-access');
});

test('opens the real Google login in a release build even when a dev id is set', async () => {
  googleSignIn.mockResolvedValue({ type: 'success', data: { idToken: 'google-id' } } as never);
  await expect(getSocialCredential('google', false, 'u1')).resolves.toBe('google-id');
  expect(GoogleSignin.configure).toHaveBeenCalledWith({
    iosClientId: 'ios-client',
    webClientId: 'web-client',
  });
});

test('maps a Kakao user cancel to SocialLoginCancelledError', async () => {
  kakao.mockRejectedValue(kakaoCancel);
  await expect(getSocialCredential('kakao', false, null)).rejects.toBeInstanceOf(SocialLoginCancelledError);
});

test('maps a Kakao consent-page cancel (AccessDenied) to SocialLoginCancelledError', async () => {
  const denied = Object.assign(new Error('AuthFailed(AccessDenied): user denied consent'), {
    code: 'RNKakaoLogins',
  });
  kakao.mockRejectedValue(denied);
  await expect(getSocialCredential('kakao', false, null)).rejects.toBeInstanceOf(SocialLoginCancelledError);
});

// Found in the Kakao Android SDK 2.24.0 that RNKakaoLoginsModule.kt rejects with as-is:
// ClientError(Cancelled) when the login window is closed or KakaoTalk login is cancelled, and
// LoginBridgeActivity's own message.
test.each(['user cancelled.', 'Login canceled by user.'])(
  'maps the Android Kakao cancel message %p to SocialLoginCancelledError',
  async (message) => {
    kakao.mockRejectedValue(Object.assign(new Error(message), { code: 'RNKakaoLogins' }));
    await expect(getSocialCredential('kakao', false, null)).rejects.toBeInstanceOf(SocialLoginCancelledError);
  },
);

test('rethrows other Kakao errors unchanged', async () => {
  const other = Object.assign(new Error('ApiFailed(InvalidParameter): bad request'), {
    code: 'RNKakaoLogins',
  });
  kakao.mockRejectedValue(other);
  await expect(getSocialCredential('kakao', false, null)).rejects.toBe(other);
});

test('maps a Google cancel to SocialLoginCancelledError', async () => {
  googleSignIn.mockResolvedValue({ type: 'cancelled', data: null } as never);
  await expect(getSocialCredential('google', false, null)).rejects.toBeInstanceOf(SocialLoginCancelledError);
});

test('rejects a Google success without an idToken instead of sending an empty credential', async () => {
  googleSignIn.mockResolvedValue({ type: 'success', data: { idToken: null } } as never);
  await expect(getSocialCredential('google', false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
});

describe('without login keys', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.doMock('@/config', () => ({ devLoginId: null, kakaoNativeAppKey: null, googleIosClientId: null, googleWebClientId: null }));
  });
  afterEach(() => jest.dontMock('@/config'));

  test('Kakao is unavailable and never opens the SDK', async () => {
    const mod = require('@/session/social-credential') as typeof import('@/session/social-credential');
    const errors = require('@/session/social-login-errors') as typeof import('@/session/social-login-errors');
    const kakaoSdk = require('@react-native-seoul/kakao-login') as typeof import('@react-native-seoul/kakao-login');
    await expect(mod.getSocialCredential('kakao', false, null)).rejects.toBeInstanceOf(
      errors.SocialLoginUnavailableError,
    );
    expect(kakaoSdk.login).not.toHaveBeenCalled();
  });

  test('is unavailable and never opens Google', async () => {
    const mod = require('@/session/social-credential') as typeof import('@/session/social-credential');
    const errors = require('@/session/social-login-errors') as typeof import('@/session/social-login-errors');
    const google = require('@react-native-google-signin/google-signin') as typeof import('@react-native-google-signin/google-signin');
    await expect(mod.getSocialCredential('google', false, null)).rejects.toBeInstanceOf(
      errors.SocialLoginUnavailableError,
    );
    expect(google.GoogleSignin.signIn).not.toHaveBeenCalled();
  });
});

test.each(['ios', 'android'])('has the Google client ids on %s when both are set', (os) => {
  expect(hasGoogleClientIds(os)).toBe(true);
});

describe('with only the Google web client id', () => {
  beforeEach(() => {
    jest.resetModules();
    jest.doMock('@/config', () => ({ devLoginId: null, kakaoNativeAppKey: null, googleIosClientId: null, googleWebClientId: 'web-client' }));
  });
  afterEach(() => jest.dontMock('@/config'));

  // Android signs in with the web client id alone; only iOS needs its own client id.
  test.each([
    ['android', true],
    ['ios', false],
  ])('on %s reports %p', (os, expected) => {
    const mod = require('@/session/social-credential') as typeof import('@/session/social-credential');
    expect(mod.hasGoogleClientIds(os)).toBe(expected);
  });
});

test.each(['ios', 'android'])('has no Google client ids on %s without the web client id', (os) => {
  jest.resetModules();
  jest.doMock('@/config', () => ({ devLoginId: null, kakaoNativeAppKey: null, googleIosClientId: 'ios-client', googleWebClientId: null }));
  const mod = require('@/session/social-credential') as typeof import('@/session/social-credential');
  expect(mod.hasGoogleClientIds(os)).toBe(false);
  jest.dontMock('@/config');
});

describe.each([
  ['signOutSocial', signOutSocial, kakaoLogout, GoogleSignin.signOut],
  ['unlinkSocial', unlinkSocial, kakaoUnlink, GoogleSignin.revokeAccess],
] as const)('%s', (_name, fn, kakaoSdk, googleSdk) => {
  test('calls only the Kakao SDK for kakao', async () => {
    await fn('kakao', false, null);
    expect(kakaoSdk).toHaveBeenCalledTimes(1);
    expect(googleSdk).not.toHaveBeenCalled();
  });

  test('calls only the Google SDK for google', async () => {
    await fn('google', false, null);
    expect(googleSdk).toHaveBeenCalledTimes(1);
    expect(kakaoSdk).not.toHaveBeenCalled();
  });

  test.each(['kakao', 'google'] as const)('resolves when the %s SDK rejects', async (provider) => {
    jest.mocked(provider === 'kakao' ? kakaoSdk : googleSdk).mockRejectedValueOnce(new Error('sdk failed'));
    await expect(fn(provider, false, null)).resolves.toBeUndefined();
  });

  describe('google restore after a cold start', () => {
    const order: string[] = [];
    beforeEach(() => {
      order.length = 0;
      jest.mocked(GoogleSignin.configure).mockImplementation(() => void order.push('configure'));
      jest.mocked(GoogleSignin.signInSilently).mockImplementation(async () => {
        order.push('signInSilently');
        return {} as never;
      });
      jest.mocked(googleSdk).mockImplementation((async () => void order.push('sdk')) as never);
    });

    test('configures and restores the previous sign-in before calling the SDK', async () => {
      jest.mocked(GoogleSignin.hasPreviousSignIn).mockReturnValue(true);
      await fn('google', false, null);
      expect(order).toEqual(['configure', 'signInSilently', 'sdk']);
      expect(GoogleSignin.configure).toHaveBeenCalledWith({ iosClientId: 'ios-client', webClientId: 'web-client' });
    });

    test('skips signInSilently without a previous sign-in but still calls the SDK', async () => {
      jest.mocked(GoogleSignin.hasPreviousSignIn).mockReturnValue(false);
      await fn('google', false, null);
      expect(order).toEqual(['configure', 'sdk']);
    });

    test('resolves when signInSilently rejects', async () => {
      jest.mocked(GoogleSignin.hasPreviousSignIn).mockReturnValue(true);
      jest.mocked(GoogleSignin.signInSilently).mockRejectedValueOnce(new Error('silent failed'));
      await expect(fn('google', false, null)).resolves.toBeUndefined();
      expect(googleSdk).toHaveBeenCalledTimes(1);
    });
  });

  test.each(['kakao', 'google'] as const)('calls no SDK in fake-login mode for %s', async (provider) => {
    await fn(provider, true, 'u1');
    expect(kakaoSdk).not.toHaveBeenCalled();
    expect(googleSdk).not.toHaveBeenCalled();
  });
});

describe('Apple', () => {
  test('appleCredentialIsIdentityTokenWithNoScopes', async () => {
    appleSignIn.mockResolvedValue({ identityToken: 'apple-id-token', authorizationCode: 'code' } as never);
    await expect(getSocialCredential('apple', false, null)).resolves.toBe('apple-id-token');
    expect(appleSignIn).toHaveBeenCalledWith({ requestedScopes: [] });
  });

  test('uses the fake credential in development when a dev id is set', async () => {
    await expect(getSocialCredential('apple', true, 'u1')).resolves.toBe('ok:u1');
    expect(appleSignIn).not.toHaveBeenCalled();
  });

  test('appleCancelIsSilent', async () => {
    appleSignIn.mockRejectedValue(appleCancel);
    await expect(getSocialCredential('apple', false, null)).rejects.toBeInstanceOf(SocialLoginCancelledError);
  });

  test('maps other Apple native errors to unavailable', async () => {
    const failed = Object.assign(new Error('failed'), { code: 'ERR_REQUEST_FAILED' });
    appleSignIn.mockRejectedValue(failed);
    await expect(getSocialCredential('apple', false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
    await expect(getAppleReauthCode(false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
  });

  test('appleWithoutIdentityTokenIsUnavailable', async () => {
    appleSignIn.mockResolvedValue({ identityToken: null, authorizationCode: 'code' } as never);
    await expect(getSocialCredential('apple', false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
  });

  test('appleReauthReturnsAuthorizationCode', async () => {
    appleSignIn.mockResolvedValue({ identityToken: 'jwt', authorizationCode: 'auth-code' } as never);
    await expect(getAppleReauthCode(false, null)).resolves.toBe('auth-code');
    expect(appleSignIn).toHaveBeenCalledWith({ requestedScopes: [] });
  });

  test('appleReauthDevPathSkipsSheet', async () => {
    await expect(getAppleReauthCode(true, 'dev-1')).resolves.toBe('ok:dev-1');
    expect(appleSignIn).not.toHaveBeenCalled();
  });

  test('appleReauthCancelIsCancelledError', async () => {
    appleSignIn.mockRejectedValue(appleCancel);
    await expect(getAppleReauthCode(false, null)).rejects.toBeInstanceOf(SocialLoginCancelledError);
  });

  test('appleReauthWithoutCodeIsUnavailable', async () => {
    appleSignIn.mockResolvedValue({ identityToken: 'jwt', authorizationCode: null } as never);
    await expect(getAppleReauthCode(false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
  });

  test('appleNotSupportedOnAndroid', async () => {
    await expect(isAppleSignInSupported('android')).resolves.toBe(false);
    expect(appleAvailable).not.toHaveBeenCalled();
  });

  test.each([true, false])('on iOS follows isAvailableAsync (%p)', async (available) => {
    appleAvailable.mockResolvedValue(available);
    await expect(isAppleSignInSupported('ios')).resolves.toBe(available);
  });

  test('appleSignOutAndUnlinkAreNoOps', async () => {
    await signOutSocial('apple', false, null);
    await unlinkSocial('apple', false, null);
    expect(kakaoLogout).not.toHaveBeenCalled();
    expect(kakaoUnlink).not.toHaveBeenCalled();
    expect(GoogleSignin.signOut).not.toHaveBeenCalled();
    expect(GoogleSignin.revokeAccess).not.toHaveBeenCalled();
  });
});

describe('demo', () => {
  test('demoSignOutAndUnlinkAreNoOps', async () => {
    await signOutSocial('demo', false, null);
    await unlinkSocial('demo', false, null);
    expect(kakaoLogout).not.toHaveBeenCalled();
    expect(kakaoUnlink).not.toHaveBeenCalled();
    expect(GoogleSignin.signOut).not.toHaveBeenCalled();
    expect(GoogleSignin.revokeAccess).not.toHaveBeenCalled();
  });
});

test('nativeBuildsHaveNoTossLogin', async () => {
  await expect(getSocialCredential('toss', false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
});
