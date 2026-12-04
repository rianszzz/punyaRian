import type { Ref } from 'react';
import { NavLink } from 'react-router';
import { Logo } from '../ui/Logo';
import { useTheme } from '../ui/theme';
import { useSession } from '../ui/useSession';
import { menuItems } from './nav';

const THEMES = [
  { value: 'light', label: 'Terang' },
  { value: 'dark', label: 'Gelap' },
] as const;

// A modal <dialog> gives Escape, focus containment and focus return for free.
export function Drawer({ ref }: { ref: Ref<HTMLDialogElement> }) {
  const [theme, setTheme] = useTheme();
  const account = useSession(false); // asked for when the menu opens, not by monitoring
  const coordinator = account.status === 'in' && account.me.coordinated.length > 0;

  return (
    <dialog
      ref={ref}
      className="drawer"
      aria-label="Menu"
      onClick={(event) => {
        // target is the dialog itself only for backdrop taps; the panel covers the rest.
        const target = event.target as Element;
        if (target === event.currentTarget || target.closest('a, .drawer-close')) event.currentTarget.close();
      }}
    >
      <div className="drawer-panel">
        <p className="drawer-brand">
          <Logo theme={theme} height={56} />
          BreathSafe
        </p>

        <nav aria-label="Menu samping">
          {menuItems(coordinator).map(({ to, label, Icon }) => (
            <NavLink key={to} to={to} end={to === '/'}>
              <Icon />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="drawer-footer">
          <p id="theme-label" className="theme-label">
            Tampilan
          </p>
          <div className="theme-switch" role="group" aria-labelledby="theme-label">
            {THEMES.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                className="nested"
                aria-pressed={theme === value}
                onClick={() => setTheme(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <p>Awalnya mengikuti pengaturan HP</p>
          <p>Login opsional • Bukan alat medis</p>
        </div>

        {/* Last in tab order, visible only when focused: for keyboard and screen reader users. */}
        <button type="button" className="drawer-close">
          Tutup menu
        </button>
      </div>
    </dialog>
  );
}
