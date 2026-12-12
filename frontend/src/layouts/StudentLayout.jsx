import { LayoutDashboard, PlusCircle, FolderKanban, Bell, User } from 'lucide-react';
import { PortalShell } from '../components/ui';

export default function StudentLayout({
  userName,
  userId,
  active,
  notificationCount = 0,
  title,
  onNavigate,
  onLogout,
  onRefresh,
  children,
}) {
  const navItems = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'new', label: 'Submit a Concern', icon: PlusCircle },
    { key: 'cases', label: 'My Cases', icon: FolderKanban },
    { key: 'notifications', label: 'Notifications', icon: Bell, badge: notificationCount },
    { key: 'profile', label: 'Profile', icon: User },
  ];

  const activeKey = active === 'detail' ? 'cases' : active;

  return (
    <PortalShell
      brandSubtitle="Student Portal"
      profileName={userName || 'Student'}
      profileSub={userId || 'University Student'}
      navItems={navItems}
      activeKey={activeKey}
      onNavigate={onNavigate}
      onLogout={onLogout}
      onRefresh={onRefresh}
      headerLabel="Student Support Portal"
      title={title}
    >
      {children}
    </PortalShell>
  );
}
