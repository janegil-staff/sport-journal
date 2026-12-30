// apps/mobile/src/lib/errorText.js
export function errorText(t, error) {
  const key = `ERROR_${error.code}`;
  const text = t(key);
  return text === key ? t('ERROR_UNKNOWN') : text;
}
