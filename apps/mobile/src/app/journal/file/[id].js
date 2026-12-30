// apps/mobile/src/app/journal/file/[id].js
// Pages are kept in memory only, never in a file on the phone.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Loading } from '../../../components/Loading';
import { Button, Notice, Screen } from '../../../components/ui';
import { useLoad } from '../../../components/useLoad';
import { useApi } from '../../../context/session';
import { useLanguage } from '../../../i18n';
import { errorText } from '../../../lib/errorText';
import { colors, radius, space } from '../../../theme';

const ZOOM = [1, 1.5, 2, 3, 4];

function Page({ file, number }) {
  const { t } = useLanguage();
  const api = useApi();
  const [state, setState] = useState({ page: null, error: null });
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(0);

  useEffect(() => {
    let current = true;
    api(`/journal/files/${file.id}/pages/${number}`)
      .then((page) => current && setState({ page, error: null }))
      .catch((error) => current && setState({ page: null, error }));
    return () => {
      current = false;
    };
  }, [api, file.id, number]);

  const { page, error } = state;
  if (error) return <Notice tone="danger">{errorText(t, error)}</Notice>;
  if (!page) return <ActivityIndicator color={colors.primary} />;

  const size = width * ZOOM[zoom];
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.pair}>
        <View style={styles.half}>
          <Button title={t('FILE_ZOOM_OUT')} variant="secondary" disabled={zoom === 0} onPress={() => setZoom(zoom - 1)} />
        </View>
        <View style={styles.half}>
          <Button
            title={t('FILE_ZOOM_IN')}
            variant="secondary"
            disabled={zoom === ZOOM.length - 1}
            onPress={() => setZoom(zoom + 1)}
          />
        </View>
      </View>
      <ScrollView horizontal style={styles.frame} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
        {width ? (
          <Image
            source={{ uri: `data:image/jpeg;base64,${page.image}` }}
            style={{ width: size, height: (size * page.height) / page.width }}
            accessibilityLabel={file.caption || t('FILE_TITLE')}
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

export default function FileScreen() {
  const { t, formatDateTime } = useLanguage();
  const { id } = useLocalSearchParams();
  const { data, error } = useLoad(`/journal/files/${encodeURIComponent(id)}`);
  const [number, setNumber] = useState(1);
  if (!data) return <Loading error={error} />;

  const [{ file, canDelete }] = data;
  const heading = file.caption || file.name;
  return (
    <Screen>
      <View style={{ gap: space.xs }}>
        {heading ? <Text style={styles.heading}>{heading}</Text> : null}
        <Text style={styles.muted}>{t('FILE_BY', { date: formatDateTime(file.addedAt), name: file.addedByName })}</Text>
      </View>
      {file.pages > 1 ? (
        <>
          <Text style={styles.muted}>{t('FILE_PAGE', { page: number, pages: file.pages })}</Text>
          <View style={styles.pair}>
            <View style={styles.half}>
              <Button title={t('FILE_PREVIOUS')} variant="secondary" disabled={number === 1} onPress={() => setNumber(number - 1)} />
            </View>
            <View style={styles.half}>
              <Button title={t('FILE_NEXT')} variant="secondary" disabled={number === file.pages} onPress={() => setNumber(number + 1)} />
            </View>
          </View>
        </>
      ) : null}
      <Page key={number} file={file} number={number} />
      {canDelete ? (
        <Button
          title={t('DELETE_TITLE_FILE')}
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/journal/delete', params: { patientId: file.patientId, kind: 'FILE', id: file.id } })
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 20, fontWeight: '600', color: colors.text },
  muted: { fontSize: 14, color: colors.muted },
  pair: { flexDirection: 'row', gap: space.sm },
  half: { flex: 1 },
  frame: { borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
});
