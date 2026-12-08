import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ApiError } from '@/api/client';
import NewExpenseScreen from '@/app/expenses/new';
import { PhotoFillPanel } from '@/components/photo-fill-panel';

const mockApi = { createExpense: jest.fn(), scanExpensePhoto: jest.fn() };
const mockPickPhoto = jest.fn();
const mockHasSeen = jest.fn();
const mockMarkSeen = jest.fn();

jest.mock('expo-crypto', () => ({ randomUUID: () => 'k1' }));
jest.mock('@/session/session-provider', () => ({ useSession: () => ({ api: mockApi }) }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
jest.mock('@expo/ui/community/datetime-picker', () => {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    // Pressing the stand-in picks 2026-11-30, so a test can change the date like a user would.
    default: (props: { value: Date; onValueChange: (e: unknown, d: Date) => void }) =>
      createElement(
        Text,
        {
          testID: 'date-picker',
          onPress: () =>
            props.onValueChange(
              { nativeEvent: { timestamp: 0, utcOffset: 0 } },
              jest.requireActual('@/lib/month').seoulDayToDate('2026-11-30'),
            ),
        },
        props.value.toISOString(),
      ),
  };
});
jest.mock('@/lib/photo-picker', () => ({
  PHOTO_PICKER_AVAILABLE: true,
  pickPhoto: (source: string) => mockPickPhoto(source),
}));
jest.mock('@/lib/photo-notice', () => ({
  hasSeenPhotoNotice: () => mockHasSeen(),
  markPhotoNoticeSeen: () => mockMarkSeen(),
}));

const NOTICE = '사진은 지출을 읽기 위해 Anthropic(미국)으로 보내고 저장하지 않아요';
const item1 = { amount: 5600, expenseDate: '2026-12-05', dateEstimated: false, category: 'CAFE', merchant: '스타벅스' };
const item2 = { amount: 12000, expenseDate: '2026-12-04', dateEstimated: false, category: 'FOOD', merchant: '김밥천국' };
const DATE_HINT = '사진에 연도나 날짜가 없어 추정했어요. 날짜를 확인해 주세요';

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.createExpense.mockResolvedValue({ id: 1 });
  mockHasSeen.mockResolvedValue(true);
  mockMarkSeen.mockResolvedValue(undefined);
  mockPickPhoto.mockResolvedValue({ base64: 'AAAA', mediaType: 'image/jpeg' });
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1] });
});

async function pickAlbum() {
  await fireEvent.press(screen.getByRole('button', { name: '사진으로 채우기' }));
  await fireEvent.press(await screen.findByRole('button', { name: '앨범에서 고르기' }));
}

test('first use shows the notice before picking, then remembers it', async () => {
  mockHasSeen.mockResolvedValue(false);
  await render(<NewExpenseScreen />);
  await fireEvent.press(screen.getByRole('button', { name: '사진으로 채우기' }));
  expect(await screen.findByText(NOTICE)).toBeTruthy();
  expect(mockPickPhoto).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: '확인' }));
  expect(mockMarkSeen).toHaveBeenCalledTimes(1);
  await fireEvent.press(await screen.findByRole('button', { name: '앨범에서 고르기' }));
  expect(mockPickPhoto).toHaveBeenCalledWith('album');
});

test('cancelling the notice closes it', async () => {
  mockHasSeen.mockResolvedValue(false);
  await render(<NewExpenseScreen />);
  await fireEvent.press(screen.getByRole('button', { name: '사진으로 채우기' }));
  await fireEvent.press(await screen.findByRole('button', { name: '취소' }));
  expect(screen.queryByText(NOTICE)).toBeNull();
  expect(mockMarkSeen).not.toHaveBeenCalled();
});

test('second use goes straight to the source choice', async () => {
  await render(<NewExpenseScreen />);
  await fireEvent.press(screen.getByRole('button', { name: '사진으로 채우기' }));
  expect(await screen.findByRole('button', { name: '사진 찍기' })).toBeTruthy();
  expect(screen.queryByText(NOTICE)).toBeNull();
});

