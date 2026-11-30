import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from 'expo-apple-authentication';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

type AppleSignInButtonProps = {
  onPress: () => void;
  loading: boolean;
  disabled: boolean;
};

// Apple requires its system button, so only the size and corner radius are ours.
export function AppleSignInButton({ onPress, loading, disabled }: AppleSignInButtonProps) {
  const inactive = disabled || loading;
  return (
    <View style={inactive && styles.inactive} pointerEvents={inactive ? 'none' : 'auto'}>
      {loading ? (
        <View
          accessible
          accessibilityRole="button"
          accessibilityLabel="Apple로 로그인"
          accessibilityState={{ disabled: true, busy: true }}
          style={[styles.button, styles.loading]}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : (
        <AppleAuthenticationButton
          buttonType={AppleAuthenticationButtonType.SIGN_IN}
          buttonStyle={AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={16}
          style={styles.button}
          onPress={() => {
            if (!inactive) onPress();
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  button: { width: '100%', height: 56 },
  loading: { borderRadius: 16, backgroundColor: '#000000', alignItems: 'center', justifyContent: 'center' },
  inactive: { opacity: 0.4 },
});
