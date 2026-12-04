import { useEffect, type ReactNode } from 'react';

/** Screen header plus content. Without children it renders the "not built yet" placeholder. */
export function Screen({ title, simulated, children }: { title: string; simulated?: boolean; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · BreathSafe`;
  }, [title]);

  return (
    <>
      <header className="screen-header">
        <h1>{title}</h1>
        {simulated && <p className="sim-badge">DATA SIMULASI</p>}
      </header>
      {children ?? <p className="card">Layar ini belum dibuat.</p>}
    </>
  );
}
