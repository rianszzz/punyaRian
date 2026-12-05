import { useEffect } from 'react';
import { SimBadge } from './SimBadge';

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
