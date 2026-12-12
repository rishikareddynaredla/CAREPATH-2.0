import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  PlusCircle,
  ClipboardList,
  Bell,
  CalendarDays,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  Copy,
  Check,
  Sparkles,
  Search,
  FolderKanban,
  Clock,
} from 'lucide-react';
import { api, apiErrorMessage, getSession } from './services/api';
import { useAuth, ROLE_META } from './auth/AuthContext';
import StudentLayout from './layouts/StudentLayout';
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
  EmptyState,
} from './components/ui';

const TIMEFRAME_OPTIONS = ['Immediately', 'Within 1–2 days', 'Within a week', 'No immediate deadline'];
const SEVERITY_OPTIONS = ['Severely', 'Moderately', 'Slightly'];
const DEADLINE_OPTIONS = ['Yes', 'No', 'Not sure'];

const INITIAL_FORM = {
  description: '',
  contact_method: 'email',
  support_timeframe: '',
  impact_severity: '',
  deadline_or_risk: '',
  deptMode: 'recommend',
  selected_departments: [],
};

export default function StudentPortal({ loginOnly = false }) {
  const auth = useAuth();
  const nav = useNavigate();
  const location = useLocation();

  const [student, setStudent] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [mode, setMode] = useState('login');
  const [formAuth, setFormAuth] = useState({
    identifier: '',
    password: '',
    full_name: '',
    student_id: '',
    email: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [tab, setTab] = useState('overview');
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitted, setSubmitted] = useState(null);
  const [tracking, setTracking] = useState(null);
  const [copied, setCopied] = useState('');
  const [caseQuery, setCaseQuery] = useState('');
  const [casePriority, setCasePriority] = useState('');
  const navTokenRef = useRef(0);

  const activeOther = auth.status === 'authenticated' && auth.role !== 'student' ? ROLE_META[auth.role] : null;
  const ready = auth.status === 'authenticated' && auth.role === 'student';

  async function load() {
    const [me, r, n, d] = await Promise.all([
      api.get('/auth/student/me'),
      api.get('/student/requests'),
      api.get('/student/notifications'),
      api.get('/departments'),
    ]);
    setStudent(me.data);
    setRequests(r.data);
    setNotifications(n.data);
    setDepartments(d.data);
  }

  useEffect(() => {
    if (ready) {
      load().catch((e) => {
        if (e?.response?.status === 401 || e?.response?.status === 403) {
          auth.logout();
          nav('/');
        } else {
          setError(apiErrorMessage(e, 'Unable to load student workspace'));
        }
      });
    } else {
      setStudent(null);
      setRequests([]);
      setNotifications([]);
      setDepartments([]);
      setTracking(null);
      setSubmitted(null);
    }
  }, [ready]);

  useEffect(() => {
    const sync = () => {
      if (getSession()?.role !== 'student') {
        setStudent(null);
        setRequests([]);
        setNotifications([]);
        setTracking(null);
      }
    };
    window.addEventListener('storage', sync);
    window.addEventListener('carepath-session-change', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('carepath-session-change', sync);
    };
  }, []);

  async function authenticate(e) {
    e.preventDefault();
    if (activeOther) return;
    setBusy(true);
    setError('');
    try {
      let res;
      if (mode === 'register') {
        res = await api.post('/auth/student/register', formAuth);
      } else {
        res = await api.post('/auth/student/login', {
          identifier: formAuth.identifier,
          password: formAuth.password,
        });
      }
      await auth.login('student', res.data.access_token);
      nav(location.state?.from?.pathname || '/student', { replace: true });
    } catch (e) {
      if (e?.code === 'ROLE_CONFLICT') {
        setError('A different role session is active. Log out first to switch roles.');
      } else {
        setError(apiErrorMessage(e, 'Unable to authenticate'));
      }
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    auth.logout();
    nav('/');
  }

  function toggleDepartment(deptId) {
    setForm((prev) => {
      const exists = prev.selected_departments.includes(deptId);
      const next = exists
        ? prev.selected_departments.filter((id) => id !== deptId)
        : [...prev.selected_departments, deptId];
      return { ...prev, selected_departments: next };
    });
  }

  async function submit(e) {
    e.preventDefault();
    if (!student) return;
    if (form.description.trim().length < 10) {
      setError('Please enter at least 10 characters describing your concern.');
      return;
    }
    if (!form.support_timeframe || !form.impact_severity || !form.deadline_or_risk) {
      setError('Please answer all three questions under "Help us understand your situation".');
      return;
    }
    if (form.deptMode !== 'recommend' && form.selected_departments.length === 0) {
      setError('Please select at least one department or choose "Recommend departments for me".');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/student/requests', {
        student_name: student.name,
        student_id: student.student_id,
        email: student.email,
        description: form.description,
        contact_method: form.contact_method,
        support_timeframe: form.support_timeframe,
        impact_severity: form.impact_severity,
        deadline_or_risk: form.deadline_or_risk,
        department_selection_mode: form.deptMode,
        selected_departments: form.deptMode !== 'recommend' ? form.selected_departments : [],
      });
      setSubmitted(data);
      setForm(INITIAL_FORM);
      await load();
    } catch (e) {
      setError(apiErrorMessage(e, 'Could not submit request'));
    } finally {
      setBusy(false);
    }
  }

  async function viewRequest(ref) {
    if (!student) return;
    const token = ++navTokenRef.current;
    setError('');
    try {
      const { data } = await api.get(`/requests/track/${encodeURIComponent(ref)}`, {
        params: { student_id: student.student_id, email: student.email },
      });
      if (token !== navTokenRef.current) return;
      setTracking(data);
      setTab('detail');
    } catch (e) {
      if (token === navTokenRef.current) {
        setError(apiErrorMessage(e, 'Unable to load request details'));
      }
    }
  }

  async function copyReference(ref) {
    try {
      await navigator.clipboard.writeText(ref);
      setCopied(ref);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setError('Could not copy automatically. Select the reference and copy it manually.');
    }
  }

  const stats = useMemo(() => {
    const active = requests.filter(
      (r) =>
        (r.assignments.length === 0 && r.human_review_required) ||
        r.assignments.some((a) => !['Resolved', 'Closed'].includes(a.status))
    ).length;
    const resolved = requests.filter(
      (r) => r.assignments.length > 0 && r.assignments.every((a) => ['Resolved', 'Closed'].includes(a.status))
    ).length;
    return { total: requests.length, active, resolved, notifications: notifications.length };
  }, [requests, notifications]);

  const filteredRequests = useMemo(() => {
    const q = caseQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (casePriority && r.priority !== casePriority) return false;
      if (!q) return true;
      const depts = r.assignments.map((a) => a.department_name).join(' ');
      return `${r.reference} ${r.case_summary || ''} ${r.description} ${depts}`.toLowerCase().includes(q);
    });
  }, [requests, caseQuery, casePriority]);

  function overallLabelFor(r) {
    if (!r.assignments?.length) return r.human_review_required ? 'Awaiting Human Review' : 'Received';
    const statuses = r.assignments.map((a) => a.status);
    if (statuses.every((s) => ['Resolved', 'Closed'].includes(s))) return 'Resolved';
    if (statuses.some((s) => ['In Progress', 'Appointment Scheduled', 'Under Review'].includes(s))) return 'In Progress';
    return statuses[0] || 'Assigned';
  }

  if (auth.status === 'loading') {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div className="eyebrow">Secure Session</div>
          <h1>Checking your session...</h1>
          <p className="intro">Please wait while CAREPATH confirms your student access.</p>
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
            You are currently signed in as {activeOther.label}. Log out first before signing in to the Student portal.
            This will not delete any account or data.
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
                nav('/student/login');
              }}
            >
              Log out and continue
            </button>
          </div>
        </div>
      </main>
    );
  }

  if (ready && loginOnly) return <Navigate to="/student" replace />;

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
        <PublicHeader />
        <main className="portal-auth-shell" style={{ flex: 1 }}>
          <div className="portal-auth-box">
            <div className="portal-auth-head">
              <div style={{ marginBottom: 14 }}>
                <BrandWordmark subtitle="Student Portal" size={30} />
              </div>
              <h1>{mode === 'register' ? 'Create your student account' : 'Student sign in'}</h1>
              <p>Submit support concerns, understand department routing, and track updates in one place.</p>
            </div>

            <form className="panel form" onSubmit={authenticate}>
              {mode === 'register' ? (
                <>
                  <label>
                    Full name
                    <input
                      required
                      minLength={2}
                      value={formAuth.full_name}
                      onChange={(e) => setFormAuth({ ...formAuth, full_name: e.target.value })}
                      placeholder="Your full name"
                    />
                  </label>
                  <label>
                    Student ID
                    <input
                      required
                      minLength={3}
                      value={formAuth.student_id}
                      onChange={(e) => setFormAuth({ ...formAuth, student_id: e.target.value })}
                      placeholder="University student ID"
                    />
                  </label>
                  <label>
                    University email
                    <input
                      required
                      type="email"
                      value={formAuth.email}
                      onChange={(e) => setFormAuth({ ...formAuth, email: e.target.value })}
                      placeholder="you@university.edu"
                    />
                  </label>
                  <label>
                    Create password
                    <input
                      required
                      type="password"
                      minLength={10}
                      value={formAuth.password}
                      onChange={(e) => setFormAuth({ ...formAuth, password: e.target.value })}
                      placeholder="At least 10 characters"
                    />
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Student ID or university email
                    <input
                      required
                      value={formAuth.identifier}
                      onChange={(e) => setFormAuth({ ...formAuth, identifier: e.target.value })}
                      placeholder="Student ID or email"
                    />
                  </label>
                  <label>
                    Password
                    <input
                      required
                      type="password"
                      value={formAuth.password}
                      onChange={(e) => setFormAuth({ ...formAuth, password: e.target.value })}
                      placeholder="Your password"
                    />
                  </label>
                </>
              )}

              <ErrorAlert message={error} onDismiss={() => setError('')} />

              <button className="btn primary full" disabled={busy}>
                {busy ? 'Please wait...' : mode === 'register' ? 'Create Student Account' : 'Sign in to Student Portal'}{' '}
                <ArrowRight size={15} />
              </button>
            </form>

            <p className="auth-switch">
              {mode === 'register' ? 'Already registered?' : 'New to CAREPATH?'}{' '}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setMode(mode === 'register' ? 'login' : 'register');
                  setError('');
                }}
              >
                {mode === 'register' ? 'Sign in' : 'Create an account'}
              </button>
            </p>

            <div className="notice">
              Use a test identity for this hackathon demonstration. This local prototype does not verify university
              enrollment or email ownership.
            </div>
          </div>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const pageTitle =
    tab === 'new'
      ? 'Submit a Support Concern'
      : tab === 'cases'
      ? 'My Support Cases'
      : tab === 'notifications'
      ? 'Notifications'
      : tab === 'profile'
      ? 'Student Profile'
      : tab === 'detail'
      ? `Case ${tracking?.reference || ''}`
      : 'Student Overview';

  const firstName = (student?.name || auth.user?.name || 'Student').split(' ')[0];

  return (
    <StudentLayout
      userName={student?.name || auth.user?.name}
      userId={student?.student_id || auth.user?.student_id}
      active={tab}
      notificationCount={notifications.length}
      title={pageTitle}
      onNavigate={(next) => {
        navTokenRef.current += 1;
        setError('');
        if (next === 'new') {
          setSubmitted(null);
          setTracking(null);
        }
        if (next !== 'detail') setTracking(null);
        setTab(next);
      }}
      onLogout={logout}
      onRefresh={load}
    >
      <ErrorAlert message={error} onDismiss={() => setError('')} />

      {tab === 'overview' && (
        <>
          <div className="welcome-banner">
            <div>
              <span className="eyebrow">Student Support Workspace</span>
              <h1>Hello, {firstName}.</h1>
              <p>
                Describe what you are dealing with in your own words. CAREPATH connects you with the right university
                support teams with clear reasoning and progress tracking.
              </p>
            </div>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setSubmitted(null);
                setTab('new');
              }}
            >
              <PlusCircle size={15} /> Submit a Concern
            </button>
          </div>

          <div className="stats-grid-4">
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Total Requests</small>
                <FolderKanban size={15} />
              </div>
              <strong>{stats.total}</strong>
              <span>Submitted concerns</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Active Cases</small>
                <Clock size={15} />
              </div>
              <strong>{stats.active}</strong>
              <span>Currently in progress</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Resolved Cases</small>
                <CheckCircle2 size={15} />
              </div>
              <strong>{stats.resolved}</strong>
              <span>Completed support</span>
            </article>
            <article className="stat-card">
              <div className="stat-card-top">
                <small>Notifications</small>
                <Bell size={15} />
              </div>
              <strong>{stats.notifications}</strong>
              <span>Case updates</span>
            </article>
          </div>

          <section>
            <div className="section-row">
              <div>
                <span className="eyebrow">Recent Activity</span>
                <h2>Recent support requests</h2>
              </div>
              {requests.length > 0 && (
                <button type="button" className="text-button" onClick={() => setTab('cases')}>
                  View all in My Cases <ArrowRight size={14} />
                </button>
              )}
            </div>

            {requests.length ? (
              <div className="case-list">
                {requests.slice(0, 4).map((r) => (
                  <button
                    type="button"
                    className="case-card"
                    key={r.reference}
                    onClick={() => viewRequest(r.reference)}
                  >
                    <div className="case-card-main">
                      <div className="case-card-top">
                        <b>{r.reference}</b>
                        <PriorityBadge priority={r.priority} />
                        {r.human_review_required && <HumanReviewBadge />}
                        <span className="muted">{new Date(r.created_at).toLocaleDateString()}</span>
                      </div>
                      <p className="case-card-summary">{r.case_summary || r.description}</p>
                      <div className="chip-row">
                        {r.assignments.length ? (
                          r.assignments.map((a) => (
                            <span className="soft-chip" key={a.department_id}>
                              {a.department_name}
                            </span>
                          ))
                        ) : (
                          <span className="soft-chip">Pending human assignment</span>
                        )}
                      </div>
                    </div>
                    <div className="case-card-side">
                      <StatusBadge status={overallLabelFor(r)} />
                      <ArrowRight size={16} />
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={ClipboardList}
                title="No support requests yet"
                description="Share a concern in your own words and CAREPATH will route it to the appropriate university teams."
                action={
                  <button type="button" className="btn primary" onClick={() => setTab('new')}>
                    Submit Your First Concern
                  </button>
                }
              />
            )}
          </section>
        </>
      )}

      {tab === 'new' && (
        <div style={{ maxWidth: 800 }}>
          {submitted ? (
            <section className="panel" style={{ display: 'grid', gap: 18 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <CheckCircle2 size={28} color="#047857" />
                <div>
                  <span className="eyebrow">Request Recorded</span>
                  <h2 style={{ fontSize: 22 }}>Your support request has been submitted.</h2>
                </div>
              </div>

              <div className="reference-box">
                <div>
                  <small className="muted" style={{ display: 'block' }}>
                    CASE REFERENCE
                  </small>
                  <strong>{submitted.reference}</strong>
                </div>
                <button type="button" className="copy-btn" onClick={() => copyReference(submitted.reference)}>
                  {copied === submitted.reference ? <Check size={13} /> : <Copy size={13} />}
                  {copied === submitted.reference ? 'Copied' : 'Copy reference'}
                </button>
              </div>

              <div className="ai-card">
                <div className="ai-card-head">
                  <span className="ai-card-label">
                    <Sparkles size={13} /> Priority &amp; Concern Analysis
                  </span>
                  <div className="chip-row">
                    <PriorityBadge priority={submitted.analysis.priority} />
                    <SourceBadge
                      source={submitted.analysis.analysis_source}
                      fallback={Boolean(submitted.analysis.provider_fallback)}
                    />
                    {submitted.analysis.human_review_required && <HumanReviewBadge />}
                  </div>
                </div>
                <p>
                  <b>Case summary:</b> {submitted.analysis.case_summary}
                </p>
                {submitted.analysis.priority_reason && (
                  <p className="hint">
                    <b>Priority explanation:</b> {submitted.analysis.priority_reason}
                  </p>
                )}
                {submitted.analysis.human_review_reason && (
                  <p className="hint">
                    <b>Human review:</b> {submitted.analysis.human_review_reason}
                  </p>
                )}
                {submitted.analysis.clarification_required && submitted.analysis.clarification_question && (
                  <p className="hint">
                    <b>Suggested follow-up:</b> {submitted.analysis.clarification_question}
                  </p>
                )}
              </div>

              <UrgencyAnswersBlock answers={submitted.urgency_answers} />

              {submitted.student_selected_departments?.length > 0 && (
                <div>
                  <h3 style={{ fontSize: 15, marginBottom: 8 }}>Your Selected Departments</h3>
                  <div className="chip-row">
                    {submitted.student_selected_departments.map((d) => (
                      <span className="soft-chip source-student" key={d.department_id}>
                        {d.department_id} — {d.department_name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h3 style={{ fontSize: 15, marginBottom: 8 }}>
                  {submitted.student_selected_departments?.length
                    ? 'AI / Triage Department Recommendations'
                    : 'Recommended Support Departments'}
                </h3>
                {submitted.ai_recommended_departments?.length ? (
                  <div className="panel" style={{ padding: 14 }}>
                    {submitted.ai_recommended_departments.map((c, i) => (
                      <div className="analysis-item" key={i}>
                        <div className="analysis-item-head">
                          <b>{String(c.category || 'concern').replaceAll('_', ' ')}</b>
                          <span className="soft-chip source-ai">
                            {c.department_id} — {c.department_name}
                          </span>
                        </div>
                        <small>{c.reason}</small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="notice">
                    {submitted.routing?.length
                      ? 'No additional departments were recommended by automated triage beyond your selection.'
                      : 'No department could be confidently matched from the description alone. Your request has been placed in the human review queue so a staff member can route it accurately.'}
                  </div>
                )}
              </div>

              {submitted.routing?.length > 0 && (
                <div>
                  <h3 style={{ fontSize: 15, marginBottom: 8 }}>Active Department Assignments ({submitted.routing.length})</h3>
                  <div className="panel" style={{ padding: 14 }}>
                    {submitted.routing.map((r, i) => (
                      <div className="analysis-item" key={i}>
                        <div className="analysis-item-head">
                          <b>
                            {r.department_id} — {r.department_name}
                          </b>
                          <SelectionSourceBadge source={r.selection_source} />
                        </div>
                        <small>{r.reason}</small>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="btn primary" onClick={() => viewRequest(submitted.reference)}>
                  View Case Details <ArrowRight size={15} />
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => {
                    setSubmitted(null);
                    setTab('cases');
                  }}
                >
                  Go to My Cases
                </button>
                <button type="button" className="btn secondary" onClick={() => setSubmitted(null)}>
                  Submit Another Concern
                </button>
              </div>
            </section>
          ) : (
            <form className="panel form" onSubmit={submit}>
              <div>
                <span className="eyebrow">New Support Request</span>
                <h2 style={{ fontSize: 20, marginTop: 4 }}>Tell us how we can support you</h2>
                <p className="hint" style={{ marginTop: 4 }}>
                  Describe your situation naturally, answer three quick urgency questions, and choose whether to select
                  a department or let CAREPATH recommend teams for you.
                </p>
              </div>

              <div className="identity-strip">
                <div className="avatar">{(student?.name || 'S').slice(0, 1).toUpperCase()}</div>
                <div>
                  <b>{student?.name}</b>
                  <small>
                    {student?.student_id} · {student?.email}
                  </small>
                </div>
                <ShieldCheck size={18} />
              </div>

              <label>
                What is going on?
                <textarea
                  required
                  minLength={10}
                  maxLength={10000}
                  rows={6}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="For example: I have fallen behind in my coursework while dealing with tuition fee pressure and rent concerns..."
                />
                <span className="hint">Minimum 10 characters. Do not include passwords or unnecessary medical records.</span>
              </label>

              <section className="form-section-box" aria-labelledby="urgency-section-title">
                <div>
                  <h3 id="urgency-section-title">Help us understand your situation</h3>
                  <p className="hint" style={{ marginTop: 2 }}>
                    These answers help CAREPATH prioritize your request accurately alongside our triage checks.
                  </p>
                </div>

                <div className="question-group" role="radiogroup" aria-label="How soon do you need support?">
                  <span className="question-label">A. How soon do you need support? *</span>
                  <div className="radio-pills">
                    {TIMEFRAME_OPTIONS.map((opt) => (
                      <label
                        key={opt}
                        className={`radio-pill ${form.support_timeframe === opt ? 'selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="support_timeframe"
                          value={opt}
                          checked={form.support_timeframe === opt}
                          onChange={(e) => setForm({ ...form, support_timeframe: e.target.value })}
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="question-group" role="radiogroup" aria-label="How seriously is this affecting you?">
                  <span className="question-label">B. How seriously is this affecting you? *</span>
                  <div className="radio-pills">
                    {SEVERITY_OPTIONS.map((opt) => (
                      <label
                        key={opt}
                        className={`radio-pill ${form.impact_severity === opt ? 'selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="impact_severity"
                          value={opt}
                          checked={form.impact_severity === opt}
                          onChange={(e) => setForm({ ...form, impact_severity: e.target.value })}
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                </div>

                <div className="question-group" role="radiogroup" aria-label="Is there an important deadline or immediate risk?">
                  <span className="question-label">C. Is there an important deadline or immediate risk? *</span>
                  <div className="radio-pills">
                    {DEADLINE_OPTIONS.map((opt) => (
                      <label
                        key={opt}
                        className={`radio-pill ${form.deadline_or_risk === opt ? 'selected' : ''}`}
                      >
                        <input
                          type="radio"
                          name="deadline_or_risk"
                          value={opt}
                          checked={form.deadline_or_risk === opt}
                          onChange={(e) => setForm({ ...form, deadline_or_risk: e.target.value })}
                        />
                        {opt}
                      </label>
                    ))}
                  </div>
                </div>
              </section>

              <section className="form-section-box" aria-labelledby="dept-section-title">
                <div>
                  <h3 id="dept-section-title">Which department can help you?</h3>
                  <p className="hint" style={{ marginTop: 2 }}>
                    Choose departments directly or let CAREPATH recommend the right support teams based on your message.
                  </p>
                </div>

                <div className="radio-pills" role="radiogroup" aria-label="Department selection choice">
                  <label className={`radio-pill ${form.deptMode === 'recommend' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="deptMode"
                      value="recommend"
                      checked={form.deptMode === 'recommend'}
                      onChange={() => setForm({ ...form, deptMode: 'recommend' })}
                    />
                    Recommend departments for me
                  </label>
                  <label className={`radio-pill ${form.deptMode === 'selected' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="deptMode"
                      value="selected"
                      checked={form.deptMode === 'selected'}
                      onChange={() => setForm({ ...form, deptMode: 'selected' })}
                    />
                    I know which department I need
                  </label>
                  <label className={`radio-pill ${form.deptMode === 'preferred_plus_ai' ? 'selected' : ''}`}>
                    <input
                      type="radio"
                      name="deptMode"
                      value="preferred_plus_ai"
                      checked={form.deptMode === 'preferred_plus_ai'}
                      onChange={() => setForm({ ...form, deptMode: 'preferred_plus_ai' })}
                    />
                    My preferred department plus additional recommendations
                  </label>
                </div>

                {form.deptMode !== 'recommend' && (
                  <div style={{ display: 'grid', gap: 10 }}>
                    <span className="question-label">Select one or more departments:</span>
                    <div className="dept-check-grid">
                      {departments.map((d) => {
                        const checked = form.selected_departments.includes(d.id);
                        return (
                          <label key={d.id} className={`dept-check-card ${checked ? 'selected' : ''}`}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleDepartment(d.id)}
                            />
                            <span>
                              {d.id} — {d.name}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                    <p className="hint">
                      {form.deptMode === 'preferred_plus_ai'
                        ? 'Your selected departments will be included alongside any additional departments recommended by CAREPATH triage.'
                        : 'Only your selected departments will be assigned unless mandatory safety routing applies.'}
                    </p>
                  </div>
                )}
              </section>

              <label>
                Preferred contact method
                <select
                  value={form.contact_method}
                  onChange={(e) => setForm({ ...form, contact_method: e.target.value })}
                >
                  <option value="email">University email</option>
                  <option value="phone">Phone</option>
                  <option value="portal">Portal updates</option>
                </select>
              </label>

              <div className="notice warn">
                CAREPATH is a university support coordination tool, not a medical diagnosis system or emergency response
                service. If you or someone else is in immediate danger, contact campus security or local emergency
                services directly.
              </div>

              <button className="btn primary full" disabled={busy}>
                {busy ? 'Analyzing and routing your concern...' : 'Submit Support Request'}{' '}
                <ArrowRight size={15} />
              </button>
            </form>
          )}
        </div>
      )}

      {tab === 'cases' && (
        <section>
          <div className="section-row">
            <div>
              <span className="eyebrow">Case History</span>
              <h2>My Support Cases ({filteredRequests.length})</h2>
            </div>
            <button
              type="button"
              className="btn primary sm"
              onClick={() => {
                setSubmitted(null);
                setTab('new');
              }}
            >
              <PlusCircle size={14} /> New Concern
            </button>
          </div>

          <div className="filter-bar">
            <div className="search-field">
              <Search size={15} />
              <input
                value={caseQuery}
                onChange={(e) => setCaseQuery(e.target.value)}
                placeholder="Search by reference, summary, or department..."
              />
            </div>
            <select
              className="cp-select"
              style={{ width: 170 }}
              value={casePriority}
              onChange={(e) => setCasePriority(e.target.value)}
            >
              <option value="">All priorities</option>
              <option value="Urgent">Urgent</option>
              <option value="Priority">Priority</option>
              <option value="Routine">Routine</option>
            </select>
          </div>

          {filteredRequests.length ? (
            <div className="case-list">
              {filteredRequests.map((r) => (
                <button
                  type="button"
                  className="case-card"
                  key={r.reference}
                  onClick={() => viewRequest(r.reference)}
                >
                  <div className="case-card-main">
                    <div className="case-card-top">
                      <b>{r.reference}</b>
                      <PriorityBadge priority={r.priority} />
                      <SourceBadge source={r.analysis_source} />
                      {r.human_review_required && <HumanReviewBadge />}
                    </div>
                    <p className="case-card-summary">{r.case_summary || r.description}</p>
                    {r.priority_reason && <div className="hint" style={{ marginBottom: 8 }}>{r.priority_reason}</div>}
                    <div className="chip-row">
                      {r.assignments.length ? (
                        r.assignments.map((a) => (
                          <span className="soft-chip" key={a.department_id}>
                            {a.department_name}: {a.status}
                          </span>
                        ))
                      ) : (
                        <span className="soft-chip">Awaiting department assignment</span>
                      )}
                      <span className="muted">Submitted {new Date(r.created_at).toLocaleString()}</span>
                    </div>
                  </div>
                  <div className="case-card-side">
                    <StatusBadge status={overallLabelFor(r)} />
                    <ArrowRight size={16} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={ClipboardList}
              title="No matching cases"
              description={
                requests.length
                  ? 'Try adjusting your search or priority filter.'
                  : 'You have not submitted a support request yet.'
              }
            />
          )}
        </section>
      )}

      {tab === 'detail' && tracking && (
        <section style={{ display: 'grid', gap: 18 }}>
          <div>
            <button type="button" className="text-button" onClick={() => setTab('cases')}>
              <ArrowLeft size={14} /> Back to My Cases
            </button>
          </div>

          <div className="panel" style={{ display: 'grid', gap: 16 }}>
            <div className="section-row" style={{ marginBottom: 0 }}>
              <div>
                <small className="muted">CASE REFERENCE</small>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginTop: 2 }}>
                  <h2 style={{ fontSize: 22 }}>{tracking.reference}</h2>
                  <button type="button" className="copy-btn" onClick={() => copyReference(tracking.reference)}>
                    {copied === tracking.reference ? <Check size={13} /> : <Copy size={13} />}
                    {copied === tracking.reference ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <StatusBadge status={tracking.overall_status} />
            </div>

            <div className="chip-row">
              <PriorityBadge priority={tracking.priority || tracking.analysis?.priority} />
              <SourceBadge source={tracking.analysis_source} />
              {tracking.human_review_required && <HumanReviewBadge />}
              <span className="muted">Submitted {new Date(tracking.created_at).toLocaleString()}</span>
            </div>

            <div className="user-concern-box">
              <div className="user-concern-box-label">Your Submitted Concern</div>
              <p className="description-text">{tracking.description}</p>
            </div>

            <UrgencyAnswersBlock answers={tracking.urgency_answers} />

            <div className="ai-card">
              <div className="ai-card-head">
                <span className="ai-card-label">
                  <Sparkles size={13} /> Priority &amp; Case Analysis
                </span>
                <SourceBadge source={tracking.analysis_source} />
              </div>
              <p>{tracking.case_summary || tracking.analysis?.case_summary}</p>
              {(tracking.priority_reason || tracking.analysis?.priority_reason) && (
                <p className="hint">
                  <b>Priority explanation:</b> {tracking.priority_reason || tracking.analysis?.priority_reason}
                </p>
              )}
              {(tracking.human_review_reason || tracking.analysis?.human_review_reason) && (
                <p className="hint">
                  <b>Human review:</b> {tracking.human_review_reason || tracking.analysis?.human_review_reason}
                </p>
              )}
            </div>

            {(tracking.student_selected_departments?.length > 0 ||
              tracking.ai_recommended_departments?.length > 0) && (
              <div className="form-grid">
                <div>
                  <small className="muted" style={{ display: 'block', marginBottom: 6 }}>
                    STUDENT-SELECTED DEPARTMENTS
                  </small>
                  {tracking.student_selected_departments?.length ? (
                    <div className="chip-row">
                      {tracking.student_selected_departments.map((d) => (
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
                  {tracking.ai_recommended_departments?.length ? (
                    <div className="chip-row">
                      {tracking.ai_recommended_departments.map((d) => (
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
          </div>

          <section>
            <div className="section-row">
              <div>
                <span className="eyebrow">Connected Support Teams</span>
                <h2>Department Assignments ({tracking.assignments.length})</h2>
              </div>
            </div>

            {tracking.assignments.length ? (
              <div style={{ display: 'grid', gap: 12 }}>
                {tracking.assignments.map((a, i) => (
                  <article className="panel" key={i}>
                    <div className="section-row" style={{ marginBottom: 6 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 15, color: 'var(--navy)' }}>{a.department_name}</strong>
                          <SelectionSourceBadge source={a.selection_source} />
                        </div>
                        <div className="hint" style={{ marginTop: 4 }}>
                          <b>{String(a.category || '').replaceAll('_', ' ')}:</b> {a.reason}
                        </div>
                      </div>
                      <StatusBadge status={a.status} />
                    </div>

                    {a.history?.length > 0 && (
                      <div className="timeline-list">
                        {a.history.map((h, j) => (
                          <div className="timeline-entry" key={j}>
                            <b>{h.status}</b>
                            <small>
                              {h.message ? `${h.message} · ` : ''}
                              {new Date(h.created_at).toLocaleString()}
                            </small>
                          </div>
                        ))}
                      </div>
                    )}

                    {a.appointments?.map((ap, j) => (
                      <div className="appointment-card" key={j}>
                        <CalendarDays size={16} />
                        <div>
                          <b>Scheduled Appointment: {new Date(ap.scheduled_at).toLocaleString()}</b>
                          <small>
                            {ap.location}
                            {ap.message ? ` — ${ap.message}` : ''}
                          </small>
                        </div>
                      </div>
                    ))}
                  </article>
                ))}
              </div>
            ) : (
              <div className="notice warn">
                No department assignment has been finalized yet. A staff member is reviewing your request.
              </div>
            )}
          </section>

          {tracking.updates?.length > 0 && (
            <section className="panel">
              <h3 style={{ fontSize: 15, marginBottom: 10 }}>Updates from Department Staff</h3>
              <div style={{ display: 'grid', gap: 8 }}>
                {tracking.updates.map((u, i) => (
                  <div className="note-entry student" key={i}>
                    <div className="note-entry-head">
                      <b>Staff Update</b>
                      <span className="muted">{new Date(u.created_at).toLocaleString()}</span>
                    </div>
                    <div>{u.message}</div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </section>
      )}

      {tab === 'notifications' && (
        <section>
          <div className="section-row">
            <div>
              <span className="eyebrow">Stay Informed</span>
              <h2>Your Notifications ({notifications.length})</h2>
            </div>
          </div>

          {notifications.length ? (
            <div className="case-list">
              {notifications.map((n) => (
                <button
                  type="button"
                  key={n.id}
                  className="case-card"
                  onClick={() => viewRequest(n.reference)}
                >
                  <div className="case-card-main">
                    <div className="case-card-top">
                      <Bell size={14} color="var(--blue)" />
                      <b>{n.reference}</b>
                      <span className="muted">{new Date(n.created_at).toLocaleString()}</span>
                    </div>
                    <p style={{ margin: 0, fontSize: 13, color: 'var(--ink)' }}>{n.message}</p>
                  </div>
                  <div className="case-card-side">
                    <span className="hint">View case</span>
                    <ArrowRight size={15} />
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Bell}
              title="You are all caught up"
              description="Updates from university support teams will appear here automatically."
            />
          )}
        </section>
      )}

      {tab === 'profile' && (
        <section style={{ maxWidth: 640 }}>
          <div className="panel" style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <div className="avatar" style={{ width: 48, height: 48, fontSize: 18 }}>
                {(student?.name || 'S').slice(0, 1).toUpperCase()}
              </div>
              <div>
                <h2 style={{ fontSize: 20 }}>{student?.name}</h2>
                <span className="soft-chip">Active Student Account</span>
              </div>
            </div>

            <div className="detail-section" style={{ display: 'grid', gap: 12 }}>
              <div>
                <small className="muted">STUDENT ID</small>
                <div style={{ fontWeight: 600 }}>{student?.student_id}</div>
              </div>
              <div>
                <small className="muted">UNIVERSITY EMAIL</small>
                <div style={{ fontWeight: 600 }}>{student?.email}</div>
              </div>
              <div>
                <small className="muted">TOTAL SUPPORT REQUESTS</small>
                <div style={{ fontWeight: 600 }}>{requests.length}</div>
              </div>
            </div>

            <div className="notice">
              You can also share a request reference with our{' '}
              <Link to="/track" className="text-button">
                Public Case Tracking
              </Link>{' '}
              page alongside your Student ID and email.
            </div>
          </div>
        </section>
      )}
    </StudentLayout>
  );
}
