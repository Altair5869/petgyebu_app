import { openBrowserAsync } from 'expo-web-browser';
import { Pressable, StyleSheet, Text } from 'react-native';

import { privacyPolicyUrl } from '@/config';
import { colors, fonts } from '@/theme';

const LABEL = '개인정보처리방침';

export function PrivacyPolicyLink() {
  function open() {
    // Rejects only when a browser is already open; that one already shows the page.
    openBrowserAsync(privacyPolicyUrl).catch(() => {});
  }

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={LABEL}
      onPress={open}
      style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
      <Text style={styles.label}>{LABEL}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  target: { minHeight: 48, padding: 12, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center', textDecorationLine: 'underline' },
  pressed: { opacity: 0.8 },
});
