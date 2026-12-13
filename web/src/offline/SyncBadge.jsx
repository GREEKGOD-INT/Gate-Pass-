import { useSyncStatus } from './index';

export default function SyncBadge() {
  const { online, pending } = useSyncStatus();
  return (
    <span className={`sync ${online ? 'on' : 'off'}`}>
      {online ? 'Online' : 'Offline'}{pending > 0 && `, ${pending} waiting`}
    </span>
  );
}
