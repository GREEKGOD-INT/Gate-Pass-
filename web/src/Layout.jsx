import { useAuth } from './AuthContext';

export default function Layout({ children }) {
  const { session, signOut } = useAuth();
  return (
    <div className="shell">
      <header className="topbar">
        <strong>Gate Pass</strong>
        <span className="who">{session.username} · {session.role}</span>
        <button className="btn small" onClick={signOut}>Log out</button>
      </header>
      <main className="content">{children}</main>
    </div>
  );
}
