import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import { ApiError, RequestTimeoutError } from '@/api/client';
import EditExpenseScreen from '@/app/expenses/[id]';
import { confirm } from '@/lib/confirm';
import { currentMonth, seoulDayToDate, todayInSeoul } from '@/lib/month';

const mockApi = { getExpense: jest.fn(), updateExpense: jest.fn(), deleteExpense: jest.fn() };
const mockPicker = jest.fn();
let mockPickedDay: string | null = null;

jest.mock('@/session/session-provider', () => ({
  useSession: () => ({ api: mockApi }),
}));

let mockFrom: string | undefined;
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), push: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: () => ({ id: '7', from: mockFrom }),
}));

jest.mock('@/lib/confirm', () => ({ confirm: jest.fn() }));

// The native stack header sits above the screen; its height offsets the keyboard avoidance.
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 116 }));
// Render the avoider as a plain view that keeps its props, so tests can read the offset.
jest.mock('react-native/Libraries/Components/Keyboard/KeyboardAvoidingView', () => {
  const { createElement } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  return { __esModule: true, default: (props: object) => createElement(View, { ...props, testID: 'keyboard-avoiding' }) };
});

// The SwiftUI picker is native; render its value so tests can see it.
jest.mock('@expo/ui/community/datetime-picker', () => {
  const { createElement } = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: (props: {
      testID?: string;
      value: Date;
      minimumDate: Date;
      onValueChange: (e: unknown, d: Date) => void;
    }) => {
      mockPicker(props);
      return createElement(
        Text,
        {
          testID: props.testID,
          onPress: () =>
            props.onValueChange(
              { nativeEvent: { timestamp: 0, utcOffset: 0 } },
              jest
                .requireActual('@/lib/month')
                .seoulDayToDate(mockPickedDay ?? `${jest.requireActual('@/lib/month').currentMonth()}-03`),
            ),
        },
        props.value.toISOString(),
      );
    },
  };
});

const day17 = `${currentMonth()}-17`;
const thisMonthDay = day17 < todayInSeoul() ? day17 : todayInSeoul();
const loaded = { id: 7, amount: 12000, expenseDate: thisMonthDay, category: 'CAFE', memo: '라떼' };
const mockConfirm = confirm as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mockPickedDay = null;
  mockConfirm.mockResolvedValue(true);
  mockFrom = undefined;
  mockApi.getExpense.mockResolvedValue(loaded);
  mockApi.updateExpense.mockResolvedValue(loaded);
  mockApi.deleteExpense.mockResolvedValue(undefined);
});

async function renderReady() {
  await render(<EditExpenseScreen />);
  await screen.findByLabelText('지출 금액');
}


test('fills the loaded values and disables save until something changes', async () => {
  await renderReady();
  expect(mockApi.getExpense).toHaveBeenCalledWith(7);
  expect(screen.getByLabelText('지출 금액')).toHaveDisplayValue('12,000');
  expect(screen.getByLabelText('메모')).toHaveDisplayValue('라떼');
  expect(screen.getByRole('radio', { name: '카페' })).toBeSelected();
  expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
});

test('sends only the changed amount and returns to that month', async () => {
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(mockApi.updateExpense).toHaveBeenCalledWith(7, { amount: 7000 });
  expect(router.dismissTo).toHaveBeenCalledTimes(1);
  expect(router.dismissTo).toHaveBeenCalledWith({
    pathname: '/expenses',
    params: { month: currentMonth() },
  });
  expect(router.back).not.toHaveBeenCalled();
});

test('clearing the memo sends memo null', async () => {
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('메모'), '   ');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(mockApi.updateExpense).toHaveBeenCalledWith(7, { memo: null });
});

test('tapping the selected category keeps it selected', async () => {
  await renderReady();
  await fireEvent.press(screen.getByRole('radio', { name: '카페' }));

  expect(screen.getByRole('radio', { name: '카페' })).toBeSelected();
  expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
});

test('date picker allows any month since 2000', async () => {
  await renderReady();
  expect(mockPicker).toHaveBeenLastCalledWith(
    expect.objectContaining({ minimumDate: seoulDayToDate('2000-01-01') }),
  );
});

test('shows server field errors and keeps input', async () => {
  mockApi.updateExpense.mockRejectedValue(new ApiError(400, 'INVALID_REQUEST', [{ field: 'amount', message: '금액 오류' }]));
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  await screen.findByText('금액 오류');
  expect(screen.getByLabelText('지출 금액')).toHaveDisplayValue('7,000');
});

