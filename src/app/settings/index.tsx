import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError, RequestTimeoutError } from '@/api/client';
import type { Me, PetType } from '@/api/types';
import { Button } from '@/components/button';
import { LoadingView, MessageView } from '@/components/message-view';
import { PrivacyPolicyLink } from '@/components/privacy-policy-link';
import { confirm } from '@/lib/confirm';
import { CONNECTION_ERROR, errorMessage } from '@/lib/error-message';
import { SHOW_HEADER_BACK } from '@/lib/header-back';
import { formatWon } from '@/lib/money';
import { currentMonth, monthTitle } from '@/lib/month';
import { PET_LABELS } from '@/lib/pet';
import { useSession } from '@/session/session-provider';
import { SocialLoginCancelledError, SocialLoginUnavailableError } from '@/session/social-login-errors';
import { colors, contentWidth, fonts } from '@/theme';

const PET_TYPES: PetType[] = ['CAT', 'DOG'];
const PROVIDER_LABELS: Record<Me['provider'], string> = {
  KAKAO: '카카오로 로그인됨',
  GOOGLE: 'Google로 로그인됨',
  APPLE: 'Apple로 로그인됨',
  TOSS: '토스로 시작함',
  DEMO: '심사용 계정으로 로그인됨',
};
const DELETE_UNAVAILABLE = '지금은 탈퇴할 수 없어요. 잠시 후 다시 시도해 주세요.';
const DELETE_TIMEOUT = '탈퇴됐는지 확인하지 못했어요. 다시 시도해 주세요.';

type Load = { status: 'loading' } | { status: 'error' } | { status: 'ready'; me: Me; budgetAmount: number | null };
type Busy = 'pet' | 'signOut' | 'delete' | null;

