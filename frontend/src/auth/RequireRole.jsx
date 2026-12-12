import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth, ROLE_META } from './AuthContext';
import { BrandWordmark } from '../components/BrandLogo';

export default function RequireRole({ role, children }) {
  const auth = useAuth();
  const location = useLocation();
  const nav = useNavigate();
  const meta = ROLE_META[role];

  if (auth.status === 'loading' && auth.role === role) {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div style={{ marginBottom: 14 }}><BrandWordmark subtitle="Secure Session" size={28} /></div>
          <h1>Checking your session...</h1>
          <p className="intro">Please wait while CAREPATH confirms your {meta?.label || role} access.</p>
        </div>
      </main>
    );
  }
  if (auth.status === 'loading') {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div style={{ marginBottom: 14 }}><BrandWordmark subtitle="Secure Session" size={28} /></div>
          <h1>Checking your session...</h1>
          <p className="intro">Please wait while CAREPATH confirms your access.</p>
        </div>
      </main>
    );
  }
  if (auth.status === 'error' && auth.role === role) {
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div style={{ marginBottom: 14 }}><BrandWordmark subtitle="Session Check" size={28} /></div>
          <h1>Could not verify your session.</h1>
          <p className="intro">{auth.error}</p>
          <div className="hero-actions">
            <button type="button" className="btn primary" onClick={() => auth.restore()}>Try again</button>
            <button type="button" className="btn secondary" onClick={() => { auth.logout(); nav('/'); }}>Go to home</button>
          </div>
        </div>
      </main>
    );
  }
  if (auth.status === 'authenticated' && auth.role === role) return children;

  if (auth.status === 'authenticated' && auth.role !== role) {
    const active = ROLE_META[auth.role];
    return (
      <main className="portal-shell">
        <div className="portal-auth panel">
          <div style={{ marginBottom: 14 }}><BrandWordmark subtitle="Role Access" size={28} /></div>
          <h1>{active?.label || 'Another role'} session is active.</h1>
          <p className="intro">
            You are currently signed in as {active?.label || auth.role}. To use the {meta?.label || role} portal, log out first. Switching roles will not delete any account or data.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn primary" onClick={() => nav(active?.homePath || '/')}>
              Go to {active?.label || 'active'} portal
            </button>
            <button type="button" className="btn secondary" onClick={() => { auth.logout(); nav(meta?.loginPath || '/', { replace: true }); }}>
              Log out and continue
            </button>
          </div>
        </div>
      </main>
    );
  }

  return <Navigate to={meta?.loginPath || '/'} replace state={{ from: location }} />;
}