test('connection error on save keeps input and retry sends the same body', async () => {
  mockApi.updateExpense.mockRejectedValueOnce(new TypeError('Network request failed'));
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  await screen.findByText('서버에 연결할 수 없어요. 다시 시도해 주세요.');
  expect(screen.getByLabelText('지출 금액')).toHaveDisplayValue('7,000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(mockApi.updateExpense).toHaveBeenCalledTimes(2);
  expect(mockApi.updateExpense.mock.calls[1]).toEqual(mockApi.updateExpense.mock.calls[0]);
});

test('double tap on save sends one request', async () => {
  mockApi.updateExpense.mockReturnValue(new Promise(() => {}));
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  const save = screen.getByRole('button', { name: '저장' });
  await fireEvent.press(save);
  await fireEvent.press(save);

  expect(mockApi.updateExpense).toHaveBeenCalledTimes(1);
});

test('not found on load', async () => {
  mockApi.getExpense.mockRejectedValue(new ApiError(404, 'EXPENSE_NOT_FOUND', []));
  await render(<EditExpenseScreen />);

  await screen.findByText('이미 삭제된 지출이에요');
  await fireEvent.press(screen.getByRole('button', { name: '내역으로' }));
  expect(router.back).toHaveBeenCalledTimes(1);
});

test('not found on save', async () => {
  mockApi.updateExpense.mockRejectedValue(new ApiError(404, 'EXPENSE_NOT_FOUND', []));
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  await screen.findByText('이미 삭제된 지출이에요');
  expect(screen.getByRole('button', { name: '내역으로' })).toBeTruthy();
});

test('load failure then retry', async () => {
  mockApi.getExpense.mockRejectedValueOnce(new TypeError('Network request failed'));
  await render(<EditExpenseScreen />);

  await screen.findByText('서버에 연결할 수 없어요. 다시 시도해 주세요.');
  await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
  await screen.findByLabelText('지출 금액');
  expect(mockApi.getExpense).toHaveBeenCalledTimes(2);
});

test('opens a past-month expense for editing', async () => {
  mockApi.getExpense.mockResolvedValue({ ...loaded, expenseDate: '2026-09-30' });
  await renderReady();

  expect(screen.queryByText('지난달 지출은 아직 고칠 수 없어요')).toBeNull();
});

test('saving into another month returns to that month', async () => {
  mockPickedDay = '2026-09-30';
  mockApi.updateExpense.mockResolvedValue({ ...loaded, expenseDate: '2026-09-30' });
  await renderReady();
  await fireEvent.press(screen.getByTestId('expense-date'));
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(router.dismissTo).toHaveBeenCalledTimes(1);
  expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/expenses', params: { month: '2026-09' } });
});

test('saving within the same past month keeps that month', async () => {
  mockApi.getExpense.mockResolvedValue({ ...loaded, expenseDate: '2026-09-15' });
  mockApi.updateExpense.mockResolvedValue({ ...loaded, expenseDate: '2026-09-15', amount: 7000 });
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(mockApi.updateExpense).toHaveBeenCalledWith(7, { amount: 7000 });
  expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/expenses', params: { month: '2026-09' } });
});

test('cancel in the delete confirm sends nothing', async () => {
  mockConfirm.mockResolvedValue(false);
  await renderReady();
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await act(async () => {});

  expect(mockConfirm).toHaveBeenCalledWith({ title: '이 지출을 삭제할까요?', confirmLabel: '삭제', destructive: true });
  expect(mockApi.deleteExpense).not.toHaveBeenCalled();
});

test('confirm delete calls DELETE and goes back', async () => {
  await renderReady();
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await act(async () => {});

  expect(mockApi.deleteExpense).toHaveBeenCalledWith(7);
  expect(router.back).toHaveBeenCalledTimes(1);
});

test('delete not found still goes back', async () => {
  mockApi.deleteExpense.mockRejectedValue(new ApiError(404, 'EXPENSE_NOT_FOUND', []));
  await renderReady();
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await act(async () => {});

  expect(router.back).toHaveBeenCalledTimes(1);
});

test('delete failure shows the connection error and stays', async () => {
  mockApi.deleteExpense.mockRejectedValue(new TypeError('Network request failed'));
  await renderReady();
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await act(async () => {});

  await screen.findByText('서버에 연결할 수 없어요. 다시 시도해 주세요.');
  expect(router.back).not.toHaveBeenCalled();
  expect(screen.getByLabelText('지출 금액')).toBeTruthy();
});

test('a save timeout says the edit could not be confirmed and keeps the input', async () => {
  mockApi.updateExpense.mockRejectedValue(new RequestTimeoutError());
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  await screen.findByText('수정됐는지 확인하지 못했어요. 월별 통계에서 확인해 주세요.');
  expect(screen.getByLabelText('지출 금액')).toHaveDisplayValue('7,000');
  expect(screen.getByRole('button', { name: '저장' })).toBeEnabled();
  expect(router.dismissTo).not.toHaveBeenCalled();
});

test('a delete timeout says the delete could not be confirmed and stays', async () => {
  mockApi.deleteExpense.mockRejectedValue(new RequestTimeoutError());
  await renderReady();
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await act(async () => {});

  await screen.findByText('삭제됐는지 확인하지 못했어요. 월별 통계에서 확인해 주세요.');
  expect(router.back).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '삭제' })).toBeEnabled();
});

