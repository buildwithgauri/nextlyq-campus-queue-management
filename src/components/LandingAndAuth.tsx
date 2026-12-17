import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Lock,
  Moon,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { AuthPortalView, useTurnly } from '../context/TurnlyContext';
import { AppFooter } from './AppFooter';
import { TurnlyLogo } from './TurnlyLogo';

export function LandingAndAuth() {
  const {
    authView,
    setAuthView,
    theme,
    toggleTheme,
    needsStudentOnboarding,
    firebaseUser,
    authError,
    clearAuthError,
    signInStudentGoogle,
    signInStudentEmail,
    completeStudentOnboarding,
    signInAdminGoogle,
    signInAdminEmail,
    enterDemoMode,
    logout,
  } = useTurnly();

  // Student form states
  const [studentIsSignUp, setStudentIsSignUp] = useState(true);
  const [studentName, setStudentName] = useState('');
  const [studentRoll, setStudentRoll] = useState('');
  const [studentEmail, setStudentEmail] = useState('');
  const [studentPassword, setStudentPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Onboarding state for first-time Google sign-in
  const [onboardName, setOnboardName] = useState(firebaseUser?.displayName || '');
  const [onboardRoll, setOnboardRoll] = useState('');

  // Admin form states
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');

  const switchPublicView = (view: AuthPortalView) => {
    clearAuthError();
    setAuthView(view);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  if (needsStudentOnboarding && firebaseUser) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
        <main className="flex-1 flex flex-col justify-center px-4 py-12">
          <div className="max-w-md w-full mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <TurnlyLogo size="md" showTagline={true} />
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              Complete your student profile
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Signed in as {firebaseUser.email}. We only need your name and roll number for counter verification.
            </p>
          </div>
          {authError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200">
              {authError}
            </div>
          )}
          <form
            className="space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setSubmitting(true);
              try {
                await completeStudentOnboarding(onboardName, onboardRoll);
              } finally {
                setSubmitting(false);
              }
            }}
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={80}
                value={onboardName}
                onChange={(e) => setOnboardName(e.target.value)}
                placeholder="e.g. Aarav Sharma"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                College Roll Number
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={30}
                pattern="[a-zA-Z0-9_-]+"
                value={onboardRoll}
                onChange={(e) => setOnboardRoll(e.target.value)}
                placeholder="e.g. 22CS014"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors disabled:opacity-60"
            >
              {submitting ? 'Saving...' : 'Enter Student Dashboard'}
            </button>
            <button
              type="button"
              onClick={logout}
              className="w-full py-2 text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Use another account
            </button>
          </form>
          </div>
        </main>
        <AppFooter />
      </div>
    );
  }

  if (authView === 'student_auth') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setAuthView('landing');
              }}
              className="text-left"
            >
              <TurnlyLogo size="sm" showTagline={true} />
            </button>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setAuthView('admin_auth');
                }}
                className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
              >
                Staff Portal
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <TurnlyLogo size="md" showTagline={true} />
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50 pt-3">
                {studentIsSignUp ? 'Student Sign Up' : 'Student Sign In'}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Join up to 3 campus queues at once with your college account. No document uploads required.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={signInStudentGoogle}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <span>Continue with College Google Account</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-slate-200 dark:border-slate-800 w-full" />
              <span className="px-3 text-xs text-slate-400 bg-white dark:bg-slate-900 whitespace-nowrap">
                or use college email
              </span>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => setStudentIsSignUp(true)}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                  studentIsSignUp
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Create Student Account
              </button>
              <button
                type="button"
                onClick={() => setStudentIsSignUp(false)}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors ${
                  !studentIsSignUp
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Sign In
              </button>
            </div>

            <form
              className="space-y-3.5"
              onSubmit={async (e) => {
                e.preventDefault();
                setSubmitting(true);
                try {
                  await signInStudentEmail(
                    studentEmail,
                    studentPassword,
                    studentIsSignUp,
                    studentName,
                    studentRoll
                  );
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              {studentIsSignUp && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Full Name
                    </label>
                    <input
                      type="text"
                      required
                      value={studentName}
                      onChange={(e) => setStudentName(e.target.value)}
                      placeholder="Aarav Sharma"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Roll Number
                    </label>
                    <input
                      type="text"
                      required
                      pattern="[a-zA-Z0-9_-]+"
                      value={studentRoll}
                      onChange={(e) => setStudentRoll(e.target.value)}
                      placeholder="22CS014"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  College Email
                </label>
                <input
                  type="email"
                  required
                  value={studentEmail}
                  onChange={(e) => setStudentEmail(e.target.value)}
                  placeholder="you@college.edu"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={studentPassword}
                  onChange={(e) => setStudentPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 transition-opacity"
              >
                {submitting
                  ? 'Please wait...'
                  : studentIsSignUp
                  ? 'Create Student Account'
                  : 'Sign In as Student'}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Want to preview without logging in?</span>
              <button
                type="button"
                onClick={() => enterDemoMode('demo_student_1')}
                className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
              >
                Launch Demo Sandbox
              </button>
            </div>
          </div>
        </main>
        <AppFooter />
      </div>
    );
  }

  if (authView === 'admin_auth') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col">
        <header className="h-16 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setAuthView('landing');
              }}
              className="text-left"
            >
              <TurnlyLogo size="sm" showTagline={true} />
            </button>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setAuthView('student_auth');
                }}
                className="text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap"
              >
                Student Sign In
              </button>
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="space-y-1.5">
              <TurnlyLogo size="md" showTagline={true} />
              <div className="pt-3 flex items-center gap-2 text-slate-900 dark:text-slate-50">
                <Lock className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h1 className="text-xl font-bold">Staff & Super-Admin Login</h1>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Restricted to invited counter staff and campus super-admins. Student accounts are blocked from this portal by server security rules.
              </p>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={signInAdminGoogle}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-slate-900 dark:bg-teal-600 hover:opacity-90 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-opacity"
            >
              <span>Sign In with Authorized Google Account</span>
              <ArrowRight className="w-4 h-4" />
            </button>

            <form
              className="space-y-3.5 pt-2 border-t border-slate-100 dark:border-slate-800"
              onSubmit={async (e) => {
                e.preventDefault();
                setSubmitting(true);
                try {
                  await signInAdminEmail(adminEmail, adminPassword);
                } finally {
                  setSubmitting(false);
                }
              }}
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Staff / Admin Email
                </label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  placeholder="staff@college.edu"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              >
                {submitting ? 'Verifying...' : 'Sign In with Email'}
              </button>
            </form>

            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Test Super-Admin or Staff UI?</span>
              <button
                type="button"
                onClick={() => enterDemoMode('demo_super_admin')}
                className="font-semibold text-teal-700 dark:text-teal-400 hover:underline"
              >
                Try Super-Admin Sandbox
              </button>
            </div>
          </div>
        </main>
        <AppFooter />
      </div>
    );
  }

  const renderPublicHeader = () => (
    <>
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => switchPublicView('landing')}
            className="text-left shrink-0"
          >
            <TurnlyLogo size="sm" showTagline={true} />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => switchPublicView('landing')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                authView === 'landing'
                  ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-8 decoration-2'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => switchPublicView('how_it_works')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                authView === 'how_it_works'
                  ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-8 decoration-2'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              How it works
            </button>
            <button
              type="button"
              onClick={() => switchPublicView('fairness_rules')}
              className={`whitespace-nowrap shrink-0 transition-colors ${
                authView === 'fairness_rules'
                  ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-8 decoration-2'
                  : 'hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Fairness Rules
            </button>
            <button
              type="button"
              onClick={() => switchPublicView('admin_auth')}
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 transition-colors"
            >
              Staff Portal
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => switchPublicView('student_auth')}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              Student Sign In
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Navigation Strip */}
      <div className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 flex items-center gap-5 overflow-x-auto text-xs font-medium">
        <button
          type="button"
          onClick={() => switchPublicView('landing')}
          className={`py-1 whitespace-nowrap shrink-0 ${
            authView === 'landing'
              ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-4'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Overview
        </button>
        <button
          type="button"
          onClick={() => switchPublicView('how_it_works')}
          className={`py-1 whitespace-nowrap shrink-0 ${
            authView === 'how_it_works'
              ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-4'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          How it works
        </button>
        <button
          type="button"
          onClick={() => switchPublicView('fairness_rules')}
          className={`py-1 whitespace-nowrap shrink-0 ${
            authView === 'fairness_rules'
              ? 'text-teal-700 dark:text-teal-400 font-semibold underline underline-offset-4'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          Fairness Rules
        </button>
        <button
          type="button"
          onClick={() => switchPublicView('admin_auth')}
          className="py-1 whitespace-nowrap shrink-0 text-slate-600 dark:text-slate-400"
        >
          Staff Portal
        </button>
      </div>
    </>
  );

  // Dedicated "How It Works" Interface
  if (authView === 'how_it_works') {
    const studentSteps = [
      {
        num: '01',
        title: 'Check requirements before taking a token',
        desc: 'Browse open campus counters—Assignment Submission, Scholarship Verification, Exam Form, Bonafide Certificate, or Library Clearance. Review the counter’s “What to bring” checklist, closing time, and wait range before joining.',
        detail: 'Prevents wasted turns caused by missing documents or signatures.',
      },
      {
        num: '02',
        title: 'Hold up to 3 active tokens on one dashboard',
        desc: 'Instead of standing physically in one line while missing another, hold digital tokens across up to 3 different services simultaneously (1 active token per service).',
        detail: 'See exact queue position, people ahead, and Now Serving live.',
      },
      {
        num: '03',
        title: 'Follow “What should I do next?” guidance',
        desc: 'NextlyQ continuously ranks your active tokens by urgency and alerts you whenever two counters might call you within the same window so you never sprint between floors.',
        detail: 'Walk to a counter only when your turn is actually near.',
      },
      {
        num: '04',
        title: 'Defer once or return without starting over',
        desc: 'Busy at another counter? Defer your token once without losing everything. Sent back by staff for a missing stamp? Fix the form and tap “Ready to return” to enter the Returning Lane.',
        detail: 'Carried-over and on-hold tokens preserve your progress cleanly.',
      },
    ];

    const lifecycleStates = [
      { label: 'Waiting', meaning: 'In line behind active regular and returning tokens ahead of you.' },
      { label: 'Called', meaning: 'Counter staff called your token number—head to the desk within grace time.' },
      { label: 'On hold', meaning: 'Staff requested a document fix with a clear note and deadline.' },
      { label: 'Returning', meaning: 'You tapped Ready to return and re-entered via the balanced Returning Lane.' },
      { label: 'Carried-over', meaning: 'Counter closed or two turns collided—priority carries to the next working day.' },
      { label: 'Completed', meaning: 'Counter service finished and verified in your 90-day personal history.' },
    ];

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        {renderPublicHeader()}

        <main className="flex-1">
          <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-12 space-y-6">
            <button
              type="button"
              onClick={() => switchPublicView('landing')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Overview</span>
            </button>

            <div className="max-w-3xl space-y-3">
              <div className="text-sm font-medium text-teal-700 dark:text-teal-400">
                Workflow Walkthrough
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                How NextlyQ lets you manage three campus queues at once
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                Every token moves through one predictable flow for students and counter staff—replacing physical corridor crowding with clear turn timing.
              </p>
            </div>
          </section>

          {/* 4-Step Student Flow */}
          <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                    The Student Journey
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Four clear stages from checking requirements to finishing at the counter.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchPublicView('fairness_rules')}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>Read the Fairness Rules</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {studentSteps.map((step) => (
                  <div
                    key={step.num}
                    className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                        Step {step.num}
                      </div>
                      <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                        {step.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        {step.desc}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                      {step.detail}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Token Lifecycle States + Staff Counter Side */}
          <section className="border-t border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-7 space-y-4">
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                  Token States You Will See
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Each token carries one unambiguous status updated in real time by server-side counter actions.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {lifecycleStates.map((item) => (
                    <div
                      key={item.label}
                      className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-1"
                    >
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.label}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.meaning}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="lg:col-span-5">
                <div className="h-full p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                      How Counter Staff Run the Desk
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Staff see only the students waiting in their assigned services—restricted strictly to Name, Roll Number, and Token.
                    </p>
                    <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                        <span>Call Next automatically picks the rightful next token across Carried-over, Returning, and Regular lanes.</span>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                        <span>Put a token On Hold with a specific correction note instead of rejecting the student back to the end.</span>
                      </div>
                      <div className="flex items-start gap-2.5">
                        <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                        <span>Pause or carry over remaining tokens cleanly at closing time with mandatory audit reasons.</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => enterDemoMode('demo_student_1')}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Try Live Campus Demo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPublicView('student_auth')}
                      className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                    >
                      Student Sign In
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </main>

        <AppFooter />
      </div>
    );
  }

  // Dedicated "Fairness Rules" Interface
  if (authView === 'fairness_rules') {
    const queueOrderRules = [
      {
        title: 'Strict First-Come, First-Served',
        metric: 'Atomic sequence',
        desc: 'Each service issues sequential tokens (A-001, S-001, E-001) using server transactions. Duplicate tokens or double “Call Next” clicks cannot happen even under simultaneous taps.',
      },
      {
        title: 'Maximum 3 Active Tokens',
        metric: '1 per service',
        desc: 'Students can hold at most 3 active tokens across campus counters. Tokens in Carried-over or On hold states still count toward the 3-token limit so nobody hoards spots.',
      },
      {
        title: '1-in-3 Returning Lane Ratio',
        metric: '1 returning : 3 regular',
        desc: 'Students returning with a corrected document re-enter via the Returning Lane rather than starting over—while capping returning calls at 1 per 3 regular calls so new arrivals never stall.',
      },
      {
        title: 'Next-Day Carry-Over Priority',
        metric: 'Zero penalty',
        desc: 'If a counter closes before your turn—or two counters call you at the exact same moment—your token transitions to Carried-over and is served before new-day tokens.',
      },
    ];

    const antiAbuseRules = [
      {
        icon: RotateCcw,
        title: 'One-time Deferral Limit',
        desc: 'You can defer an active token once if another desk calls you first, shifting behind the next student without gaming the queue endlessly.',
      },
      {
        icon: Clock,
        title: '15-Minute Closing Join Cutoff',
        desc: 'New joins automatically lock 15 minutes before a counter’s closing time so waiting students are wrapped up fairly before staff sign off.',
      },
      {
        icon: ShieldCheck,
        title: 'No-Show Guardrail & Rate Limits',
        desc: 'Cancelled tokens leave the ahead-count immediately. Repeated no-shows (3 per week) trigger a temporary join pause, and rapid join/cancel spam is blocked.',
      },
    ];

    const privacyRoles = [
      {
        role: 'Student',
        access: 'Self-only tokens, notifications & counts',
        boundary: 'Sees other people strictly as anonymous counts (“3 people ahead of you”). Never sees another student’s name, email, or roll number.',
      },
      {
        role: 'Counter Staff',
        access: 'Assigned services only',
        boundary: 'Sees only Name, Roll Number, and Token for students inside their assigned queues. Every skip, pause, or override is logged with a mandatory reason.',
      },
      {
        role: 'Super-Admin',
        access: 'Services, staff invites & Audit Log',
        boundary: 'Manages counters, global caps, and inspects the immutable Audit Log. Zero document, marksheet, or government ID uploads are ever stored.',
      },
    ];

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
        {renderPublicHeader()}

        <main className="flex-1">
          <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-12 space-y-6">
            <button
              type="button"
              onClick={() => switchPublicView('landing')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Overview</span>
            </button>

            <div className="max-w-3xl space-y-3">
              <div className="text-sm font-medium text-teal-700 dark:text-teal-400">
                Fairness &amp; Privacy Specification
              </div>
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-50 text-balance">
                Multi-queue convenience without letting anyone cut the line
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                NextlyQ enforces queue order, caps, carry-overs, and role-based data boundaries directly in server security rules—not just in interface buttons.
              </p>
            </div>
          </section>

          {/* Queue Order & Priority Rules */}
          <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                    Queue Order &amp; Priority Mechanics
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Predictable rules applied equally to every student and every counter.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => switchPublicView('how_it_works')}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <span>See How it works</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {queueOrderRules.map((rule) => (
                  <div
                    key={rule.title}
                    className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5"
                  >
                    <div className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400 tabular-nums">
                      {rule.metric}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                      {rule.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {rule.desc}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Anti-Spam & Safeguards */}
          <section className="border-t border-slate-200 dark:border-slate-800">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                  Anti-Spam &amp; Counter Safeguards
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  Built-in limits stop token hoarding, ghost queues, and silent overrides.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {antiAbuseRules.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5"
                    >
                      <Icon className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {item.title}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Role Privacy & Security Boundaries */}
          <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 space-y-6">
              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0 mt-1" />
                <div>
                  <h2 className="text-xl font-bold text-slate-900 dark:text-slate-50">
                    Strict Role Isolation &amp; Minimum Data
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Every user role is enforced at the database layer. Students can never escalate privileges or inspect another student’s token.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {privacyRoles.map((r) => (
                  <div
                    key={r.role}
                    className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2"
                  >
                    <div className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      {r.access}
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                      {r.role}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      {r.boundary}
                    </p>
                  </div>
                ))}
              </div>

              <div className="pt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => switchPublicView('student_auth')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>Join a Queue as Student</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => enterDemoMode('demo_student_1')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Try Live Campus Demo</span>
                </button>
              </div>
            </div>
          </section>
        </main>

        <AppFooter />
      </div>
    );
  }

  // Default Landing Overview Page
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {renderPublicHeader()}

      {/* Hero Section */}
      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-16 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="text-sm font-medium text-teal-700 dark:text-teal-400">
                NextlyQ · Built for engineering campuses
              </div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12] text-balance">
                Stand in three campus queues at once. Walk up only when it’s your turn.
              </h1>
              <p className="text-base sm:text-lg text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
                Stop losing afternoons between assignment submission, scholarship desks, and library clearance. Hold up to 3 digital tokens on one screen while NextlyQ handles conflicts, carry-overs, and correction returns fairly.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setAuthView('student_auth')}
                  className="min-h-[48px] px-6 py-3 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <span>Join a Queue as Student</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => enterDemoMode('demo_student_1')}
                  className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>Try Live Campus Demo</span>
                </button>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <button
                  type="button"
                  onClick={() => setAuthView('admin_auth')}
                  className="font-medium underline underline-offset-4 hover:text-slate-800 dark:hover:text-slate-200"
                >
                  Staff & Super-Admin Login
                </button>
                <span aria-hidden="true">·</span>
                <span>Zero document uploads</span>
                <span aria-hidden="true">·</span>
                <span>Server-enforced privacy rules</span>
              </div>
            </div>

            {/* Clean Typographic Live Preview Board */}
            <div className="lg:col-span-6">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3.5">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Student Multi-Queue Board
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Aarav Sharma · 22CS014 · 3 of 3 tokens active
                    </div>
                  </div>
                  <span className="text-xs font-mono text-teal-700 dark:text-teal-400 font-semibold">
                    LIVE SYNC
                  </span>
                </div>

                <div className="space-y-3">
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-50">
                          S-002
                        </span>
                        <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                          Carried-over
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        Scholarship Verification
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Position #1 · Served before new-day tokens · Est. 5–9 min (not guaranteed)
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-2xl font-bold text-slate-900 dark:text-slate-50">#1</div>
                      <div className="text-[11px] text-slate-500">Now: S-001</div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-50">
                          E-001
                        </span>
                        <span className="text-xs font-semibold text-orange-700 dark:text-orange-400">
                          On hold · Correction
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        Exam Form Desk
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Note: Attach stamped Sem 4 grade sheet & tap Ready to return
                      </div>
                    </div>
                    <span className="px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold whitespace-nowrap">
                      Ready to return
                    </span>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-base font-bold text-slate-900 dark:text-slate-50">
                          A-003
                        </span>
                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Waiting
                        </span>
                      </div>
                      <div className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-0.5">
                        Assignment Submission
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        2 ahead · Est. 6–10 min (not guaranteed) · Defer available
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-2xl font-bold text-slate-900 dark:text-slate-50">#2</div>
                      <div className="text-[11px] text-slate-500">Now: A-001</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Explore Cards linking to Dedicated Views */}
        <section className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-14 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <Layers className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  How it works
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Walk through the 4-step student journey, token statuses, “What should I do next?” guidance, and how counter staff manage calls cleanly.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => switchPublicView('how_it_works')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  <span>Open How it works</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <ShieldCheck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  Fairness Rules &amp; Privacy
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  See the 3-token cap, 1-in-3 Returning Lane ratio, next-day carry-over priority, anti-spam safeguards, and strict role-based privacy rules.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() => switchPublicView('fairness_rules')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                >
                  <span>Open Fairness Rules</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* About the Creator */}
        <section className="border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
            <div className="max-w-2xl space-y-2.5">
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                About the Creator
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                NextlyQ is an independently developed project created and built by{' '}
                <span className="font-semibold text-slate-900 dark:text-slate-100">Gauri Bhavar</span>.
                Designed around the everyday reality of campus queues, it started with a simple idea: students shouldn’t lose hours standing in multiple physical lines when a fair digital queue can give them their time back.
              </p>
            </div>
          </div>
        </section>
      </main>

      <AppFooter />
    </div>
  );
}
