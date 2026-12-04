import { useCallback, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { CommunityScreen } from '../features/community/CommunityScreen';
import { CoordinatorScreen } from '../features/community/CoordinatorScreen';
import { ShareScreen } from '../features/community/ShareScreen';
import { LiveScreen } from '../features/live/LiveScreen';
import { OnboardingScreen } from '../features/settings/OnboardingScreen';
import { SettingsScreen } from '../features/settings/SettingsScreen';
import { HistoryScreen } from '../features/shift/HistoryScreen';
import { SummaryScreen } from '../features/shift/SummaryScreen';
import { Layout } from './Layout';
import { Welcome } from './Welcome';

export function App() {
  const [splash, setSplash] = useState(true);
  const endSplash = useCallback(() => setSplash(false), []);

  if (splash) return <Welcome onDone={endSplash} />;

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
      <Route path="onboarding" element={<OnboardingScreen />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
