import { fireEvent, render, screen } from '@testing-library/react-native';

import type { Expense } from '@/api/types';
import { ExpenseRow } from '@/components/expense-row';
import { expenseRowText } from '@/lib/expense';
import { formatWon } from '@/lib/money';

const expense: Expense = { id: 1, amount: 3200, expenseDate: '2026-12-05', category: 'OTHER', memo: '간식' };
const { title, subtitle } = expenseRowText(expense);
const label = `${title}, ${subtitle}, ${formatWon(expense.amount)}`;

describe('ExpenseRow', () => {
  it('without selection stays a plain button', async () => {
    const onPress = jest.fn();
    await render(<ExpenseRow expense={expense} onPress={onPress} />);
    expect(screen.queryByRole('checkbox')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: label }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('with selection acts as a checkbox and toggles instead of opening', async () => {
    const onPress = jest.fn();
    const onToggle = jest.fn();
    await render(<ExpenseRow expense={expense} onPress={onPress} selection={{ checked: true, onToggle }} />);
    expect(screen.queryByRole('button')).toBeNull();
    const box = screen.getByRole('checkbox', { name: label });
    expect(box).toBeChecked();
    await fireEvent.press(box);
    expect(onToggle).toHaveBeenCalledTimes(1);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows unchecked state', async () => {
    await render(<ExpenseRow expense={expense} onPress={jest.fn()} selection={{ checked: false, onToggle: jest.fn() }} />);
    expect(screen.getByRole('checkbox', { name: label })).not.toBeChecked();
  });
});
