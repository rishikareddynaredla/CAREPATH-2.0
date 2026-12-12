import { LayoutDashboard, FolderKanban, AlertCircle, Building2, BarChart3 } from 'lucide-react';
import { PortalShell } from '../components/ui';

export default function AdminLayout({
  userName,
  active,
  reviewCount = 0,
  title,
  onNavigate,
  onLogout,
  onRefresh,
  children,
}) {
  const navItems = [
    { key: 'overview', label: 'Overview', icon: LayoutDashboard },
    { key: 'requests', label: 'All Cases', icon: FolderKanban },
    { key: 'review', label: 'Review Queue', icon: AlertCircle, badge: reviewCount },
    { key: 'staff', label: 'Departments & Staff', icon: Building2 },
    { key: 'analytics', label: 'Analytics', icon: BarChart3 },
  ];

  return (
    <PortalShell
      brandSubtitle="Administration"
      profileName={userName || 'Administrator'}
      profileSub="University Operations"
      profileInitial="A"
      navItems={navItems}
      activeKey={active}
      onNavigate={onNavigate}
      onLogout={onLogout}
      onRefresh={onRefresh}
      headerLabel="University Support Administration"
      title={title}
    >
      {children}
    </PortalShell>
  );
}
