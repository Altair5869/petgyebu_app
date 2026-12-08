import { act, renderHook } from '@testing-library/react-native';

import { LIMIT_MESSAGE, MAX_BATCH_DELETE, useExpenseSelection } from '@/hooks/use-expense-selection';

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

test('exports the limit and its message', () => {
  expect(MAX_BATCH_DELETE).toBe(100);
  expect(LIMIT_MESSAGE).toBe('한 번에 100건까지 삭제할 수 있어요');
});

test('toggle adds and removes ids in selection mode', async () => {
  const { result } = await renderHook(() => useExpenseSelection());
  expect(result.current.active).toBe(false);

  await act(async () => result.current.start());
  await act(async () => result.current.toggle(1));
  await act(async () => result.current.toggle(2));
  await act(async () => result.current.toggle(1));

  expect(result.current.active).toBe(true);
  expect([...result.current.selected]).toEqual([2]);
});

test('blocks the 101st id, flags the limit, and still allows deselecting', async () => {
  const { result } = await renderHook(() => useExpenseSelection());
  await act(async () => result.current.start());
  await act(async () => result.current.selectAll(range(100)));
  expect(result.current.limitHit).toBe(false);

  await act(async () => result.current.toggle(101));
  expect(result.current.selected.size).toBe(100);
  expect(result.current.selected.has(101)).toBe(false);
  expect(result.current.limitHit).toBe(true);

  await act(async () => result.current.toggle(5));
  expect(result.current.selected.size).toBe(99);
  expect(result.current.selected.has(5)).toBe(false);
});

test('selectAll takes the first 100 and flags the limit when truncated', async () => {
  const { result } = await renderHook(() => useExpenseSelection());
  await act(async () => result.current.start());
  await act(async () => result.current.selectAll(range(150)));

  expect([...result.current.selected]).toEqual(range(100));
  expect(result.current.limitHit).toBe(true);
});

test('clearAll empties the selection but keeps the mode', async () => {
  const { result } = await renderHook(() => useExpenseSelection());
  await act(async () => result.current.start());
  await act(async () => result.current.selectAll([1, 2]));
  await act(async () => result.current.clearAll());

  expect(result.current.selected.size).toBe(0);
  expect(result.current.active).toBe(true);
});

test('cancel resets mode, selection and limitHit', async () => {
  const { result } = await renderHook(() => useExpenseSelection());
  await act(async () => result.current.start());
  await act(async () => result.current.selectAll(range(150)));
  await act(async () => result.current.cancel());

  expect(result.current).toMatchObject({ active: false, limitHit: false });
  expect(result.current.selected.size).toBe(0);
});

test('keeps the existing selection when more rows load and are toggled', async () => {
  const { result } = await renderHook(() => useExpenseSelection());
  await act(async () => result.current.start());
  await act(async () => result.current.selectAll([1, 2]));
  await act(async () => result.current.toggle(3));

  expect([...result.current.selected]).toEqual([1, 2, 3]);
});
