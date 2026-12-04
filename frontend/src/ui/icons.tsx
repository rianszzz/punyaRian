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

export const ArrowIcon = () => (
  <Icon>
    <path d="M3 10h13.5M11 4.8l6 5.2-6 5.2" />
  </Icon>
);

export const PlayIcon = () => (
  <Icon>
    <path d="M5.4 2.6L17 10 5.4 17.4z" fill="currentColor" stroke="none" />
  </Icon>
);

export const StopIcon = () => (
  <Icon>
    <rect x="4.6" y="4.6" width="10.8" height="10.8" rx="3" fill="currentColor" stroke="none" />
  </Icon>
);

export const PinIcon = () => (
  <Icon>
    <circle cx="10" cy="7.6" r="6" />
    <circle cx="10" cy="7.6" r="2" fill="currentColor" stroke="none" />
    <path d="M4.8 11.6L10 18.4l5.2-6.8" />
  </Icon>
);

export const ShieldIcon = () => (
  <Icon>
    <path d="M10 1.4l8 2.8v6.8l-8 7.6-8-7.6V4.2z" />
    <path d="M6 9.6l2.8 2.8 5.2-5.6" />
  </Icon>
);

export const ClockIcon = () => (
  <Icon>
    <circle cx="10" cy="10" r="8" />
    <path d="M10 5.6v4.8l3.6 1.6" />
  </Icon>
);

export const DropletIcon = () => (
  <Icon>
    <path d="M10 1.8l6.8 9.6L14 18.2H6l-2.8-6.8z" />
  </Icon>
);

export const WaveIcon = () => (
  <Icon>
    <path d="M1.6 10.6h3.6l2.8-7 3.6 12.8 3.2-8.8 3.6 3h0" />
  </Icon>
);

export const CheckIcon = () => (
  <Icon>
    <path d="M2.4 10.4L8 16 17.6 3.6" />
  </Icon>
);

export const MaskIcon = () => (
  <Icon>
    <path d="M2 5.2L10 2.8l8 2.4-1.2 8.8L10 17.2 3.2 14z" />
    <path d="M5.2 10h9.6M6 13.2h8" />
  </Icon>
);
