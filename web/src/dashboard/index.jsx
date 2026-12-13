import { useAuth } from '../AuthContext';
import { getSession } from '../auth';
import Dashboard from './Dashboard';

export default function DashboardRoute() {
  const { session } = useAuth();
  // The web app maps faculty to "guard"; the backend still checks the real Cognito group
  const groups = session?.role === 'guard' ? ['faculty'] : [session?.role];
  return <Dashboard eventId="demo-event" groups={groups} getToken={async () => (await getSession())?.token} />;
}
