import { CommunityIcon, HistoryIcon, RadarIcon, SettingsIcon } from '../ui/icons';

// Shared by the dock and the side menu.
export const NAV = [
  { to: '/', label: 'Pantau', Icon: RadarIcon },
  { to: '/riwayat', label: 'Riwayat', Icon: HistoryIcon },
  { to: '/komunitas', label: 'Komunitas', Icon: CommunityIcon },
  { to: '/pengaturan', label: 'Pengaturan', Icon: SettingsIcon },
];

/** The side menu, which for a coordinator also has "Koordinator" (Design.md). */
export const menuItems = (coordinator: boolean) =>
  coordinator ? NAV.toSpliced(3, 0, { to: '/koordinator', label: 'Koordinator', Icon: CommunityIcon }) : NAV;
