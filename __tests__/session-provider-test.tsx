import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';

import { REQUEST_TIMEOUT_MS, type TokenStore } from '@/api/client';
import { SessionProvider, useSession } from '@/session/session-provider';
import { getAppleReauthCode, getSocialCredential } from '@/session/social-credential';
import { SocialLoginCancelledError } from '@/session/social-login-errors';

jest.mock('expo-secure-store', () => ({}));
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
jest.mock('@/session/social-credential', () => {
  const actual = jest.requireActual('@/session/social-credential');
  return {
    ...actual,
    getAppleReauthCode: jest.fn(actual.getAppleReauthCode),
    getSocialCredential: jest.fn(actual.getSocialCredential),
  };
});
jest.mock('@/config', () => ({
  devLoginId: 'test-user',
  kakaoNativeAppKey: null,
  googleIosClientId: null,
  googleWebClientId: null,
}));

type Handler = (url: string) => Response | Promise<Response>;

function jsonResponse(status: number, body?: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

let handler: Handler;
let bodies: Record<string, string | undefined>;
beforeEach(() => {
  bodies = {};
  globalThis.fetch = jest.fn((url: string, init?: RequestInit) => {
    bodies[url] = init?.body as string | undefined;
    return Promise.resolve(handler(url));
  }) as unknown as typeof fetch;
});

function storeWith(token: string | null) {
  return {
    getRefreshToken: jest.fn(async () => token),
    setRefreshToken: jest.fn(async () => {}),
    clear: jest.fn(async () => {}),
  } satisfies TokenStore;
}

function Probe() {
  const { state, signIn, refreshStage, retry, signOut, deleteAccount } = useSession();
  const [deleteError, setDeleteError] = useState('');
  const [signInError, setSignInError] = useState('');
  return (
    <>
      <Text>{state.status === 'signedIn' ? `signedIn:${state.stage}` : state.status}</Text>
      <Text>{state.status === 'signedIn' && state.home ? `home:${state.home.month}` : 'no home'}</Text>
      <Pressable onPress={retry}>
        <Text>retry</Text>
      </Pressable>
      <Pressable onPress={() => signIn('kakao')}>
        <Text>signIn</Text>
      </Pressable>
      <Pressable onPress={() => signIn('toss').catch(() => setSignInError('toss failed'))}>
        <Text>signInToss</Text>
      </Pressable>
      <Pressable onPress={() => signIn('demo', 'typed-secret').catch(() => setSignInError('demo failed'))}>
        <Text>signInDemo</Text>
      </Pressable>
      <Pressable onPress={() => signIn('demo', '').catch((e) => setSignInError(`demo error:${e.message}`))}>
        <Text>signInDemoEmpty</Text>
      </Pressable>
      <Pressable onPress={() => signOut('DEMO')}>
        <Text>signOutDemo</Text>
      </Pressable>
      <Text>{signInError}</Text>
      <Pressable onPress={() => refreshStage()}>
        <Text>refresh</Text>
      </Pressable>
      <Pressable onPress={() => signOut('KAKAO')}>
        <Text>signOut</Text>
      </Pressable>
      <Pressable onPress={() => signOut('APPLE')}>
        <Text>signOutApple</Text>
      </Pressable>
      <Pressable onPress={() => deleteAccount('GOOGLE').catch(() => setDeleteError('delete failed'))}>
        <Text>delete</Text>
      </Pressable>
      <Pressable onPress={() => deleteAccount('APPLE').catch((e) => setDeleteError(`apple delete failed:${e?.code ?? e?.name}`))}>
        <Text>deleteApple</Text>
      </Pressable>
      <Pressable onPress={() => deleteAccount('KAKAO').catch(() => setDeleteError('delete failed'))}>
        <Text>deleteKakao</Text>
      </Pressable>
      <Pressable onPress={() => deleteAccount('DEMO').catch(() => setDeleteError('delete failed'))}>
        <Text>deleteDemo</Text>
      </Pressable>
      <Text>{deleteError}</Text>
    </>
  );
}

async function renderSession(store: TokenStore) {
  await render(
    <SessionProvider baseUrl="http://api.test/api/v1" tokenStore={store}>
      <Probe />
    </SessionProvider>,
  );
}

const TOKENS = { accessToken: 'a1', refreshToken: 'r1', accessExpiresInSeconds: 900 };

test('is signed out without a stored refresh token', async () => {
  handler = () => {
    throw new Error('should not call the server');
  };
  await renderSession(storeWith(null));

  await screen.findByText('signedOut');
});

const HOME = {
  month: '2026-10',
  petType: 'CAT',
  petState: 'STABLE',
  budgetAmount: 300000,
  spentAmount: 0,
  usagePercent: 0,
  budgetBalanceAmount: 300000,
};

test('boots with the refresh and one /home request, and keeps the home response', async () => {
  const urls: string[] = [];
  handler = (url) => {
    urls.push(url);
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    return jsonResponse(200, HOME);
  };
  await renderSession(storeWith('r0'));

  await screen.findByText('signedIn:ready');
  screen.getByText('home:2026-10');
  expect(urls).toEqual(['http://api.test/api/v1/auth/refresh', 'http://api.test/api/v1/home']);
});

test('goes to the pet stage when /home asks for a pet', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'PET_REQUIRED' });
  };
  await renderSession(storeWith('r0'));

  await screen.findByText('signedIn:pet');
  screen.getByText('no home');
});

