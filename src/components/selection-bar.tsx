import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/button';
import { LIMIT_MESSAGE } from '@/hooks/use-expense-selection';
import { colors, fonts } from '@/theme';

type Props = {
  count: number;
  limitHit: boolean;
  allSelected: boolean;
  deleting: boolean;
  onSelectAll: () => void;
  onClearAll: () => void;
  onCancel: () => void;
  onDelete: () => void;
};

export function SelectionBar({ count, limitHit, allSelected, deleting, onSelectAll, onClearAll, onCancel, onDelete }: Props) {
  return (
    <View style={styles.bar}>
      <View style={styles.top}>
        <View style={styles.half}>
          <Button
            variant="secondary"
            label={allSelected ? '전체 해제' : '전체 선택'}
            onPress={allSelected ? onClearAll : onSelectAll}
            disabled={deleting}
          />
        </View>
        <View style={styles.half}>
          <Button variant="secondary" label="취소" onPress={onCancel} disabled={deleting} />
        </View>
      </View>
      {limitHit && <Text accessibilityLiveRegion="polite" style={styles.limit}>{LIMIT_MESSAGE}</Text>}
      <Button label={`${count}건 삭제`} onPress={onDelete} disabled={count === 0} loading={deleting} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: 8, padding: 16, backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  top: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  limit: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
});
