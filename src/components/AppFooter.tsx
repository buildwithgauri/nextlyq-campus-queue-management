import React from 'react';

interface AppFooterProps {
  hasMobileBottomNav?: boolean;
}

export function AppFooter({ hasMobileBottomNav = false }: AppFooterProps) {
  return (
    <footer
      className={`border-t border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50 px-4 sm:px-6 pt-5 ${
        hasMobileBottomNav ? 'pb-24 md:pb-5' : 'pb-5'
      }`}
    >
      <div className="max-w-7xl mx-auto text-center space-y-1">
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Created &amp; Developed by{' '}
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            Gauri Bhavar
          </span>
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Built with an idea to give people their time back.
        </p>
      </div>
    </footer>
  );
}
