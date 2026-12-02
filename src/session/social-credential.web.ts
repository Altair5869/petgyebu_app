import { User } from '@apps-in-toss/web-framework';

import type { Provider } from '@/api/types';
import { devLoginId } from '@/config';

import { SocialLoginUnavailableError } from './social-login-errors';

// Web build of social-credential.ts for the Apps in Toss mini app: the only login is the Toss auth code.
export async function getSocialCredential(
  provider: Exclude<Provider, 'demo'>,
  isDev: boolean = __DEV__,
  devId: string | null = devLoginId,
): Promise<string> {
  if (isDev && devId) return `ok:${devId}`;
  if (provider !== 'toss') throw new SocialLoginUnavailableError(provider);
  let code: string | undefined;
  try {
    // Each code is single use and short lived, so a fresh one is requested on every attempt.
    code = (await User.createAnonymousKeyAuthCode())?.code;
  } catch {
    throw new SocialLoginUnavailableError(provider);
  }
  if (!code) throw new SocialLoginUnavailableError(provider);
  return code;
}

// There is no Apple login on the web build.
export async function isAppleSignInSupported(_os?: string): Promise<boolean> {
  return false;
}

export function hasGoogleClientIds(_os?: string): boolean {
  return false;
}

export async function getAppleReauthCode(): Promise<string> {
  throw new SocialLoginUnavailableError('apple');
}

// Toss has no SDK session to end or unlink; the server settles both.
export async function signOutSocial(_provider?: Provider): Promise<void> {}

export async function unlinkSocial(_provider?: Provider): Promise<void> {}
