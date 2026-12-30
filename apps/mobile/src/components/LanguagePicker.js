// src/components/LanguagePicker.js
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { languages, useLanguage } from '../i18n';
import { colors, radius, space } from '../theme';

export function LanguagePicker() {
  const { language, setLanguage, t } = useLanguage();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('SETTINGS_LANGUAGE')} style={styles.group}>
      {languages.map(({ code, label }) => {
        const selected = code === language;
        return (
          <Pressable
            key={code}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => setLanguage(code)}
            style={[styles.option, selected && styles.selected]}
          >
            <Text style={[styles.text, selected && styles.selectedText]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { flexDirection: 'row', gap: space.sm },
  option: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius,
    backgroundColor: colors.surface,
  },
  selected: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  text: { fontSize: 16, color: colors.text },
  selectedText: { fontWeight: '600', color: colors.primary },
});
