import { LayoutDashboard, ClipboardList, AlertTriangle, CalendarDays } from 'lucide-react';
import { PortalShell } from '../components/ui';

export default function StaffLayout({
  userName,
  departmentName,
  active,
  urgentCount = 0,
  title,
  onNavigate,
  onLogout,
  onRefresh,
  children,
}) {
  const navItems = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'cases', label: 'Assigned Cases', icon: ClipboardList },
    { key: 'priority', label: 'Priority Queue', icon: AlertTriangle, badge: urgentCount },
    { key: 'appointments', label: 'Appointments', icon: CalendarDays },
  ];

  return (
    <PortalShell
      brandSubtitle="Department Staff"
      profileName={userName || 'Department Staff'}
      profileSub={departmentName || 'Department Workspace'}
      navItems={navItems}
      activeKey={active}
      onNavigate={onNavigate}
      onLogout={onLogout}
      onRefresh={onRefresh}
      headerLabel={departmentName || 'Department Support Workspace'}
      title={title}
    >
      {children}
    </PortalShell>
  );
}
