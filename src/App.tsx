import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LayoutGroup, MotionConfig } from 'motion/react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CountdownDockProvider } from './contexts/CountdownDockContext';
import { VotingPage } from './pages/VotingPage';
import { AdminPage } from './pages/AdminPage';

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <ErrorBoundary>
        <BrowserRouter>
          <LayoutGroup id="voting-countdown-dock">
            <CountdownDockProvider>
              <Routes>
                <Route path="/" element={<VotingPage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </CountdownDockProvider>
          </LayoutGroup>
        </BrowserRouter>
      </ErrorBoundary>
    </MotionConfig>
  );
}
