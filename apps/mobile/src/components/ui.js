// src/components/ui.js
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSession } from '../context/session';
import { colors, maxWidth, radius, space } from '../theme';

export function Screen({ children, centered = false }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, centered && styles.centered]}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
    >
      <View style={styles.column}>{children}</View>
    </ScrollView>
  );
}

export function Card({ title, children }) {
  return (
    <View style={styles.card}>
      {title ? (
        <Text accessibilityRole="header" style={styles.cardTitle}>
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

export function Row({ label, value }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

export function Field({ label, hint, onChangeText, ...props }) {
  const { markActive } = useSession();
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        style={[styles.input, props.multiline && styles.multiline]}
        onChangeText={(value) => {
          markActive(); // Typing counts as activity
          onChangeText(value);
        }}
        {...props}
      />
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Choice({ label, value, options, onChange }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.choice}>
      <Text style={styles.label}>{label}</Text>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            style={[styles.option, selected && styles.optionSelected]}
          >
            <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', loading = false, disabled = false }) {
  const primary = variant === 'primary';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        primary ? styles.buttonPrimary : styles.buttonSecondary,
        (pressed || disabled) && { opacity: 0.6 },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={primary ? '#FFFFFF' : colors.primary} />
      ) : (
        <Text style={[styles.buttonText, !primary && { color: colors.primary }]}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Notice({ children, tone = 'info' }) {
  const danger = tone === 'danger';
  return (
    <View
      accessibilityRole={danger ? 'alert' : undefined}
      style={[styles.notice, danger && { backgroundColor: colors.dangerSoft }]}
    >
      <Text style={[styles.noticeText, danger && { color: colors.danger }]}>{children}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: space.md, alignItems: 'center' },
  centered: { justifyContent: 'center' },
  column: { width: '100%', maxWidth, gap: space.md },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius,
    padding: space.md,
    gap: space.md,
  },
  cardTitle: { fontSize: 18, fontWeight: '600', color: colors.text },
  row: { gap: 2 },
  rowLabel: { fontSize: 14, color: colors.muted },
  rowValue: { fontSize: 17, color: colors.text },
  field: { gap: space.xs },
  label: { fontSize: 15, fontWeight: '500', color: colors.text },
  hint: { fontSize: 14, color: colors.muted },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#7C8F97',
    borderRadius: radius,
    backgroundColor: colors.surface,
    color: colors.text,
    fontSize: 17,
  },
  choice: { gap: space.sm },
  option: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: space.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
  },
  optionSelected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  optionText: { fontSize: 16, color: colors.text },
  optionTextSelected: { fontWeight: '600', color: colors.primary },
  multiline: { minHeight: 120, paddingTop: 12, paddingBottom: 12, lineHeight: 24, textAlignVertical: 'top' },
  button: {
    minHeight: 50,
    paddingHorizontal: space.md,
    borderRadius: radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: colors.primary },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary },
  buttonText: { fontSize: 17, fontWeight: '600', color: '#FFFFFF' },
  notice: { backgroundColor: colors.primarySoft, borderRadius: radius, padding: 12 },
  noticeText: { fontSize: 15, lineHeight: 21, color: colors.text },
});
