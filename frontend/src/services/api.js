import axios from 'axios';
export const SESSION_KEY = 'carepath_active_session';
export function setSession(token, role) {
  localStorage.removeItem('carepath_student_token'); localStorage.removeItem('carepath_staff_token'); localStorage.removeItem('carepath_admin_token');
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token, role, issuedAt: Date.now() }));
  window.dispatchEvent(new CustomEvent('carepath-session-change', { detail: { role } }));
}
export function clearSession() {
  localStorage.removeItem(SESSION_KEY); localStorage.removeItem('carepath_student_token'); localStorage.removeItem('carepath_staff_token'); localStorage.removeItem('carepath_admin_token');
  window.dispatchEvent(new CustomEvent('carepath-session-change', { detail: { role: null } }));
}
export function getSession() { try { const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); return s && s.token && s.role && ['student','staff','admin'].includes(s.role) ? s : null; } catch { return null; } }
export function hasRole(role) { return getSession()?.role === role; }
export const API_BASE_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api').trim().replace(/\/+$/, '');
export const api = axios.create({ baseURL: API_BASE_URL, timeout: 30000 });
api.interceptors.request.use(config => { const session = getSession(); if (session?.token) config.headers.Authorization = `Bearer ${session.token}`; return config; });
api.interceptors.response.use(r=>r,err=>{ if (err.response?.status === 401) clearSession(); return Promise.reject(err); });
export function apiErrorMessage(error, fallback = 'Request failed') {
  const detail = error?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(item => {
      if (typeof item?.msg === 'string') return item.msg;
      if (typeof item === 'string') return item;
      return 'Invalid request';
    }).join('; ');
  }
  if (detail && typeof detail === 'object') return detail.message || fallback;
  return fallback;
}
