import type { ReactNode } from 'react';

// Geometry taken from draw_icon() in design/build.py, on a 20 px grid.
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const RadarIcon = () => (
  <Icon>
    <circle cx="10" cy="10" r="7.4" />
    <circle cx="10" cy="10" r="2.8" fill="currentColor" stroke="none" />
  </Icon>
);

export const HistoryIcon = () => (
  <Icon>
    <rect x="3.2" y="2.8" width="13.6" height="14.4" rx="4" />
    <path d="M6.5 7.8h7M6.5 11.8h4.6" />
  </Icon>
);

export const CommunityIcon = () => (
  <Icon>
    <circle cx="6.4" cy="6" r="2.6" />
    <circle cx="13.4" cy="6.8" r="2.2" />
    <path d="M2 16l2.8-4.8h4L11.6 16M11 11.6h4.2L17.4 16" />
  </Icon>
);

export const SettingsIcon = () => (
  <Icon>
    <circle cx="10" cy="10" r="4.4" />
    <path d="M10 1.8h0M10 18.2h0M1.8 10h0M18.2 10h0" strokeWidth="2.2" />
  </Icon>
);

export const MenuIcon = () => (
  <Icon>
    <path d="M2 4.2h16M2 10h16M2 15.8h16" strokeWidth="2.2" />
  </Icon>
);
