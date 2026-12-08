import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { PhotoScanItem } from '@/api/types';
import { Button } from '@/components/button';
import { PHOTO_PICKER_AVAILABLE, pickPhoto, type PhotoSource } from '@/lib/photo-picker';
import { hasSeenPhotoNotice, markPhotoNoticeSeen } from '@/lib/photo-notice';
import { photoScanErrorMessage } from '@/lib/photo-scan';
import { useSession } from '@/session/session-provider';
import { colors, fonts } from '@/theme';

type Step = 'idle' | 'notice' | 'choose' | 'picking' | 'scanning';

type Props = {
  // The photo held exactly one item: it goes straight into the form.
  onFill: (item: PhotoScanItem, index: number, total: number) => void;
  // The photo held several items: the screen lists them for one batch save.
  onResults: (items: PhotoScanItem[]) => void;
  disabled: boolean;
  onScanningChange: (scanning: boolean) => void;
  // A new photo was picked: the previous results no longer apply.
  onNewScan: () => void;
};

export function PhotoFillPanel({ onFill, onResults, disabled, onScanningChange, onNewScan }: Props) {
  const { api } = useSession();
  const [step, setStep] = useState<Step>('idle');
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useRef(true);
  // Each scan gets an id; cancelling bumps it so a late response from the older scan is ignored.
  const scanId = useRef(0);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (!PHOTO_PICKER_AVAILABLE) return null;

  const busy = step === 'picking' || step === 'scanning';

  async function start() {
    if (busy || disabled) return;
    setMessage(null);
    const seen = await hasSeenPhotoNotice();
    if (mounted.current) setStep(seen ? 'choose' : 'notice');
  }

  async function confirmNotice() {
    try {
      await markPhotoNoticeSeen();
    } catch {
      // Could not remember it: carry on, the notice just shows again next time.
    }
    if (mounted.current) setStep('choose');
  }

  function cancelScan() {
    scanId.current += 1;
    setStep('idle');
    onScanningChange(false);
  }

  async function scan(source: PhotoSource) {
    const id = ++scanId.current;
    setStep('picking');
    onScanningChange(true);
    try {
      const photo = await pickPhoto(source);
      if (!mounted.current || id !== scanId.current) return;
      if (!photo) {
        setStep('idle');
        onScanningChange(false);
        return;
      }
      setMessage(null);
      setStep('scanning');
      onNewScan();
      const result = await api.scanExpensePhoto(photo.base64, photo.mediaType);
      if (!mounted.current || id !== scanId.current) return;
      if (result.items.length === 0) setMessage('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
      else if (result.items.length === 1) {
        setMessage('사진에서 가져왔어요. 맞는지 확인해 주세요');
        onFill(result.items[0], 0, 1);
      } else onResults(result.items);
    } catch (e) {
      if (!mounted.current || id !== scanId.current) return;
      setMessage(photoScanErrorMessage(e));
    }
    setStep('idle');
    onScanningChange(false);
  }

  return (
    <View style={styles.panel}>
      <Button
        label="사진으로 채우기"
        variant="secondary"
        onPress={() => void start()}
        disabled={disabled || busy}
      />
      {step === 'notice' && (
        <View style={styles.box}>
          <Text style={styles.text}>사진은 지출을 읽기 위해 Anthropic(미국)으로 보내고 저장하지 않아요</Text>
          <Button label="확인" onPress={() => void confirmNotice()} />
          <Button label="취소" variant="secondary" onPress={() => setStep('idle')} />
        </View>
      )}
      {step === 'choose' && (
        <View style={styles.box}>
          <Button label="앨범에서 고르기" onPress={() => void scan('album')} />
          <Button label="사진 찍기" onPress={() => void scan('camera')} />
          <Button label="취소" variant="secondary" onPress={() => setStep('idle')} />
        </View>
      )}
      {step === 'scanning' && (
        <View style={styles.box}>
          <Text style={styles.text}>사진을 읽고 있어요</Text>
          <Button label="취소" variant="secondary" onPress={cancelScan} />
        </View>
      )}
      {message && <Text style={styles.text}>{message}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  box: { gap: 8, padding: 16, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.text },
});