test('a load timeout shows the connection error with retry', async () => {
  mockApi.getExpense.mockRejectedValueOnce(new RequestTimeoutError());
  await render(<EditExpenseScreen />);

  await screen.findByText('서버에 연결할 수 없어요. 다시 시도해 주세요.');
  screen.getByRole('button', { name: '다시 시도' });
});

// Holds each confirm open so a test can answer them later, like a user who taps again before answering.
function holdConfirms() {
  const answers: ((value: boolean) => void)[] = [];
  mockConfirm.mockImplementation(() => new Promise<boolean>((resolve) => answers.push(resolve)));
  return answers;
}

test('accepting two delete confirms that were open together sends one request', async () => {
  const answers = holdConfirms();
  mockApi.deleteExpense.mockReturnValue(new Promise(() => {}));
  await renderReady();
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  expect(answers).toHaveLength(2);

  await act(async () => answers.forEach((answer) => answer(true)));

  expect(mockApi.deleteExpense).toHaveBeenCalledTimes(1);
});

test('after a successful save the buttons stay disabled and a second tap sends nothing', async () => {
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(screen.getByRole('button', { name: '저장' })).toBeDisabled();
  expect(screen.getByRole('button', { name: '삭제' })).toBeDisabled();
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));
  expect(mockApi.updateExpense).toHaveBeenCalledTimes(1);
  expect(router.dismissTo).toHaveBeenCalledTimes(1);
});

test('a delete confirm answered after a successful delete sends nothing more', async () => {
  const answers = holdConfirms();
  await renderReady();
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));

  await act(async () => answers[0](true));
  expect(screen.getByRole('button', { name: '삭제' })).toBeDisabled();
  await act(async () => answers[1](true));

  expect(mockApi.deleteExpense).toHaveBeenCalledTimes(1);
  expect(router.back).toHaveBeenCalledTimes(1);
});

test('a delete confirm answered while a save is in flight sends no delete', async () => {
  const answers = holdConfirms();
  mockApi.updateExpense.mockReturnValue(new Promise(() => {}));
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  await act(async () => answers[0](true));

  expect(mockApi.deleteExpense).not.toHaveBeenCalled();
});

test('while a save is in flight delete is disabled and opens no confirm', async () => {
  mockApi.updateExpense.mockReturnValue(new Promise(() => {}));
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  const del = screen.getByRole('button', { name: '삭제' });
  expect(del).toBeDisabled();
  await fireEvent.press(del);
  expect(mockConfirm).not.toHaveBeenCalled();
  expect(mockApi.deleteExpense).not.toHaveBeenCalled();
});

test('while a delete is in flight save is disabled', async () => {
  mockApi.deleteExpense.mockReturnValue(new Promise(() => {}));
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
  await act(async () => {});

  const save = screen.getByRole('button', { name: '저장' });
  expect(save).toBeDisabled();
  await fireEvent.press(save);
  expect(mockApi.updateExpense).not.toHaveBeenCalled();
});

test('lifts the save footer by the header height so the keypad does not cover it', async () => {
  await renderReady();
  expect(screen.getByTestId('keyboard-avoiding').props.keyboardVerticalOffset).toBe(116);
});

test('an amount event from before a category tap keeps the chosen category', async () => {
  await renderReady();
  const lateAmountChange = screen.getByLabelText('지출 금액').props.onChangeText as (t: string) => void;
  await fireEvent.press(screen.getByRole('radio', { name: '식비' }));
  await act(() => lateAmountChange('7000'));
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(mockApi.updateExpense).toHaveBeenCalledWith(7, { amount: 7000, category: 'FOOD' });
});

test('opened from the category list, saving within the same month goes back', async () => {
  mockFrom = 'category';
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(router.back).toHaveBeenCalledTimes(1);
  expect(router.dismissTo).not.toHaveBeenCalled();
});

test('opened from the category list, moving the expense to another month goes to that month', async () => {
  mockFrom = 'category';
  mockApi.getExpense.mockResolvedValue({ ...loaded, expenseDate: '2026-09-15' });
  mockApi.updateExpense.mockResolvedValue({ ...loaded, expenseDate: '2026-08-31' });
  await renderReady();
  await fireEvent.changeText(screen.getByLabelText('지출 금액'), '7000');
  await fireEvent.press(screen.getByRole('button', { name: '저장' }));

  expect(router.back).not.toHaveBeenCalled();
  expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/expenses', params: { month: '2026-08' } });
});
