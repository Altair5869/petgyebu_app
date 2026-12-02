import type { CSSProperties, MouseEvent } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { fullDayLabel } from '@/lib/month';
import { colors, fonts } from '@/theme';

type Props = {
  day: string;
  minDay: string;
  maxDay: string;
  onChange: (day: string) => void;
  os?: string;
};

// iOS WebKit centres a date input's value and pins it to the top of the box, ignoring text-align and
// vertical padding. So the field draws its own label laid out like the Android field, and the real
// <input type="date"> sits on top, transparent, to receive the tap and open the system picker.
// Days are zero-padded YYYY-MM-DD Seoul calendar days, the same format <input type="date"> uses,
// so values and limits pass through without time zone conversion and compare as strings.
export function ExpenseDateField({ day, minDay, maxDay, onChange }: Props) {
  return (
    <View testID="expense-date-field" style={styles.field}>
      <Text style={styles.text}>{fullDayLabel(day)}</Text>
      <input
        type="date"
        data-testid="expense-date"
        aria-label="날짜"
        value={day}
        min={minDay}
        max={maxDay}
        style={overlayStyle}
        onClick={openPicker}
        onChange={(event) => {
          const picked = event.target.value;
          if (picked && picked >= minDay && picked <= maxDay) onChange(picked);
        }}
      />
    </View>
  );
}

// Desktop browsers only open the picker from their own icon; mobile browsers open it on any tap.
function openPicker(event: MouseEvent<HTMLInputElement>) {
  try {
    event.currentTarget.showPicker?.();
  } catch {
    // Some browsers refuse showPicker outside a trusted gesture; the input still takes the tap.
  }
}

const overlayStyle: CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 0,
  width: '100%',
  height: '100%',
  margin: 0,
  padding: 0,
  border: 0,
  opacity: 0,
  cursor: 'pointer',
  // Below 16px iOS zooms the page when the input is focused.
  fontSize: 16,
  boxSizing: 'border-box',
  appearance: 'none',
  WebkitAppearance: 'none',
};

const styles = StyleSheet.create({
  // Hugs the label like a button so no empty space is left on the right.
  field: {
    position: 'relative',
    alignSelf: 'flex-start',
    minHeight: 56,
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 16,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    overflow: 'hidden',
  },
  text: { fontFamily: fonts.regular, fontSize: 16, color: colors.text },
});
