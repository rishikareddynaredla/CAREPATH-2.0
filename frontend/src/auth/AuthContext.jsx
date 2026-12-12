import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, clearSession, getSession, setSession } from '../services/api';

const AuthContext = createContext(null);

const ME_ENDPOINT = {
  student: '/auth/student/me',
  staff: '/auth/me',
  admin: '/auth/admin/me',
};

function normalizeUser(role, data) {
  if (!data || typeof data !== 'object') return null;
  if (role === 'student') {
    return { id: data.id, name: data.name, student_id: data.student_id, email: data.email, role };
  }
  if (role === 'staff') {
    return { id: data.id, name: data.name, department_id: data.department_id, department_name: data.department_name, role };
  }
  if (role === 'admin') {
    return { id: data.id, name: data.name, username: data.username, role };
  }
  return null;
}

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', role: null, user: null, error: '' });
  const activeRef = useRef(0);

  async function restore() {
    const run = ++activeRef.current;
    const session = getSession();
    if (!session?.token || !ME_ENDPOINT[session.role]) {
      if (run !== activeRef.current) return;
      setState({ status: 'anonymous', role: null, user: null, error: '' });
      return;
    }
    setState(s => (s.status === 'authenticated' && s.role === session.role ? s : { status: 'loading', role: session.role, user: null, error: '' }));
    try {
      const { data } = await api.get(ME_ENDPOINT[session.role]);
      if (run !== activeRef.current) return;
      // Re-check session after await to avoid stale restore overwriting a newer state.
      const current = getSession();
      if (!current?.token || current.role !== session.role) {
        setState({ status: 'anonymous', role: null, user: null, error: '' });
        return;
      }
      const user = normalizeUser(session.role, data);
      if (!user) throw new Error('Invalid session profile');
      setState({ status: 'authenticated', role: session.role, user, error: '' });
    } catch (err) {
      if (run !== activeRef.current) return;
      const current = getSession();
      // 401 interceptor already clears session; for other failures keep local session only if it still matches.
      if (!current?.token || current.role !== session.role) {
        setState({ status: 'anonymous', role: null, user: null, error: '' });
      } else if (err?.response?.status === 401 || err?.response?.status === 403) {
        clearSession();
        setState({ status: 'anonymous', role: null, user: null, error: '' });
      } else {
        setState({ status: 'error', role: session.role, user: null, error: 'Could not verify your session. Please try again.' });
      }
    }
  }

  useEffect(() => {
    restore();
    const sync = () => restore();
    window.addEventListener('storage', sync);
    window.addEventListener('carepath-session-change', sync);
    return () => {
      activeRef.current += 1;
      window.removeEventListener('storage', sync);
      window.removeEventListener('carepath-session-change', sync);
    };
  }, []);

  async function login(role, token) {
    if (!ME_ENDPOINT[role]) throw new Error('Unknown role');
    const existing = getSession();
    if (existing?.token && existing.role && existing.role !== role) {
      const err = new Error('A different role session is active');
      err.code = 'ROLE_CONFLICT';
      err.activeRole = existing.role;
      throw err;
    }
    setSession(token, role);
    await restore();
  }

  function logout() {
    activeRef.current += 1;
    clearSession();
    setState({ status: 'anonymous', role: null, user: null, error: '' });
  }

  const value = useMemo(() => ({ ...state, restore, login, logout, hasRole: (role) => state.status === 'authenticated' && state.role === role }), [state]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

export const ROLE_META = {
  student: { label: 'Student', loginPath: '/student/login', homePath: '/student' },
  staff: { label: 'Department Staff', loginPath: '/staff/login', homePath: '/staff' },
  admin: { label: 'Administrator', loginPath: '/admin/login', homePath: '/admin' },
};
