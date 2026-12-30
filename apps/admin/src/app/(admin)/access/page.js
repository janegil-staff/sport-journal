// apps/admin/src/app/(admin)/access/page.js
// Who has and has had access to patient journals, and why. Says nothing about patients.
import Link from 'next/link';
import { reviewAccess } from '@/actions/doctors';
import { ActionForm } from '@/components/ActionForm';
import { Status } from '@/components/Status';
import { api } from '@/lib/api';
import { getTexts } from '@/lib/language';

// Given only to those who need them, so they are shown clearly
const SPECIAL = ['EXPORT', 'RESPONSIBLE'];
const isOpen = ({ status }) => status === 'ACTIVE' || status === 'UPCOMING';

function AccessTable({ accesses, texts: { t, date, time } }) {
  return (
    <div className="card table">
      <table>
        <thead>
          <tr>
            <th>{t('DOCTOR_NAME')}</th>
            <th>{t('ACCESS_PURPOSE')}</th>
            <th>{t('LOG_PERIOD')}</th>
            <th>{t('ACCESS_RIGHTS')}</th>
            <th>{t('ACCESS_GRANTED_BY')}</th>
          </tr>
        </thead>
        <tbody>
          {accesses.map((access) => (
            <tr key={access.id}>
              <td>
                <Link href={`/doctors/${access.user.id}`}>{access.user.name}</Link>
                <div className="muted">HPR {access.user.hprNumber ?? '–'}</div>
              </td>
              <td>
                {access.team}
                <div className="muted">{access.event}</div>
              </td>
              <td>
                {date(access.from)} – {date(access.to)}
                <div className="tags">
                  <Status status={access.status} t={t} />
                  {access.flags.map((flag) => <span key={flag} className="status warning">{t(`FLAG_${flag}`)}</span>)}
                  {isOpen(access) && !access.user.active ? <Status status="INVITED" t={t} /> : null}
                </div>
              </td>
              <td>
                {access.rights.filter((right) => !SPECIAL.includes(right)).map((right) => t(`RIGHT_SHORT_${right}`)).join(', ')}
                <div className="tags">
                  {access.rights.filter((right) => SPECIAL.includes(right)).map((right) => (
                    <span key={right} className="status warning">{t(`RIGHT_SHORT_${right}`)}</span>
                  ))}
                </div>
              </td>
              <td>
                {access.grantedByName ?? '–'}
                <div className="muted">{time(access.grantedAt)}</div>
                {access.revokedAt ? (
                  <div className="muted">
                    {t('ACCESS_REVOKED_BY', { name: access.revokedByName ?? '–', date: time(access.revokedAt) })}
                  </div>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function AccessPage() {
  const texts = await getTexts();
  const { t, time } = texts;
  const { accesses, review } = await api('/admin/access');
  const open = accesses.filter(isOpen);
  const ended = accesses.filter((access) => !isOpen(access)).reverse();
  const responsible = open.some(({ status, rights }) => status === 'ACTIVE' && rights.includes('RESPONSIBLE'));

  return (
    <>
      <h1>{t('ACCESS_TITLE')}</h1>
      <p>{t('ACCESS_OVERVIEW_HELP')}</p>
      {open.length && !responsible ? <p className="message danger">{t('ACCESS_NO_RESPONSIBLE')}</p> : null}

      <h2>{t('ACCESS_OPEN', { count: open.length })}</h2>
      {open.length ? <AccessTable accesses={open} texts={texts} /> : <p className="message">{t('ACCESS_NONE_OPEN')}</p>}

      {open.length ? (
        <section className="card">
          <h2>{t('REVIEW_TITLE')}</h2>
          <p className={review.due ? 'message danger' : 'message'}>
            {review.last
              ? t(review.due ? 'REVIEW_DUE' : 'REVIEW_LAST', { date: time(review.last.at), name: review.last.name })
              : t('REVIEW_NEVER')}
          </p>
          <p>{t('REVIEW_HELP')}</p>
          <ActionForm action={reviewAccess.bind(null, open.map(({ id }) => id))} submit={t('REVIEW_CONFIRM')}>
            <label className="check">
              <input type="checkbox" name="checked" value="yes" required />
              <span>{t('REVIEW_CHECK')}</span>
            </label>
          </ActionForm>
        </section>
      ) : null}

      {ended.length ? (
        <>
          <h2>{t('ACCESS_ENDED', { count: ended.length })}</h2>
          <AccessTable accesses={ended} texts={texts} />
        </>
      ) : null}
    </>
  );
}
