import { useEffect, type ReactNode } from 'react';

/**
 * Screen header plus content. Without children it renders the "not built yet" placeholder.
 * `lead` replaces the visible title (the h1 stays for screen readers); `aside` sits right.
 */
export function Screen({
  title,
  simulated,
  lead,
  aside,
  children,
}: {
  title: string;
  simulated?: boolean;
  lead?: ReactNode;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · BreathSafe`;
  }, [title]);

  return (
    <>
      <header className="screen-header">
        <h1 className={lead ? 'sr-only' : undefined}>{title}</h1>
        {lead}
        {aside}
        {simulated && <p className="sim-badge">DATA SIMULASI</p>}
      </header>
      {children ?? <p className="card">Layar ini belum dibuat.</p>}
    </>
  );
}
