// apps/admin/src/app/(admin)/doctors/[id]/page.js
import { notFound } from 'next/navigation';
import {
  blockDoctor,
  changeLastDay,
  grantAccess,
  resendInvite,
  resetDoctor,
  revokeAccess,
  verifyHpr,
} from '@/actions/doctors';
import { ActionForm } from '@/components/ActionForm';
import { Field } from '@/components/Field';
import { Status } from '@/components/Status';
import { api, ApiError } from '@/lib/api';
import { getTexts } from '@/lib/language';

const RIGHTS = ['READ', 'WRITE', 'SIGN', 'ATTACH', 'EXPORT', 'RESPONSIBLE'];
// Only for those who need them
const NOT_USUAL = ['EXPORT', 'RESPONSIBLE'];

async function loadDoctor(id) {
  try {
    return await api(`/admin/users/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof ApiError && ['NOT_FOUND', 'INVALID_INPUT'].includes(error.code)) notFound();
    throw error;
  }
}

export default async function DoctorPage({ params }) {
  const { t, date, time } = await getTexts();
  const { id } = await params;
  const [{ user, accesses }, { teams }] = await Promise.all([loadDoctor(id), api('/admin/teams')]);
  const open = accesses.filter(({ status }) => status === 'ACTIVE' || status === 'UPCOMING');

  return (
    <>
      <h1>{user.name}</h1>
      <section className="card">
        <dl>
          <div><dt>{t('AUTH_EMAIL')}</dt><dd>{user.email}</dd></div>
          <div>
            <dt>{t('DOCTOR_HPR')}</dt>
            <dd>
              {user.hprNumber}
              {user.hprVerifiedAt ? (
                <span className="muted"> ({t('DOCTOR_HPR_VERIFIED', { date: time(user.hprVerifiedAt) })})</span>
              ) : null}
            </dd>
          </div>
        </dl>
        {!user.active ? (
          <ActionForm action={resendInvite.bind(null, user.id)} submit={t('DOCTOR_INVITE_RESEND')} variant="secondary">
            <p>{t('DOCTOR_INVITE_HELP')}</p>
          </ActionForm>
        ) : (
          <ActionForm
            action={resetDoctor.bind(null, user.id)}
            submit={t('RESET_BUTTON')}
            variant="secondary"
            confirm={t('RESET_CONFIRM', { name: user.name, email: user.email })}
          >
            <p>{t('RESET_HELP')}</p>
          </ActionForm>
        )}
      </section>

      {!user.hprVerifiedAt ? (
        <section className="card">
          <h2>{t('DOCTOR_HPR_TITLE')}</h2>
          <p>{t('DOCTOR_HPR_FIRST')}</p>
          <ActionForm action={verifyHpr.bind(null, user.id)} submit={t('DOCTOR_HPR_CONFIRM')}>
            <label className="check">
              <input type="checkbox" name="checked" value="yes" required />
              <span>{t('DOCTOR_HPR_CHECK')}</span>
            </label>
          </ActionForm>
        </section>
      ) : (
        <section className="card">
          <h2>{t('ACCESS_GRANT')}</h2>
          <ActionForm action={grantAccess.bind(null, user.id)} submit={t('ACCESS_GRANT')}>
            <div className="fields">
              <Field label={t('ACCESS_TEAM')} name="team" maxLength={200} list="teams" autoComplete="off" />
              <datalist id="teams">
                {teams.map((team) => <option key={team} value={team} />)}
              </datalist>
              <Field label={t('ACCESS_EVENT')} name="event" maxLength={200} />
              <Field label={t('ACCESS_FROM')} name="from" type="date" />
              <Field label={t('ACCESS_TO')} name="to" type="date" />
            </div>
            <fieldset>
              <legend>{t('ACCESS_RIGHTS')}</legend>
              {RIGHTS.map((right) => (
                <label key={right} className="check">
                  <input type="checkbox" name="rights" value={right} defaultChecked={!NOT_USUAL.includes(right)} />
                  <span>{t(`RIGHT_${right}`)}</span>
                </label>
              ))}
            </fieldset>
            <p className="muted">{t('ACCESS_TEAM_HELP')} {t('ACCESS_HELP')}</p>
          </ActionForm>
        </section>
      )}

      <h2>{t('ACCESS_TITLE')}</h2>
      {accesses.length ? null : <p className="message">{t('ACCESS_NONE')}</p>}
      {accesses.map((access) => (
        <section key={access.id} className="card">
          <div className="split">
            <h3>{access.team}</h3>
            <Status status={access.status} t={t} />
          </div>
          <p>
            {access.event}
            <br />
            {date(access.from)} – {date(access.to)}
          </p>
          <p className="muted">{access.rights.map((right) => t(`RIGHT_${right}`)).join(', ')}</p>
          {access.status !== 'REVOKED' ? (
            <div className="split">
              <ActionForm
                key={access.to}
                action={changeLastDay.bind(null, access.id)}
                submit={t('ACCESS_CHANGE')}
                variant="secondary"
                className="inline"
              >
                <Field label={t('ACCESS_TO')} name="to" type="date" defaultValue={access.to} min={access.from} />
              </ActionForm>
              {access.status !== 'EXPIRED' ? (
                <ActionForm
                  action={revokeAccess.bind(null, access.id)}
                  submit={t('ACCESS_REVOKE')}
                  variant="danger"
                  confirm={t('ACCESS_REVOKE_CONFIRM')}
                  className="inline"
                />
              ) : null}
            </div>
          ) : null}
        </section>
      ))}

      {open.length ? (
        <section className="card">
          <ActionForm
            action={blockDoctor.bind(null, user.id)}
            submit={t('ACCESS_BLOCK')}
            variant="danger"
            confirm={t('ACCESS_BLOCK_CONFIRM', { name: user.name })}
          >
            <p>{t('ACCESS_BLOCK_HELP')}</p>
          </ActionForm>
        </section>
      ) : null}
    </>
  );
}
