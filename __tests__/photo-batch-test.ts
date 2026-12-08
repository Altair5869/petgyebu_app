import { ApiError } from '@/api/client';
import type { PhotoScanItem } from '@/api/types';
import {
  batchBody,
  batchErrorMessage,
  batchRowsFrom,
  batchSavedMessage,
  rowLabel,
  rowWithDraft,
  type BatchRow,
} from '@/lib/photo-batch';

const item = (over: Partial<PhotoScanItem> = {}): PhotoScanItem => ({
  amount: 3200,
  expenseDate: '2026-12-05',
  dateEstimated: true,
  category: null,
  merchant: 'GS25',
  ...over,
});

test('batchRowsFrom checks every row', () => {
  expect(batchRowsFrom([item(), item({ amount: 1 })]).map((r) => r.checked)).toEqual([true, true]);
});

test('batchBody keeps only checked rows in order and fills OTHER and null memo', () => {
  const rows: BatchRow[] = [
    { item: item({ amount: 100 }), checked: true },
    { item: item({ amount: 200 }), checked: false },
    { item: item({ amount: 300, category: 'CAFE', merchant: null }), checked: true },
  ];
  expect(batchBody(rows)).toEqual([
    { amount: 100, expenseDate: '2026-12-05', category: 'OTHER', memo: 'GS25' },
    { amount: 300, expenseDate: '2026-12-05', category: 'CAFE', memo: null },
  ]);
});

test('batchBody sends memo null for an empty merchant', () => {
  expect(batchBody([{ item: item({ merchant: '' }), checked: true }])[0].memo).toBeNull();
});

test('rowWithDraft applies the draft, confirms the date and checks the row', () => {
  const row: BatchRow = { item: item(), checked: false };
  const next = rowWithDraft(row, { amountText: '12,000', day: '2026-12-01', category: 'FOOD', memoText: '점심' });
  expect(next).toEqual({
    item: { amount: 12000, expenseDate: '2026-12-01', dateEstimated: false, category: 'FOOD', merchant: '점심' },
    checked: true,
  });
});

test('rowWithDraft rejects an empty amount or a too long memo', () => {
  const row: BatchRow = { item: item(), checked: true };
  expect(rowWithDraft(row, { amountText: '', day: '2026-12-01', category: null, memoText: '' })).toBeNull();
  expect(rowWithDraft(row, { amountText: '100', day: '2026-12-01', category: null, memoText: 'a'.repeat(101) })).toBeNull();
});

test('batchSavedMessage counts items and those outside this month', () => {
  const today = '2026-12-08';
  expect(batchSavedMessage([{ expenseDate: '2026-12-01' }, { expenseDate: '2026-12-02' }, { expenseDate: '2026-12-08' }], today)).toBe(
    '3건을 저장했어요',
  );
  expect(batchSavedMessage([{ expenseDate: '2026-11-01' }, { expenseDate: '2026-12-02' }, { expenseDate: '2026-12-08' }], today)).toBe(
    '3건을 저장했어요. 이번 달이 아닌 1건은 월별 통계에서 볼 수 있어요',
  );
  expect(batchSavedMessage([{ expenseDate: '2025-12-01' }], today)).toBe(
    '1건을 저장했어요. 이번 달이 아닌 1건은 월별 통계에서 볼 수 있어요',
  );
});

test('batchErrorMessage names the failing item and falls back otherwise', () => {
  const bad = new ApiError(400, 'INVALID_REQUEST', [{ field: 'expenses[2].amount', message: 'x' }]);
  expect(batchErrorMessage(bad)).toBe('3번째 지출의 값을 확인해 주세요');
  expect(batchErrorMessage(new ApiError(400, 'INVALID_REQUEST', [{ field: 'expenses[1]', message: 'x' }]))).toBe(
    '2번째 지출의 값을 확인해 주세요',
  );
  expect(batchErrorMessage(new ApiError(409, 'MONTHLY_EXPENSE_LIMIT_EXCEEDED'))).toBe('한 달에 기록할 수 있는 지출은 1,000건까지예요.');
});

test('batchErrorMessage maps the body index to the on-screen row number', () => {
  const bad = new ApiError(400, 'INVALID_REQUEST', [{ field: 'expenses[0].amount', message: 'x' }]);
  expect(batchErrorMessage(bad, [1, 2])).toBe('2번째 지출의 값을 확인해 주세요');
});

test('rowLabel adds the category label, other when none', () => {
  expect(rowLabel({ item: item({ dateEstimated: false }), checked: true })).toBe('12월 5일, GS25, 3,200원, 기타');
  expect(rowLabel({ item: item({ category: 'CAFE', dateEstimated: false }), checked: true })).toBe('12월 5일, GS25, 3,200원, 카페');
  expect(rowLabel({ item: item(), checked: true })).toBe('12월 5일, GS25, 3,200원, 기타, 날짜 추정');
});
