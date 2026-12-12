import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Menu,
  X,
  AlertTriangle,
  Sparkles,
  Cpu,
  CheckCircle2,
  Clock,
  ShieldAlert,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useAuth, ROLE_META } from '../auth/AuthContext';
import { BrandWordmark, BRAND_TAGLINE } from './BrandLogo';

export function PriorityBadge({ priority }) {
  const value = String(priority || 'Priority');
  const norm = value.toLowerCase();
  const cls = norm === 'urgent' ? 'badge-urgent' : norm === 'routine' ? 'badge-routine' : 'badge-priority';
  return <span className={`cp-badge ${cls}`}>{value}</span>;
}

export function StatusBadge({ status }) {
  const value = String(status || 'Assigned');
  const norm = value.toLowerCase();
  let cls = 'status-assigned';
  if (norm.includes('resolved') || norm.includes('closed')) cls = 'status-resolved';
  else if (norm.includes('progress') || norm.includes('review')) cls = 'status-progress';
  else if (norm.includes('appointment')) cls = 'status-appointment';
  else if (norm.includes('awaiting')) cls = 'status-awaiting';
  return <span className={`cp-status ${cls}`}>{value}</span>;
}

export function SourceBadge({ source, fallback = false }) {
  const isGroq = source === 'groq';
  return (
    <span className={`cp-source ${isGroq ? 'source-ai' : 'source-fallback'}`}>
      {isGroq ? <Sparkles size={12} /> : <Cpu size={12} />}
      {isGroq ? 'Groq AI' : 'Rules-based fallback'}
      {fallback ? ' (fallback active)' : ''}
    </span>
  );
}

export function HumanReviewBadge({ label = 'Human review' }) {
  return (
    <span className="cp-review-badge">
      <ShieldAlert size={12} />
      {label}
    </span>
  );
}

export function SelectionSourceBadge({ source }) {
  const s = String(source || 'ai_recommended');
  if (s === 'student_selected') {
    return <span className="soft-chip source-student">Student selected</span>;
  }
  if (s === 'both') {
    return <span className="soft-chip source-both">Student &amp; AI matched</span>;
  }
  if (s === 'admin_assigned') {
    return <span className="soft-chip">Admin assigned</span>;
  }
  return <span className="soft-chip source-ai">AI recommended</span>;
}

export function UrgencyAnswersBlock({ answers }) {
  if (!answers) {
    return (
      <div className="urgency-summary-box">
        <div className="user-concern-box-label">Student Urgency Assessment</div>
        <p className="hint">Not recorded (submitted prior to urgency assessment).</p>
      </div>
    );
  }
  return (
    <div className="urgency-summary-box">
      <div className="user-concern-box-label">Student Urgency Assessment</div>
      <div className="urgency-summary-grid">
        <div>
          <small className="muted">How soon needed</small>
          <b>{answers.support_timeframe || 'Not provided'}</b>
        </div>
        <div>
          <small className="muted">Severity</small>
          <b>{answers.impact_severity || 'Not provided'}</b>
        </div>
        <div>
          <small className="muted">Deadline or immediate risk</small>
          <b>{answers.deadline_or_risk || 'Not provided'}</b>
        </div>
      </div>
    </div>
  );
}

export function ErrorAlert({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="cp-alert cp-alert-error" role="alert">
      <AlertTriangle size={16} />
      <span>{String(message)}</span>
      {onDismiss && (
        <button type="button" className="cp-alert-close" onClick={onDismiss} aria-label="Dismiss error">
          <X size={14} />
        </button>
      )}
    </div>
  );
}

export function SuccessBanner({ message }) {
  if (!message) return null;
  return (
    <div className="cp-alert cp-alert-success" role="status">
      <CheckCircle2 size={16} />
      <span>{message}</span>
    </div>
  );
}

