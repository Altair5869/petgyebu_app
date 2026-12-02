import { fireEvent, render, screen } from '@testing-library/react-native';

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

// Mobile WebKit and Chrome give date inputs an intrinsic min width and native appearance that ignore
// width: 100%, so the field spilled past the right edge in the Toss app. The style must let it shrink.
test('stays inside its container on narrow screens', async () => {
  await render(<ExpenseDateField {...baseProps} onChange={jest.fn()} />);
  expect(input().props.style).toEqual(
    expect.objectContaining({
      display: 'block',
      width: '100%',
      maxWidth: '100%',
      minWidth: 0,
      boxSizing: 'border-box',
      appearance: 'none',
      WebkitAppearance: 'none',
    }),
  );
});
