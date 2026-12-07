import { SplashScreen, Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { useEffect } from 'react';

import { LoadingView, MessageView } from '@/components/message-view';
import { apiBaseUrl } from '@/config';
import { CONNECTION_ERROR } from '@/lib/error-message';
import { SHOW_HEADER_BACK } from '@/lib/header-back';
import { SessionProvider, useSession } from '@/session/session-provider';
import { colors, fonts } from '@/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    [fonts.regular]: require('../../assets/fonts/line-seed/LINESeedKR-Rg.ttf'),
    [fonts.bold]: require('../../assets/fonts/line-seed/LINESeedKR-Bd.ttf'),
  });

  useEffect(() => {
    if ((fontsLoaded || fontError) && !apiBaseUrl) SplashScreen.hide();
  }, [fontsLoaded, fontError]);

  // The font is decoration: if it fails to load, text falls back to the system face.
  if (!fontsLoaded && !fontError) return null;

  if (!apiBaseUrl) {
    return <MessageView message="API 주소(EXPO_PUBLIC_API_BASE_URL)가 설정되지 않았어요. .env.local을 확인해 주세요." />;
  }
  return (
    <SessionProvider baseUrl={apiBaseUrl}>
      <RootNavigator />
    </SessionProvider>
  );
}

function RootNavigator() {
  const { state, retry } = useSession();

  useEffect(() => {
    if (state.status !== 'loading') SplashScreen.hide();
  }, [state.status]);

  if (state.status === 'loading') return <LoadingView />;
  if (state.status === 'error') return <MessageView message={CONNECTION_ERROR} actionLabel="다시 시도" onAction={retry} />;

  const stage = state.status === 'signedIn' ? state.stage : null;
  return (
    <Stack screenOptions={{
      headerShown: false,
      headerStyle: { backgroundColor: colors.background },
      headerTintColor: colors.primary,
      headerTitleStyle: { color: colors.text, fontFamily: fonts.bold },
      headerBackTitleStyle: { fontFamily: fonts.regular },
      headerShadowVisible: false,
      headerBackVisible: SHOW_HEADER_BACK ? undefined : false,
      // The web header ignores headerBackVisible and draws a back button unless headerLeft is set.
      headerLeft: SHOW_HEADER_BACK ? undefined : () => null,
      contentStyle: { backgroundColor: colors.background },
    }}>
      <Stack.Protected guard={state.status === 'signedOut'}>
        <Stack.Screen name="sign-in" />
      </Stack.Protected>
      <Stack.Protected guard={stage === 'pet'}>
        <Stack.Screen name="pet" />
      </Stack.Protected>
      <Stack.Protected guard={stage === 'budget'}>
        <Stack.Screen name="budget" />
      </Stack.Protected>
      <Stack.Protected guard={stage === 'ready'}>
        <Stack.Screen name="index" />
        <Stack.Screen name="expenses/new" options={{ headerShown: true, title: '지출 기록', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="expenses/index" options={{ headerShown: true, title: '월별 통계', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="insights" options={{ headerShown: true, title: '이번 주 돌아보기', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="goals" options={{ headerShown: true, title: '카테고리 목표', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="expenses/by-category" options={{ headerShown: true, title: '카테고리 지출', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="expenses/[id]" options={{ headerShown: true, title: '지출 수정', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="settings/index" options={{ headerShown: true, title: '설정', headerBackTitle: '뒤로' }} />
        <Stack.Screen name="settings/budget" options={{ headerShown: true, title: '예산 변경', headerBackTitle: '뒤로' }} />
      </Stack.Protected>
    </Stack>
  );
}
