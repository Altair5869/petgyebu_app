import type { CSSProperties } from 'react';

import { colors, fonts } from '@/theme';

type Props = {
  day: string;
  minDay: string;
  maxDay: string;
  onChange: (day: string) => void;
  os?: string;
};

// Days are zero-padded YYYY-MM-DD Seoul calendar days, the same format <input type="date"> uses,
// so values and limits pass through without time zone conversion and compare as strings.
export function ExpenseDateField({ day, minDay, maxDay, onChange }: Props) {
  return (
    <input
      type="date"
      data-testid="expense-date"
      aria-label="날짜"
      value={day}
      min={minDay}
      max={maxDay}
      style={inputStyle}
      onChange={(event) => {
        const picked = event.target.value;
        if (picked && picked >= minDay && picked <= maxDay) onChange(picked);
      }}
    />
  );
}

// Mobile browsers give date inputs a native appearance with an intrinsic minimum width that ignores
// width: 100%, which pushed the field past the right edge in the Toss app. Drop the native
// appearance and let the field shrink to its container.
const inputStyle: CSSProperties = {
  boxSizing: 'border-box',
  display: 'block',
  minHeight: 56,
  width: '100%',
  maxWidth: '100%',
  minWidth: 0,
  appearance: 'none',
  WebkitAppearance: 'none',
  textAlign: 'left',
  border: `1px solid ${colors.border}`,
  borderRadius: 16,
  backgroundColor: colors.surface,
  padding: '0 16px',
  fontFamily: fonts.regular,
  fontSize: 16,
  color: colors.text,
};
