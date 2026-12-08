import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { rowLabel, type BatchRow } from '@/lib/photo-batch';
import { scanItemLabel } from '@/lib/photo-scan';
import { colors, fonts } from '@/theme';

type Props = {
  rows: BatchRow[];
  editingIndex: number | null;
  // Saving or closing: nothing can change.
  disabled: boolean;
  saving: boolean;
  onToggle: (index: number) => void;
  onEdit: (index: number) => void;
  onSave: () => void;
};

export function PhotoBatchList({ rows, editingIndex, disabled, saving, onToggle, onEdit, onSave }: Props) {
  const count = rows.filter((row) => row.checked).length;
  const blocked = disabled || count === 0 || editingIndex !== null;

  return (
    <View style={styles.list}>
      {rows.map((row, index) => (
        <View key={index} style={[styles.row, index === editingIndex && styles.editing]}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: row.checked, disabled }}
            accessibilityLabel={rowLabel(row)}
            disabled={disabled}
            onPress={() => onToggle(index)}
            style={styles.target}>
            <View style={[styles.box, row.checked && styles.boxChecked]}>
              {row.checked && (
                <Text accessible={false} importantForAccessibility="no" aria-hidden style={styles.mark}>
                  ✓
                </Text>
              )}
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${rowLabel(row)} 고치기`}
            disabled={disabled}
            onPress={() => onEdit(index)}
            style={styles.body}>
            <Text style={styles.text}>{scanItemLabel(row.item)}</Text>
            {row.item.dateEstimated && <Text style={styles.estimated}>날짜 추정</Text>}
          </Pressable>
        </View>
      ))}
      <Button label={`선택한 ${count}건 저장`} onPress={onSave} disabled={blocked} loading={saving} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  editing: { borderColor: colors.primary, borderWidth: 2 },
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  mark: { color: colors.surface, fontFamily: fonts.bold, fontSize: 14, lineHeight: 18 },
  body: { flex: 1, gap: 4, minHeight: 44, justifyContent: 'center' },
  text: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.text },
  estimated: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
});
