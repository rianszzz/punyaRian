import { CommunityIcon, HistoryIcon, RadarIcon, SettingsIcon } from '../ui/icons';

export const NAV = [
  { to: '/', label: 'Pantau', Icon: RadarIcon },
  { to: '/riwayat', label: 'Riwayat', Icon: HistoryIcon },
  { to: '/komunitas', label: 'Komunitas', Icon: CommunityIcon },
  { to: '/pengaturan', label: 'Pengaturan', Icon: SettingsIcon },
];

/** Design.md: "Koordinator" is in the side menu only, not in the dock. */
export const menuItems = (coordinator) =>
  coordinator ? NAV.toSpliced(3, 0, { to: '/koordinator', label: 'Koordinator', Icon: CommunityIcon }) : NAV;
