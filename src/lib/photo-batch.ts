import { ApiError } from '@/api/client';
import type { NewExpense, PhotoScanItem } from '@/api/types';
import type { ExpenseDraft } from '@/components/expense-form';
import { SAVE_UNCONFIRMED, errorMessage } from '@/lib/error-message';
import { CATEGORY_LABELS, parseMemo } from '@/lib/expense';
import { parseAmountInput } from '@/lib/money';
import { scanItemLabel } from '@/lib/photo-scan';

export type BatchRow = { item: PhotoScanItem; checked: boolean };

export function batchRowsFrom(items: PhotoScanItem[]): BatchRow[] {
  return items.map((item) => ({ item, checked: true }));
}

// Null when the amount or memo is invalid. The user looked at the date, so it is no longer an estimate.
export function rowWithDraft(row: BatchRow, draft: ExpenseDraft): BatchRow | null {
  const amount = parseAmountInput(draft.amountText, '금액을 입력해 주세요');
  const memo = parseMemo(draft.memoText);
  if (!amount.ok || !memo.ok) return null;
  return {
    item: {
      amount: amount.amount,
      expenseDate: draft.day,
      dateEstimated: false,
      category: draft.category,
      merchant: memo.memo,
    },
    checked: true,
  };
}

export function batchBody(rows: BatchRow[]): NewExpense[] {
  return rows
    .filter((row) => row.checked)
    .map(({ item }) => ({
      amount: item.amount,
      expenseDate: item.expenseDate,
      category: item.category ?? 'OTHER',
      memo: item.merchant || null,
    }));
}

export function batchSavedMessage(saved: { expenseDate: string }[], today: string): string {
  const message = `${saved.length}건을 저장했어요`;
  const elsewhere = saved.filter((e) => e.expenseDate.slice(0, 7) !== today.slice(0, 7)).length;
  if (elsewhere === 0) return message;
  return `${message}. 이번 달이 아닌 ${elsewhere}건은 월별 통계에서 볼 수 있어요`;
}

// checkedRows: 저장 본문의 n번째 항목이 화면의 몇 번째 행인지(0부터). 없으면 본문 순서를 그대로 쓴다.
export function batchErrorMessage(e: unknown, checkedRows?: number[]): string {
  if (e instanceof ApiError && e.status === 400 && e.code === 'INVALID_REQUEST') {
    for (const { field } of e.fields) {
      const match = /^expenses\[(\d+)\]/.exec(field);
      if (match) {
        const bodyIndex = Number(match[1]);
        return `${(checkedRows?.[bodyIndex] ?? bodyIndex) + 1}번째 지출의 값을 확인해 주세요`;
      }
    }
  }
  return errorMessage(e, SAVE_UNCONFIRMED);
}

export function rowLabel(row: BatchRow): string {
  const label = `${scanItemLabel(row.item)}, ${CATEGORY_LABELS[row.item.category ?? 'OTHER']}`;
  return row.item.dateEstimated ? `${label}, 날짜 추정` : label;
}
