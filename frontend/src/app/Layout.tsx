import { useRef } from 'react';
import { Outlet } from 'react-router';
import { MenuIcon } from '../ui/icons';
import { Dock } from './Dock';
import { Drawer } from './Drawer';

export function Layout() {
  const drawer = useRef<HTMLDialogElement>(null);

  return (
    <div className="shell">
      {/* Lives here, not in each screen, so focus can return to it after navigating. */}
      <button
        type="button"
        className="menu-button"
        aria-label="Buka menu"
        aria-haspopup="dialog"
        onClick={() => drawer.current?.showModal()}
      >
        <span>
          <MenuIcon />
        </span>
      </button>
      <main>
        <Outlet />
      </main>
      <Dock />
      <Drawer ref={drawer} />
    </div>
  );
}
