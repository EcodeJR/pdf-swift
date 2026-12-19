import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { FiGrid, FiUsers, FiLayers, FiCreditCard, FiInbox, FiActivity, FiSliders, FiShield, FiLogOut, FiMenu, FiX, FiArrowUpRight } from 'react-icons/fi';
import { api, configureSession } from './api';
import { Auth, useAdmin } from './authContext';
import { Notice } from './components';
import { Overview, Users, Conversions, Payments, Contacts, Jobs, Settings, Audit, Future } from './pages';
import './styles.css';

const sections = [
  ['/', 'Overview', FiGrid, 'overview:read'], ['/users', 'Users & access', FiUsers, 'users:read'],
  ['/conversions', 'Files & conversions', FiLayers, 'conversions:read'], ['/payments', 'Payments', FiCreditCard, 'payments:read'],
  ['/contacts', 'Support inbox', FiInbox, 'contacts:read'], ['/jobs', 'Background jobs', FiActivity, 'jobs:read'],
  ['/settings', 'Software controls', FiSliders, 'settings:read'], ['/audit', 'Audit trail', FiShield, 'audit:read'], ['/future', 'What comes next', FiArrowUpRight, 'overview:read'],
];
function Login({ onLogin, message }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  return <main className="login-page"><section className="login-card"><a href="#/" className="brand"><img className="brand-logo" src="/favicon.svg" alt="" width="48" height="48" /><span>PDF SWIFT</span></a><span className="eyebrow">THE ADMIN WORKSPACE</span><h1>A little more control.</h1><p className="muted">Manage your software, support your users, and keep things moving.</p>{message && <Notice>{message}</Notice>}{error && <Notice error>{error}</Notice>}
    <form onSubmit={async event => { event.preventDefault(); setBusy(true); setError(''); try { const data = await api('/login', { method: 'POST', body: { email, password } }); onLogin(data); } catch (failure) { setError(failure.message); } finally { setBusy(false); setPassword(''); } }}>
      <label>Email address<input type="email" autoComplete="username" required maxLength={254} value={email} disabled={busy} onChange={event => setEmail(event.target.value)} placeholder="you@yourcompany.com" /></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} disabled={busy} onChange={event => setPassword(event.target.value)} /></label>
      <button className="button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to admin'}<FiArrowUpRight /></button>
    </form><p className="login-note">For authorized staff only. Use your existing account after the owner assigns your role. Sessions expire after 30 minutes; refreshing this page requires sign-in.</p>
  </section><aside className="login-aside"><span className="eyebrow">BEHIND THE PAPERWORK</span><h2>One place to<br />keep it all in view.</h2><div><FiUsers /><p><strong>People, supported.</strong><span>Manage accounts and keep conversations moving.</span></p></div><div><FiSliders /><p><strong>Your software, in hand.</strong><span>Control tool availability and monitor background work.</span></p></div><div><FiShield /><p><strong>Every change, accounted for.</strong><span>Clear permissions. Revocable access. An audit trail.</span></p></div></aside></main>;
}
function Guard({ permission, children }) { const { user } = useAdmin(); return user.permissions.includes(permission) ? children : <Navigate to="/" replace />; }
function Workspace() {
  const { user, signOut } = useAdmin(), [open, setOpen] = useState(false), location = useLocation();
  useEffect(() => { setOpen(false); document.getElementById('workspace-main')?.focus(); }, [location.pathname]);
  return <div className="workspace"><a href="#workspace-main" className="skip-link" onClick={event => { event.preventDefault(); document.getElementById('workspace-main')?.focus(); }}>Skip to content</a>
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}><div className="sidebar-top"><NavLink to="/" className="brand"><img className="brand-logo" src="/favicon.svg" alt="" width="48" height="48" /><span>PDF SWIFT</span></NavLink><button className="icon-button mobile-menu" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="admin-navigation" onClick={() => setOpen(!open)}>{open ? <FiX /> : <FiMenu />}</button></div><span className="sidebar-label">ADMIN WORKSPACE</span>
      <nav id="admin-navigation" aria-label="Admin navigation">{sections.filter(item => user.permissions.includes(item[3])).map(([path, label, Icon]) => <NavLink key={path} to={path} end={path === '/'}><Icon aria-hidden="true" />{label}</NavLink>)}</nav>
      <div className="sidebar-account"><span className="avatar">{(user.name || user.email)[0].toUpperCase()}</span><div><strong>{user.name || user.email}</strong><span>{user.role}</span></div><button className="icon-button" aria-label="Sign out" onClick={signOut}><FiLogOut /></button></div>
    </aside>
    <div className="workspace-body"><div className="topbar"><span><span className="status-dot" /> PDF Swift control center</span><span className="badge">{user.role} access</span></div><main id="workspace-main" tabIndex={-1}><Routes>
      <Route path="/" element={<Overview />} />
      <Route path="/users" element={<Guard permission="users:read"><Users /></Guard>} />
      <Route path="/conversions" element={<Guard permission="conversions:read"><Conversions /></Guard>} />
      <Route path="/payments" element={<Guard permission="payments:read"><Payments /></Guard>} />
      <Route path="/contacts" element={<Guard permission="contacts:read"><Contacts /></Guard>} />
      <Route path="/jobs" element={<Guard permission="jobs:read"><Jobs /></Guard>} />
      <Route path="/settings" element={<Guard permission="settings:read"><Settings /></Guard>} />
      <Route path="/audit" element={<Guard permission="audit:read"><Audit /></Guard>} />
      <Route path="/future" element={<Future />} /><Route path="*" element={<Navigate to="/" replace />} />
    </Routes></main><footer className="workspace-footer">PDF Swift Admin <span>Thoughtful tools. Accountable changes.</span></footer></div>
  </div>;
}
function App() {
  const [session, setSession] = useState(null), [message, setMessage] = useState('');
  const expire = () => { configureSession(''); setSession(null); setMessage('Your session has ended. Please sign in again.'); };
  useEffect(() => { if (!session) return; const timer = setTimeout(expire, Math.max(0, +new Date(session.expiresAt) - Date.now())); return () => clearTimeout(timer); }, [session]);
  const onLogin = value => { configureSession(value.token, expire); setSession(value); setMessage(''); };
  const signOut = async () => { try { await api('/logout', { method: 'POST' }); configureSession(''); setSession(null); setMessage('You have been signed out.'); } catch (error) { setMessage(error.message); window.alert('Sign-out could not reach the server. Retry to revoke this session, or close this tab to clear local access.'); } };
  return session ? <Auth.Provider value={{ user: session.user, signOut }}><HashRouter><Workspace /></HashRouter></Auth.Provider> : <Login onLogin={onLogin} message={message} />;
}
class Boundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <main className="login-card"><h1>Something interrupted the workspace.</h1><p>Please reload and sign in again.</p><button className="button" onClick={() => window.location.reload()}>Reload admin</button></main> : this.props.children; }
}
createRoot(document.getElementById('root')).render(<Boundary><App /></Boundary>);
