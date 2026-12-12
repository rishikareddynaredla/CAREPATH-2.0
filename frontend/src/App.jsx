import { Navigate, Route, Routes } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import TrackRequestPage from './pages/TrackRequestPage';
import StudentPortal from './StudentPortal';
import StaffPortal from './StaffPortal';
import AdminPortal from './AdminPortal';
import RequireRole from './auth/RequireRole';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/track" element={<TrackRequestPage />} />
      <Route path="/submit" element={<Navigate to="/student" replace />} />
      <Route path="/student/login" element={<StudentPortal loginOnly />} />
      <Route
        path="/student"
        element={
          <RequireRole role="student">
            <StudentPortal />
          </RequireRole>
        }
      />
      <Route path="/staff/login" element={<StaffPortal loginOnly />} />
      <Route
        path="/staff"
        element={
          <RequireRole role="staff">
            <StaffPortal />
          </RequireRole>
        }
      />
      <Route path="/admin/login" element={<AdminPortal loginOnly />} />
      <Route
        path="/admin"
        element={
          <RequireRole role="admin">
            <AdminPortal />
          </RequireRole>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
