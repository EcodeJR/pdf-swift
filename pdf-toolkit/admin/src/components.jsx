import React, { useEffect, useRef, useState } from 'react';
import { FiArrowLeft, FiArrowRight, FiSearch, FiX, FiAlertCircle } from 'react-icons/fi';
import { api } from './api';

export const date = value => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
export const bytes = value => value >= 1048576 ? (value / 1048576).toFixed(1) + ' MB' : Math.ceil((value || 0) / 1024) + ' KB';
export const money = (amount, currency) => { if (!currency) return Number(amount || 0).toLocaleString() + ' (currency unavailable)'; try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD' }).format(amount || 0); } catch { return `${amount} ${currency || ''}`; } };
export function useResource(path, version = 0) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  useEffect(() => {
    const controller = new AbortController(); setState({ loading: true, data: null, error: '' });
    api(path, { signal: controller.signal }).then(data => { if (!controller.signal.aborted) setState({ loading: false, data, error: '' }); })
      .catch(error => { if (!controller.signal.aborted) setState({ loading: false, data: null, error: error.message }); });
    return () => controller.abort();
  }, [path, version]);
  return state;
}
export function Heading({ eyebrow = 'YOUR ADMIN WORKSPACE', title, description, children }) {
  return <header className="page-heading"><div><span className="eyebrow"><span className="status-dot" />{eyebrow}</span><h1>{title}</h1>{description && <p>{description}</p>}</div>{children}</header>;
}
export function Notice({ children, error = false }) { return <div className={`notice ${error ? 'notice-error' : ''}`} role={error ? 'alert' : 'status'}><FiAlertCircle aria-hidden="true" /><span>{children}</span></div>; }
export function State({ resource, retry, children }) {
  if (resource.loading) return <div className="loading-state" role="status"><span className="spinner" />Loading workspace data…</div>;
  if (resource.error) return <div className="panel"><Notice error>{resource.error}</Notice><button className="button secondary" onClick={retry}>Try again</button></div>;
  return children;
}
export function Badge({ children, tone = '' }) { return <span className={`badge ${tone}`}>{children}</span>; }
export function SearchFilters({ search, setSearch, onSubmit, children }) {
  return <form className="filter-bar" onSubmit={event => { event.preventDefault(); onSubmit(); }}>
    <label className="search"><FiSearch aria-hidden="true" /><span className="sr-only">Search records</span><input type="search" value={search} maxLength={100} onChange={event => setSearch(event.target.value)} placeholder="Search records…" /></label>
    {children}<button className="button secondary" type="submit">Apply filters</button>
  </form>;
}
export function Table({ columns, rows, empty = 'No records match these filters.', label = 'Records' }) {
  if (!rows?.length) return <div className="empty-state"><FiSearch aria-hidden="true" /><h2>Nothing here yet.</h2><p>{empty}</p></div>;
  return <div className="table-scroll" role="region" aria-label={label} tabIndex={0}><table><thead><tr>{columns.map(column => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead><tbody>{rows.map(row => <tr key={row._id || row.id}>{columns.map(column => <td key={column.key}>{column.render ? column.render(row) : row[column.key] ?? '—'}</td>)}</tr>)}</tbody></table></div>;
}
export function Pagination({ value, onChange }) {
  if (!value) return null;
  return <div className="pagination"><span>{value.total.toLocaleString()} records · Page {value.page} of {Math.max(1, value.pages)}</span><div><button className="icon-button" aria-label="Previous page" disabled={value.page <= 1} onClick={() => onChange(value.page - 1)}><FiArrowLeft /></button><button className="icon-button" aria-label="Next page" disabled={value.page >= value.pages} onClick={() => onChange(value.page + 1)}><FiArrowRight /></button></div></div>;
}
export function Dialog({ title, children, onClose, busy = false }) {
  const ref = useRef(null), closeRef = useRef(onClose), busyRef = useRef(busy);
  closeRef.current = onClose; busyRef.current = busy;
  useEffect(() => {
    const dialog = ref.current, previous = document.activeElement;
    dialog.showModal();
    const cancel = event => { event.preventDefault(); if (!busyRef.current) closeRef.current(); };
    dialog.addEventListener('cancel', cancel);
    return () => { dialog.removeEventListener('cancel', cancel); dialog.close(); previous?.focus(); };
  }, []);
  return <dialog className="dialog" ref={ref} aria-labelledby="dialog-title" onClick={event => { if (event.target === ref.current && !busy) onClose(); }}><header><h2 id="dialog-title">{title}</h2><button className="icon-button" type="button" aria-label="Close dialog" disabled={busy} onClick={onClose}><FiX /></button></header>{children}</dialog>;
}
export function ConfirmAction({ title, description, onClose, onConfirm, danger = false, children }) {
  const [reason, setReason] = useState(''), [password, setPassword] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  return <Dialog title={title} onClose={onClose} busy={busy}><form onSubmit={async event => {
    event.preventDefault(); setBusy(true); setError('');
    try { await onConfirm({ reason: reason.trim(), confirmPassword: password }); onClose(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); setPassword(''); }
  }}><p className="muted">{description}</p>{children}{error && <Notice error>{error}</Notice>}
    <label>Reason for this change<textarea required minLength={5} maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} placeholder="This will be recorded in the audit trail." /></label>
    <label>Confirm your password<input type="password" autoComplete="current-password" required value={password} disabled={busy} onChange={event => setPassword(event.target.value)} /></label>
    <footer><button className="button secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button><button className={`button ${danger ? 'danger' : ''}`} disabled={busy}>{busy ? 'Saving…' : 'Confirm change'}</button></footer>
  </form></Dialog>;
}
