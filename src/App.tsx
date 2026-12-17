import React from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AppFooter } from './components/AppFooter';
import { AppHeader } from './components/AppHeader';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingAndAuth } from './components/LandingAndAuth';
import { StudentDashboard } from './components/StudentDashboard';
import { TurnlyProvider, useTurnly } from './context/TurnlyContext';

function TurnlyRouter() {
  const { authReady, activeRole, needsStudentOnboarding } = useTurnly();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-500 dark:text-slate-400">
          Loading NextlyQ...
        </div>
      </div>
    );
  }

  if (needsStudentOnboarding || !activeRole) {
    return <LandingAndAuth />;
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <AppHeader />
      <div className="flex-1">
        {activeRole === 'student' ? <StudentDashboard /> : <AdminDashboard />}
      </div>
      <AppFooter hasMobileBottomNav={true} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TurnlyProvider>
        <TurnlyRouter />
      </TurnlyProvider>
    </ErrorBoundary>
  );
}