test('goes to the budget stage when /home asks for the current month budget', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'BUDGET_REQUIRED' });
  };
  await renderSession(storeWith('r0'));

  await screen.findByText('signedIn:budget');
  screen.getByText('no home');
});

test('an unexpected /home conflict shows the retry screen instead of guessing a stage', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'SOMETHING_ELSE' });
  };
  await renderSession(storeWith('r0'));

  await screen.findByText('error');
});

test('signs out and clears the token when the refresh token is rejected', async () => {
  handler = () => jsonResponse(401, { code: 'UNAUTHORIZED' });
  const store = storeWith('r0');
  await renderSession(store);

  await screen.findByText('signedOut');
  expect(store.clear).toHaveBeenCalled();
});

test('shows an error and keeps the token when the server is unreachable', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    throw new TypeError('Network request failed');
  };
  const store = storeWith('r0');
  await renderSession(store);

  await screen.findByText('error');
  expect(store.clear).not.toHaveBeenCalled();
});

test('a session restore that times out shows the retry screen and keeps the token', async () => {
  jest.useFakeTimers();
  try {
    globalThis.fetch = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    ) as unknown as typeof fetch;
    const store = storeWith('r0');
    await renderSession(store);

    await act(async () => {
      await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    });
    await screen.findByText('error');
    expect(store.clear).not.toHaveBeenCalled();
  } finally {
    jest.useRealTimers();
  }
});

test('retry reboots the session after a network failure', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    throw new TypeError('Network request failed');
  };
  await renderSession(storeWith('r0'));
  await screen.findByText('error');

  handler = (url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'PET_REQUIRED' });
  };
  await fireEvent.press(screen.getByText('retry'));

  await screen.findByText('signedIn:pet');
});

test('signIn logs in with the dev credential and resolves the stage', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/login/kakao')) return jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'PET_REQUIRED' });
  };
  await renderSession(storeWith(null));
  await screen.findByText('signedOut');

  await fireEvent.press(screen.getByText('signIn'));

  await screen.findByText('signedIn:pet');
  const body = bodies['http://api.test/api/v1/auth/login/kakao'];
  expect(JSON.parse(body as string).credential).toBe('ok:test-user');
});

