import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ApiError, RequestTimeoutError } from '@/api/client';
import NewExpenseScreen from '@/app/expenses/new';
import { PhotoFillPanel } from '@/components/photo-fill-panel';

const mockApi = { createExpense: jest.fn(), createExpenses: jest.fn(), scanExpensePhoto: jest.fn() };
let mockKeyCount = 0;
const mockPickPhoto = jest.fn();
const mockHasSeen = jest.fn();
const mockMarkSeen = jest.fn();

jest.mock('expo-crypto', () => ({ randomUUID: () => `k${++mockKeyCount}` }));
jest.mock('@/session/session-provider', () => ({ useSession: () => ({ api: mockApi }) }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() } }));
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

const NOTICE = '사진은 지출을 읽기 위해 Anthropic(미국)으로 보내요. 펫계부는 저장하지 않고, Anthropic은 30일 안에 지워요';
const item1 = { amount: 5600, expenseDate: '2026-12-05', dateEstimated: false, category: 'CAFE', merchant: '스타벅스' };
const item2 = { amount: 12000, expenseDate: '2026-12-04', dateEstimated: false, category: 'FOOD', merchant: '김밥천국' };
const DATE_HINT = '사진에 연도나 날짜가 없어 추정했어요. 날짜를 확인해 주세요';

