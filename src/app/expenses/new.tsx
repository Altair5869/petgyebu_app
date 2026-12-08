import { randomUUID } from 'expo-crypto';
import { router } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import { Button } from '@/components/button';
import {
  EXPENSE_FIELDS,
  ExpenseForm,
  type ExpenseDraft,
  type ExpenseField,
  type FieldErrors,
} from '@/components/expense-form';
import { PhotoFillPanel } from '@/components/photo-fill-panel';
import { useLastFieldScroll } from '@/hooks/use-last-field-scroll';
import { SAVE_UNCONFIRMED, errorMessage } from '@/lib/error-message';
import { parseMemo } from '@/lib/expense';
import { draftFromScanItem, savedNotice } from '@/lib/photo-scan';
import { parseAmountInput } from '@/lib/money';
import { todayInSeoul } from '@/lib/month';
import { useSession } from '@/session/session-provider';
import { colors, contentWidth, fonts } from '@/theme';

const DATE_ESTIMATED_HINT = '사진에 연도나 날짜가 없어 추정했어요. 날짜를 확인해 주세요';
// How long the last photo save's message stays before the screen closes.
export const PHOTO_SAVE_DONE_DELAY_MS = 1500;

export default function NewExpenseScreen() {
  const { api } = useSession();
  // The keyboard avoider measures itself from below the native header, so add the header back.
  const headerHeight = useHeaderHeight();
  const { scrollRef, onScrollLayout, onContentSizeChange, lastField } = useLastFieldScroll();
  const [draft, setDraft] = useState<ExpenseDraft>(() => ({
    amountText: '',
    day: todayInSeoul(),
    category: null,
    memoText: '',
  }));
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  // Photo with several items: the one being edited and the ones already saved (the screen stays open for the rest).
  const [selected, setSelected] = useState<{ index: number; total: number } | null>(null);
  const [savedIndexes, setSavedIndexes] = useState<ReadonlySet<number>>(() => new Set());
  // Set when the filled photo item had no year or no date; cleared once the user touches the date or the form resets.
  const [dateEstimated, setDateEstimated] = useState(false);
  // What the last photo save did ("11월 5일 지출로 저장했어요" or "N건을 모두 저장했어요").
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  // The photo's items are all saved: the message is showing and the screen closes shortly.
  const [finishing, setFinishing] = useState(false);
  // The last attempted input and its key: a retry of the same input reuses the key so the server records it once.
  const attempt = useRef<{ input: string; key: string } | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  function clearError(field?: ExpenseField) {
    setFormError(null);
    if (field) setFieldErrors(({ [field]: _cleared, ...rest }) => rest);
  }

  const amount = parseAmountInput(draft.amountText, '금액을 입력해 주세요');
  const memo = parseMemo(draft.memoText);

  async function save() {
    if (!amount.ok || !memo.ok || saving) return;
    setSaving(true);
    setFieldErrors({});
    setFormError(null);
    try {
      const body = {
        amount: amount.amount,
        expenseDate: draft.day,
        category: draft.category ?? 'OTHER',
        memo: memo.memo,
      };
      const input = JSON.stringify(body);
      if (attempt.current?.input !== input) attempt.current = { input, key: randomUUID() };
      await api.createExpense(body, attempt.current.key);
      if (!selected) {
        router.back();
        return;
      }
      // The user left while the save was in flight: nothing to show or close.
      if (!mounted.current) return;
      const notice = savedNotice(body.expenseDate, todayInSeoul());
      const saved = new Set(savedIndexes).add(selected.index);
      if (saved.size >= selected.total) {
        // Every item of the photo is saved: say so, then close.
        setSavedIndexes(saved);
        setSavedMessage(selected.total > 1 ? `${selected.total}건을 모두 저장했어요` : notice);
        setDateEstimated(false);
        setFinishing(true);
        setSaving(false);
        closeTimer.current = setTimeout(() => router.back(), PHOTO_SAVE_DONE_DELAY_MS);
        return;
      }
      setSavedIndexes(saved);
      setSavedMessage(notice);
      setSelected(null);
      setDateEstimated(false);
      setDraft({ amountText: '', day: todayInSeoul(), category: null, memoText: '' });
      attempt.current = null;
      setSaving(false);
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : [];
      const known = fields.filter((f) => (EXPENSE_FIELDS as string[]).includes(f.field));
      if (known.length > 0) setFieldErrors(Object.fromEntries(known.map((f) => [f.field, f.message])));
      else setFormError(errorMessage(e, SAVE_UNCONFIRMED));
      setSaving(false);
    }
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.safeArea}>
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
        style={styles.flex}>
        <ScrollView
          ref={scrollRef}
          onLayout={onScrollLayout}
          onContentSizeChange={onContentSizeChange}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={styles.form}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled">
          <PhotoFillPanel
            onFill={(item, index, total) => {
              setDraft(draftFromScanItem(item));
              setDateEstimated(item.dateEstimated);
              setSavedMessage(null);
              setSelected({ index, total });
              setFieldErrors({});
              setFormError(null);
            }}
            savedIndexes={savedIndexes}
            disabled={saving || finishing}
            onScanningChange={setScanning}
            onNewScan={() => {
              setSelected(null);
              setDateEstimated(false);
              setSavedMessage(null);
              setSavedIndexes(new Set());
            }}
          />
          <ExpenseForm
            value={draft}
            onChange={(update, field) => {
              // Everything is saved and the screen is about to close: edits would be lost anyway.
              if (finishing) return;
              clearError(field);
              setSavedMessage(null);
              if (field === 'expenseDate') setDateEstimated(false);
              setDraft(update);
            }}
            fieldErrors={fieldErrors}
            minDay="2000-01-01"
            allowCategoryClear
            memoFocus={lastField}
            dateHint={dateEstimated ? DATE_ESTIMATED_HINT : null}
          />
        </ScrollView>
        <View style={styles.footer}>
          {/* Always mounted so a web screen reader announces the new text (aria-live reads changes, not inserts). */}
          <Text accessibilityLiveRegion="polite" style={savedMessage ? styles.saved : styles.hidden}>
            {savedMessage ?? ''}
          </Text>
          {formError && <Text style={styles.error}>{formError}</Text>}
          <Button
            label="저장"
            onPress={() => void save()}
            disabled={!amount.ok || !memo.ok || scanning || finishing}
            loading={saving}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  form: { ...contentWidth, padding: 24, gap: 24 },
  error: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.danger },
  saved: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 20, color: colors.primary },
  hidden: { height: 0 },
  footer: { ...contentWidth, paddingHorizontal: 24, paddingTop: 16, paddingBottom: 16, gap: 8 },
});
