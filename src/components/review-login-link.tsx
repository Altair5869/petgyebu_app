import { Pressable, StyleSheet, Text } from 'react-native';

import { colors, fonts } from '@/theme';

const LABEL = '심사용 로그인';

type ReviewLoginLinkProps = { expanded: boolean; disabled: boolean; onPress: () => void };

export function ReviewLoginLink({ expanded, disabled, onPress }: ReviewLoginLinkProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={LABEL}
      accessibilityState={{ expanded, disabled }}
      disabled={disabled}
      onPress={onPress}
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
