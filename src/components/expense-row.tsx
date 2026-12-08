import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Expense } from '@/api/types';
import { expenseRowText } from '@/lib/expense';
import { formatWon } from '@/lib/money';
import { colors, fonts } from '@/theme';

type Selection = { checked: boolean; onToggle: () => void };

export function ExpenseRow({ expense, onPress, selection }: { expense: Expense; onPress: () => void; selection?: Selection }) {
  const { title, subtitle } = expenseRowText(expense);
  const amount = formatWon(expense.amount);
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={selection ? selection.onToggle : onPress}
      accessibilityRole={selection ? 'checkbox' : 'button'}
      accessibilityState={selection ? { checked: selection.checked } : undefined}
      accessibilityLabel={`${title}, ${subtitle}, ${amount}`}
    >
      {selection && (
        <View style={styles.target}>
          <View style={[styles.box, selection.checked && styles.boxChecked]}>
            {selection.checked && (
              <Text accessible={false} importantForAccessibility="no" aria-hidden style={styles.mark}>
                ✓
              </Text>
            )}
          </View>
        </View>
      )}
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
      </View>
      <Text style={styles.amount}>{amount}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, backgroundColor: colors.surface },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 120, gap: 4 },
  title: { fontFamily: fonts.regular, fontSize: 16, color: colors.text },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.muted },
  amount: { maxWidth: '100%', marginLeft: 'auto', fontSize: 16, fontFamily: fonts.bold, color: colors.text, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.8 },
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  boxChecked: { backgroundColor: colors.primary, borderColor: colors.primary },
  mark: { color: colors.surface, fontFamily: fonts.bold, fontSize: 14, lineHeight: 18 },
});