export default function SettingsScreen({ os = Platform.OS }: { os?: typeof Platform.OS }) {
  const { api, signOut, deleteAccount } = useSession();
  const month = currentMonth();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  // Account deletion can end with the session already signed out, which unmounts this screen.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Bumped when a pet save starts and ends; a fetch that overlapped a save may carry a stale pet.
  const petSaves = useRef(0);

  const fetchAll = useCallback(() => {
    const startedAt = petSaves.current;
    Promise.all([api.getMe(), api.getBudget(month)]).then(
      ([me, budget]) => {
        if (!mounted.current) return;
        // An odd count means a save is in flight right now.
        const stalePet = petSaves.current !== startedAt || petSaves.current % 2 === 1;
        setLoad((current) => ({
          status: 'ready',
          me: stalePet && current.status === 'ready' ? { ...me, petType: current.me.petType } : me,
          budgetAmount: budget.amount,
        }));
      },
      () => {
        if (mounted.current) setLoad((current) => (current.status === 'ready' ? current : { status: 'error' }));
      },
    );
  }, [api, month]);

  useFocusEffect(
    useCallback(() => {
      // Clear on focus, not when the load lands, so a later error (e.g. a failed deletion) stays visible.
      setError(null);
      fetchAll();
    }, [fetchAll]),
  );

  function retry() {
    setLoad({ status: 'loading' });
    fetchAll();
  }

  async function changePet(next: PetType) {
    if (load.status !== 'ready' || busy || load.me.petType === next) return;
    const previous = load.me;
    setLoad({ ...load, me: { ...previous, petType: next } });
    setBusy('pet');
    setError(null);
    petSaves.current += 1;
    try {
      await api.putPet(next);
    } catch (e) {
      if (mounted.current) {
        setLoad((current) =>
          current.status === 'ready' ? { ...current, me: { ...current.me, petType: previous.petType } } : current,
        );
        setError(errorMessage(e));
      }
    }
    petSaves.current += 1;
    if (mounted.current) setBusy(null);
  }

  async function handleSignOut(provider: Me['provider']) {
    setBusy('signOut');
    setError(null);
    await signOut(provider);
    if (mounted.current) setBusy(null);
  }

  async function handleDelete(provider: Me['provider']) {
    setBusy('delete');
    setError(null);
    try {
      await deleteAccount(provider);
    } catch (e) {
      // Cancelling the Apple sheet is the user's choice, not a failure.
      if (mounted.current && !(e instanceof SocialLoginCancelledError)) {
        setError(
          e instanceof RequestTimeoutError
            ? DELETE_TIMEOUT
            : e instanceof SocialLoginUnavailableError || (e instanceof ApiError && e.code === 'SOCIAL_LOGIN_UNAVAILABLE')
              ? DELETE_UNAVAILABLE
              : errorMessage(e),
        );
      }
    }
    if (mounted.current) setBusy(null);
  }

  // A second tap while a confirm is open (or a request is running) must not queue another one.
  const confirming = useRef(false);
  async function confirmDelete(provider: Me['provider']) {
    if (confirming.current || busy !== null) return;
    confirming.current = true;
    const accepted = await confirm({
      title: '회원 탈퇴할까요?',
      message: '지출과 예산 기록이 모두 삭제되고 되돌릴 수 없어요.',
      confirmLabel: '탈퇴',
      destructive: true,
    }).finally(() => {
      confirming.current = false;
    });
    if (accepted && mounted.current) await handleDelete(provider);
  }

  if (load.status === 'loading') return <LoadingView />;
  if (load.status === 'error') return <MessageView message={CONNECTION_ERROR} actionLabel="다시 시도" onAction={retry} />;

  const { me, budgetAmount } = load;
  const locked = busy !== null;
  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <Stack.Screen options={{ gestureEnabled: busy !== 'delete', headerBackVisible: SHOW_HEADER_BACK && busy !== 'delete' }} />
      <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>펫</Text>
          <View style={styles.pets}>
            {PET_TYPES.map((type) => (
              <Pressable
                key={type}
                accessibilityRole="radio"
                accessibilityLabel={PET_LABELS[type]}
                accessibilityState={{ selected: me.petType === type, disabled: locked }}
                disabled={locked}
                onPress={() => void changePet(type)}
                style={({ pressed }) => [styles.pet, me.petType === type && styles.petSelected, locked && styles.inactive, pressed && styles.pressed]}>
                <Text style={styles.petLabel}>{PET_LABELS[type]}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{monthTitle(month)} 예산</Text>
          <Text style={styles.amount}>{budgetAmount === null ? '설정 안 됨' : formatWon(budgetAmount)}</Text>
          <Button label="변경" onPress={() => router.push('/settings/budget')} disabled={locked} variant="secondary" />
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>계정</Text>
          <Text style={styles.body}>{PROVIDER_LABELS[me.provider]}</Text>
          {os !== 'web' && (
            <Button label="로그아웃" onPress={() => void handleSignOut(me.provider)} loading={busy === 'signOut'} disabled={locked} variant="secondary" />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="회원 탈퇴"
            disabled={locked}
            onPress={() => void confirmDelete(me.provider)}
            style={({ pressed }) => [styles.dangerTarget, locked && styles.inactive, pressed && styles.pressed]}>
            <Text style={styles.danger}>회원 탈퇴</Text>
          </Pressable>
        </View>
        <PrivacyPolicyLink />
        {error && <Text style={styles.error}>{error}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { ...contentWidth, padding: 24, gap: 24 },
  card: { borderRadius: 24, backgroundColor: colors.surface, padding: 24, gap: 16 },
  sectionTitle: { fontSize: 18, fontFamily: fonts.bold, color: colors.text },
  pets: { flexDirection: 'row', gap: 12 },
  pet: { flex: 1, minHeight: 56, padding: 12, borderRadius: 16, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  petSelected: { borderColor: colors.primary, backgroundColor: colors.secondary },
  petLabel: { fontSize: 17, fontFamily: fonts.bold, color: colors.text, textAlign: 'center' },
  amount: { fontSize: 28, fontFamily: fonts.bold, color: colors.text, fontVariant: ['tabular-nums'] },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, color: colors.muted },
  dangerTarget: { minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center' },
  danger: { fontFamily: fonts.regular, fontSize: 16, color: colors.danger, textAlign: 'center' },
  inactive: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
  error: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.danger, textAlign: 'center' },
});
