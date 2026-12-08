import { useEffect } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SelectionBar } from '@/components/selection-bar';
import { MAX_BATCH_DELETE } from '@/hooks/use-expense-selection';
import type { useExpenseBulkDelete } from '@/hooks/use-expense-bulk-delete';
import { colors, fonts } from '@/theme';

type Bulk = ReturnType<typeof useExpenseBulkDelete>;

// A section title with the [선택] entry on the right; hidden while selecting or with nothing to select.
export function SectionTitleRow({ title, selectable, onSelect }: { title: string; selectable: boolean; onSelect: () => void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.title}>{title}</Text>
      {selectable && (
        <Pressable accessibilityRole="button" accessibilityLabel="선택" onPress={onSelect} style={styles.select}>
          <Text style={styles.selectLabel}>선택</Text>
        </Pressable>
      )}
    </View>
  );
}

// The fixed area under the list: a result message and, while selecting, the selection bar.
export function BulkDeleteFooter({ bulk, ids, onDelete }: { bulk: Bulk; ids: number[]; onDelete: () => void }) {
  const { active, selected, limitHit, deleting, message, retain } = bulk;
  // Rows that vanished from the visible list (a reload after an unconfirmed delete) leave the selection.
  const idsKey = ids.join(',');
  useEffect(() => {
    if (active && !deleting) retain(idsKey ? idsKey.split(',').map(Number) : []);
  }, [active, deleting, idsKey, retain]);
  if (!active && !message) return null;
  const allSelected = ids.length > 0 && ids.slice(0, MAX_BATCH_DELETE).every((id) => selected.has(id));
  return (
    <SafeAreaView edges={['bottom']} style={styles.footer}>
      {message && <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>}
      {active && (
        <SelectionBar
          count={selected.size}
          limitHit={limitHit}
          allSelected={allSelected}
          deleting={deleting}
          onSelectAll={() => bulk.selectAll(ids)}
          onClearAll={bulk.clearAll}
          onCancel={bulk.cancel}
          onDelete={onDelete}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  footer: { backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontFamily: fonts.bold, color: colors.text },
  select: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  selectLabel: { fontSize: 16, fontFamily: fonts.bold, color: colors.primary },
  message: { padding: 12, textAlign: 'center', fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted, backgroundColor: colors.surface },
});
