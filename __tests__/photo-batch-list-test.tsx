import { fireEvent, render, screen } from '@testing-library/react-native';

import type { PhotoScanItem } from '@/api/types';
import { PhotoBatchList } from '@/components/photo-batch-list';
import { rowLabel, type BatchRow } from '@/lib/photo-batch';

const item = (over: Partial<PhotoScanItem> = {}): PhotoScanItem => ({
  amount: 3200,
  expenseDate: '2026-12-05',
  dateEstimated: false,
  category: 'OTHER',
  merchant: 'GS25',
  ...over,
});

const rows: BatchRow[] = [
  { item: item(), checked: true },
  { item: item({ amount: 5000, merchant: 'CU', dateEstimated: true }), checked: true },
  { item: item({ amount: 700, merchant: '약국' }), checked: false },
];

async function setup(over: Partial<React.ComponentProps<typeof PhotoBatchList>> = {}) {
  const props = {
    rows,
    editingIndex: null,
    disabled: false,
    saving: false,
    onToggle: jest.fn(),
    onEdit: jest.fn(),
    onSave: jest.fn(),
    ...over,
  };
  await render(<PhotoBatchList {...props} />);
  return props;
}

describe('PhotoBatchList', () => {
  it('says the date is estimated in both labels', async () => {
    await setup();
    expect(screen.getByRole('checkbox', { name: '12월 5일, CU, 5,000원, 기타, 날짜 추정' })).toBeTruthy();
    expect(screen.getByLabelText('12월 5일, CU, 5,000원, 기타, 날짜 추정 고치기')).toBeTruthy();
  });

  it('calls onToggle and onEdit with the row index', async () => {
    const props = await setup();
    await fireEvent.press(screen.getByRole('checkbox', { name: rowLabel(rows[1]) }));
    expect(props.onToggle).toHaveBeenCalledWith(1);
    await fireEvent.press(screen.getByLabelText(`${rowLabel(rows[2])} 고치기`));
    expect(props.onEdit).toHaveBeenCalledWith(2);
  });

  it('exposes checked state on the checkbox', async () => {
    await setup();
    expect(screen.getByRole('checkbox', { name: rowLabel(rows[0]) })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: rowLabel(rows[2]) })).not.toBeChecked();
  });

  it('shows the checked count and saves', async () => {
    const props = await setup();
    await fireEvent.press(screen.getByRole('button', { name: '선택한 2건 저장' }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
  });

  it('blocks saving with zero checked rows', async () => {
    const props = await setup({ rows: rows.map((r) => ({ ...r, checked: false })) });
    await fireEvent.press(screen.getByRole('button', { name: '선택한 0건 저장' }));
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('blocks saving while editing', async () => {
    const props = await setup({ editingIndex: 0 });
    await fireEvent.press(screen.getByRole('button', { name: '선택한 2건 저장' }));
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('blocks saving while disabled', async () => {
    const props = await setup({ disabled: true });
    await fireEvent.press(screen.getByRole('button', { name: '선택한 2건 저장' }));
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('does not toggle a row while disabled', async () => {
    const props = await setup({ disabled: true });
    await fireEvent.press(screen.getByRole('checkbox', { name: rowLabel(rows[0]) }));
    expect(props.onToggle).not.toHaveBeenCalled();
  });

  it('disables the save button while saving', async () => {
    const props = await setup({ saving: true });
    const button = screen.getByRole('button', { name: '선택한 2건 저장' });
    await fireEvent.press(button);
    expect(props.onSave).not.toHaveBeenCalled();
  });

  it('marks estimated dates', async () => {
    await setup();
    expect(screen.getAllByText('날짜 추정')).toHaveLength(1);
  });
});
