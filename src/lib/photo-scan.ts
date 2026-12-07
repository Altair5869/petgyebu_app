import { ApiError } from '@/api/client';
import type { PhotoScanItem } from '@/api/types';
import type { ExpenseDraft } from '@/components/expense-form';
import { formatAmountInput, formatWon } from '@/lib/money';
import { formatDay } from '@/lib/month';

export function draftFromScanItem(item: PhotoScanItem): ExpenseDraft {
  return {
    amountText: formatAmountInput(String(item.amount)),
    day: item.expenseDate,
    category: item.category,
    memoText: item.merchant ?? '',
  };
}

// '12월 5일, 스타벅스, 5,600원' (the merchant is left out when unknown).
export function scanItemLabel(item: PhotoScanItem): string {
  return [formatDay(item.expenseDate), item.merchant, formatWon(item.amount)].filter(Boolean).join(', ');
}

export function photoScanErrorMessage(e: unknown): string {
  if (e instanceof ApiError && e.status === 429) return '오늘은 사진 입력을 더 쓸 수 없어요. 직접 입력해 주세요';
  return '지금은 사진을 읽을 수 없어요. 직접 입력해 주세요';
}