beforeEach(() => {
  jest.clearAllMocks();
  mockKeyCount = 0;
  mockApi.createExpenses.mockImplementation(async (body: { expenseDate: string }[]) => body.map((b, i) => ({ id: i, ...b })));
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
      onResults={jest.fn()}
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

test('editing an estimated row shows the hint, and applying clears it', async () => {
  mockApi.scanExpensePhoto.mockResolvedValue({ items: [{ ...item1, dateEstimated: true }, item2] });
  await render(<NewExpenseScreen />);
  await pickAlbum();
  await screen.findAllByRole('checkbox');
  expect(screen.queryByText(DATE_HINT)).toBeNull();
  await fireEvent.press(screen.getByLabelText('12월 5일, 스타벅스, 5,600원, 카페, 날짜 추정 고치기'));
  expect(screen.getByText(DATE_HINT)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: '목록에 반영' }));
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
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.getByText('12월 5일 지출로 저장했어요')).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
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

describe('several results as a checklist', () => {
  const item3 = { amount: 3000, expenseDate: '2026-12-03', dateEstimated: false, category: null, merchant: null };
  const L1 = '12월 5일, 스타벅스, 5,600원, 카페';
  beforeEach(() => mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2, item3] }));

  async function listed() {
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByRole('button', { name: '선택한 3건 저장' });
  }

  test('shows every row checked, the batch button, no save button and an empty form', async () => {
    await listed();
    const boxes = screen.getAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    boxes.forEach((b) => expect(b.props.accessibilityState.checked).toBe(true));
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    expect(screen.queryByLabelText('지출 금액')).toBeNull();
  });

  test('unchecking a row saves only the checked ones, in order', async () => {
    await listed();
    await fireEvent.press(screen.getAllByRole('checkbox')[1]);
    await fireEvent.press(screen.getByRole('button', { name: '선택한 2건 저장' }));
    expect(mockApi.createExpenses).toHaveBeenCalledWith(
      [
        { amount: 5600, expenseDate: '2026-12-05', category: 'CAFE', memo: '스타벅스' },
        { amount: 3000, expenseDate: '2026-12-03', category: 'OTHER', memo: null },
      ],
      'k1',
    );
    expect(mockApi.createExpense).not.toHaveBeenCalled();
  });

  test('editing: apply updates the row and the saved body', async () => {
    await listed();
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    expect(screen.getByLabelText('지출 금액').props.value).toBe('5,600');
    expect(screen.queryByRole('button', { name: '저장' })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('지출 금액'), '9000');
    await fireEvent.press(screen.getByRole('button', { name: '목록에 반영' }));
    expect(screen.getByLabelText('12월 5일, 스타벅스, 9,000원, 카페')).toBeTruthy();
    expect(screen.queryByLabelText('지출 금액')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    expect(mockApi.createExpenses.mock.calls[0][0][0].amount).toBe(9000);
  });

  test('the form shows only while a row is edited, with that row values', async () => {
    await listed();
    expect(screen.queryByLabelText('지출 금액')).toBeNull();
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    expect(screen.getByLabelText('지출 금액').props.value).toBe('5,600');
    await fireEvent.press(screen.getByRole('button', { name: '취소' }));
    expect(screen.queryByLabelText('지출 금액')).toBeNull();
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    await fireEvent.press(screen.getByRole('button', { name: '목록에 반영' }));
    expect(screen.queryByLabelText('지출 금액')).toBeNull();
  });

  test('typed input does not come back after the list is replaced by an empty scan', async () => {
    await render(<NewExpenseScreen />);
    await fireEvent.changeText(screen.getByLabelText('지출 금액'), '100');
    await pickAlbum();
    await screen.findByRole('button', { name: '선택한 3건 저장' });
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [] });
    await pickAlbum();
    await screen.findByText('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
    expect(screen.getByLabelText('지출 금액').props.value).toBe('');
  });

  test('a one-item photo value does not come back after a list and an empty scan', async () => {
    mockApi.scanExpensePhoto.mockResolvedValueOnce({ items: [item1] });
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
    await pickAlbum();
    await screen.findByRole('button', { name: '선택한 3건 저장' });
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [] });
    await pickAlbum();
    await screen.findByText('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
    expect(screen.getByLabelText('지출 금액').props.value).toBe('');
  });

  test('a new scan during an edit drops the edited value', async () => {
    await listed();
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [] });
    await pickAlbum();
    await screen.findByText('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
    expect(screen.queryByRole('button', { name: '목록에 반영' })).toBeNull();
    expect(screen.getByLabelText('지출 금액').props.value).toBe('');
    expect(screen.getByRole('button', { name: '저장' })).toBeTruthy();
  });

  test('editing: cancel keeps the row as it was', async () => {
    await listed();
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    await fireEvent.changeText(screen.getByLabelText('지출 금액'), '9000');
    await fireEvent.press(screen.getByRole('button', { name: '취소' }));
    expect(screen.getByLabelText(L1)).toBeTruthy();
    expect(screen.queryByLabelText('지출 금액')).toBeNull();
    expect(screen.queryByRole('button', { name: '목록에 반영' })).toBeNull();
  });

  test('editing: an invalid amount cannot be applied, and the batch save is blocked', async () => {
    await listed();
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    await fireEvent.changeText(screen.getByLabelText('지출 금액'), '');
    await fireEvent.press(screen.getByRole('button', { name: '목록에 반영' }));
    expect(screen.getByRole('button', { name: '목록에 반영' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '선택한 3건 저장' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    expect(mockApi.createExpenses).not.toHaveBeenCalled();
  });

  test('unchecking the row being edited ends the edit', async () => {
    await listed();
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    await fireEvent.press(screen.getAllByRole('checkbox')[0]);
    expect(screen.queryByRole('button', { name: '목록에 반영' })).toBeNull();
    expect(screen.queryByLabelText('지출 금액')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '선택한 2건 저장' }));
    expect(mockApi.createExpenses.mock.calls[0][0]).toHaveLength(2);
  });

  test('a new scan clears the list', async () => {
    await listed();
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [] });
    await pickAlbum();
    await screen.findByText('사진에서 지출을 찾지 못했어요. 직접 입력해 주세요');
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.getByRole('button', { name: '저장' })).toBeTruthy();
  });

  test('a failed save keeps the list; retrying reuses the key, a changed value gets a new one', async () => {
    mockApi.createExpenses.mockRejectedValueOnce(new RequestTimeoutError());
    await listed();
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    expect(await screen.findByText(/저장됐는지 확인하지 못했어요/)).toBeTruthy();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    mockApi.createExpenses.mockRejectedValueOnce(new RequestTimeoutError());
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    expect(mockApi.createExpenses.mock.calls[1][1]).toBe(mockApi.createExpenses.mock.calls[0][1]);
    await fireEvent.press(screen.getByLabelText(`${L1} 고치기`));
    await fireEvent.changeText(screen.getByLabelText('지출 금액'), '9000');
    await fireEvent.press(screen.getByRole('button', { name: '목록에 반영' }));
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    expect(mockApi.createExpenses.mock.calls[2][1]).not.toBe(mockApi.createExpenses.mock.calls[0][1]);
  });

  test('a rescan after a timeout keeps the key for the same items', async () => {
    mockApi.createExpenses.mockRejectedValueOnce(new RequestTimeoutError());
    await listed();
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    await screen.findByText(/저장됐는지 확인하지 못했어요/);
    await pickAlbum();
    await screen.findByRole('button', { name: '선택한 3건 저장' });
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    expect(mockApi.createExpenses).toHaveBeenCalledTimes(2);
    expect(mockApi.createExpenses.mock.calls[1][1]).toBe(mockApi.createExpenses.mock.calls[0][1]);
  });

  test('the batch save button is disabled while a scan is in flight', async () => {
    await listed();
    mockPickPhoto.mockReturnValue(new Promise(() => {}));
    await pickAlbum();
    expect(screen.getByRole('button', { name: '선택한 3건 저장' })).toBeDisabled();
  });

  test('a server error names the on-screen row even with an unchecked first row', async () => {
    await listed();
    await fireEvent.press(screen.getAllByRole('checkbox')[0]);
    mockApi.createExpenses.mockRejectedValueOnce(new ApiError(400, 'INVALID_REQUEST', [{ field: 'expenses[0].amount', message: 'x' }]));
    await fireEvent.press(screen.getByRole('button', { name: '선택한 2건 저장' }));
    expect(await screen.findByText('2번째 지출의 값을 확인해 주세요')).toBeTruthy();
  });

  test('toggling a row clears the save error', async () => {
    await listed();
    mockApi.createExpenses.mockRejectedValueOnce(new RequestTimeoutError());
    await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
    await screen.findByText(/저장됐는지 확인하지 못했어요/);
    await fireEvent.press(screen.getAllByRole('checkbox')[0]);
    expect(screen.queryByText(/저장됐는지 확인하지 못했어요/)).toBeNull();
  });

  describe('on success', () => {
    beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-08T03:00:00Z') }));
    afterEach(() => jest.useRealTimers());

    test('says how many were saved, locks, then goes back after the delay', async () => {
      await listed();
      await fireEvent.press(screen.getByRole('button', { name: '선택한 3건 저장' }));
      expect(await screen.findByText('3건을 저장했어요')).toBeTruthy();
      expect(screen.getAllByRole('checkbox')[0].props.accessibilityState.disabled).toBe(true);
      expect(router.back).not.toHaveBeenCalled();
      await act(async () => jest.advanceTimersByTime(1500));
      expect(router.back).toHaveBeenCalledTimes(1);
    });

    test('leaving before the delay does not navigate later', async () => {
      mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2] });
      const view = await render(<NewExpenseScreen />);
      await pickAlbum();
      await fireEvent.press(await screen.findByRole('button', { name: '선택한 2건 저장' }));
      await view.unmount();
      await act(async () => jest.advanceTimersByTime(1500));
      expect(router.back).not.toHaveBeenCalled();
    });
  });
});

