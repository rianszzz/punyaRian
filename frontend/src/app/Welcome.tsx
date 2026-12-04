import { useEffect } from 'react';
import { Logo } from '../ui/Logo';
import { useTheme } from '../ui/theme';

const DURATION_MS = 2400;

/** Splash: left-to-right wipe (app.css), continues by itself, tap to skip. */
export function Welcome({ onDone }: { onDone: () => void }) {
  const [theme] = useTheme();

  useEffect(() => {
    const timer = setTimeout(onDone, DURATION_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <button type="button" className="welcome" onClick={onDone}>
      <span className="welcome-mark">
        <Logo theme={theme} height={220} />
        <span className="welcome-name">BreathSafe</span>
        <span className="welcome-tagline">Pantau PM2.5 selama shift</span>
      </span>
      <span className="sr-only">Lewati</span>
    </button>
  );
}
