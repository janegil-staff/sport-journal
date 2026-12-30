// apps/mobile/src/app/patients/[id].js
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { BlockList, BlockWarning } from '../../components/BlockInfo';
import { DeletionList } from '../../components/DeletionList';
import { FileRow } from '../../components/FileRow';
import { ItemList } from '../../components/ItemList';
import { Loading } from '../../components/Loading';
import { NoteRow } from '../../components/NoteRow';
import { Button, Card, Row, Screen } from '../../components/ui';
import { useLoad } from '../../components/useLoad';
import { useLanguage } from '../../i18n';
import { colors } from '../../theme';

function Details({ title, rows }) {
  const filled = rows.filter(([, value]) => value);
  if (!filled.length) return null;
  return (
    <Card title={title}>
      {filled.map(([label, value]) => (
        <Row key={label} label={label} value={value} />
      ))}
    </Card>
  );
}

export default function Patient() {
  const { t, formatDate, formatDateTime } = useLanguage();
  const { id } = useLocalSearchParams();
  const path = encodeURIComponent(id);
  const { data, error, reload } = useLoad(`/patients/${path}`, `/journal/patients/${path}`);
  if (!data) return <Loading error={error} />;

  const [{ patient }, journal] = data;
  const { guardian, regularDoctor } = patient;
  const idNumber = patient.idNumber && `${patient.idNumber.slice(0, 6)} ${patient.idNumber.slice(6)}`;
  const lists = { patientId: patient.id, canWrite: journal.canWrite, onChange: reload };

  return (
    <Screen>
      <View>
        <Text accessibilityRole="header" style={styles.name}>
          {patient.name}
        </Text>
        <Text style={styles.muted}>{`${formatDate(patient.birthDate)} · ${patient.team}`}</Text>
      </View>

      <BlockWarning journal={journal} patientId={patient.id} />
      <ItemList type="CAVE" items={journal.cave} {...lists} />
      <ItemList type="MEDICATION" items={journal.medications} {...lists} />

      {journal.canWrite ? (
        <Button
          title={t('NOTE_NEW')}
          onPress={() => router.push({ pathname: '/journal/write', params: { patientId: patient.id } })}
        />
      ) : null}

      {journal.drafts.length ? (
        <Text accessibilityRole="header" style={styles.heading}>
          {t('NOTE_DRAFTS')}
        </Text>
      ) : null}
      {journal.drafts.map((draft) => (
        <NoteRow
          key={draft.id}
          title={t('NOTE_DRAFT')}
          details={formatDateTime(draft.updatedAt)}
          onPress={() =>
            router.push({ pathname: '/journal/write', params: { patientId: patient.id, draftId: draft.id } })
          }
        />
      ))}

      <Text accessibilityRole="header" style={styles.heading}>
        {t('NOTE_TITLES')}
      </Text>
      {journal.notes.length ? null : <Text style={styles.muted}>{t('NOTE_NONE')}</Text>}
      {journal.notes.map((note) => (
        <NoteRow
          key={note.id}
          title={[note.title || t('NOTE_TITLE'), note.diagnosisCode].filter(Boolean).join(' · ')}
          details={[formatDateTime(note.consultationAt), note.authorName, note.version > 1 && t('NOTE_CORRECTED')]
            .filter(Boolean)
            .join(' · ')}
          warning={note.intact ? null : t('NOTE_BROKEN')}
          mark={journal.blocks.some(({ noteId }) => noteId === note.rootId) ? t('BLOCK_MARK') : null}
          onPress={() => router.push({ pathname: '/journal/[id]', params: { id: note.id } })}
        />
      ))}

      {journal.files.length || journal.canAttach ? (
        <Text accessibilityRole="header" style={styles.heading}>
          {t('FILE_LIST')}
        </Text>
      ) : null}
      {journal.files.map((file) => (
        <FileRow key={file.id} file={file} />
      ))}
      {journal.canAttach ? (
        <Button
          title={t('FILE_ADD')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/attach', params: { patientId: patient.id } })}
        />
      ) : null}

      <ItemList type="RESERVATION" items={journal.reservations} {...lists} />
      <ItemList type="CONSENT" items={journal.consents} {...lists} />
      <BlockList journal={journal} patientId={patient.id} onChange={reload} />
      <ItemList type="REFUSAL" items={journal.refusals} permanent {...lists} />
      <ItemList type="RETENTION" items={journal.retention} permanent {...lists} />
      <DeletionList deletions={journal.deletions} />

      <Details
        title={t('PATIENT_PERSON')}
        rows={[
          [t('PATIENT_ID_NUMBER'), idNumber],
          [t('PATIENT_CLUB'), patient.club],
          [t('PATIENT_PHONE'), patient.phone],
          [t('PATIENT_EMAIL'), patient.email],
        ]}
      />
      <Details
        title={t('PATIENT_GUARDIAN')}
        rows={[
          [t('PATIENT_NAME'), guardian.name],
          [t('PATIENT_RELATION'), guardian.relation],
          [t('PATIENT_PHONE'), guardian.phone],
          [t('PATIENT_EMAIL'), guardian.email],
        ]}
      />
      <Details
        title={t('PATIENT_DOCTOR')}
        rows={[
          [t('PATIENT_NAME'), regularDoctor.name],
          [t('PATIENT_OFFICE'), regularDoctor.office],
          [t('PATIENT_PHONE'), regularDoctor.phone],
        ]}
      />
      {patient.canEdit ? (
        <Button
          title={t('PATIENT_EDIT')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/patients/edit/[id]', params: { id: patient.id } })}
        />
      ) : null}
      {journal.canExport ? (
        <Button
          title={t('EXPORT_TITLE')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/export', params: { patientId: patient.id } })}
        />
      ) : null}
      {/* An older API doesn't answer with this */}
      {journal.canDeletePatient?.length ? (
        <Button
          title={t('REMOVE_TITLE')}
          variant="secondary"
          onPress={() => router.push({ pathname: '/journal/remove', params: { patientId: patient.id } })}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 26, fontWeight: '700', color: colors.text },
  heading: { fontSize: 20, fontWeight: '600', color: colors.text },
  muted: { fontSize: 15, color: colors.muted },
});
