import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ExpenseDateField } from '@/components/expense-date-field.web';

const baseProps = { day: '2026-10-25', minDay: '2026-01-01', maxDay: '2026-10-25' };

function input() {
  return screen.getByLabelText('날짜');
}

test('shows the current day with min and max bounds', async () => {
  await render(<ExpenseDateField {...baseProps} onChange={jest.fn()} />);
  expect(input().props.value).toBe('2026-10-25');
  expect(input().props.min).toBe('2026-01-01');
  expect(input().props.max).toBe('2026-10-25');
  expect(input().props.type).toBe('date');
});

test('reports a picked day inside the range', async () => {
  const onChange = jest.fn();
  await render(<ExpenseDateField {...baseProps} onChange={onChange} />);
  await fireEvent(input(), 'change', { target: { value: '2026-10-03' } });
  expect(onChange).toHaveBeenCalledWith('2026-10-03');
});

test.each(['', '2025-12-31', '2026-10-26'])('ignores %p', async (value) => {
  const onChange = jest.fn();
  await render(<ExpenseDateField {...baseProps} onChange={onChange} />);
  await fireEvent(input(), 'change', { target: { value } });
  expect(onChange).not.toHaveBeenCalled();
});

// iOS WebKit centres the value of a date input and pins it to the top, so the field shows our own
// label laid out like the Android field and keeps the real input as a transparent tap target on top.
test('shows the day as a label laid out like the native field', async () => {
  await render(<ExpenseDateField {...baseProps} onChange={jest.fn()} />);
  expect(screen.getByText('2026년 10월 25일')).toBeTruthy();
});

test('covers the field with a transparent date input that receives the tap', async () => {
  await render(<ExpenseDateField {...baseProps} onChange={jest.fn()} />);
  expect(input().props.style).toEqual(
    expect.objectContaining({ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0 }),
  );
  // Below 16px iOS zooms the page when the input is focused.
  expect(input().props.style.fontSize).toBeGreaterThanOrEqual(16);
});

test('opens the browser picker on click where showPicker exists', async () => {
  await render(<ExpenseDateField {...baseProps} onChange={jest.fn()} />);
  const showPicker = jest.fn();
  await fireEvent(input(), 'click', { currentTarget: { showPicker } });
  expect(showPicker).toHaveBeenCalled();
});

test('ignores a click when showPicker is missing or throws', async () => {
  await render(<ExpenseDateField {...baseProps} onChange={jest.fn()} />);
  await fireEvent(input(), 'click', { currentTarget: {} });
  await fireEvent(input(), 'click', {
    currentTarget: {
      showPicker: () => {
        throw new Error('NotAllowedError');
      },
    },
  });
});

// The field hugs its label like a button instead of stretching across the form (no empty right side).
test('fits the field to the date label', async () => {
  await render(<ExpenseDateField {...baseProps} onChange={jest.fn()} />);
  const field = screen.getByTestId('expense-date-field');
  expect(StyleSheet.flatten(field.props.style)).toEqual(expect.objectContaining({ alignSelf: 'flex-start' }));
});
