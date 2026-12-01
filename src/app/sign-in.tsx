import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Provider } from '@/api/types';
import { AppleSignInButton } from '@/components/apple-sign-in-button';
import { PetImage } from '@/components/pet-image';
import { PrivacyPolicyLink } from '@/components/privacy-policy-link';
import { ReviewLoginForm } from '@/components/review-login-form';
import { ReviewLoginLink } from '@/components/review-login-link';
import { SocialLoginButton } from '@/components/social-login-button';
import { errorMessage } from '@/lib/error-message';
import { useSession } from '@/session/session-provider';
import { isAppleSignInSupported } from '@/session/social-credential';
import { SocialLoginCancelledError } from '@/session/social-login-errors';
import { colors, contentWidth, fonts } from '@/theme';

export default function SignInScreen() {
  const { signIn } = useSession();
  const [pending, setPending] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [appleSupported, setAppleSupported] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const openTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const keyboardUp = useRef(false);

  useEffect(() => {
    let active = true;
    isAppleSignInSupported().then(
      (supported) => active && setAppleSupported(supported),
      () => {},
    );
    return () => {
      active = false;
    };
  }, []);

  // iOS only scrolls the focused password field into view, so the login button below it stays behind
  // the keyboard. Once the keyboard is up, show the whole form. On Android keyboardDidShow arrives
  // before KeyboardAvoidingView shrinks the view, so scroll again when the view's layout changes.
  useEffect(() => {
    if (!reviewOpen) return;
    const show = Keyboard.addListener('keyboardDidShow', () => {
      keyboardUp.current = true;
      scrollRef.current?.scrollToEnd({ animated: true });
    });
    const hide = Keyboard.addListener('keyboardDidHide', () => {
      keyboardUp.current = false;
    });
    return () => {
      show.remove();
      hide.remove();
      keyboardUp.current = false;
    };
  }, [reviewOpen]);

  useEffect(() => () => clearTimeout(openTimer.current), []);

  async function handlePress(provider: Provider, credential?: string) {
    if (pending) return;
    setPending(provider);
    setError(null);
    try {
      await (credential === undefined ? signIn(provider) : signIn(provider, credential));
    } catch (e) {
      // Closing the login window is the user's choice, not a failure.
      if (!(e instanceof SocialLoginCancelledError)) setError(errorMessage(e));
      setPending(null);
    }
  }

  function toggleReview() {
    const next = !reviewOpen;
    setReviewOpen(next);
    clearTimeout(openTimer.current);
    // Keep the password field above the keyboard once the form appears.
    if (next) openTimer.current = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior="padding" style={styles.container}>
        <ScrollView
          ref={scrollRef}
          testID="sign-in-scroll"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.content}
          onLayout={() => keyboardUp.current && scrollRef.current?.scrollToEnd({ animated: true })}>
        <View style={styles.header}>
          <Text style={styles.title}>펫계부</Text>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={styles.petScene}>
            <View style={styles.petBackdrop} />
            <View style={[styles.dot, styles.dotLeft]} />
            <View style={[styles.dot, styles.dotRight]} />
            <View style={styles.cat}>
              <PetImage petType="CAT" petState="STABLE" />
            </View>
            <View style={styles.dog}>
              <PetImage petType="DOG" petState="STABLE" />
            </View>
          </View>
          <View style={styles.copy}>
            <Text style={styles.headline}>{'펫과 함께 쓰는\n작은 소비 기록'}</Text>
            <Text style={styles.subtitle}>한 번의 기록으로, 이번 달 예산을 살펴봐요.</Text>
          </View>
        </View>
        <View style={styles.actions}>
          <Text style={styles.invitation}>함께할 펫을 만나보세요</Text>
          {appleSupported && (
            <AppleSignInButton
              onPress={() => void handlePress('apple')}
              loading={pending === 'apple'}
              disabled={pending !== null}
            />
          )}
          <SocialLoginButton
            provider="kakao"
            onPress={() => void handlePress('kakao')}
            loading={pending === 'kakao'}
            disabled={pending !== null}
          />
          <SocialLoginButton
            provider="google"
            onPress={() => void handlePress('google')}
            loading={pending === 'google'}
            disabled={pending !== null}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <Text style={styles.notice}>만 14세 미만은 가입할 수 없어요.</Text>
          {reviewOpen && (
            <ReviewLoginForm
              onSubmit={(password) => void handlePress('demo', password)}
              loading={pending === 'demo'}
              disabled={pending !== null}
            />
          )}
          <View style={styles.links}>
            <ReviewLoginLink expanded={reviewOpen} disabled={pending !== null} onPress={toggleReview} />
            <PrivacyPolicyLink />
          </View>
        </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  content: { ...contentWidth, flexGrow: 1, padding: 24, gap: 32 },
  header: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  title: { fontSize: 32, fontFamily: fonts.bold, color: colors.text, textAlign: 'center', marginBottom: 8 },
  petScene: { width: '100%', maxWidth: 320, height: 224, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  petBackdrop: { position: 'absolute', width: '92%', height: 164, top: 32, borderRadius: 100, backgroundColor: colors.secondary },
  cat: { transform: [{ translateY: -12 }, { scale: 1.06 }] },
  dog: { transform: [{ translateY: 12 }] },
  dot: { position: 'absolute', backgroundColor: colors.primary, opacity: 0.2 },
  dotLeft: { width: 12, height: 12, borderRadius: 6, top: 28, left: 24 },
  dotRight: { width: 8, height: 8, borderRadius: 4, top: 56, right: 16 },
  copy: { width: '100%', alignItems: 'center', gap: 12, maxWidth: 280 },
  headline: { fontFamily: fonts.bold, fontSize: 24, lineHeight: 34, color: colors.text, textAlign: 'center' },
  subtitle: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24, color: colors.muted, textAlign: 'center' },
  actions: { gap: 12 },
  invitation: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center', marginBottom: 4 },
  error: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.danger, textAlign: 'center' },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center' },
  notice: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center', marginTop: 4 },
});
