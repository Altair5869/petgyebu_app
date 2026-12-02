import type { ConfirmOptions } from './confirm';

// Browsers (and the Apps in Toss WebView) show their own OK/Cancel dialog; react-native-web's Alert.alert does nothing.
export function confirm({ title, message }: ConfirmOptions): Promise<boolean> {
  return Promise.resolve(window.confirm(message ? `${title}\n\n${message}` : title));
}