test('tossSignInRequestsAFreshCodeOnRetry', async () => {
  let fail = true;
  handler = (url) => {
    if (url.endsWith('/auth/login/toss')) return fail ? jsonResponse(500) : jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'PET_REQUIRED' });
  };
  jest.mocked(getSocialCredential).mockResolvedValueOnce('c1').mockResolvedValueOnce('c2');
  await renderSession(storeWith(null));
  await screen.findByText('signedOut');

  await fireEvent.press(screen.getByText('signInToss'));
  await screen.findByText('toss failed');
  expect(JSON.parse(bodies['http://api.test/api/v1/auth/login/toss'] as string)).toEqual({ credential: 'c1' });

  fail = false;
  await fireEvent.press(screen.getByText('signInToss'));
  await screen.findByText('signedIn:pet');
  expect(JSON.parse(bodies['http://api.test/api/v1/auth/login/toss'] as string)).toEqual({ credential: 'c2' });
});

test('demoSignInSendsPasswordAsIs', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/login/demo')) return jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'PET_REQUIRED' });
  };
  await renderSession(storeWith(null));
  await screen.findByText('signedOut');

  // devLoginId is set in this file's config mock and __DEV__ is true, yet demo must not use `ok:`.
  await fireEvent.press(screen.getByText('signInDemo'));

  await screen.findByText('signedIn:pet');
  expect(JSON.parse(bodies['http://api.test/api/v1/auth/login/demo'] as string)).toEqual({ credential: 'typed-secret' });
});

test('demo sign-in without a password throws before any request', async () => {
  const urls: string[] = [];
  handler = (url) => {
    urls.push(url);
    return jsonResponse(500);
  };
  await renderSession(storeWith(null));
  await screen.findByText('signedOut');

  await fireEvent.press(screen.getByText('signInDemoEmpty'));

  await screen.findByText('demo error:demo password required');
  expect(urls).toHaveLength(0);
});

test('refreshStage re-resolves the stage from the server', async () => {
  handler = (url) => {
    if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
    return jsonResponse(409, { code: 'PET_REQUIRED' });
  };
  await renderSession(storeWith('r0'));
  await screen.findByText('signedIn:pet');

  handler = () => jsonResponse(200, HOME);
  await fireEvent.press(screen.getByText('refresh'));

  await screen.findByText('signedIn:ready');
  screen.getByText('home:2026-10');
});

