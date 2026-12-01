import { User } from '@apps-in-toss/web-framework';

import * as native from '@/session/social-credential';
import * as web from '@/session/social-credential.web';
import { SocialLoginUnavailableError } from '@/session/social-login-errors';

jest.mock('@apps-in-toss/web-framework', () => ({ User: { createAnonymousKeyAuthCode: jest.fn() } }));
jest.mock('@react-native-seoul/kakao-login', () => ({ login: jest.fn(), logout: jest.fn(), unlink: jest.fn() }));
jest.mock('@react-native-google-signin/google-signin', () => ({ GoogleSignin: {} }));
jest.mock('expo-apple-authentication', () => ({ signInAsync: jest.fn(), isAvailableAsync: jest.fn() }));

const createCode = jest.mocked(User.createAnonymousKeyAuthCode);

beforeEach(() => createCode.mockReset());

test('returnsAFreshAuthCodeEachCall', async () => {
  createCode.mockResolvedValueOnce({ code: 'c1', expiresIn: 300 } as never);
  createCode.mockResolvedValueOnce({ code: 'c2', expiresIn: 300 } as never);
  expect(await web.getSocialCredential('toss', false, null)).toBe('c1');
  expect(await web.getSocialCredential('toss', false, null)).toBe('c2');
  expect(createCode).toHaveBeenCalledTimes(2);
});

test('usesFakeIdInDevBuilds', async () => {
  expect(await web.getSocialCredential('toss', true, 'web1')).toBe('ok:web1');
  expect(createCode).not.toHaveBeenCalled();
});

test('sdkFailureIsUnavailable', async () => {
  createCode.mockRejectedValueOnce(new Error('boom'));
  await expect(web.getSocialCredential('toss', false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
});

test.each([[''], [undefined]])('emptyCodeIsUnavailable(%p)', async (code) => {
  createCode.mockResolvedValueOnce({ code, expiresIn: 300 } as never);
  await expect(web.getSocialCredential('toss', false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
  expect(createCode).toHaveBeenCalledTimes(1);
});

test('otherProvidersAreUnavailable', async () => {
  await expect(web.getSocialCredential('kakao', false, null)).rejects.toBeInstanceOf(SocialLoginUnavailableError);
});

test('signOutUnlinkAndAppleReauthAreInert', async () => {
  await expect(web.signOutSocial('toss')).resolves.toBeUndefined();
  await expect(web.unlinkSocial('toss')).resolves.toBeUndefined();
  await expect(web.getAppleReauthCode()).rejects.toBeInstanceOf(SocialLoginUnavailableError);
});

test('exportsTheSameNamesAsNative', () => {
  expect(Object.keys(web)).toEqual(expect.arrayContaining(Object.keys(native)));
});

test('appleSignInIsNeverSupported', async () => {
  await expect(web.isAppleSignInSupported()).resolves.toBe(false);
});
