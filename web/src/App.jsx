import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './AuthContext';
import Login from './Login';
import Layout from './Layout';

// Each role's screens load only when needed (faster on weak connections).
const StudentApp = lazy(() => import('./student/StudentApp'));
const WardenApp = lazy(() => import('./warden/WardenApp'));
const ScannerPage = lazy(() => import('./scanner/ScannerPage'));

// Person D owns web/src/dashboard/. If dashboard/index.jsx exists it is used; otherwise a placeholder shows.
const dashboardModules = import.meta.glob('./dashboard/index.jsx');
const dashboardLoader = Object.values(dashboardModules)[0];
const Dashboard = lazy(
  dashboardLoader ? dashboardLoader : () => Promise.resolve({ default: () => <p className="note">Dashboard coming soon (Person D).</p> }),
);

export const HOME = { student: '/student', warden: '/warden', guard: '/scanner' };

function Guard({ roles, children }) {
  const { session, loading } = useAuth();
  if (loading) return <p className="note">Loading…</p>;
  if (!session) return <Navigate to="/login" replace />;
  if (!roles.includes(session.role)) return <Navigate to={HOME[session.role] || '/login'} replace />;
  return <Layout>{children}</Layout>;
}

export default function App() {
  const { session, loading } = useAuth();
  return (
    <Suspense fallback={<p className="note">Loading…</p>}>
      <Routes>
        <Route path="/login" element={session ? <Navigate to={HOME[session.role] || '/'} replace /> : <Login />} />
        <Route path="/student/*" element={<Guard roles={['student']}><StudentApp /></Guard>} />
        <Route path="/warden/*" element={<Guard roles={['warden']}><WardenApp /></Guard>} />
        <Route path="/scanner" element={<Guard roles={['guard']}><ScannerPage /></Guard>} />
        <Route path="/dashboard" element={<Guard roles={['guard']}><Dashboard /></Guard>} />
        <Route
          path="*"
          element={loading ? null : <Navigate to={session ? HOME[session.role] || '/login' : '/login'} replace />}
        />
      </Routes>
    </Suspense>
  );
}
