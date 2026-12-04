import { Link } from 'react-router';
import { Screen } from '../../ui/Screen';

// Outside the dock layout, so it carries its own way back.
export function OnboardingScreen() {
  return (
    <main className="standalone">
      <Screen title="Selamat datang">
        <p className="card">Layar ini belum dibuat.</p>
        <Link className="button-primary" to="/">
          Ke Pantau
        </Link>
      </Screen>
    </main>
  );
}
