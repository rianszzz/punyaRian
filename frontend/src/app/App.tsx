import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router';
import { forgetGoogleTrip, returningFromGoogle } from '../data/api';
import { CommunityScreen } from '../features/community/CommunityScreen';
import { CoordinatorScreen } from '../features/community/CoordinatorScreen';
import { ShareScreen } from '../features/community/ShareScreen';
import { LiveScreen } from '../features/live/LiveScreen';
import { readOnboarded, saveOnboarded } from '../features/settings/onboarded';
import { OnboardingScreen } from '../features/settings/OnboardingScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { HistoryScreen } from '../features/shift/HistoryScreen';
import { SummaryScreen } from '../features/shift/SummaryScreen';
import { Layout } from './Layout';
import { Welcome } from './Welcome';

export function App() {
  // Coming back from Google is not opening the app: no splash (T-41b).
  const [splash, setSplash] = useState(() => !returningFromGoogle());
  useEffect(forgetGoogleTrip, []);
  const endSplash = useCallback(() => setSplash(false), []);
  const [onboarded, setOnboarded] = useState(readOnboarded);
  const { pathname } = useLocation();
  const navigate = useNavigate();

  function finishOnboarding() {
    saveOnboarded();
    setOnboarded(true);
    navigate('/', { replace: true });
  }

  if (splash) return <Welcome onDone={endSplash} />;
  if (!onboarded && pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<LiveScreen />} />
        <Route path="riwayat" element={<HistoryScreen />} />
        <Route path="riwayat/:shiftId" element={<SummaryScreen />} />
        <Route path="komunitas" element={<CommunityScreen />} />
        <Route path="komunitas/bagikan" element={<ShareScreen />} />
        <Route path="koordinator" element={<CoordinatorScreen />} />
        <Route path="pengaturan" element={<SettingsScreen />} />
      </Route>
      <Route path="onboarding" element={<OnboardingScreen onDone={finishOnboarding} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
