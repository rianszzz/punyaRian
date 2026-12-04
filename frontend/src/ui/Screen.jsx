import { useEffect } from 'react';
import { SimBadge } from './SimBadge';

/**
 * Screen header plus content.
 * `lead` replaces the visible title (the h1 stays for screen readers); `aside` sits right.
 */
export function Screen({ title, simulated, lead, aside, children }) {
  useEffect(() => {
    document.title = `${title} · BreathSafe`;
  }, [title]);

  return (
    <>
      <header className="screen-header">
        <h1 className={lead ? 'sr-only' : undefined}>{title}</h1>
        {lead}
        {aside}
        {simulated && <SimBadge />}
      </header>
      {children}
    </>
  );
}
