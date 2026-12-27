import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import Layout from './components/Layout.jsx';
import Accelerator from './pages/Accelerator.jsx';
import Activity from './pages/Activity.jsx';
import { ForgotPassword, Login, ResetPassword, Signup, Welcome } from './pages/Auth.jsx';
import Feed from './pages/Feed.jsx';
import Gift from './pages/Gift.jsx';
import Dates from './pages/Dates.jsx';
import Legal from './pages/Legal.jsx';
import Person from './pages/Person.jsx';
import Program from './pages/Program.jsx';
import Profile from './pages/Profile.jsx';
import Search from './pages/Search.jsx';

function RequireAuth({ children }) {
  const { user } = useAuth();
  const loc = useLocation();
  // A gift link (/program?gift=CODE) opened while logged out: keep the code through sign-up
  const gift = new URLSearchParams(loc.search).get('gift');
  if (!user && gift) localStorage.setItem('rs-gift', gift);
  return user ? children : <Navigate to="/welcome" replace state={{ from: loc }} />;
}
function GuestOnly({ children }) {
  const { user } = useAuth();
  return user ? <Navigate to={localStorage.getItem('rs-gift') ? '/program' : '/'} replace /> : children;
}

export default function App() {
  const { ready } = useAuth();
  if (!ready) return <p className="empty" style={{ padding: 40 }}>Loading…</p>;
  return (
    <Routes>
      <Route path="/welcome" element={<GuestOnly><Welcome /></GuestOnly>} />
      <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
      <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      {/* Public for everyone, logged in or not (Google's app review checks these URLs) */}
      <Route path="/privacy" element={<Legal page="privacy" />} />
      <Route path="/terms" element={<Legal page="terms" />} />
      <Route path="/program-terms" element={<Legal page="program-terms" />} />
      <Route element={<RequireAuth><Layout /></RequireAuth>}>
        <Route index element={<Feed />} />
        <Route path="dates" element={<Dates />} />
        <Route path="search" element={<Search />} />
        <Route path="activity" element={<Activity />} />
        <Route path="profile" element={<Profile />} />
        <Route path="accelerator" element={<Accelerator />} />
        <Route path="program" element={<Program />} />
        <Route path="gift" element={<Gift />} />
        <Route path="u/:username" element={<Person />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
