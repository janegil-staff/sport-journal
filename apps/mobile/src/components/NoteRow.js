// apps/mobile/src/components/NoteRow.js
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space } from '../theme';

export function NoteRow({ title, details, warning, mark, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, details, mark, warning].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.primarySoft }]}
    >
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.details}>{details}</Text>
        {mark ? <Text style={styles.details}>{mark}</Text> : null}
        {warning ? <Text style={styles.warning}>{warning}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 17, fontWeight: '600', color: colors.text },
  details: { fontSize: 14, color: colors.muted },
  warning: { fontSize: 14, color: colors.danger },
});