test('one result fills the form and saving goes back', async () => {
  await render(<NewExpenseScreen />);
  await pickAlbum();
  expect(await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요')).toBeTruthy();
  expect(mockApi.scanExpensePhoto).toHaveBeenCalledWith('AAAA', 'image/jpeg');
  expect(screen.getByLabelText('지출 금액').props.value).toBe('5,600');
  expect(screen.getByLabelText('메모').props.value).toBe('스타벅스');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(mockApi.createExpense).toHaveBeenCalledTimes(1);
  // It says where the expense went and closes a moment later (pinned with fake timers below).
  expect(await screen.findByText(/12월 5일 지출로 저장했어요/)).toBeTruthy();
});

test('several results: pick one, save keeps the screen and marks it saved', async () => {
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  const second = await screen.findByLabelText('12월 4일, 김밥천국, 12,000원');
  expect(screen.getByLabelText('12월 5일, 스타벅스, 5,600원')).toBeTruthy();
  await fireEvent.press(second);
  expect(screen.getByLabelText('지출 금액').props.value).toBe('12,000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(mockApi.createExpense).toHaveBeenCalledTimes(1);
  expect(router.back).not.toHaveBeenCalled();
  expect(screen.getByText('저장됨')).toBeTruthy();
  expect(screen.getByLabelText('지출 금액').props.value).toBe('');
});

test.each([
  ['zero items', Promise.resolve({ items: [] }), '사진에서 지출을 찾지 못했어요. 직접 입력해 주세요'],
  ['429', Promise.reject(new ApiError(429, 'PHOTO_SCAN_LIMIT_EXCEEDED')), '오늘은 사진 입력을 더 쓸 수 없어요. 직접 입력해 주세요'],
  ['503', Promise.reject(new ApiError(503, 'PHOTO_SCAN_UNAVAILABLE')), '지금은 사진을 읽을 수 없어요. 직접 입력해 주세요'],
])('%s shows its message and keeps the inputs', async (_n, result, message) => {
  result.catch(() => {});
  mockApi.scanExpensePhoto.mockReturnValue(result);
  await render(<NewExpenseScreen />);
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '700');
  await pickAlbum();
  expect(await screen.findByText(message)).toBeTruthy();
  expect(screen.getByLabelText('지출 금액').props.value).toBe('700');
});

test('cancelled picking shows nothing and does not scan', async () => {
  mockPickPhoto.mockResolvedValue(null);
  await render(<NewExpenseScreen />);
  await pickAlbum();
  expect(mockApi.scanExpensePhoto).not.toHaveBeenCalled();
  expect(screen.queryByText(/직접 입력해 주세요/)).toBeNull();
  expect(screen.getByRole('button', { name: '사진으로 채우기' })).toBeTruthy();
});

test('scanning disables the photo and save buttons, scanning once', async () => {
  let resolve!: (v: unknown) => void;
  mockApi.scanExpensePhoto.mockReturnValue(new Promise((r) => (resolve = r)));
  await render(<NewExpenseScreen />);
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '700');
  await pickAlbum();
  expect(await screen.findByText('사진을 읽고 있어요')).toBeTruthy();
  const photo = screen.getByRole('button', { name: '사진으로 채우기' });
  await fireEvent.press(photo);
  expect(photo.props.accessibilityState?.disabled ?? photo.props.disabled).toBeTruthy();
  const save = screen.getByRole('button', { name: '저장' });
  await fireEvent.press(save);
  expect(mockApi.createExpense).not.toHaveBeenCalled();
  expect(mockApi.scanExpensePhoto).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ items: [] }));
});

test('no loading text while the picker is open or after cancelling', async () => {
  let resolve!: (v: null) => void;
  mockPickPhoto.mockReturnValue(new Promise((r) => (resolve = r)));
  await render(<NewExpenseScreen />);
  await pickAlbum();
  expect(screen.queryByText('사진을 읽고 있어요')).toBeNull();
  await act(async () => resolve(null));
  expect(screen.queryByText('사진을 읽고 있어요')).toBeNull();
});