describe('leaving the session', () => {
  async function signedIn() {
    handler = (url) => {
      if (url.endsWith('/auth/refresh')) return jsonResponse(200, TOKENS);
      return jsonResponse(409, { code: 'PET_REQUIRED' });
    };
    const store = storeWith('r0');
    await renderSession(store);
    await screen.findByText('signedIn:pet');
    return store;
  }

  test('signOut calls the server logout, clears the token and signs out', async () => {
    const store = await signedIn();
    const urls: string[] = [];
    handler = (url) => {
      urls.push(url);
      return jsonResponse(204);
    };

    await fireEvent.press(screen.getByText('signOut'));

    await screen.findByText('signedOut');
    expect(urls).toContain('http://api.test/api/v1/auth/logout');
    expect(store.clear).toHaveBeenCalled();
  });

  test('deleteAccount keeps the session and throws when the server fails', async () => {
    const store = await signedIn();
    handler = () => jsonResponse(500, { code: 'INTERNAL' });

    await fireEvent.press(screen.getByText('delete'));

    await screen.findByText('delete failed');
    expect(screen.getByText('signedIn:pet')).toBeTruthy();
    expect(store.clear).not.toHaveBeenCalled();
  });

  test('deleteAccount signs out after the server answers 204', async () => {
    const store = await signedIn();
    handler = () => jsonResponse(204);

    await fireEvent.press(screen.getByText('delete'));

    await screen.findByText('signedOut');
    expect(store.clear).toHaveBeenCalled();
  });

  test('deleteAccount does not sign in again by itself', async () => {
    await signedIn();
    handler = () => jsonResponse(204);
    (getSocialCredential as jest.Mock).mockClear();
    const requestsBefore = (globalThis.fetch as jest.Mock).mock.calls.length;

    await fireEvent.press(screen.getByText('delete'));
    await screen.findByText('signedOut');
    await act(async () => {});

    expect(screen.getByText('signedOut')).toBeTruthy();
    expect(getSocialCredential).not.toHaveBeenCalled();
    const urls = (globalThis.fetch as jest.Mock).mock.calls.slice(requestsBefore).map(([url]) => String(url));
    expect(urls.filter((url) => url.includes('/auth/') && !url.includes('/logout'))).toEqual([]);
  });

  test('deleteAccount ends the session without throwing when the delete and the refresh both answer 401', async () => {
    const store = await signedIn();
    handler = () => jsonResponse(401, { code: 'UNAUTHORIZED' });

    await fireEvent.press(screen.getByText('delete'));

    await screen.findByText('signedOut');
    expect(screen.queryByText('delete failed')).toBeNull();
    expect(store.clear).toHaveBeenCalled();
  });

  test('deleteAccount ends the session without throwing when no refresh token is stored', async () => {
    const store = await signedIn();
    store.getRefreshToken.mockResolvedValue(null);
    handler = () => jsonResponse(401, { code: 'UNAUTHORIZED' });

    await fireEvent.press(screen.getByText('delete'));

    await screen.findByText('signedOut');
    expect(screen.queryByText('delete failed')).toBeNull();
    expect(store.clear).toHaveBeenCalled();
  });

  test('appleDeleteSendsReauthCode', async () => {
    const store = await signedIn();
    handler = () => jsonResponse(204);

    await fireEvent.press(screen.getByText('deleteApple'));

    await screen.findByText('signedOut');
    expect(JSON.parse(bodies['http://api.test/api/v1/users/me'] as string)).toEqual({
      appleAuthorizationCode: 'ok:test-user',
    });
    expect(store.clear).toHaveBeenCalled();
  });

  test('appleDeleteCancelDoesNotCallApi', async () => {
    await signedIn();
    jest.mocked(getAppleReauthCode).mockRejectedValueOnce(new SocialLoginCancelledError());
    const urls: string[] = [];
    handler = (url) => {
      urls.push(url);
      return jsonResponse(204);
    };

    await fireEvent.press(screen.getByText('deleteApple'));

    await screen.findByText('apple delete failed:SocialLoginCancelledError');
    expect(urls).toEqual([]);
    expect(screen.getByText('signedIn:pet')).toBeTruthy();
  });

  test('kakaoDeleteDoesNotReauth', async () => {
    await signedIn();
    jest.mocked(getAppleReauthCode).mockClear();
    handler = () => jsonResponse(204);

    await fireEvent.press(screen.getByText('deleteKakao'));

    await screen.findByText('signedOut');
    expect(getAppleReauthCode).not.toHaveBeenCalled();
    expect(bodies['http://api.test/api/v1/users/me']).toBeUndefined();
  });

  test('demoDeleteSkipsReauthAndSdks', async () => {
    const store = await signedIn();
    jest.mocked(getAppleReauthCode).mockClear();
    const urls: string[] = [];
    handler = (url) => {
      urls.push(url);
      return jsonResponse(204);
    };
    const g = globalThis as { __DEV__?: boolean };
    const dev = g.__DEV__;
    g.__DEV__ = false;
    try {
      await fireEvent.press(screen.getByText('deleteDemo'));
      await screen.findByText('signedOut');
      expect(getAppleReauthCode).not.toHaveBeenCalled();
      expect(urls).toEqual(['http://api.test/api/v1/users/me']);
      expect(bodies['http://api.test/api/v1/users/me']).toBeUndefined();
      expect(store.clear).toHaveBeenCalled();
      const kakao = require('@react-native-seoul/kakao-login') as Record<string, jest.Mock>;
      const { GoogleSignin } = require('@react-native-google-signin/google-signin') as {
        GoogleSignin: Record<string, jest.Mock>;
      };
      expect(kakao.unlink).not.toHaveBeenCalled();
      expect(GoogleSignin.revokeAccess).not.toHaveBeenCalled();
    } finally {
      g.__DEV__ = dev;
    }
  });

  test('appleReauthFailedKeepsSession', async () => {
    const store = await signedIn();
    handler = () => jsonResponse(400, { code: 'APPLE_REAUTH_FAILED' });

    await fireEvent.press(screen.getByText('deleteApple'));

    await screen.findByText('apple delete failed:APPLE_REAUTH_FAILED');
    expect(screen.getByText('signedIn:pet')).toBeTruthy();
    expect(store.clear).not.toHaveBeenCalled();
  });

  test('signOut reaches signedOut when the logout request fails and the store cannot clear', async () => {
    const store = await signedIn();
    store.clear.mockRejectedValueOnce(new Error('keychain failed'));
    handler = () => {
      throw new TypeError('Network request failed');
    };

    await fireEvent.press(screen.getByText('signOut'));

    await screen.findByText('signedOut');
  });

  test('toProviderMapsDemo: signing out a demo account leaves every SDK alone', async () => {
    await signedIn();
    handler = () => jsonResponse(204);
    const g = globalThis as { __DEV__?: boolean };
    const dev = g.__DEV__;
    g.__DEV__ = false;
    try {
      await fireEvent.press(screen.getByText('signOutDemo'));
      await screen.findByText('signedOut');
      const kakao = require('@react-native-seoul/kakao-login') as Record<string, jest.Mock>;
      const { GoogleSignin } = require('@react-native-google-signin/google-signin') as {
        GoogleSignin: Record<string, jest.Mock>;
      };
      expect(kakao.logout).not.toHaveBeenCalled();
      expect(GoogleSignin.signOut).not.toHaveBeenCalled();
    } finally {
      g.__DEV__ = dev;
    }
  });

  test('signing out an Apple account leaves the Kakao and Google SDKs alone', async () => {
    await signedIn();
    handler = () => jsonResponse(204);
    const g = globalThis as { __DEV__?: boolean };
    const dev = g.__DEV__;
    g.__DEV__ = false;
    try {
      await fireEvent.press(screen.getByText('signOutApple'));
      await screen.findByText('signedOut');
      const kakao = require('@react-native-seoul/kakao-login') as Record<string, jest.Mock>;
      const { GoogleSignin } = require('@react-native-google-signin/google-signin') as {
        GoogleSignin: Record<string, jest.Mock>;
      };
      expect(kakao.logout).not.toHaveBeenCalled();
      expect(GoogleSignin.signOut).not.toHaveBeenCalled();
    } finally {
      g.__DEV__ = dev;
    }
  });

  describe.each([
    ['signOut', 'logout', 'kakao'],
    ['delete', 'revokeAccess', 'google'],
  ] as const)('%s while the native SDK never answers', (button, method, sdk) => {
    test('still reaches signedOut', async () => {
      const never = () => new Promise<void>(() => {});
      const mock = (
        sdk === 'kakao'
          ? (require('@react-native-seoul/kakao-login') as Record<string, jest.Mock>)
          : (require('@react-native-google-signin/google-signin') as { GoogleSignin: Record<string, jest.Mock> })
              .GoogleSignin
      )[method];
      mock.mockImplementationOnce(never);
      await signedIn();
      handler = () => jsonResponse(204);
      // Fake-login mode skips the SDK, so turn dev mode off to exercise the real path.
      const g = globalThis as { __DEV__?: boolean };
      const dev = g.__DEV__;
      g.__DEV__ = false;
      try {
        await fireEvent.press(screen.getByText(button));
        await screen.findByText('signedOut');
        expect(mock).toHaveBeenCalled();
      } finally {
        g.__DEV__ = dev;
      }
    });
  });
});
