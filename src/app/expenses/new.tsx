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
import { PhotoBatchList } from '@/components/photo-batch-list';
import { PhotoFillPanel } from '@/components/photo-fill-panel';
import { useLastFieldScroll } from '@/hooks/use-last-field-scroll';
import { SAVE_UNCONFIRMED, errorMessage } from '@/lib/error-message';
import { parseMemo } from '@/lib/expense';
import { batchBody, batchErrorMessage, batchRowsFrom, batchSavedMessage, rowWithDraft, type BatchRow } from '@/lib/photo-batch';
import { draftFromScanItem, savedNotice } from '@/lib/photo-scan';
import { parseAmountInput } from '@/lib/money';
import { monthRecordLabel, otherMonths, todayInSeoul } from '@/lib/month';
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
  // The form was filled from a one-item photo: saving shows where it went before closing.
  const [fromPhoto, setFromPhoto] = useState(false);
  // A photo with several items: the checklist and the row being edited in the form below.
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  // Set when the filled photo item had no year or no date; cleared once the user touches the date or the form resets.
  const [dateEstimated, setDateEstimated] = useState(false);
  // What the last photo save did ("11월 5일 지출로 저장했어요" or "N건을 저장했어요").
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  // The photo's items are all saved: the message is showing and the screen closes shortly.
  const [finishing, setFinishing] = useState(false);
  // Saved photo expenses that landed outside this month: the screen stays open with a button per month.
  const [recordMonths, setRecordMonths] = useState<string[]>([]);
  // The last attempted input and its key: a retry of the same input reuses the key so the server records it once.
  const attempt = useRef<{ input: string; key: string } | null>(null);
  // Same idea for the batch: the body's JSON stands for "the same checked rows and values".
  const batchAttempt = useRef<{ input: string; key: string } | null>(null);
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
      if (!fromPhoto) {
        router.back();
        return;
      }
      // The user left while the save was in flight: nothing to show or close.
      if (!mounted.current) return;
      setSavedMessage(savedNotice(body.expenseDate, todayInSeoul()));
      setDateEstimated(false);
      finish([body.expenseDate]);
    } catch (e) {
      const fields = e instanceof ApiError ? e.fields : [];
      const known = fields.filter((f) => (EXPENSE_FIELDS as string[]).includes(f.field));
      if (known.length > 0) setFieldErrors(Object.fromEntries(known.map((f) => [f.field, f.message])));
      else setFormError(errorMessage(e, SAVE_UNCONFIRMED));
      setSaving(false);
    }
  }

  function resetDraft() {
    setDraft({ amountText: '', day: todayInSeoul(), category: null, memoText: '' });
    setDateEstimated(false);
    setFieldErrors({});
  }

  function startEdit(index: number) {
    setDraft(draftFromScanItem(rows[index].item));
    setDateEstimated(rows[index].item.dateEstimated);
    setEditingIndex(index);
    setSavedMessage(null);
    setFieldErrors({});
    setFormError(null);
  }

  function toggleRow(index: number) {
    setFormError(null);
    setRows((current) => current.map((row, i) => (i === index ? { ...row, checked: !row.checked } : row)));
    if (index === editingIndex) {
      setEditingIndex(null);
      resetDraft();
    }
  }

  function applyEdit() {
    if (editingIndex === null) return;
    setFormError(null);
    const updated = rowWithDraft(rows[editingIndex], draft);
    if (!updated) return;
    setRows((current) => current.map((row, i) => (i === editingIndex ? updated : row)));
    setEditingIndex(null);
    resetDraft();
  }

  function cancelEdit() {
    setEditingIndex(null);
    resetDraft();
  }

  // After a photo save: close by itself when everything is in this month; otherwise stay with record buttons,
  // since a 1.5-second window is too short to reach for a button.
  function finish(savedDays: string[]) {
    setFinishing(true);
    setSaving(false);
    const months = otherMonths(savedDays, todayInSeoul());
    if (months.length > 0) setRecordMonths(months);
    else closeTimer.current = setTimeout(() => router.back(), PHOTO_SAVE_DONE_DELAY_MS);
  }

  async function saveBatch() {
    if (saving || finishing || editingIndex !== null) return;
    const body = batchBody(rows);
    if (body.length === 0) return;
    setSaving(true);
    setFormError(null);
    try {
      const input = JSON.stringify(body);
      if (batchAttempt.current?.input !== input) batchAttempt.current = { input, key: randomUUID() };
      const saved = await api.createExpenses(body, batchAttempt.current.key);
      if (!mounted.current) return;
      setSavedMessage(batchSavedMessage(saved, todayInSeoul()));
      finish(saved.map((expense) => expense.expenseDate));
    } catch (e) {
      if (!mounted.current) return;
      // 서버의 expenses[n]은 체크된 행 기준이므로 화면의 행 번호로 되돌린다.
      const checkedRows = rows.flatMap((row, i) => (row.checked ? [i] : []));
      setFormError(batchErrorMessage(e, checkedRows));
      setSaving(false);
    }
  }

  const listing = rows.length > 0;
  const editing = editingIndex !== null;
  // With a checklist the form only exists to edit one row.
  const showForm = !listing || editing;
  const formY = useRef(0);
  function scrollToForm(y: number) {
    formY.current = y;
    if (listing) scrollRef.current?.scrollTo({ y, animated: true });
  }
  // Switching rows keeps the form mounted: bring it into view again.
  useEffect(() => {
    if (editingIndex !== null) scrollRef.current?.scrollTo({ y: formY.current, animated: true });
  }, [editingIndex, scrollRef]);
  const editValid = amount.ok && memo.ok;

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
            onFill={(item) => {
              setDraft(draftFromScanItem(item));
              setDateEstimated(item.dateEstimated);
              setSavedMessage(null);
              setFromPhoto(true);
              setFieldErrors({});
              setFormError(null);
            }}
            onResults={(items) => {
              setRows(batchRowsFrom(items));
              resetDraft();
              setFromPhoto(false);
              setSavedMessage(null);
              setFormError(null);
            }}
            disabled={saving || finishing}
            onScanningChange={setScanning}
            onNewScan={() => {
              setFromPhoto(false);
              setRows([]);
              if (editingIndex !== null) resetDraft();
              setEditingIndex(null);
              // batchAttempt는 일부러 유지한다: 같은 본문일 때만 키를 재사용하므로 안전하고, 타임아웃 뒤 재스캔해도 중복 저장을 막는다.
              setDateEstimated(false);
              setSavedMessage(null);
              setFormError(null);
            }}
          />
          {listing && (
            <PhotoBatchList
              rows={rows}
              editingIndex={editingIndex}
              disabled={saving || finishing || scanning}
              saving={saving}
              onToggle={toggleRow}
              onEdit={startEdit}
              onSave={() => void saveBatch()}
            />
          )}
          {showForm && (
            <View onLayout={(e) => scrollToForm(e.nativeEvent.layout.y)}>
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
            </View>
          )}
        </ScrollView>
        <View style={styles.footer}>
          {/* Always mounted so a web screen reader announces the new text (aria-live reads changes, not inserts). */}
          <Text accessibilityLiveRegion="polite" style={savedMessage ? styles.saved : styles.hidden}>
            {savedMessage ?? ''}
          </Text>
          {formError && <Text style={styles.error}>{formError}</Text>}
          {recordMonths.length > 0 ? (
            <>
              {recordMonths.map((month) => (
                <Button
                  key={month}
                  label={monthRecordLabel(month, todayInSeoul())}
                  // This screen may sit on home or on the monthly records: dismissTo reuses the records screen if it is
                  // below (switching its month) or replaces this one, so going back always lands on home.
                  onPress={() => router.dismissTo({ pathname: '/expenses', params: { month } })}
                />
              ))}
              <Button label="홈으로" variant="secondary" onPress={() => router.dismissTo('/')} />
            </>
          ) : editing ? (
            <>
              <Button label="목록에 반영" onPress={applyEdit} disabled={!editValid || finishing} />
              <Button label="취소" variant="secondary" onPress={cancelEdit} disabled={finishing} />
            </>
          ) : (
            !listing && (
              <Button
                label="저장"
                onPress={() => void save()}
                disabled={!amount.ok || !memo.ok || scanning || finishing}
                loading={saving}
              />
            )
          )}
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