test('a new scan clears saved marks and the selection', async () => {
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  await fireEvent.press(await screen.findByLabelText('12월 5일, 스타벅스, 5,600원'));
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(screen.getByText('저장됨')).toBeTruthy();
  // Scenario A: a second two-item photo starts without marks.
  await pickAlbum();
  await screen.findByLabelText('12월 4일, 김밥천국, 12,000원');
  expect(screen.queryByText('저장됨')).toBeNull();
  // Scenario B: select one, then a failed scan; saving by hand goes back.
  await fireEvent.press(screen.getByLabelText('12월 4일, 김밥천국, 12,000원'));
  mockApi.scanExpensePhoto.mockRejectedValue(new ApiError(503, 'PHOTO_SCAN_UNAVAILABLE'));
  await pickAlbum();
  await screen.findByText('지금은 사진을 읽을 수 없어요. 직접 입력해 주세요');
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '900');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(router.back).toHaveBeenCalledTimes(1);
});

test('panel ignores a response that arrives after unmount', async () => {
  let resolve!: (v: unknown) => void;
  mockApi.scanExpensePhoto.mockReturnValue(new Promise((r) => (resolve = r)));
  const onFill = jest.fn();
  const onScanningChange = jest.fn();
  const view = await render(
    <PhotoFillPanel
      onFill={onFill}
      onNewScan={jest.fn()}
      onScanningChange={onScanningChange}
      savedIndexes={new Set()}
      disabled={false}
    />,
  );
  await pickAlbum();
  await screen.findByText('사진을 읽고 있어요');
  onScanningChange.mockClear();
  await view.unmount();
  await act(async () => resolve({ items: [item1] }));
  expect(onFill).not.toHaveBeenCalled();
  expect(onScanningChange).not.toHaveBeenCalled();
});

test('a failing notice save still lets the user pick a source', async () => {
  mockHasSeen.mockResolvedValue(false);
  mockMarkSeen.mockRejectedValue(new Error('storage full'));
  await render(<NewExpenseScreen />);
  await fireEvent.press(screen.getByRole('button', { name: '사진으로 채우기' }));
  await fireEvent.press(await screen.findByRole('button', { name: '확인' }));
  expect(await screen.findByRole('button', { name: '앨범에서 고르기' })).toBeTruthy();
});

test('a saved result cannot be pressed again and says so in its label', async () => {
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  await fireEvent.press(await screen.findByLabelText('12월 5일, 스타벅스, 5,600원'));
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  const saved = screen.getByLabelText('12월 5일, 스타벅스, 5,600원, 저장됨');
  expect(saved.props.accessibilityState?.disabled ?? saved.props.disabled).toBeTruthy();
  await fireEvent.press(saved);
  expect(screen.getByLabelText('지출 금액').props.value).toBe('');
});

test('cancelling a scan returns to idle, keeps inputs and ignores the late response', async () => {
  let resolve!: (v: unknown) => void;
  mockApi.scanExpensePhoto.mockReturnValue(new Promise((r) => (resolve = r)));
  await render(<NewExpenseScreen />);
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '700');
  await pickAlbum();
  await screen.findByText('사진을 읽고 있어요');
  await fireEvent.press(screen.getByRole('button', { name: '취소' }));
  expect(screen.queryByText('사진을 읽고 있어요')).toBeNull();
  await act(async () => resolve({ items: [item1] }));
  expect(screen.getByLabelText('지출 금액').props.value).toBe('700');
  expect(screen.queryByText('사진에서 가져왔어요. 맞는지 확인해 주세요')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(mockApi.createExpense).toHaveBeenCalledTimes(1);
});

test('the source choice can be closed with cancel', async () => {
  await render(<NewExpenseScreen />);
  await fireEvent.press(screen.getByRole('button', { name: '사진으로 채우기' }));
  await fireEvent.press(await screen.findByRole('button', { name: '취소' }));
  expect(screen.queryByRole('button', { name: '앨범에서 고르기' })).toBeNull();
  expect(mockPickPhoto).not.toHaveBeenCalled();
});

test('an estimated date shows a check-the-date hint', async () => {
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [{ ...item1, dateEstimated: true }] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  expect(await screen.findByText(DATE_HINT)).toBeTruthy();
});

test('a date read with its year shows no hint', async () => {
  await render(<NewExpenseScreen />);
  await pickAlbum();
  await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
  expect(screen.queryByText(DATE_HINT)).toBeNull();
});

