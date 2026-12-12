import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  Shield,
  LogIn,
  Users,
  ClipboardList,
  AlertTriangle,
  Search,
  Plus,
  UserCheck,
  UserX,
  ArrowRight,
  CheckCircle2,
  Eye,
  Sparkles,
  Clock,
  Building2,
} from 'lucide-react';
import { api, apiErrorMessage, getSession } from './services/api';
import { useAuth, ROLE_META } from './auth/AuthContext';
import AdminLayout from './layouts/AdminLayout';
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
  ConfirmDialog,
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

export default function AdminPortal({ loginOnly = false }) {
  const auth = useAuth();
  const nav = useNavigate();

  const [admin, setAdmin] = useState(null);
  const [login, setLogin] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const [overview, setOverview] = useState(null);
  const [requests, setRequests] = useState([]);
  const [staff, setStaff] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [reviewQueue, setReviewQueue] = useState([]);
  const [queueDept, setQueueDept] = useState({});
  const [analytics, setAnalytics] = useState(null);

  const [query, setQuery] = useState('');
  const [dept, setDept] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');

  const [tab, setTab] = useState('overview');
  const [showAdd, setShowAdd] = useState(false);
  const [newStaff, setNewStaff] = useState({
    username: '',
    display_name: '',
    department_id: 'D01',
    password: '',
  });
  const [range, setRange] = useState(30);
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const [inspected, setInspected] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const activeOther = auth.status === 'authenticated' && auth.role !== 'admin' ? ROLE_META[auth.role] : null;
  const ready = auth.status === 'authenticated' && auth.role === 'admin';

  async function load() {
    const analyticsDays = range >= 7 ? range : 30;
    const [m, o, r, s, d, q, a] = await Promise.all([
      api.get('/auth/admin/me'),
      api.get('/admin/overview'),
      api.get('/admin/requests'),
      api.get('/admin/staff'),
      api.get('/admin/departments'),
      api.get('/admin/review-queue'),
      api.get('/admin/analytics', { params: { days: analyticsDays } }),
    ]);
    setAdmin(m.data);
    setOverview(o.data);
    setRequests(r.data);
    setStaff(s.data);
    setDepartments(d.data);
    setReviewQueue(q.data);
    setAnalytics(a.data);
  }

  useEffect(() => {
    if (ready) {
      load().catch((e) => {
        if (e?.response?.status === 401 || e?.response?.status === 403) {
          auth.logout();
          nav('/');
        } else {
          setError(apiErrorMessage(e, 'Unable to load admin workspace'));
        }
      });
    } else {
      setAdmin(null);
      setOverview(null);
      setRequests([]);
      setStaff([]);
      setDepartments([]);
      setReviewQueue([]);
      setAnalytics(null);
    }
  }, [ready]);

  useEffect(() => {
    const sync = () => {
      if (getSession()?.role !== 'admin') {
        setAdmin(null);
        setOverview(null);
        setRequests([]);
        setStaff([]);
      }
    };
    window.addEventListener('storage', sync);
    window.addEventListener('carepath-session-change', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('carepath-session-change', sync);
    };
  }, []);

  async function signIn(e) {
    e.preventDefault();
    if (activeOther) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/auth/admin/login', login);
      await auth.login('admin', data.access_token);
      nav('/admin', { replace: true });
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

  async function loadPreset(v) {
    setRange(v);
    setCustomStart('');
    setCustomEnd('');
    setError('');
    try {
      const { data } = await api.get('/admin/analytics', { params: { days: v } });
      setAnalytics(data);
    } catch (e) {
      setError(apiErrorMessage(e, 'Analytics unavailable'));
    }
  }

  async function loadCustom() {
    if (!customStart || !customEnd) {
      setError('Choose both a start date and end date.');
      return;
    }
    setError('');
    try {
      const { data } = await api.get('/admin/analytics', {
        params: { start_date: customStart, end_date: customEnd, days: 30 },
      });
      setAnalytics(data);
      setRange(30);
    } catch (e) {
      setError(apiErrorMessage(e, 'Analytics unavailable'));
    }
  }

  async function addStaff(e) {
    e.preventDefault();
    setError('');
    setSuccess('');
    try {
      await api.post('/admin/staff', newStaff);
      setNewStaff({ username: '', display_name: '', department_id: 'D01', password: '' });
      setShowAdd(false);
      await load();
      setSuccess('Department staff account created.');
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not create staff account'));
    }
  }

  function requestToggleStaff(s) {
    setConfirmState({
      title: s.active ? `Deactivate ${s.name}?` : `Activate ${s.name}?`,
      message: s.active
        ? `${s.name} (${s.username}) will no longer be able to sign in to ${s.department_name}. Existing assignments remain intact.`
        : `${s.name} (${s.username}) will regain access to ${s.department_name}.`,
      confirmLabel: s.active ? 'Deactivate Account' : 'Activate Account',
      tone: s.active ? 'danger' : 'primary',
      action: async () => {
        await api.patch(`/admin/staff/${s.id}/active`, null, { params: { active: !s.active } });
        await load();
        setSuccess(`Staff account ${s.username} ${s.active ? 'deactivated' : 'activated'}.`);
      },
    });
  }

  function requestReassign(row, targetDeptId) {
    if (row.department_id === targetDeptId) return;
    const targetDept = departments.find((d) => d.id === targetDeptId);
    setConfirmState({
      title: `Reassign ${row.reference}?`,
      message: `Move this assignment from ${row.department_name} to ${
        targetDept ? `${targetDept.id} — ${targetDept.name}` : targetDeptId
      }? Status will reset to Assigned and the student will be notified.`,
      confirmLabel: 'Confirm Reassignment',
      tone: 'primary',
      action: async () => {
        await api.post(`/admin/assignments/${row.id}/reassign`, { department_id: targetDeptId });
        await load();
        await search();
        setInspected((prev) =>
          prev && prev.id === row.id
            ? { ...prev, department_id: targetDeptId, department_name: targetDept?.name || targetDeptId, status: 'Assigned' }
            : prev
        );
        setSuccess(`Reassigned ${row.reference} to ${targetDept?.name || targetDeptId}.`);
      },
    });
  }

  async function runConfirmedAction() {
    if (!confirmState?.action) return;
    setConfirmBusy(true);
    setError('');
    setSuccess('');
    try {
      await confirmState.action();
      setConfirmState(null);
    } catch (e) {
      setError(apiErrorMessage(e, 'Action could not be completed'));
      setConfirmState(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  async function routeReview(item) {
    setError('');
    setSuccess('');
    const targetDeptId = queueDept[item.id] || 'D04';
    try {
      await api.post(`/admin/requests/${item.id}/assign`, {
        department_id: targetDeptId,
        reason: 'Assigned by university administrator for human review.',
      });
      await load();
      await search();
      setSuccess(`Assigned ${item.reference} to department ${targetDeptId}.`);
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not route review request'));
    }
  }

  async function search(overrideStatus = statusFilter, overrideDept = dept, overrideQuery = query) {
    setError('');
    try {
      const { data } = await api.get('/admin/requests', {
        params: {
          q: overrideQuery || undefined,
          department_id: overrideDept || undefined,
          status: overrideStatus || undefined,
        },
      });
      setRequests(data);
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not load cases'));
    }
  }

  function logout() {
    auth.logout();
    nav('/');
  }

  const priorityBreakdown = useMemo(() => {
    if (overview?.priority_counts) return overview.priority_counts;
    const byRef = new Map();
    for (const r of requests) {
      if (!byRef.has(r.reference)) byRef.set(r.reference, r.priority || 'Priority');
    }
    const counts = { Urgent: 0, Priority: 0, Routine: 0 };
    for (const p of byRef.values()) {
      counts[p] = (counts[p] || 0) + 1;
    }
    return counts;
  }, [overview, requests]);

  const filteredCases = useMemo(() => {
    return requests.filter((r) => (!priorityFilter || r.priority === priorityFilter));
  }, [requests, priorityFilter]);

  if (auth.status === 'loading') {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div className="eyebrow">Secure Session</div>
          <h1>Checking your session...</h1>
          <p className="intro">Please wait while CAREPATH confirms administrator access.</p>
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
            You are currently signed in as {activeOther.label}. Log out first before signing in to the Administration
            portal. This will not delete any account or data.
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
                nav('/admin/login');
              }}
            >
              Log out and continue
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (ready && loginOnly) return <Navigate to="/admin" replace />;

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <PublicHeader />
        <main className="portal-auth-shell" style={{ flex: 1 }}>
          <div className="portal-auth-box">
            <div className="portal-auth-head">
              <div style={{ marginBottom: 14 }}>
                <BrandWordmark subtitle="Administration Portal" size={30} />
              </div>
              <h1>Administrator sign in</h1>
              <p>Monitor cross-department operations, oversee human-review cases, and manage staff accounts.</p>
            </div>
            <form className="panel form" onSubmit={signIn}>
              <label>
                Administrator username
                <input
                  required
                  value={login.username}
                  onChange={(e) => setLogin({ ...login, username: e.target.value })}
                  placeholder="admin"
                />
              </label>
              <label>
                Password
                <input
                  required
                  type="password"
                  value={login.password}
                  onChange={(e) => setLogin({ ...login, password: e.target.value })}
                  placeholder="Administrator password"
                />
              </label>
              <ErrorAlert message={error} onDismiss={() => setError('')} />
              <button className="btn primary full" disabled={busy}>
                <LogIn size={15} /> {busy ? 'Signing in...' : 'Sign in to Administration'}
              </button>
              <div className="notice">Restricted to authorised university support operations administrators.</div>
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

  const pageTitle =
    tab === 'overview'
      ? 'Operations Overview'
      : tab === 'requests'
      ? 'All Support Cases'
      : tab === 'review'
      ? 'Human Review Queue'
      : tab === 'staff'
      ? 'Departments & Staff Access'
      : 'Operational Analytics';

  return (
    <AdminLayout
      userName={admin?.name || auth.user?.name}
      active={tab}
      reviewCount={reviewQueue.length}
      title={pageTitle}
      onNavigate={(next) => {
        setError('');
        setSuccess('');
        setTab(next);
        if (next === 'requests') search();
      }}
      onLogout={logout}
      onRefresh={load}
    >
      <ErrorAlert message={error} onDismiss={() => setError('')} />
      <SuccessBanner message={success} />

      {tab === 'overview' && overview && (
        <>
          <div className="welcome-banner">
            <div>
              <span className="eyebrow">Institutional Operations</span>
              <h1>Good day, {(admin?.name || auth.user?.name || 'Administrator').split(' ')[0]}.</h1>
              <p>
                Live cross-department support metrics, human-review monitoring, and assignment coordination from actual
                university records.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button type="button" className="btn primary" onClick={() => setTab('review')}>
                Review Queue ({reviewQueue.length}) <ArrowRight size={15} />
              </button>
              <button type="button" className="btn secondary" onClick={() => setTab('requests')}>
                All Cases
              </button>
            </div>
          </div>

          <div className="stats-grid-6">
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Total Requests</small>
                <ClipboardList size={15} />
              </div>
              <strong>{overview.requests}</strong>
              <span>Parent cases</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Open Cases</small>
                <Clock size={15} />
              </div>
              <strong>{overview.open}</strong>
              <span>Active assignments</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Resolved</small>
                <CheckCircle2 size={15} />
              </div>
              <strong>{overview.resolved}</strong>
              <span>Completed assignments</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Human Review</small>
                <AlertTriangle size={15} />
              </div>
              <strong>{overview.human_review}</strong>
              <span>Flagged requests</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Active Staff</small>
                <Shield size={15} />
              </div>
              <strong>{overview.staff}</strong>
              <span>Department accounts</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Students</small>
                <Users size={15} />
              </div>
              <strong>{overview.students}</strong>
              <span>Registered profiles</span>
            </article>
          </div>

          <div style={{ marginBottom: 24 }}>
            <div className="section-row">
              <div>
                <span className="eyebrow">Case Priority Overview</span>
                <h2>Requests by priority &amp; review status</h2>
              </div>
              <span className="muted">Counted once per parent request</span>
            </div>
            <div className="stats-grid-4" style={{ marginBottom: 0 }}>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Urgent Cases</small>
                  <AlertTriangle size={15} color="#b91c1c" />
                </div>
                <strong>{overview.priority_counts?.Urgent ?? priorityBreakdown.Urgent ?? 0}</strong>
                <span>Immediate safety / urgent</span>
              </article>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Priority Cases</small>
                  <Clock size={15} color="#b45309" />
                </div>
                <strong>{overview.priority_counts?.Priority ?? priorityBreakdown.Priority ?? 0}</strong>
                <span>Prompt attention needed</span>
              </article>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Routine Cases</small>
                  <CheckCircle2 size={15} color="#475569" />
                </div>
                <strong>{overview.priority_counts?.Routine ?? priorityBreakdown.Routine ?? 0}</strong>
                <span>Standard follow-up</span>
              </article>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Human Review</small>
                  <Shield size={15} color="#9a3412" />
                </div>
                <strong>{overview.human_review}</strong>
                <span>Requires staff review</span>
              </article>
            </div>
          </div>

          <div className="analytics-grid">
            <section className="panel chart-card">
              <div className="section-row">
                <div>
                  <span className="eyebrow">Priority Distribution</span>
                  <h3 style={{ marginTop: 4, marginBottom: 0 }}>Requests by priority</h3>
                </div>
                <span className="muted">Deduplicated by case</span>
              </div>
              <div className="bar-list" style={{ marginTop: 14 }}>
                {['Urgent', 'Priority', 'Routine'].map((p) => {
                  const total = Math.max(
                    1,
                    priorityBreakdown.Urgent + priorityBreakdown.Priority + priorityBreakdown.Routine
                  );
                  const count = priorityBreakdown[p] || 0;
                  return (
                    <div className="bar-row" key={p}>
                      <PriorityBadge priority={p} />
                      <div className="bar-track">
                        <div
                          className="bar-fill-primary"
                          style={{
                            width: `${(count / total) * 100}%`,
                            background: p === 'Urgent' ? '#dc2626' : p === 'Priority' ? '#d97706' : '#64748b',
                          }}
                        />
                      </div>
                      <b>{count}</b>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="panel chart-card">
              <div className="section-row">
                <div>
                  <span className="eyebrow">Oversight</span>
                  <h3 style={{ marginTop: 4, marginBottom: 0 }}>Human review attention</h3>
                </div>
                <button type="button" className="text-button" onClick={() => setTab('review')}>
                  Open queue <ArrowRight size={14} />
                </button>
              </div>
              {reviewQueue.length ? (
                <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
                  {reviewQueue.slice(0, 3).map((item) => (
                    <div
                      key={item.id}
                      style={{
                        padding: 10,
                        border: '1px solid var(--line)',
                        borderRadius: 8,
                        background: '#fffaf0',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <b style={{ fontSize: 12, color: 'var(--navy)' }}>{item.reference}</b>
                        <PriorityBadge priority={item.priority} />
                      </div>
                      <small className="muted" style={{ display: 'block', marginTop: 4 }}>
                        {item.human_review_reason || 'Staff review required.'}
                      </small>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="hint" style={{ marginTop: 12 }}>
                  No requests currently require human review.
                </p>
              )}
            </section>
          </div>

          <section style={{ marginBottom: 24 }}>
            <div className="section-row">
              <div>
                <span className="eyebrow">Department Workload</span>
                <h2>Assignments by department</h2>
              </div>
              <button type="button" className="text-button" onClick={() => setTab('staff')}>
                Manage departments &amp; staff <ArrowRight size={14} />
              </button>
            </div>
            <div className="department-grid">
              {overview.departments.map((d) => (
                <article className="dept-card" key={d.id}>
                  <div className="section-row" style={{ marginBottom: 0 }}>
                    <b style={{ fontSize: 13, color: 'var(--navy)' }}>{d.name}</b>
                    <span className="soft-chip">{d.id}</span>
                  </div>
                  <strong>{d.total}</strong>
                  <small className="muted">Total assignments</small>
                  <div className="dept-bar">
                    <span style={{ width: `${d.total ? (d.resolved / d.total) * 100 : 0}%` }} />
                  </div>
                  <div className="section-row" style={{ marginBottom: 0 }}>
                    <small className="muted">{d.open} open</small>
                    <small className="muted">{d.resolved} resolved</small>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section>
            <div className="section-row">
              <div>
                <span className="eyebrow">Recent Activity</span>
                <h2>Latest assignments across campus</h2>
              </div>
              <button type="button" className="text-button" onClick={() => setTab('requests')}>
                View all cases <ArrowRight size={14} />
              </button>
            </div>
            {requests.length ? (
              <div className="table-scroll">
                <table className="cp-table">
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Student</th>
                      <th>Department</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Created</th>
                    </tr>
                  </thead>
                  <tbody>
                    {requests.slice(0, 5).map((r) => (
                      <tr key={r.id}>
                        <td>
                          <b>{r.reference}</b>
                          {r.human_review_required && <small style={{ color: '#9a3412' }}>Human review</small>}
                        </td>
                        <td>
                          {r.student_name}
                          <small>{r.student_id}</small>
                        </td>
                        <td>{r.department_name}</td>
                        <td>
                          <PriorityBadge priority={r.priority} />
                        </td>
                        <td>
                          <StatusBadge status={r.status} />
                        </td>
                        <td>{new Date(r.created_at).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState icon={ClipboardList} title="No requests yet" description="Submitted requests will appear here." />
            )}
          </section>
        </>
      )}

      {tab === 'requests' && (
        <section>
          <div className="section-row">
            <div>
              <span className="eyebrow">Central Case Register</span>
              <h2>All Department Assignments ({filteredCases.length})</h2>
            </div>
          </div>

          <div className="filter-bar">
            <div className="search-field">
              <Search size={15} />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && search()}
                placeholder="Search reference, student name, or student ID..."
              />
            </div>
            <select
              className="cp-select"
              style={{ width: 210 }}
              value={dept}
              onChange={(e) => {
                setDept(e.target.value);
                search(statusFilter, e.target.value, query);
              }}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.id} — {d.name}
                </option>
              ))}
            </select>
            <select
              className="cp-select"
              style={{ width: 175 }}
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                search(e.target.value, dept, query);
              }}
            >
              <option value="">All statuses</option>
              {STATUS_OPTIONS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              className="cp-select"
              style={{ width: 150 }}
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
            >
              <option value="">All priorities</option>
              {['Urgent', 'Priority', 'Routine'].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <button type="button" className="btn primary" onClick={() => search()}>
              Search
            </button>
          </div>

          <div className="table-scroll">
            <table className="cp-table">
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Student</th>
                  <th>Priority</th>
                  <th>Department / Reassign</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Inspect</th>
                </tr>
              </thead>
              <tbody>
                {filteredCases.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{r.reference}</b>
                      {r.human_review_required && <small style={{ color: '#9a3412' }}>Human review</small>}
                    </td>
                    <td>
                      {r.student_name}
                      <small>{r.student_id}</small>
                    </td>
                    <td>
                      <PriorityBadge priority={r.priority} />
                    </td>
                    <td>
                      <select
                        className="table-select"
                        aria-label={`Reassign department for ${r.reference}`}
                        value={r.department_id}
                        onChange={(e) => requestReassign(r, e.target.value)}
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.id} — {d.name}
                          </option>
                        ))}
                      </select>
                      <div style={{ marginTop: 4 }}>
                        <SelectionSourceBadge source={r.selection_source} />
                      </div>
                    </td>
                    <td>
                      <StatusBadge status={r.status} />
                    </td>
                    <td>{new Date(r.created_at).toLocaleDateString()}</td>
                    <td>
                      <button
                        type="button"
                        className="icon-btn"
                        title="Inspect case analysis"
                        onClick={() => setInspected(r)}
                      >
                        <Eye size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!filteredCases.length && (
              <div style={{ padding: 24 }}>
                <EmptyState
                  icon={Search}
                  title="No matching assignments"
                  description="Try clearing a filter or searching by a different student name or reference."
                />
              </div>
            )}
          </div>
        </section>
      )}

      {tab === 'review' && (
        <section>
          <div className="section-row">
            <div>
              <span className="eyebrow">Human Oversight</span>
              <h2>Human Review Queue ({reviewQueue.length})</h2>
              <p className="hint" style={{ marginTop: 4 }}>
                Requests flagged for unclear routing, urgent safety language, or AI fallback require administrator
                oversight.
              </p>
            </div>
          </div>

          {reviewQueue.length ? (
            <div style={{ display: 'grid', gap: 14 }}>
              {reviewQueue.map((item) => (
                <article className="review-card" key={item.id}>
                  <div className="section-row" style={{ marginBottom: 0 }}>
                    <div>
                      <b style={{ fontSize: 15, color: 'var(--navy)' }}>
                        {item.reference} — {item.student_name} ({item.student_id})
                      </b>
                      <div className="muted">{new Date(item.created_at).toLocaleString()}</div>
                    </div>
                    <div className="chip-row">
                      <PriorityBadge priority={item.priority} />
                      <SourceBadge source={item.analysis_source} />
                      <HumanReviewBadge />
                    </div>
                  </div>

                  <div className="ai-card">
                    <div className="ai-card-head">
                      <span className="ai-card-label">
                        <Sparkles size={13} /> Case Summary &amp; Review Reason
                      </span>
                    </div>
                    <p>{item.case_summary}</p>
                    <p className="hint">
                      <b>Why flagged:</b> {item.human_review_reason || 'Staff review required.'}
                    </p>
                    {item.priority_reason && (
                      <p className="hint">
                        <b>Priority reason:</b> {item.priority_reason}
                      </p>
                    )}
                  </div>

                  <div className="user-concern-box">
                    <div className="user-concern-box-label">Submitted Student Description</div>
                    <p className="description-text">{item.description}</p>
                  </div>

                  <UrgencyAnswersBlock answers={item.urgency_answers} />

                  {item.assignments?.length > 0 ? (
                    <div>
                      <small className="muted" style={{ display: 'block', marginBottom: 6 }}>
                        SUGGESTED / ACTIVE DEPARTMENT ASSIGNMENTS
                      </small>
                      <div className="panel" style={{ padding: 14 }}>
                        {item.assignments.map((a) => (
                          <div className="analysis-item" key={a.id}>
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
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        paddingTop: 4,
                      }}
                    >
                      <span className="cp-review-badge">No department assigned yet</span>
                      <select
                        className="cp-select"
                        style={{ maxWidth: 280 }}
                        value={queueDept[item.id] || 'D04'}
                        onChange={(e) => setQueueDept({ ...queueDept, [item.id]: e.target.value })}
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.id} — {d.name}
                          </option>
                        ))}
                      </select>
                      <button type="button" className="btn primary" onClick={() => routeReview(item)}>
                        Assign Department
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={CheckCircle2}
              title="Human review queue is clear"
              description="All flagged or unclear requests have been reviewed."
            />
          )}
        </section>
      )}

      {tab === 'staff' && (
        <section style={{ display: 'grid', gap: 24 }}>
          {overview?.departments && (
            <div>
              <div className="section-row">
                <div>
                  <span className="eyebrow">University Services</span>
                  <h2>Active Support Departments ({departments.length})</h2>
                </div>
              </div>
              <div className="department-grid">
                {overview.departments.map((d) => (
                  <article className="dept-card" key={d.id}>
                    <div className="section-row" style={{ marginBottom: 0 }}>
                      <b style={{ fontSize: 13, color: 'var(--navy)' }}>{d.name}</b>
                      <span className="soft-chip">{d.id}</span>
                    </div>
                    <strong>{d.total}</strong>
                    <small className="muted">
                      {d.open} open · {d.resolved} resolved
                    </small>
                  </article>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="section-row">
              <div>
                <span className="eyebrow">Access Control</span>
                <h2>Department Staff Accounts ({staff.length})</h2>
                <p className="hint" style={{ marginTop: 4 }}>
                  Staff permissions are strictly scoped to their assigned department.
                </p>
              </div>
              <button type="button" className="btn primary" onClick={() => setShowAdd(!showAdd)}>
                <Plus size={15} /> {showAdd ? 'Close Form' : 'Add Staff Account'}
              </button>
            </div>

            {showAdd && (
              <form className="panel form" style={{ maxWidth: 620, marginBottom: 18 }} onSubmit={addStaff}>
                <h3 style={{ fontSize: 16 }}>Create department staff account</h3>
                <div className="form-grid">
                  <label>
                    Username
                    <input
                      required
                      minLength={3}
                      value={newStaff.username}
                      onChange={(e) => setNewStaff({ ...newStaff, username: e.target.value })}
                      placeholder="e.g. staff_advisor"
                    />
                  </label>
                  <label>
                    Display name
                    <input
                      required
                      minLength={2}
                      value={newStaff.display_name}
                      onChange={(e) => setNewStaff({ ...newStaff, display_name: e.target.value })}
                      placeholder="e.g. Jordan Lee"
                    />
                  </label>
                </div>
                <div className="form-grid">
                  <label>
                    Department
                    <select
                      value={newStaff.department_id}
                      onChange={(e) => setNewStaff({ ...newStaff, department_id: e.target.value })}
                    >
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.id} — {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Temporary password (10+ chars)
                    <input
                      required
                      minLength={10}
                      type="password"
                      value={newStaff.password}
                      onChange={(e) => setNewStaff({ ...newStaff, password: e.target.value })}
                      placeholder="Minimum 10 characters"
                    />
                  </label>
                </div>
                <div>
                  <button className="btn primary">Create Staff Account</button>
                </div>
              </form>
            )}

            <div className="staff-admin-grid">
              {staff.map((s) => (
                <article className="staff-admin-row" key={s.id}>
                  <div className="avatar">{s.name.slice(0, 1).toUpperCase()}</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: 'block', fontSize: 13, color: 'var(--navy)' }}>{s.name}</b>
                    <small className="muted">
                      {s.username} · {s.department_name} ({s.department_id})
                    </small>
                  </div>
                  <span className={`cp-status ${s.active ? 'status-resolved' : 'badge-routine'}`}>
                    {s.active ? 'Active' : 'Inactive'}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => requestToggleStaff(s)}
                    title={s.active ? 'Deactivate account' : 'Activate account'}
                  >
                    {s.active ? <UserX size={15} /> : <UserCheck size={15} />}
                  </button>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {tab === 'analytics' && analytics && (
        <section>
          <div className="section-row">
            <div>
              <span className="eyebrow">Operational Metrics</span>
              <h2>Support Analytics ({analytics.days} days)</h2>
              <p className="hint" style={{ marginTop: 4 }}>
                Aggregated directly from real requests, assignments, and resolution timestamps.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                className="cp-select"
                style={{ width: 150 }}
                aria-label="Analytics date range"
                value={range}
                onChange={(e) => loadPreset(Number(e.target.value))}
              >
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="90">Last 90 days</option>
                <option value="180">Last 180 days</option>
              </select>
              <input
                className="cp-input"
                style={{ width: 145 }}
                aria-label="Custom analytics start date"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <input
                className="cp-input"
                style={{ width: 145 }}
                aria-label="Custom analytics end date"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
              <button className="btn secondary" type="button" onClick={loadCustom}>
                Apply Range
              </button>
            </div>
          </div>

          <div className="stats-grid-4">
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Incoming Requests</small>
                <ClipboardList size={15} />
              </div>
              <strong>{analytics.total_requests}</strong>
              <span>Selected window</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Assignments Created</small>
                <Building2 size={15} />
              </div>
              <strong>{analytics.total_assignments}</strong>
              <span>Across departments</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Resolved</small>
                <CheckCircle2 size={15} />
              </div>
              <strong>{analytics.resolved_requests}</strong>
              <span>Completed assignments</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Avg Resolution Time</small>
                <Clock size={15} />
              </div>
              <strong>{analytics.resolution_time?.average_hours ?? 0}h</strong>
              <span>{analytics.resolution_time?.resolved_count ?? 0} resolved case(s)</span>
            </article>
          </div>

          <div style={{ marginBottom: 24 }}>
            <div className="section-row">
              <div>
                <span className="eyebrow">Case Priority Overview</span>
                <h2>Requests by priority &amp; review status</h2>
              </div>
              <span className="muted">Counted once per parent request</span>
            </div>
            <div className="stats-grid-4" style={{ marginBottom: 0 }}>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Urgent Cases</small>
                  <AlertTriangle size={15} color="#b91c1c" />
                </div>
                <strong>{overview.priority_counts?.Urgent ?? priorityBreakdown.Urgent ?? 0}</strong>
                <span>Immediate safety / urgent</span>
              </article>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Priority Cases</small>
                  <Clock size={15} color="#b45309" />
                </div>
                <strong>{overview.priority_counts?.Priority ?? priorityBreakdown.Priority ?? 0}</strong>
                <span>Prompt attention needed</span>
              </article>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Routine Cases</small>
                  <CheckCircle2 size={15} color="#475569" />
                </div>
                <strong>{overview.priority_counts?.Routine ?? priorityBreakdown.Routine ?? 0}</strong>
                <span>Standard follow-up</span>
              </article>
              <article className="stat-card">
                <div className="stat-card-top">
                  <small>Human Review</small>
                  <Shield size={15} color="#9a3412" />
                </div>
                <strong>{overview.human_review}</strong>
                <span>Requires staff review</span>
              </article>
            </div>
          </div>

          <div className="analytics-grid">
            <article className="panel chart-card">
              <h3>Daily incoming requests</h3>
              <div className="trend-chart">
                <svg viewBox="0 0 640 190" role="img" aria-label="Daily request trend">
                  <polyline
                    fill="none"
                    stroke="#6d5dfb"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={analytics.trend
                      .map(
                        (p, i) =>
                          `${(i * 640) / Math.max(analytics.trend.length - 1, 1)},${
                            165 - (p.requests / Math.max(1, ...analytics.trend.map((x) => x.requests))) * 140
                          }`
                      )
                      .join(' ')}
                  />
                  {analytics.trend
                    .filter((_, i) => i % Math.max(1, Math.floor(analytics.trend.length / 6)) === 0)
                    .map((p, i, arr) => (
                      <text
                        key={p.date}
                        x={(i * 600) / Math.max(1, arr.length - 1)}
                        y="186"
                        fontSize="10"
                        fill="#64748b"
                      >
                        {p.label}
                      </text>
                    ))}
                </svg>
              </div>
              <small className="muted">{analytics.total_requests} request(s) in selected period</small>
            </article>

            <article className="panel chart-card">
              <h3>Assignment status breakdown</h3>
              {analytics.total_assignments > 0 ? (
                <div className="bar-list">
                  {Object.entries(analytics.status)
                    .filter(([, count]) => count > 0)
                    .map(([label, count]) => (
                      <div className="bar-row" key={label}>
                        <span>{label}</span>
                        <div className="bar-track">
                          <div
                            className="bar-fill-primary"
                            style={{
                              width: `${(count / Math.max(1, ...Object.values(analytics.status))) * 100}%`,
                            }}
                          />
                        </div>
                        <b>{count}</b>
                      </div>
                    ))}
                </div>
              ) : (
                <p className="hint">No assignments recorded in this period.</p>
              )}
            </article>
          </div>

          <article className="panel chart-card">
            <h3>Department workload comparison (Open vs Resolved)</h3>
            <div className="bar-list">
              {analytics.departments.map((d) => {
                const maxTotal = Math.max(1, ...analytics.departments.map((x) => x.total));
                return (
                  <div className="bar-row" key={d.id}>
                    <span>
                      {d.id} · {d.department}
                    </span>
                    <div className="bar-track">
                      <div
                        className="bar-fill-primary"
                        title={`Open: ${d.open}`}
                        style={{ width: `${(d.open / maxTotal) * 100}%` }}
                      />
                      <div
                        className="bar-fill-muted"
                        title={`Resolved: ${d.resolved}`}
                        style={{ width: `${(d.resolved / maxTotal) * 100}%` }}
                      />
                    </div>
                    <b>{d.total}</b>
                  </div>
                );
              })}
            </div>
            <div style={{ display: 'flex', gap: 16, marginTop: 12, fontSize: 12, color: 'var(--muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <i style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--blue)', display: 'inline-block' }} />{' '}
                Open
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <i style={{ width: 9, height: 9, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />{' '}
                Resolved
              </span>
            </div>
          </article>
        </section>
      )}

      {inspected && (
        <div className="cp-modal-backdrop" role="dialog" aria-modal="true" aria-label="Inspect assignment">
          <div className="cp-modal" style={{ width: 'min(580px, 100%)' }}>
            <div className="section-row" style={{ marginBottom: 10 }}>
              <div>
                <small className="muted">ASSIGNMENT INSPECTION</small>
                <h3 style={{ marginBottom: 0 }}>{inspected.reference}</h3>
              </div>
              <StatusBadge status={inspected.status} />
            </div>

            <div className="chip-row" style={{ marginBottom: 14 }}>
              <PriorityBadge priority={inspected.priority} />
              <span className="soft-chip">
                {inspected.department_id} — {inspected.department_name}
              </span>
              {inspected.human_review_required && <HumanReviewBadge />}
            </div>

            <p style={{ marginBottom: 10 }}>
              <b>Student:</b> {inspected.student_name} ({inspected.student_id}) · <b>Category:</b>{' '}
              {String(inspected.category || '').replaceAll('_', ' ')}
            </p>

            <div style={{ marginBottom: 12 }}>
              <UrgencyAnswersBlock answers={inspected.urgency_answers} />
            </div>

            <div className="ai-card" style={{ marginBottom: 16 }}>
              <div className="ai-card-head">
                <span className="ai-card-label">
                  <Sparkles size={13} /> Triage Summary &amp; Reasoning
                </span>
                <SelectionSourceBadge source={inspected.selection_source} />
              </div>
              <p>{inspected.case_summary}</p>
              {inspected.priority_reason && (
                <p className="hint">
                  <b>Priority explanation:</b> {inspected.priority_reason}
                </p>
              )}
              {inspected.human_review_reason && (
                <p className="hint">
                  <b>Human review reason:</b> {inspected.human_review_reason}
                </p>
              )}
            </div>

            {(inspected.student_selected_departments?.length > 0 ||
              inspected.ai_recommended_departments?.length > 0) && (
              <div className="form-grid" style={{ marginBottom: 16 }}>
                <div>
                  <small className="muted" style={{ display: 'block', marginBottom: 6 }}>
                    STUDENT-SELECTED
                  </small>
                  {inspected.student_selected_departments?.length ? (
                    <div className="chip-row">
                      {inspected.student_selected_departments.map((d) => (
                        <span className="soft-chip source-student" key={d.department_id}>
                          {d.department_id} — {d.department_name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="hint">None</span>
                  )}
                </div>
                <div>
                  <small className="muted" style={{ display: 'block', marginBottom: 6 }}>
                    AI RECOMMENDED
                  </small>
                  {inspected.ai_recommended_departments?.length ? (
                    <div className="chip-row">
                      {inspected.ai_recommended_departments.map((d) => (
                        <span className="soft-chip source-ai" key={d.department_id}>
                          {d.department_id} — {d.department_name}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="hint">None</span>
                  )}
                </div>
              </div>
            )}

            <div className="cp-modal-actions">
              <button type="button" className="btn secondary" onClick={() => setInspected(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Confirm'}
        tone={confirmState?.tone || 'primary'}
        busy={confirmBusy}
        onConfirm={runConfirmedAction}
        onCancel={() => setConfirmState(null)}
      />
    </AdminLayout>
  );
}
