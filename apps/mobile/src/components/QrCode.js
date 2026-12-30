// apps/mobile/src/components/QrCode.js
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { create } from 'qrcode/lib/core/qrcode';

const CELL = 4;
const MARGIN = 4; // Empty cells around the code, which scanners need

// Draws the code on the phone, so the key in it is never sent anywhere
export function QrCode({ value, label }) {
  const { size, bars } = useMemo(() => {
    const { modules } = create(value, { errorCorrectionLevel: 'M' });
    const found = [];
    for (let row = 0; row < modules.size; row += 1) {
      for (let column = 0; column < modules.size; column += 1) {
        if (!modules.get(row, column)) continue;
        const start = column;
        while (column + 1 < modules.size && modules.get(row, column + 1)) column += 1;
        found.push({ row, start, length: column - start + 1 });
      }
    }
    return { size: modules.size, bars: found };
  }, [value]);

  const side = (size + 2 * MARGIN) * CELL;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={[styles.code, { width: side, height: side }]}>
      {bars.map(({ row, start, length }) => (
        <View
          key={`${row}-${start}`}
          style={[styles.bar, { top: (row + MARGIN) * CELL, left: (start + MARGIN) * CELL, width: length * CELL }]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  code: { backgroundColor: '#FFFFFF', alignSelf: 'center' },
  bar: { position: 'absolute', height: CELL, backgroundColor: '#000000' },
});
