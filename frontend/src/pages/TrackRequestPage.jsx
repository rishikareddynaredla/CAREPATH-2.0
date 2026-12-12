import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, CalendarDays, ArrowLeft, Copy, Check, Sparkles, Building2, Bell } from 'lucide-react';
import { api, apiErrorMessage } from '../services/api';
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
} from '../components/ui';

export default function TrackRequestPage() {
  const [form, setForm] = useState({ reference: '', student_id: '', email: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function copyReference(ref) {
    try {
      await navigator.clipboard.writeText(ref);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Select the reference text and copy it manually.');
    }
  }

  async function search(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setData(null);
    try {
      const res = await api.get(`/requests/track/${encodeURIComponent(form.reference.trim())}`, {
        params: { student_id: form.student_id.trim(), email: form.email.trim() },
      });
      setData(res.data);
    } catch (err) {
      setError(apiErrorMessage(err, 'Unable to retrieve this request. Verify the reference, student ID, and email.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <PublicHeader />
      <main className="page-wrap" style={{ flex: 1, width: '100%' }}>
        <div style={{ marginBottom: 14 }}>
          <Link to="/" className="text-button">
            <ArrowLeft size={14} /> Back to CAREPATH
          </Link>
        </div>

        <div className="page-wrap-head">
          <span className="eyebrow">Public Case Tracking</span>
          <h1>Track a support request</h1>
          <p>Enter your case reference, student ID, and registered university email to view current progress.</p>
        </div>

        <form className="panel form" onSubmit={search}>
          <label>
            Request reference
            <input
              required
              value={form.reference}
              onChange={(e) => setForm({ ...form, reference: e.target.value })}
              placeholder="CARE-YYYYMMDD-XXXXXX"
            />
          </label>
          <div className="form-grid">
            <label>
              Student ID
              <input
                required
                value={form.student_id}
                onChange={(e) => setForm({ ...form, student_id: e.target.value })}
                placeholder="Your student ID"
              />
            </label>
            <label>
              Registered university email
              <input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="you@university.edu"
              />
            </label>
          </div>
          <ErrorAlert message={error} onDismiss={() => setError('')} />
          <button className="btn primary full" disabled={busy}>
            <Search size={15} /> {busy ? 'Looking up request...' : 'Find My Request'}
          </button>
        </form>

        {data && (
          <section className="panel" style={{ marginTop: 22, display: 'grid', gap: 18 }}>
            <div className="section-row" style={{ marginBottom: 0 }}>
              <div>
                <small className="muted">REQUEST REFERENCE</small>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 2, flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: 20 }}>{data.reference}</h2>
                  <button type="button" className="copy-btn" onClick={() => copyReference(data.reference)}>
                    {copied ? <Check size={13} /> : <Copy size={13} />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <StatusBadge status={data.overall_status} />
            </div>

            <div className="chip-row">
              <PriorityBadge priority={data.priority || data.analysis?.priority} />
              <SourceBadge source={data.analysis_source} />
              {data.human_review_required && <HumanReviewBadge />}
              <span className="soft-chip">Submitted {new Date(data.created_at).toLocaleDateString()}</span>
            </div>

            <div className="user-concern-box">
              <div className="user-concern-box-label">Submitted Student Concern</div>
              <p className="description-text">{data.description}</p>
            </div>

            <UrgencyAnswersBlock answers={data.urgency_answers} />

            {(data.case_summary || data.analysis?.case_summary) && (
              <div className="ai-card">
                <div className="ai-card-head">
                  <span className="ai-card-label">
                    <Sparkles size={13} /> CAREPATH Triage Summary
                  </span>
                  <SourceBadge source={data.analysis_source} />
                </div>
                <p>{data.case_summary || data.analysis?.case_summary}</p>
                {(data.priority_reason || data.analysis?.priority_reason) && (
                  <p className="hint">
                    <b>Priority reasoning:</b> {data.priority_reason || data.analysis?.priority_reason}
                  </p>
                )}
                {(data.human_review_reason || data.analysis?.human_review_reason) && (
                  <p className="hint">
                    <b>Human review status:</b> {data.human_review_reason || data.analysis?.human_review_reason}
                  </p>
                )}
              </div>
            )}

            <div className="detail-section">
              <h3>
                <Building2 size={15} /> Department Assignments
              </h3>
              {data.assignments?.length ? (
                <div style={{ display: 'grid', gap: 12 }}>
                  {data.assignments.map((a, i) => (
                    <article key={i} className="panel" style={{ padding: 16 }}>
                      <div className="section-row" style={{ marginBottom: 6 }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14 }}>{a.department_name}</strong>
                            <SelectionSourceBadge source={a.selection_source} />
                          </div>
                          <div className="hint" style={{ marginTop: 4 }}>
                            {String(a.category || '').replaceAll('_', ' ')} — {a.reason}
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
                            <b>Appointment: {new Date(ap.scheduled_at).toLocaleString()}</b>
                            <small>
                              Location: {ap.location}
                              {ap.message ? ` — ${ap.message}` : ''}
                            </small>
                          </div>
                        </div>
                      ))}
                    </article>
                  ))}
                </div>
              ) : (
                <p className="notice warn">
                  No department assignment has been finalized yet. Your request is queued for human review.
                </p>
              )}
            </div>

            {data.updates?.length > 0 && (
              <div className="detail-section">
                <h3>Updates from Support Staff</h3>
                <div style={{ display: 'grid', gap: 8 }}>
                  {data.updates.map((u, i) => (
                    <div className="note-entry student" key={i}>
                      <div className="note-entry-head">
                        <b>Staff Update</b>
                        <span className="muted">{new Date(u.created_at).toLocaleString()}</span>
                      </div>
                      <div>{u.message}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.notifications?.length > 0 && (
              <div className="detail-section">
                <h3>
                  <Bell size={15} /> Case Notifications
                </h3>
                <div className="timeline-list">
                  {data.notifications.map((n, i) => (
                    <div className="timeline-entry" key={i}>
                      <b>{n.message}</b>
                      <small>{new Date(n.created_at).toLocaleString()}</small>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
