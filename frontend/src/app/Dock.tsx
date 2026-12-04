import { NavLink } from 'react-router';
import { NAV } from './nav';

export function Dock() {
  return (
    <nav className="dock" aria-label="Navigasi utama">
      {NAV.map(({ to, label, Icon }) => (
        <NavLink key={to} to={to} end={to === '/'} className="nested">
          <Icon />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
