import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  Briefcase,
  LogIn,
  ClipboardList,
  CalendarDays,
  ArrowRight,
  Lock,
  Eye,
  Sparkles,
  Search,
  AlertTriangle,
  Clock,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { api, apiErrorMessage, getSession } from './services/api';
import { useAuth, ROLE_META } from './auth/AuthContext';
import StaffLayout from './layouts/StaffLayout';
import { BrandWordmark } from './components/BrandLogo';
import {
  PublicHeader,
  PublicFooter,
  PriorityBadge,
  StatusBadge,
  SourceBadge,
  HumanReviewBadge,
  SelectionSourceBadge,
  UrgencyAnswersBlock,
  ErrorAlert,
  SuccessBanner,
  EmptyState,
} from './components/ui';

const STATUS_OPTIONS = [
  'Assigned',
  'Under Review',
  'Awaiting Student Information',
  'Appointment Scheduled',
  'In Progress',
  'Resolved',
  'Closed',
];

const PRIORITY_RANK = { Urgent: 0, Priority: 1, Routine: 2 };

export default function StaffPortal({ loginOnly = false }) {
  const nav = useNavigate();
  const location = useLocation();
  const auth = useAuth();

  const [me, setMe] = useState(null);
  const [login, setLogin] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [rows, setRows] = useState([]);
  const [stats, setStats] = useState(null);
  const [staffAnalytics, setStaffAnalytics] = useState(null);
  const [selected, setSelected] = useState(null);
  const [detail, setDetail] = useState(null);
  const [status, setStatus] = useState('Under Review');
  const [statusMessage, setStatusMessage] = useState('');
  const [note, setNote] = useState('');
  const [visibility, setVisibility] = useState('internal');
  const [appointment, setAppointment] = useState({ scheduled_at: '', location: '', message: '' });
  const [busy, setBusy] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [tab, setTab] = useState('overview');
  const [staffSearch, setStaffSearch] = useState('');
  const [staffStatus, setStaffStatus] = useState('');
  const [staffPriority, setStaffPriority] = useState('');
  const [showResolvedQueue, setShowResolvedQueue] = useState(false);
  const [appointmentItems, setAppointmentItems] = useState([]);
  const [appointmentsLoading, setAppointmentsLoading] = useState(false);

  const activeOther = auth.status === 'authenticated' && auth.role !== 'staff' ? ROLE_META[auth.role] : null;
  const ready = auth.status === 'authenticated' && auth.role === 'staff';

  async function refresh() {
    const [m, s, r, a] = await Promise.all([
      api.get('/auth/me'),
      api.get('/staff/dashboard'),
      api.get('/staff/assignments'),
      api.get('/staff/analytics'),
    ]);
    setMe(m.data);
    setStats(s.data);
    setRows(r.data);
    setStaffAnalytics(a.data);
    return r.data;
  }

  useEffect(() => {
    if (ready) {
      refresh().catch((e) => {
        if (e?.response?.status === 401 || e?.response?.status === 403) {
          auth.logout();
          nav('/');
        } else {
          setError(apiErrorMessage(e, 'Unable to load staff workspace'));
        }
      });
    } else {
      setMe(null);
      setRows([]);
      setStats(null);
      setStaffAnalytics(null);
      setDetail(null);
      setSelected(null);
      setAppointmentItems([]);
    }
  }, [ready]);

  useEffect(() => {
    const sync = () => {
      if (getSession()?.role !== 'staff') {
        setMe(null);
        setRows([]);
        setDetail(null);
        setSelected(null);
      }
    };
    window.addEventListener('storage', sync);
    window.addEventListener('carepath-session-change', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('carepath-session-change', sync);
    };
  }, []);

  async function loadAppointmentsTab(sourceRows = rows) {
    const scheduled = sourceRows.filter((r) => r.status === 'Appointment Scheduled');
    if (!scheduled.length) {
      setAppointmentItems([]);
      return;
    }
    setAppointmentsLoading(true);
    try {
      const details = await Promise.all(scheduled.map((r) => api.get(`/staff/assignments/${r.id}`).then((res) => res.data)));
      setAppointmentItems(details);
    } catch (e) {
      setError(apiErrorMessage(e, 'Unable to load scheduled appointments'));
    } finally {
      setAppointmentsLoading(false);
    }
  }

  async function signIn(e) {
    e.preventDefault();
    if (activeOther) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', login);
      await auth.login('staff', data.access_token);
      nav(location.state?.from?.pathname || '/staff', { replace: true });
    } catch (e) {
      if (e?.code === 'ROLE_CONFLICT') {
        setError('A different role session is active. Log out first to switch roles.');
      } else {
        setError(apiErrorMessage(e, 'Sign in failed'));
      }
    } finally {
      setBusy(false);
    }
  }

  async function openItem(row, switchToCases = false) {
    setSelected(row);
    setError('');
    setSuccess('');
    if (switchToCases) setTab('cases');
    try {
      const { data } = await api.get(`/staff/assignments/${row.id}`);
      setDetail(data);
      setStatus(data.status);
    } catch (e) {
      setError(apiErrorMessage(e, 'Unable to load assignment details'));
    }
  }

  async function saveStatus(e) {
    e.preventDefault();
    if (!selected) return;
    setActionBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.patch(`/staff/assignments/${selected.id}/status`, {
        status,
        message: statusMessage.trim(),
        visible_to_student: true,
      });
      setStatusMessage('');
      await refresh();
      await openItem(selected);
      setSuccess(`Status updated to ${status}.`);
    } catch (e) {
      setError(apiErrorMessage(e, 'Status update failed'));
    } finally {
      setActionBusy(false);
    }
  }

  async function saveNote(e) {
    e.preventDefault();
    if (!selected || !note.trim()) return;
    setActionBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.post(`/staff/assignments/${selected.id}/notes`, {
        body: note.trim(),
        visibility,
      });
      setNote('');
      await openItem(selected);
      setSuccess(
        visibility === 'internal'
          ? 'Internal staff note saved privately.'
          : 'Student-visible update saved and student notified.'
      );
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not save note'));
    } finally {
      setActionBusy(false);
    }
  }

  async function saveAppointment(e) {
    e.preventDefault();
    if (!selected) return;
    const chosen = new Date(appointment.scheduled_at);
    if (Number.isNaN(chosen.getTime()) || chosen <= new Date()) {
      setError('Please choose a valid future date and time for the appointment.');
      return;
    }
    setActionBusy(true);
    setError('');
    setSuccess('');
    try {
      await api.post(`/staff/assignments/${selected.id}/appointments`, {
        ...appointment,
        scheduled_at: chosen.toISOString(),
      });
      setAppointment({ scheduled_at: '', location: '', message: '' });
      await refresh();
      await openItem(selected);
      setSuccess('Appointment scheduled and student notified.');
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not schedule appointment'));
    } finally {
      setActionBusy(false);
    }
  }

  const filteredRows = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!staffStatus || r.status === staffStatus) &&
        (!staffPriority || r.priority === staffPriority) &&
        (!q ||
          `${r.reference} ${r.student_name} ${r.student_id} ${r.category} ${r.case_summary || ''}`
            .toLowerCase()
            .includes(q))
    );
  }, [rows, staffStatus, staffPriority, staffSearch]);

  const urgentCount = useMemo(
    () => rows.filter((r) => r.priority === 'Urgent' && !['Resolved', 'Closed'].includes(r.status)).length,
    [rows]
  );

  const pendingCount = useMemo(
    () => rows.filter((r) => ['Assigned', 'Awaiting Student Information'].includes(r.status)).length,
    [rows]
  );

  const priorityQueueRows = useMemo(() => {
    return rows.filter((r) => showResolvedQueue || !['Resolved', 'Closed'].includes(r.status));
  }, [rows, showResolvedQueue]);

  if (auth.status === 'loading') {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div className="eyebrow">Secure Session</div>
          <h1>Checking your session...</h1>
          <p className="intro">Please wait while CAREPATH confirms department staff access.</p>
        </div>
      </main>
    );
  }

  if (activeOther) {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div className="eyebrow">Role Access</div>
          <h1>{activeOther.label} session is active.</h1>
          <p className="intro">
            You are currently signed in as {activeOther.label}. Log out first before signing in to the Department Staff
            portal. Switching roles will not delete any account or data.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary" onClick={() => nav(activeOther.homePath)}>
              Go to {activeOther.label} portal
            </button>
            <button
              type="button"
              className="btn secondary"
              onClick={() => {
                auth.logout();
                nav('/staff/login');
              }}
            >
              Log out and continue
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (ready && loginOnly) return <Navigate to="/staff" replace />;

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <PublicHeader />
        <main className="portal-auth-shell" style={{ flex: 1 }}>
          <div className="portal-auth-box">
            <div className="portal-auth-head">
              <div style={{ marginBottom: 14 }}>
                <BrandWordmark subtitle="Department Staff Portal" size={30} />
              </div>
              <h1>Department staff sign in</h1>
              <p>Sign in with your department account to manage cases assigned specifically to your team.</p>
            </div>
            <form className="panel form" onSubmit={signIn}>
              <label>
                Staff username
                <input
                  required
                  value={login.username}
                  onChange={(e) => setLogin({ ...login, username: e.target.value })}
                  placeholder="e.g. staff01"
                />
              </label>
              <label>
                Password
                <input
                  required
                  type="password"
                  value={login.password}
                  onChange={(e) => setLogin({ ...login, password: e.target.value })}
                  placeholder="Enter your password"
                />
              </label>
              <ErrorAlert message={error} onDismiss={() => setError('')} />
              <button className="btn primary full" disabled={busy}>
                <LogIn size={15} /> {busy ? 'Signing in...' : 'Sign in to Department Portal'}
              </button>
              <div className="notice">
                Access is strictly department-scoped. You can only view and manage assignments routed to your team.
              </div>
            </form>
            <p className="auth-switch">
              <Link to="/" className="text-button">
                Return to CAREPATH Home
              </Link>
            </p>
          </div>
        </main>
        <PublicFooter />
      </div>
    );
  }

  // Preserve loading guard before accessing me.department_name
  if (!me) {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div style={{ marginBottom: 14 }}>
            <BrandWordmark subtitle="Department Staff Portal" size={28} />
          </div>
          <h1>{error ? 'Unable to load workspace' : 'Loading your department workspace...'}</h1>
          <p className="intro">
            {error
              ? 'CAREPATH could not load your department assignments.'
              : 'Please wait while CAREPATH loads your department assignments.'}
          </p>
          <ErrorAlert message={error} onDismiss={() => setError('')} />
          {error && (
            <div className="hero-actions">
              <button
                type="button"
                className="btn primary"
                onClick={() => {
                  setError('');
                  refresh().catch((e) => setError(apiErrorMessage(e, 'Unable to load staff workspace')));
                }}
              >
                Try again
              </button>
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  auth.logout();
                  nav('/');
                }}
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </main>
    );
  }

  const pageTitle =
    tab === 'overview'
      ? 'Department Overview'
      : tab === 'priority'
      ? 'Priority & Review Queue'
      : tab === 'appointments'
      ? 'Scheduled Appointments'
      : 'Assigned Cases';

  return (
    <StaffLayout
      userName={me.name}
      departmentName={me.department_name}
      active={tab}
      urgentCount={urgentCount}
      title={pageTitle}
      onNavigate={(next) => {
        setError('');
        setSuccess('');
        setTab(next);
        if (next === 'appointments') loadAppointmentsTab();
      }}
      onLogout={() => {
        auth.logout();
        nav('/');
      }}
      onRefresh={async () => {
        const latest = await refresh();
        if (selected) await openItem(selected);
        if (tab === 'appointments') await loadAppointmentsTab(latest);
      }}
    >
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} />

      {tab === 'overview' && (
        <>
          <div className="welcome-banner">
            <div>
              <span className="eyebrow">{me.department_name}</span>
              <h1>Welcome, {me.name}</h1>
              <p>
                Department-scoped case workspace. Internal notes remain private to staff; student-visible updates notify
                the student immediately.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn primary" onClick={() => setTab('cases')}>
                Open Case Workspace <ArrowRight size={15} />
              </button>
              <button type="button" className="btn secondary" onClick={() => setTab('priority')}>
                Priority Queue ({urgentCount})
              </button>
            </div>
          </div>

          <div className="stats-grid-6">
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Total Assigned</small>
                <ClipboardList size={15} />
              </div>
              <strong>{stats?.total ?? '-'}</strong>
              <span>Department total</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Pending / New</small>
                <Clock size={15} />
              </div>
              <strong>{pendingCount}</strong>
              <span>Awaiting action</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>In Progress</small>
                <Briefcase size={15} />
              </div>
              <strong>{(stats?.under_review || 0) + (stats?.in_progress || 0)}</strong>
              <span>Active support</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Resolved</small>
                <CheckCircle2 size={15} />
              </div>
              <strong>{stats?.resolved ?? '-'}</strong>
              <span>Completed cases</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Urgent Open</small>
                <AlertTriangle size={15} />
              </div>
              <strong>{urgentCount}</strong>
              <span>Immediate attention</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Human Review</small>
                <ShieldAlert size={15} />
              </div>
              <strong>{stats?.human_review ?? '-'}</strong>
              <span>Flagged requests</span>
            </article>
          </div>

          {staffAnalytics && (
            <section className="panel chart-card" style={{ marginBottom: 20 }}>
              <div className="section-row">
                <div>
                  <span className="eyebrow">Department Insights</span>
                  <h2 style={{ marginTop: 4 }}>Workload snapshot (last {staffAnalytics.days} days)</h2>
                </div>
                <span className="soft-chip">{staffAnalytics.total} assignment(s)</span>
              </div>
              {staffAnalytics.total > 0 ? (
                <div className="bar-list">
                  {Object.entries(staffAnalytics.status)
                    .filter(([, count]) => count > 0)
                    .map(([label, count]) => (
                      <div className="bar-row" key={label}>
                        <span>{label}</span>
                        <div className="bar-track">
                          <div
                            className="bar-fill-primary"
                            style={{
                              width: `${(count / Math.max(1, ...Object.values(staffAnalytics.status))) * 100}%`,
                            }}
                          />
                        </div>
                        <b>{count}</b>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="hint">No assignments recorded in this period yet.</p>
              )}
            </section>
          )}

          <section>
            <div className="section-row">
              <div>
                <span className="eyebrow">Recent Activity</span>
                <h2>Latest department assignments</h2>
              </div>
              <button type="button" className="text-button" onClick={() => setTab('cases')}>
                View all assigned cases <ArrowRight size={14} />
              </button>
            </div>
            {rows.length ? (
              <div className="case-list">
                {rows.slice(0, 5).map((r) => (
                  <button type="button" className="case-card" key={r.id} onClick={() => openItem(r, true)}>
                    <div className="case-card-main">
                      <div className="case-card-top">
                        <b>{r.reference}</b>
                        <PriorityBadge priority={r.priority} />
                        {r.human_review_required && <HumanReviewBadge />}
                        <span className="muted">
                          {r.student_name} ({r.student_id})
                        </span>
                      </div>
                      <p className="case-card-summary">{r.case_summary || r.description}</p>
                      {r.priority_reason && <div className="hint" style={{ marginBottom: 8 }}>{r.priority_reason}</div>}
                      <div className="chip-row">
                        <SelectionSourceBadge source={r.selection_source} />
                        <span className="soft-chip">{String(r.category || '').replaceAll('_', ' ')}</span>
                        <span className="muted">Created {new Date(r.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                    <div className="case-card-side">
                      <StatusBadge status={r.status} />
                      <ArrowRight size={16} />
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="No assignments yet"
                description="Cases routed to your department will appear here automatically."
              />
            )}
          </section>
        </>
      )}

      {tab === 'cases' && (
        <div className="staff-workspace">
          <section className="panel staff-queue-panel">
            <div className="section-row" style={{ marginBottom: 10 }}>
              <h2>Assigned Cases ({filteredRows.length})</h2>
            </div>

            <div className="staff-filters">
              <div className="search-field">
                <Search size={15} />
                <input
                  value={staffSearch}
                  onChange={(e) => setStaffSearch(e.target.value)}
                  placeholder="Search reference, student, summary..."
                />
              </div>
              <div className="staff-filters-row">
                <select className="cp-select" value={staffStatus} onChange={(e) => setStaffStatus(e.target.value)}>
                  <option value="">All statuses</option>
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
                <select className="cp-select" value={staffPriority} onChange={(e) => setStaffPriority(e.target.value)}>
                  <option value="">All priorities</option>
                  {['Urgent', 'Priority', 'Routine'].map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="queue-items">
              {filteredRows.length ? (
                filteredRows.map((r) => (
                  <button
                    type="button"
                    key={r.id}
                    className={`queue-item ${selected?.id === r.id ? 'active' : ''}`}
                    onClick={() => openItem(r)}
                  >
                    <div className="queue-item-top">
                      <b>{r.reference}</b>
                      <StatusBadge status={r.status} />
                    </div>
                    <strong>
                      {r.student_name} <span className="muted">({r.student_id})</span>
                    </strong>
                    <p>{r.case_summary || r.description}</p>
                    {r.priority_reason && <div className="hint">{r.priority_reason}</div>}
                    <div className="chip-row">
                      <PriorityBadge priority={r.priority} />
                      <SelectionSourceBadge source={r.selection_source} />
                      {r.human_review_required && <HumanReviewBadge />}
                      <span className="muted">{new Date(r.created_at).toLocaleDateString()}</span>
                    </div>
                  </button>
                ))
              ) : (
                <p className="hint" style={{ padding: 12 }}>
                  No assignments match your current filters.
                </p>
              )}
            </div>
          </section>

          <section className="panel detail-panel">
            {!detail ? (
              <EmptyState
                icon={ClipboardList}
                title="Select an assignment"
                description="Choose a case from the left queue to inspect triage reasoning, add notes, update status, or schedule an appointment."
              />
            ) : (
              <>
                <div className="section-row" style={{ marginBottom: 0 }}>
                  <div>
                    <small className="muted">{detail.reference}</small>
                    <h2 style={{ fontSize: 20, marginTop: 2 }}>{detail.student_name}</h2>
                    <div className="muted">
                      Student ID: {detail.student_id} · {detail.email}
                    </div>
                  </div>
                  <StatusBadge status={detail.status} />
                </div>

                <div className="user-concern-box">
                  <div className="user-concern-box-label">Student Submitted Concern</div>
                  <p className="description-text">{detail.description}</p>
                </div>

                <UrgencyAnswersBlock answers={detail.urgency_answers} />

                <div className="ai-card">
                  <div className="ai-card-head">
                    <span className="ai-card-label">
                      <Sparkles size={13} /> Priority &amp; CAREPATH Triage Analysis
                    </span>
                    <div className="chip-row">
                      <PriorityBadge priority={detail.priority} />
                      <SourceBadge source={detail.analysis_source} />
                      {detail.human_review_required && <HumanReviewBadge />}
                    </div>
                  </div>
                  <p>
                    <b>Case summary:</b> {detail.case_summary}
                  </p>
                  {detail.priority_reason && (
                    <p className="hint">
                      <b>Priority explanation:</b> {detail.priority_reason}
                    </p>
                  )}
                  {detail.human_review_reason && (
                    <p className="hint">
                      <b>Human review reason:</b> {detail.human_review_reason}
                    </p>
                  )}
                </div>

                <div className="notice">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                    <b>Your department assignment ({me.department_name}):</b>
                    <SelectionSourceBadge source={detail.selection_source} />
                  </div>
                  {String(detail.category || '').replaceAll('_', ' ')} — {detail.reason}
                </div>

                {(detail.student_selected_departments?.length > 0 ||
                  detail.ai_recommended_departments?.length > 0) && (
                  <div className="form-grid">
                    <div>
                      <small className="muted" style={{ display: 'block', marginBottom: 6 }}>
                        STUDENT-SELECTED DEPARTMENTS
                      </small>
                      {detail.student_selected_departments?.length ? (
                        <div className="chip-row">
                          {detail.student_selected_departments.map((d) => (
                            <span className="soft-chip source-student" key={d.department_id}>
                              {d.department_id} — {d.department_name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="hint">None selected manually</span>
                      )}
                    </div>
                    <div>
                      <small className="muted" style={{ display: 'block', marginBottom: 6 }}>
                        AI / TRIAGE RECOMMENDED DEPARTMENTS
                      </small>
                      {detail.ai_recommended_departments?.length ? (
                        <div className="chip-row">
                          {detail.ai_recommended_departments.map((d) => (
                            <span className="soft-chip source-ai" key={d.department_id}>
                              {d.department_id} — {d.department_name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="hint">None recommended</span>
                      )}
                    </div>
                  </div>
                )}

                {detail.related_assignments?.length > 1 && (
                  <div className="detail-section">
                    <h3>Connected Teams on This Request ({detail.related_assignments.length})</h3>
                    <div style={{ display: 'grid', gap: 8 }}>
                      {detail.related_assignments.map((a, i) => (
                        <div className="analysis-item" key={i}>
                          <div className="analysis-item-head">
                            <b>{a.department_name}</b>
                            <StatusBadge status={a.status} />
                          </div>
                          <small>
                            {String(a.category || '').replaceAll('_', ' ')} — {a.reason}
                          </small>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <form className="form detail-section" onSubmit={saveStatus}>
                  <h3>Update Assignment Status</h3>
                  <div className="form-grid">
                    <label>
                      New status
                      <select value={status} onChange={(e) => setStatus(e.target.value)}>
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Student-visible status note (optional)
                      <input
                        value={statusMessage}
                        onChange={(e) => setStatusMessage(e.target.value)}
                        placeholder="Short update shown to the student"
                      />
                    </label>
                  </div>
                  <div>
                    <button className="btn primary" disabled={actionBusy}>
                      Save Status Update
                    </button>
                  </div>
                </form>

                <form className="form detail-section" onSubmit={saveNote}>
                  <h3>Add Case Note or Student Update</h3>
                  <div className="visibility-toggle" role="radiogroup" aria-label="Note visibility">
                    <button
                      type="button"
                      className={`vis-option ${visibility === 'internal' ? 'selected-internal' : ''}`}
                      onClick={() => setVisibility('internal')}
                    >
                      <b>
                        <Lock size={13} /> Internal Staff Note (Private)
                      </b>
                      <small>Visible only to department staff. Never shown to students.</small>
                    </button>
                    <button
                      type="button"
                      className={`vis-option ${visibility === 'student' ? 'selected-student' : ''}`}
                      onClick={() => setVisibility('student')}
                    >
                      <b>
                        <Eye size={13} /> Student-Visible Update
                      </b>
                      <small>Shared directly with the student and creates a notification.</small>
                    </button>
                  </div>
                  <label>
                    {visibility === 'internal' ? 'Internal note content' : 'Update message for student'}
                    <textarea
                      required
                      minLength={2}
                      rows={3}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={
                        visibility === 'internal'
                          ? 'Record confidential staff context or coordination notes...'
                          : 'Write a clear update that the student will see on their case...'
                      }
                    />
                  </label>
                  <div>
                    <button className="btn secondary" disabled={actionBusy}>
                      {visibility === 'internal' ? 'Save Internal Note' : 'Post Student-Visible Update'}
                    </button>
                  </div>
                </form>

                <form className="form detail-section" onSubmit={saveAppointment}>
                  <h3>
                    <CalendarDays size={15} /> Schedule Appointment
                  </h3>
                  <div className="form-grid">
                    <label>
                      Date and time
                      <input
                        required
                        type="datetime-local"
                        value={appointment.scheduled_at}
                        onChange={(e) => setAppointment({ ...appointment, scheduled_at: e.target.value })}
                      />
                    </label>
                    <label>
                      Location or meeting link
                      <input
                        required
                        value={appointment.location}
                        onChange={(e) => setAppointment({ ...appointment, location: e.target.value })}
                        placeholder="Student Services Room 204 / Video link"
                      />
                    </label>
                  </div>
                  <label>
                    Instructions for student (optional)
                    <input
                      value={appointment.message}
                      onChange={(e) => setAppointment({ ...appointment, message: e.target.value })}
                      placeholder="What should the student prepare or bring?"
                    />
                  </label>
                  <div>
                    <button className="btn secondary" disabled={actionBusy}>
                      Schedule Appointment
                    </button>
                  </div>
                </form>

                <div className="detail-section">
                  <h3>Case Activity, Notes &amp; Appointments</h3>
                  {detail.appointments?.map((a) => (
                    <div className="appointment-card" key={`apt-${a.id}`}>
                      <CalendarDays size={16} />
                      <div>
                        <b>Appointment: {new Date(a.scheduled_at).toLocaleString()}</b>
                        <small>
                          {a.location}
                          {a.message ? ` — ${a.message}` : ''}
                        </small>
                      </div>
                    </div>
                  ))}

                  {detail.notes?.length > 0 && (
                    <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                      {detail.notes.map((n) => (
                        <div className={`note-entry ${n.visibility === 'internal' ? 'internal' : 'student'}`} key={`n-${n.id}`}>
                          <div className="note-entry-head">
                            <b>
                              {n.visibility === 'internal' ? (
                                <>
                                  <Lock size={11} /> Internal Staff Only
                                </>
                              ) : (
                                <>
                                  <Eye size={11} /> Visible to Student
                                </>
                              )}
                            </b>
                            <span className="muted">{new Date(n.created_at).toLocaleString()}</span>
                          </div>
                          <div>{n.body}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {detail.history?.length > 0 && (
                    <div className="timeline-list">
                      {detail.history.map((h, i) => (
                        <div className="timeline-entry" key={`h-${i}`}>
                          <b>
                            {h.old_status} &rarr; {h.new_status}
                          </b>
                          <small>
                            {h.message ? `${h.message} · ` : ''}
                            {new Date(h.created_at).toLocaleString()}
                          </small>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {tab === 'priority' && (
        <section>
          <div className="section-row">
            <div>
              <span className="eyebrow">Urgent &amp; Human-Review Triage</span>
              <h2>Department Priority Queue</h2>
            </div>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showResolvedQueue}
                onChange={(e) => setShowResolvedQueue(e.target.checked)}
              />
              Include resolved cases
            </label>
          </div>
          {priorityQueueRows.length ? (
            <div className="case-list">
              {priorityQueueRows.map((r) => (
                <button type="button" className="case-card" key={r.id} onClick={() => openItem(r, true)}>
                  <div className="case-card-main">
                    <div className="case-card-top">
                      <b>{r.reference}</b>
                      <PriorityBadge priority={r.priority} />
                      {r.human_review_required && <HumanReviewBadge />}
                      <span className="muted">
                        {r.student_name} ({r.student_id})
                      </span>
                    </div>
                    <p className="case-card-summary">{r.case_summary || r.description}</p>
                    {r.priority_reason && <div className="hint">{r.priority_reason}</div>}
                  </div>
                  <div className="case-card-side">
                    <StatusBadge status={r.status} />
                    <ArrowRight size={16} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={CheckCircle2}
              title="No active priority cases"
              description="All urgent and open assignments in your department are currently resolved."
            />
          )}
        </section>
      )}

      {tab === 'appointments' && (
        <section>
          <div className="section-row">
            <div>
              <span className="eyebrow">Support Meetings</span>
              <h2>Scheduled Department Appointments</h2>
            </div>
            <button type="button" className="btn secondary" onClick={() => setTab('cases')}>
              Manage Cases to Schedule
            </button>
          </div>

          {appointmentsLoading ? (
            <div className="panel">Loading scheduled appointments...</div>
          ) : appointmentItems.length ? (
            <div className="case-list">
              {appointmentItems.map((item) => (
                <article className="panel" key={item.id}>
                  <div className="section-row" style={{ marginBottom: 8 }}>
                    <div>
                      <b style={{ fontSize: 14, color: 'var(--navy)' }}>
                        {item.reference} — {item.student_name}
                      </b>
                      <div className="muted">
                        {item.student_id} · {item.email}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <PriorityBadge priority={item.priority} />
                      <StatusBadge status={item.status} />
                      <button
                        type="button"
                        className="btn secondary sm"
                        onClick={() => openItem({ id: item.id }, true)}
                      >
                        Open Case
                      </button>
                    </div>
                  </div>
                  {item.appointments?.length ? (
                    item.appointments.map((ap) => (
                      <div className="appointment-card" key={ap.id}>
                        <CalendarDays size={16} />
                        <div>
                          <b>{new Date(ap.scheduled_at).toLocaleString()}</b>
                          <small>
                            {ap.location}
                            {ap.message ? ` — ${ap.message}` : ''}
                          </small>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="hint">Appointment status set; open the case to view or add meeting details.</p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={CalendarDays}
              title="No scheduled appointments"
              description="Open any assigned case in Assigned Cases to schedule an appointment with a student."
              action={
                <button type="button" className="btn primary" onClick={() => setTab('cases')}>
                  Go to Assigned Cases
                </button>
              }
            />
          )}
        </section>
      )}
    </StaffLayout>
  );
}
