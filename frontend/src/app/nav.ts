import { CommunityIcon, HistoryIcon, RadarIcon, SettingsIcon } from '../ui/icons';

// Shared by the dock and the side menu. "Koordinator" is for coordinators only (Design.md),
// so it joins the menu once there is a session to tell who is one.
export const NAV = [
  { to: '/', label: 'Pantau', Icon: RadarIcon },
  { to: '/riwayat', label: 'Riwayat', Icon: HistoryIcon },
  { to: '/komunitas', label: 'Komunitas', Icon: CommunityIcon },
  { to: '/pengaturan', label: 'Pengaturan', Icon: SettingsIcon },
];
