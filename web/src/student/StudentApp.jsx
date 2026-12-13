import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import RequestPass from './RequestPass';
import MyRequests from './MyRequests';
import PassScreen from './PassScreen';

export default function StudentApp() {
  const navigate = useNavigate();
  return (
    <>
      <nav className="tabs">
        <NavLink to="/student/request">Request</NavLink>
        <NavLink to="/student/requests">My requests</NavLink>
        <NavLink to="/student/pass">Pass</NavLink>
      </nav>
      <Routes>
        <Route index element={<Navigate to="requests" replace />} />
        <Route path="request" element={<RequestPass onDone={() => navigate('/student/requests')} />} />
        <Route path="requests" element={<MyRequests />} />
        <Route path="pass" element={<PassScreen />} />
      </Routes>
    </>
  );
}