describe('records in another month', () => {
  beforeEach(() => jest.useFakeTimers({ now: new Date('2026-12-08T03:00:00Z') }));
  afterEach(() => jest.useRealTimers());

  test('one result saved to another month stays open with a records button instead of closing', async () => {
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [{ ...item1, expenseDate: '2026-11-30' }] });
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(
      screen.getByText('11월 30일 지출로 저장했어요. 이번 달이 아니라 홈에는 보이지 않아요. 월별 통계에서 볼 수 있어요'),
    ).toBeTruthy();
    await act(async () => jest.advanceTimersByTime(5000));
    expect(router.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: '11월 기록 보기' }));
    expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/expenses', params: { month: '2026-11' } });
  });

  test('a batch with other months shows a button per month, latest first, and 홈으로 goes back', async () => {
    mockApi.scanExpensePhoto.mockResolvedValue({ items: [item1, item2] });
    mockApi.createExpenses.mockResolvedValue([
      { id: 1, amount: 5600, expenseDate: '2026-11-05', category: 'CAFE', memo: null },
      { id: 2, amount: 12000, expenseDate: '2025-12-04', category: 'FOOD', memo: null },
    ]);
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await fireEvent.press(await screen.findByRole('button', { name: '선택한 2건 저장' }));
    await act(async () => jest.advanceTimersByTime(5000));
    expect(router.back).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole('button', { name: /기록 보기$/ }).map((b) => b.props.accessibilityLabel);
    expect(buttons).toEqual(['11월 기록 보기', '2025년 12월 기록 보기']);
    await fireEvent.press(screen.getByRole('button', { name: '홈으로' }));
    expect(router.dismissTo).toHaveBeenCalledWith('/');
    expect(router.back).not.toHaveBeenCalled();
  });

  test('everything in this month still closes by itself', async () => {
    await render(<NewExpenseScreen />);
    await pickAlbum();
    await screen.findByText('사진에서 가져왔어요. 맞는지 확인해 주세요');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(screen.queryByRole('button', { name: /기록 보기$/ })).toBeNull();
    await act(async () => jest.advanceTimersByTime(1500));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});
