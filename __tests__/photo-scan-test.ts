import { ApiError, PHOTO_SCAN_TIMEOUT_MS, RequestTimeoutError } from '@/api/client';
import { draftFromScanItem, photoScanErrorMessage, savedNotice, scanItemLabel } from '@/lib/photo-scan';

const ITEM = { amount: 5600, expenseDate: '2026-12-05', dateEstimated: false, category: 'CAFE' as const, merchant: '스타벅스' };

describe('draftFromScanItem', () => {
  test('fills every form field from the item', () => {
    expect(draftFromScanItem(ITEM)).toEqual({
      amountText: '5,600',
      day: '2026-12-05',
      category: 'CAFE',
      memoText: '스타벅스',
    });
  });

  test('a missing merchant leaves the memo empty and a missing category stays null', () => {
    expect(draftFromScanItem({ ...ITEM, merchant: null, category: null })).toEqual({
      amountText: '5,600',
      day: '2026-12-05',
      category: null,
      memoText: '',
    });
  });
});

describe('scanItemLabel', () => {
  test('shows date, merchant and amount', () => {
    expect(scanItemLabel(ITEM)).toBe('12월 5일, 스타벅스, 5,600원');
  });

  test('omits the merchant when there is none', () => {
    expect(scanItemLabel({ ...ITEM, merchant: null })).toBe('12월 5일, 5,600원');
  });
});

describe('photoScanErrorMessage', () => {
  test('daily limit', () => {
    expect(photoScanErrorMessage(new ApiError(429, 'PHOTO_SCAN_LIMIT_EXCEEDED'))).toBe(
      '오늘은 사진 입력을 더 쓸 수 없어요. 직접 입력해 주세요',
    );
  });

  test('timeouts, 503 and anything else use the generic message', () => {
    const generic = '지금은 사진을 읽을 수 없어요. 직접 입력해 주세요';
    expect(photoScanErrorMessage(new RequestTimeoutError())).toBe(generic);
    expect(photoScanErrorMessage(new ApiError(503, 'PHOTO_SCAN_UNAVAILABLE'))).toBe(generic);
    expect(photoScanErrorMessage(new Error('x'))).toBe(generic);
  });
});

test('the photo-scan time limit is 30 seconds', () => {
  expect(PHOTO_SCAN_TIMEOUT_MS).toBe(30_000);
});

describe('savedNotice', () => {
  test('a day in the current month only says where it was saved', () => {
    expect(savedNotice('2026-12-05', '2026-12-08')).toBe('12월 5일 지출로 저장했어요');
  });

  test('another month in the same year adds where to find it', () => {
    expect(savedNotice('2026-11-30', '2026-12-08')).toBe(
      '11월 30일 지출로 저장했어요. 이번 달이 아니라 홈에는 보이지 않아요. 월별 통계에서 볼 수 있어요',
    );
  });

  test('another year shows the year too', () => {
    expect(savedNotice('2025-12-05', '2026-12-08')).toBe(
      '2025년 12월 5일 지출로 저장했어요. 이번 달이 아니라 홈에는 보이지 않아요. 월별 통계에서 볼 수 있어요',
    );
  });
});
