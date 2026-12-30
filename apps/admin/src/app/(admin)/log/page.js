// apps/admin/src/app/(admin)/log/page.js
import Link from 'next/link';
import { api } from '@/lib/api';
import { getTexts } from '@/lib/language';

function describe({ action, details, basis }, { t, date }) {
  if (action === 'PATIENTS_LISTED') return `${t('LOG_COUNT', { count: details.count })} · ${basis}`;
  if (basis) return basis;
  if (action === 'ACCESS_GRANTED') {
    return `${details.team}, ${details.event}, ${date(details.from)} – ${date(details.to)}`;
  }
  if (action === 'ACCESS_PERIOD_CHANGED') return `${date(details.from)} → ${date(details.to)}`;
  if (action === 'ACCESS_REVIEWED') return t('REVIEW_COUNT', { count: details.count });
  if (action === 'HPR_VERIFIED') return `${t('DOCTOR_HPR')} ${details.hprNumber}`;
  return null;
}

export default async function LogPage({ searchParams }) {
  const texts = await getTexts();
  const { t, time } = texts;
  const { before, check } = await searchParams;
  const page = /^\d{1,15}$/.test(before ?? '') ? `?before=${before}` : '';
  const { entries, next } = await api(`/admin/audit${page}`);
  const result = check ? await api('/admin/audit/verify') : null;

  return (
    <>
      <div className="split">
        <h1>{t('LOG_TITLE')}</h1>
        <Link href="/log?check=1" prefetch={false} className="button secondary">{t('LOG_CHECK')}</Link>
      </div>
      {result ? (
        <p role="status" className={result.ok ? 'message' : 'message danger'}>
          {result.ok ? t('LOG_OK', { count: result.count }) : t('LOG_BROKEN', { seq: result.brokenAt })}
        </p>
      ) : null}

      {entries.length ? (
        <div className="card table">
          <table>
            <thead>
              <tr>
                <th>{t('LOG_TIME')}</th>
                <th>{t('LOG_WHO')}</th>
                <th>{t('LOG_ACTION')}</th>
                <th>{t('LOG_CONCERNS')}</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.seq}>
                  <td>{time(entry.at)}</td>
                  <td>{entry.actorName ?? t('LOG_SYSTEM')}</td>
                  <td>
                    {t(`LOG_${entry.action}`)}
                    <div className="muted">{describe(entry, texts)}</div>
                  </td>
                  <td>{entry.subject ?? (entry.basis ? t('LOG_PATIENT') : '–')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="message">{t('LOG_EMPTY')}</p>
      )}

      <div className="split">
        {page ? <Link href="/log">{t('LOG_NEWEST')}</Link> : <span />}
        {next ? <Link href={`/log?before=${next}`}>{t('LOG_OLDER')}</Link> : null}
      </div>
    </>
  );
}
