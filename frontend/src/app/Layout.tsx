import { useRef } from 'react';
import { Outlet, useMatch } from 'react-router';
import { session } from '../data/session';
import { useWakeLock } from '../features/live/useWakeLock';
import { MaskPrompt } from '../features/mask-check/MaskPrompt';
import { MenuIcon } from '../ui/icons';
import { useRecorder } from '../ui/useRecorder';
import { Dock } from './Dock';
import { Drawer } from './Drawer';

// A shift keeps running on every screen, so these live here. A component of its own:
// the snapshot changes every second and the screens need not re-render with it.
function ShiftGuards() {
  const { snapshot } = useRecorder();
  useWakeLock(snapshot.status === 'running');
  return <MaskPrompt />;
}

export function Layout() {
  const drawer = useRef<HTMLDialogElement>(null);
  // Summary and share put a back button in this spot, as designed; the dock still navigates.
  const summary = useMatch('/riwayat/:shiftId');
  const share = useMatch('/komunitas/bagikan');
  const hasBackButton = summary !== null || share !== null;

  return (
    <div className="shell">
      {/* Lives here, not in each screen, so focus can return to it after navigating. */}
      {!hasBackButton && (
        <button
          type="button"
          className="menu-button"
          aria-label="Buka menu"
          aria-haspopup="dialog"
          onClick={() => {
            drawer.current?.showModal();
            void session.refresh(); // for the coordinator entry
          }}
        >
          <span>
            <MenuIcon />
          </span>
        </button>
      )}
      <main>
        <Outlet />
      </main>
      <Dock />
      <Drawer ref={drawer} />
      <ShiftGuards />
    </div>
  );
}
