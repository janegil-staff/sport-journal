// apps/admin/src/components/Status.js
export function Status({ status, t }) {
  return <span className={`status ${status.toLowerCase()}`}>{t(`STATUS_${status}`)}</span>;
}
