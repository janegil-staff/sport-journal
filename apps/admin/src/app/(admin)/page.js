// apps/admin/src/app/(admin)/page.js
import Link from 'next/link';
import { addDoctor } from '@/actions/doctors';
import { ActionForm } from '@/components/ActionForm';
import { Field } from '@/components/Field';
import { Status } from '@/components/Status';
import { api } from '@/lib/api';
import { getTexts } from '@/lib/language';

function statusOf(user) {
  if (!user.hprVerifiedAt) return 'NEEDS_HPR';
  if (!user.active) return 'INVITED';
  return user.access?.status ?? 'NO_ACCESS';
}

export default async function DoctorsPage() {
  const { t, date } = await getTexts();
  const { users } = await api('/admin/users');

  return (
    <>
      <h1>{t('NAV_DOCTORS')}</h1>
      {users.length ? (
        <div className="card table">
          <table>
            <thead>
              <tr>
                <th>{t('DOCTOR_NAME')}</th>
                <th>{t('STATUS_TITLE')}</th>
                <th>{t('ACCESS_TEAM')}</th>
                <th>{t('ACCESS_TO')}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td>
                    <Link href={`/doctors/${user.id}`}>{user.name}</Link>
                    <div className="muted">{user.email}</div>
                  </td>
                  <td><Status status={statusOf(user)} t={t} /></td>
                  <td>{user.access?.team ?? '–'}</td>
                  <td>{user.access ? date(user.access.to) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="message">{t('DOCTOR_NONE')}</p>
      )}

      <section className="card">
        <h2>{t('DOCTOR_ADD')}</h2>
        <p className="muted">{t('DOCTOR_ADD_HELP')}</p>
        <ActionForm action={addDoctor} submit={t('DOCTOR_ADD')}>
          <div className="fields">
            <Field label={t('DOCTOR_NAME')} name="name" maxLength={200} autoComplete="off" />
            <Field label={t('AUTH_EMAIL')} name="email" type="email" autoComplete="off" />
            <Field label={t('DOCTOR_HPR')} name="hprNumber" inputMode="numeric" autoComplete="off" />
          </div>
        </ActionForm>
      </section>
    </>
  );
}
