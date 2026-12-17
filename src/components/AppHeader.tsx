import React from 'react';
import { LogOut, Moon, Sun, Users } from 'lucide-react';
import { useTurnly } from '../context/TurnlyContext';
import { TurnlyLogo } from './TurnlyLogo';

export function AppHeader() {
  const {
    mode,
    theme,
    toggleTheme,
    activeRole,
    studentProfile,
    staffProfile,
    logout,
    demoState,
    switchDemoPersona,
    exitDemoMode,
  } = useTurnly();

  const userName =
    activeRole === 'student'
      ? studentProfile?.name
      : staffProfile?.name;

  const userMeta =
    activeRole === 'student'
      ? `Roll ${studentProfile?.rollNumber || '—'}`
      : activeRole === 'super_admin'
      ? 'Super-Admin'
      : 'Counter Staff';

  return (
    <>
      <header className="sticky top-0 z-40 h-14 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <TurnlyLogo size="sm" showTagline={true} />

          <div className="hidden md:flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {userName}
            </span>
            <span aria-hidden="true">·</span>
            <span>{userMeta}</span>
            {mode === 'demo' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 dark:text-amber-400 font-medium">
                  Interactive Sandbox
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={logout}
              className="min-h-[40px] px-3 py-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{mode === 'demo' ? 'Exit Demo' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </header>

      {mode === 'demo' && (
        <div className="bg-amber-50/90 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-900/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
              <Users className="w-4 h-4 shrink-0" />
              <span className="font-medium">
                Demo Sandbox (local state): switch personas to test multi-queue & admin rules.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Switch demo persona"
                value={studentProfile?.uid || staffProfile?.uid || 'demo_student_1'}
                onChange={(e) => switchDemoPersona(e.target.value)}
                className="text-xs rounded-md border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 px-2.5 py-1.5 font-medium"
              >
                <optgroup label="Students">
                  {demoState.students.map((st) => (
                    <option key={st.uid} value={st.uid}>
                      Student: {st.name} ({st.rollNumber})
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Staff & Super-Admin">
                  {demoState.staffMembers.map((ad) => (
                    <option key={ad.uid} value={ad.uid}>
                      {ad.role === 'super_admin' ? 'Super-Admin' : 'Staff'}: {ad.name}
                    </option>
                  ))}
                </optgroup>
              </select>
              <button
                type="button"
                onClick={exitDemoMode}
                className="text-xs px-2.5 py-1.5 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium whitespace-nowrap"
              >
                Use Live Firebase
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
