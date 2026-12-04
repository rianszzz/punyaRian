import { NavLink, useMatch } from 'react-router';
import { NAV } from './nav';

export function Dock() {
  // The coordinator screen belongs to Komunitas (design 10).
  const coordinator = useMatch('/koordinator') !== null;

  return (
    <nav className="dock" aria-label="Navigasi utama">
      {NAV.map(({ to, label, Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          className={({ isActive }) => (isActive || (coordinator && to === '/komunitas') ? 'nested active' : 'nested')}
        >
          <Icon />
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
