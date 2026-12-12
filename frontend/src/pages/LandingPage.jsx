import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowDown,
  GraduationCap,
  Briefcase,
  Shield,
  Search,
  Clock,
  GitFork,
  EyeOff,
} from 'lucide-react';
import { PublicHeader, PublicFooter } from '../components/ui';
import { BRAND_TAGLINE } from '../components/BrandLogo';
import { useAuth, ROLE_META } from '../auth/AuthContext';

export default function LandingPage() {
  const auth = useAuth();
  const activeMeta = auth.status === 'authenticated' ? ROLE_META[auth.role] : null;

  return (
    <div className="landing-page">
      <PublicHeader />

      {/* 1. Hero and Primary Actions */}
      <section className="landing-hero">
        <div className="landing-hero-inner">
          <div>
            <span className="hero-pill">
              <span className="pulse-dot" />
              {BRAND_TAGLINE}
            </span>
            <h1>Student support, without the runaround.</h1>
            <p className="hero-desc">
              CAREPATH helps students reach the right university support teams, prioritise their concerns and follow
              their requests from submission to resolution.
            </p>
            <div className="hero-actions">
              <Link className="btn primary lg" to={activeMeta ? activeMeta.homePath : '/student/login'}>
                {activeMeta ? `Open ${activeMeta.label} Portal` : 'Get support'} <ArrowRight size={16} />
              </Link>
              <Link className="btn secondary lg" to="/track">
                <Search size={15} /> Track a request
              </Link>
            </div>
            <div className="hero-subnote">
              <span>Built for Students, Department Staff, and University Administrators · Human oversight on every case.</span>
            </div>
          </div>

          {/* Illustrative Workflow Preview (clearly separated from live application data) */}
          <aside className="flow-preview" aria-label="Illustrative CAREPATH triage workflow preview">
            <div className="flow-preview-head">
              <span>Illustrative Case Pathway</span>
              <small>Sample workflow</small>
            </div>

            <div className="flow-node">
              <div className="flow-node-title">
                <span>1. Student Concern Intake</span>
                <span className="soft-chip">Plain language</span>
              </div>
              <p>
                &ldquo;Tuition fee pressure is making me miss classes and fall behind before next week&apos;s
                exams.&rdquo;
              </p>
            </div>

            <div className="flow-connector" aria-hidden="true">
              <ArrowDown size={15} />
            </div>

            <div className="flow-node">
              <div className="flow-node-title">
                <span>2. Triage &amp; Urgency Classification</span>
                <span className="cp-badge badge-priority">Priority</span>
              </div>
              <p>
                Structured urgency answers + explainable analysis classify priority without downgrading safety flags.
              </p>
            </div>

            <div className="flow-connector" aria-hidden="true">
              <ArrowDown size={15} />
            </div>

            <div className="flow-route-row">
              <div className="flow-dept-chip">
                <b>Financial Support</b>
                <small>Tuition &amp; fee relief</small>
              </div>
              <div className="flow-dept-chip">
                <b>Academic Support</b>
                <small>Exam &amp; study plan</small>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* 2. The Student-Support Problem */}
      <section className="landing-band subtle">
        <div className="landing-container">
          <div className="section-head">
            <span className="eyebrow">The Problem</span>
            <h2>Why university support breaks down when students need it most</h2>
            <p>
              In the hackathon problem scenario, students face up to a three-week wait for a first appointment while
              trying to navigate disconnected campus offices on their own.
            </p>
          </div>

          <div className="problem-grid">
            <article className="problem-card">
              <Clock size={18} color="var(--accent-ink)" />
              <h3>Three-week intake bottlenecks</h3>
              <p>
                Urgent or high-impact concerns sit in general queues alongside routine enquiries instead of being
                triaged and surfaced promptly to the right team.
              </p>
            </article>
            <article className="problem-card">
              <GitFork size={18} color="var(--accent-ink)" />
              <h3>Bounced across departments</h3>
              <p>
                Real student issues rarely fit a single office. Without multi-concern routing, students repeat their
                story across financial, academic, and wellbeing teams.
              </p>
            </article>
            <article className="problem-card">
              <EyeOff size={18} color="var(--accent-ink)" />
              <h3>Zero visibility after submission</h3>
              <p>
                Students are left wondering whether anyone received their message, why it went to a specific office, or
                when a staff member will follow up.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 3. How CAREPATH Works: Three Clear Stages */}
      <section className="landing-band">
        <div className="landing-container">
          <div className="section-head">
            <span className="eyebrow">How CAREPATH Works</span>
            <h2>Three clear stages from concern to coordinated action</h2>
            <p>
              Every request moves through one connected case record with explainable routing, deterministic priority, and
              human oversight.
            </p>
          </div>

          <div className="stages-grid">
            <article className="stage-card">
              <span className="stage-num">01 · Submit</span>
              <h3>Describe once in plain language</h3>
              <p>
                Students describe what is happening, answer three quick urgency questions, and choose either recommended
                departments or their own preferred teams.
              </p>
            </article>
            <article className="stage-card">
              <span className="stage-num">02 · Route &amp; Prioritise</span>
              <h3>Transparent triage with human safeguards</h3>
              <p>
                CAREPATH identifies overlapping concerns, classifies requests as Urgent, Priority, or Routine, and flags
                unclear, contradictory, or safety-related cases for human review.
              </p>
            </article>
            <article className="stage-card">
              <span className="stage-num">03 · Track &amp; Act</span>
              <h3>Coordinated handling &amp; live updates</h3>
              <p>
                Department staff work prioritised queues, schedule appointments, and post student-visible updates while
                keeping internal notes private.
              </p>
            </article>
          </div>
        </div>
      </section>

      {/* 4. The Three Portal Roles */}
      <section className="landing-band subtle">
        <div className="landing-container">
          <div className="section-head">
            <span className="eyebrow">Role-Separated Workspaces</span>
            <h2>Purpose-built portals for every university role</h2>
            <p>
              Each role signs in to its own dedicated workspace with scoped data visibility and clear separation between
              student updates and internal staff notes.
            </p>
          </div>

          <div className="portal-cards-grid">
            <article className="portal-card">
              <div className="portal-card-top">
                <div className="portal-card-icon">
                  <GraduationCap size={20} />
                </div>
                <span className="soft-chip">Students</span>
              </div>
              <h3>Student Portal</h3>
              <p>
                Submit concerns, select departments or request recommendations, answer urgency questions, and follow
                updates and appointments.
              </p>
              <Link className="btn primary full" to={auth.role === 'student' ? '/student' : '/student/login'}>
                {auth.role === 'student' ? 'Open Student Portal' : 'Student Login / Register'} <ArrowRight size={15} />
              </Link>
            </article>

            <article className="portal-card">
              <div className="portal-card-top">
                <div className="portal-card-icon">
                  <Briefcase size={20} />
                </div>
                <span className="soft-chip">Departments</span>
              </div>
              <h3>Department Staff Portal</h3>
              <p>
                Work a prioritised, department-scoped queue (Urgent → Priority → Routine), update status, record internal
                notes, and schedule appointments.
              </p>
              <Link className="btn secondary full" to={auth.role === 'staff' ? '/staff' : '/staff/login'}>
                {auth.role === 'staff' ? 'Open Department Portal' : 'Staff Login'} <ArrowRight size={15} />
              </Link>
            </article>

            <article className="portal-card">
              <div className="portal-card-top">
                <div className="portal-card-icon">
                  <Shield size={20} />
                </div>
                <span className="soft-chip">Operations</span>
              </div>
              <h3>Administrator Portal</h3>
              <p>
                Monitor Urgent, Priority, Routine, and Human-Review counts across campus, inspect flagged cases,
                reassign departments, and view analytics.
              </p>
              <Link className="btn secondary full" to={auth.role === 'admin' ? '/admin' : '/admin/login'}>
                {auth.role === 'admin' ? 'Open Admin Portal' : 'Admin Login'} <ArrowRight size={15} />
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* 5. Closing Call to Action */}
      <section className="closing-cta">
        <div className="closing-cta-box">
          <div>
            <h2>Ready to connect students with the right support?</h2>
            <p>
              CAREPATH does not replace university support staff. It ensures that concerns reach the right people,
              receive appropriate attention, and remain visible until resolved.
            </p>
          </div>
          <div className="hero-actions">
            <Link className="btn primary lg" to={activeMeta ? activeMeta.homePath : '/student/login'}>
              Get support <ArrowRight size={16} />
            </Link>
            <Link className="btn secondary lg" to="/track">
              Track a request
            </Link>
          </div>
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}
