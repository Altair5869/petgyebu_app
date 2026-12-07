import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PhotoScanItem } from '@/api/types';
import { Button } from '@/components/button';
import { PHOTO_PICKER_AVAILABLE, pickPhoto, type PhotoSource } from '@/lib/photo-picker';
import { hasSeenPhotoNotice, markPhotoNoticeSeen } from '@/lib/photo-notice';
import { photoScanErrorMessage, scanItemLabel } from '@/lib/photo-scan';
import { useSession } from '@/session/session-provider';
import { colors, fonts } from '@/theme';

type Step = 'idle' | 'notice' | 'choose' | 'scanning';

type Props = {
  // `total` is how many items the photo held, so the screen knows whether to stay after saving.
  onFill: (item: PhotoScanItem, index: number, total: number) => void;
  savedIndexes: ReadonlySet<number>;
  disabled: boolean;
  onScanningChange: (scanning: boolean) => void;
};

export function PhotoFillPanel({ onFill, savedIndexes, disabled, onScanningChange }: Props) {
  const { api } = useSession();
  const [step, setStep] = useState<Step>('idle');
  const [items, setItems] = useState<PhotoScanItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  if (!PHOTO_PICKER_AVAILABLE) return null;

  const scanning = step === 'scanning';

  async function start() {
    if (scanning || disabled) return;
    setMessage(null);
    const seen = await hasSeenPhotoNotice();
    if (mounted.current) setStep(seen ? 'choose' : 'notice');
  }

  async function confirmNotice() {
    await markPhotoNoticeSeen();
    if (mounted.current) setStep('choose');
  }

  async function scan(source: PhotoSource) {
    setStep('scanning');
    onScanningChange(true);
    try {
      const photo = await pickPhoto(source);
      if (!mounted.current) return;
      if (!photo) {
        setStep('idle');
        onScanningChange(false);
        return;
      }
      const result = await api.scanExpensePhoto(photo.base64, photo.mediaType);
      if (!mounted.current) return;
      setItems(result.items);
      if (result.items.length === 0) setMessage('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
      else if (result.items.length === 1) {
        setMessage('사진에서 가져왔어요. 맞는지 확인해 주세요');
        onFill(result.items[0], 0, 1);
      }
    } catch (e) {
      if (!mounted.current) return;
      setItems([]);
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
        disabled={disabled || scanning}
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
          <Button label="촬영하기" onPress={() => void scan('camera')} />
        </View>
      )}
      {scanning && <Text style={styles.text}>사진을 읽고 있어요</Text>}
      {message && <Text style={styles.text}>{message}</Text>}
      {items.length > 1 &&
        items.map((item, index) => (
          <Pressable
            key={index}
            accessibilityRole="button"
            accessibilityLabel={scanItemLabel(item)}
            disabled={disabled || scanning}
            onPress={() => onFill(item, index, items.length)}
            style={styles.row}>
            <Text style={styles.text}>{scanItemLabel(item)}</Text>
            {savedIndexes.has(index) && <Text style={styles.saved}>저장됨</Text>}
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  box: { gap: 8, padding: 16, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  saved: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
});