export function EmptyState({ icon: Icon = Clock, title, description, action }) {
  return (
    <div className="cp-empty">
      <div className="cp-empty-icon">
        <Icon size={20} />
      </div>
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', tone = 'primary', busy = false, onConfirm, onCancel }) {
  if (!open) return null;
  return (
    <div className="cp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="cp-confirm-title">
      <div className="cp-modal">
        <h3 id="cp-confirm-title">{title}</h3>
        <p>{message}</p>
        <div className="cp-modal-actions">
          <button type="button" className="btn secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${tone === 'danger' ? 'danger' : 'primary'}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy ? 'Please wait...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function PublicHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const auth = useAuth();
  const activeMeta = auth.status === 'authenticated' ? ROLE_META[auth.role] : null;

  const isActive = (path) => location.pathname === path;

  return (
    <header className="pub-header">
      <div className="pub-header-inner">
        <Link to="/" className="cp-brand-lockup" onClick={() => setMenuOpen(false)}>
          <BrandWordmark subtitle="University Support Coordination" size={32} />
        </Link>

        <button
          type="button"
          className="pub-menu-toggle"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-label="Toggle navigation"
        >
          {menuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>

        <nav className={`pub-nav ${menuOpen ? 'open' : ''}`} aria-label="Primary navigation">
          <Link to="/" className={isActive('/') ? 'active' : ''} onClick={() => setMenuOpen(false)}>
            Overview
          </Link>
          <Link to="/track" className={isActive('/track') ? 'active' : ''} onClick={() => setMenuOpen(false)}>
            Track Request
          </Link>
          <Link to="/student/login" className={location.pathname.startsWith('/student') ? 'active' : ''} onClick={() => setMenuOpen(false)}>
            Student
          </Link>
          <Link to="/staff/login" className={location.pathname.startsWith('/staff') ? 'active' : ''} onClick={() => setMenuOpen(false)}>
            Staff
          </Link>
          <Link to="/admin/login" className={location.pathname.startsWith('/admin') ? 'active' : ''} onClick={() => setMenuOpen(false)}>
            Admin
          </Link>
          {activeMeta ? (
            <Link to={activeMeta.homePath} className="btn primary sm" onClick={() => setMenuOpen(false)}>
              Open {activeMeta.label} Portal
            </Link>
          ) : (
            <Link to="/student/login" className="btn dark sm" onClick={() => setMenuOpen(false)}>
              Get support
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="pub-footer">
      <div className="pub-footer-inner">
        <BrandWordmark subtitle={BRAND_TAGLINE} size={28} />
        <div className="pub-footer-note">
          Hackathon Prototype · Assistive triage only — not an emergency service or clinical diagnosis system.
        </div>
      </div>
    </footer>
  );
}

export function PortalShell({
  brandSubtitle,
  profileName,
  profileSub,
  profileInitial,
  navItems,
  activeKey,
  onNavigate,
  onLogout,
  onRefresh,
  headerLabel,
  title,
  children,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const initial = (profileInitial || profileName || 'C').slice(0, 1).toUpperCase();

  function handleNav(key) {
    setMobileOpen(false);
    onNavigate(key);
  }

  return (
    <div className="portal-app">
      <div
        className={`mobile-backdrop ${mobileOpen ? 'open' : ''}`}
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
      />
      <aside className={`portal-sidebar ${mobileOpen ? 'open' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Link to="/" className="portal-brand" onClick={() => setMobileOpen(false)}>
            <BrandWordmark subtitle={brandSubtitle} size={30} />
          </Link>
          {mobileOpen && (
            <button
              type="button"
              className="portal-mobile-toggle"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <div className="portal-profile">
          <div className="avatar">{initial}</div>
          <div className="portal-profile-info">
            <b>{profileName || 'Signed in'}</b>
            <small>{profileSub}</small>
          </div>
        </div>

        <nav className="portal-nav" aria-label={brandSubtitle}>
          {navItems.map(({ key, label, icon: Icon, badge }) => (
            <button
              key={key}
              type="button"
              className={activeKey === key ? 'active' : ''}
              onClick={() => handleNav(key)}
            >
              <Icon size={16} />
              <span>{label}</span>
              {badge > 0 && <span className="portal-nav-count">{badge}</span>}
            </button>
          ))}
        </nav>

        <div className="portal-sidebar-footer">
          <button type="button" className="portal-signout" onClick={onLogout}>
            <LogOut size={16} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="portal-main">
        <header className="portal-top">
          <div className="portal-top-left">
            <button
              type="button"
              className="portal-mobile-toggle"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <div className="portal-top-titles">
              <small>{headerLabel}</small>
              <b>{title}</b>
            </div>
          </div>
          <div className="portal-top-actions">
            {onRefresh && (
              <button
                type="button"
                className="icon-btn"
                onClick={onRefresh}
                title="Refresh workspace"
                aria-label="Refresh workspace"
              >
                <RefreshCw size={15} />
              </button>
            )}
          </div>
        </header>
        <main className="portal-content">{children}</main>
      </div>
    </div>
  );
}
