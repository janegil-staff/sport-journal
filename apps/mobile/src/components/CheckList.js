// apps/mobile/src/components/CheckList.js
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

// Several choices at once. values: the chosen ones.
export function CheckList({ options, values, onChange, empty }) {
  if (!options.length) return <Text style={styles.text}>{empty}</Text>;
  return (
    <View style={{ gap: space.sm }}>
      {options.map(({ value, label }) => {
        const checked = values.includes(value);
        return (
          <Pressable
            key={value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked }}
            onPress={() => onChange(checked ? values.filter((other) => other !== value) : [...values, value])}
            style={[styles.option, checked && styles.checked]}
          >
            <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={24} color={checked ? colors.primary : colors.muted} />
            <Text style={styles.text}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
  },
  checked: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  text: { flex: 1, fontSize: 16, lineHeight: 22, color: colors.text },
});
