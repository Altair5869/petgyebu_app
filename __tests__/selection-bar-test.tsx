import { fireEvent, render, screen } from '@testing-library/react-native';

import { SelectionBar } from '@/components/selection-bar';
import { LIMIT_MESSAGE } from '@/hooks/use-expense-selection';

const setup = async (over: Partial<React.ComponentProps<typeof SelectionBar>> = {}) => {
  const props = {
    count: 3,
    limitHit: false,
    allSelected: false,
    deleting: false,
    onSelectAll: jest.fn(),
    onClearAll: jest.fn(),
    onCancel: jest.fn(),
    onDelete: jest.fn(),
    ...over,
  };
  await render(<SelectionBar {...props} />);
  return props;
};

describe('SelectionBar', () => {
  it('shows the count and deletes', async () => {
    const p = await setup();
    await fireEvent.press(screen.getByRole('button', { name: '3건 삭제' }));
    expect(p.onDelete).toHaveBeenCalledTimes(1);
  });

  it('blocks delete at zero', async () => {
    const p = await setup({ count: 0 });
    await fireEvent.press(screen.getByRole('button', { name: '0건 삭제' }));
    expect(p.onDelete).not.toHaveBeenCalled();
  });

  it('blocks delete while deleting', async () => {
    const p = await setup({ deleting: true });
    await fireEvent.press(screen.getByRole('button', { name: '3건 삭제' }));
    expect(p.onDelete).not.toHaveBeenCalled();
  });

  it('shows the limit message only when the limit was hit', async () => {
    await setup({ limitHit: true });
    expect(screen.getByText(LIMIT_MESSAGE)).toBeTruthy();
  });

  it('hides the limit message otherwise', async () => {
    await setup();
    expect(screen.queryByText(LIMIT_MESSAGE)).toBeNull();
  });

  it('select all / clear all label switches and calls back', async () => {
    const p = await setup();
    expect(screen.queryByRole('button', { name: '전체 해제' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '전체 선택' }));
    expect(p.onSelectAll).toHaveBeenCalledTimes(1);
  });

  it('clears all when everything is selected', async () => {
    const p = await setup({ allSelected: true });
    expect(screen.queryByRole('button', { name: '전체 선택' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '전체 해제' }));
    expect(p.onClearAll).toHaveBeenCalledTimes(1);
  });

  it('cancels', async () => {
    const p = await setup();
    await fireEvent.press(screen.getByRole('button', { name: '취소' }));
    expect(p.onCancel).toHaveBeenCalledTimes(1);
  });
});
