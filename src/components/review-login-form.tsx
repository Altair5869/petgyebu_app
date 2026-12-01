import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { Button } from '@/components/button';
import { colors, fonts } from '@/theme';

type ReviewLoginFormProps = {
  onSubmit: (password: string) => void;
  loading: boolean;
  disabled: boolean;
};

export function ReviewLoginForm({ onSubmit, loading, disabled }: ReviewLoginFormProps) {
  const [password, setPassword] = useState('');
  const trimmed = password.trim();

  function submit() {
    if (trimmed) onSubmit(trimmed);
  }

  return (
    <View style={styles.form}>
      <Text style={styles.notice}>앱 심사용 계정이에요. 비밀번호가 있을 때만 쓸 수 있어요.</Text>
      <TextInput
        accessibilityLabel="심사용 비밀번호"
        secureTextEntry
        autoComplete="off"
        autoCorrect={false}
        autoCapitalize="none"
        textContentType="none"
        returnKeyType="go"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
        editable={!disabled && !loading}
        selectionColor={colors.primary}
        style={styles.input}
      />
      <Button label="로그인" onPress={submit} loading={loading} disabled={disabled || !trimmed} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12 },
  notice: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, textAlign: 'center' },
  input: {
    minHeight: 56,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.muted,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    fontFamily: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
});