test('picking another item replaces the hint, and saving clears it', async () => {
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [{ ...item1, dateEstimated: true }, item2] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  await fireEvent.press(await screen.findByLabelText('12월 5일, 스타벅스, 5,600원'));
  expect(screen.getByText(DATE_HINT)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText('12월 4일, 김밥천국, 12,000원'));
  expect(screen.queryByText(DATE_HINT)).toBeNull();
  await fireEvent.press(screen.getByLabelText('12월 5일, 스타벅스, 5,600원'));
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(mockApi.createExpense).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(DATE_HINT)).toBeNull();
});

test('changing the date by hand clears the hint', async () => {
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [{ ...item1, dateEstimated: true }] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  expect(await screen.findByText(DATE_HINT)).toBeTruthy();
  await fireEvent.press(screen.getByTestId('date-picker'));
  expect(screen.queryByText(DATE_HINT)).toBeNull();
});

test('starting a new scan clears the hint', async () => {
  mockApi.scanExpensePhoto.mockResolvedValueOnce({ items: [{ ...item1, dateEstimated: true }] });
  mockApi.scanExpensePhoto.mockResolvedValueOnce({ items: [] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  expect(await screen.findByText(DATE_HINT)).toBeTruthy();
  await pickAlbum();
  await screen.findByText('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
  expect(screen.queryByText(DATE_HINT)).toBeNull();
});

describe('after saving a photo item', () => {
  const ALL_DONE_DELAY_MS = 1500;
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-08T03:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  test('one result: says where it was saved, then goes back', async () => {
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [{ ...item1, expenseDate: '2026-11-30' }] });
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(
      screen.getByText('11월 30일 지출로 저장했어요. 이번 달이 아니라 홈에는 보이지 않아요. 월별 통계에서 볼 수 있어요'),
    ).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(ALL_DONE_DELAY_MS));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('several results: each save says where, and the last one finishes', async () => {
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2] });
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await fireEvent.press(await screen.findByLabelText('12월 5일, 스타벅스, 5,600원'));
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByText('12월 5일 지출로 저장했어요')).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(ALL_DONE_DELAY_MS));
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText('12월 4일, 김밥천국, 12,000원'));
    expect(screen.queryByText('12월 5일 지출로 저장했어요')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByText('2건을 모두 저장했어요')).toBeTruthy();
    expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
    await act(async () => jest.advanceTimersByTime(ALL_DONE_DELAY_MS));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  test('while closing, the photo button is locked and edits are ignored', async () => {
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByRole('button', { name: '사진으로 채우기' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('지출 금액'), '999');
    expect(screen.getByLabelText('지출 금액').props.value).toBe('5,600');
    expect(screen.getByText('12월 5일 지출로 저장했어요')).toBeTruthy();
  });

  test('editing the form or starting a new scan clears the saved message', async () => {
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2] });
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await fireEvent.press(await screen.findByLabelText('12월 5일, 스타벅스, 5,600원'));
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByText('12월 5일 지출로 저장했어요')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('지출 금액'), '100');
    expect(screen.queryByText('12월 5일 지출로 저장했어요')).toBeNull();

    await fireEvent.press(screen.getByLabelText('12월 4일, 김밥천국, 12,000원'));
    await fireEvent.changeText(screen.getByLabelText('메모'), '');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByText('2건을 모두 저장했어요')).toBeTruthy();
  });

  test('a new scan after a middle save clears its message', async () => {
    mockApi.scanExpensePhoto.mockResolvedValueOnce({ items: [item1, item2] });
    mockApi.scanExpensePhoto.mockResolvedValueOnce({ items: [] });
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await fireEvent.press(await screen.findByLabelText('12월 5일, 스타벅스, 5,600원'));
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByText('12월 5일 지출로 저장했어요')).toBeTruthy();
    await pickAlbum();
    await screen.findByText('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
    expect(screen.queryByText('12월 5일 지출로 저장했어요')).toBeNull();
  });

  test('leaving before the delay does not navigate later', async () => {
    const view = await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    await view.unmount();
    await act(async () => jest.advanceTimersByTime(ALL_DONE_DELAY_MS));
    expect(router.back).not.toHaveBeenCalled();
  });

});

test('a typed-in expense still goes back right away', async () => {
  await render(<NewExpenseScreen />);
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '700');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(router.back).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(/지출로 저장했어요/)).toBeNull();
});
