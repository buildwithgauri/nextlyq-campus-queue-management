import React from 'react';

interface TurnlyLogoProps {
  showTagline?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

export function TurnlyLogo({ showTagline = true, size = 'md' }: TurnlyLogoProps) {
  const markSize = size === 'sm' ? 'w-7 h-7' : size === 'lg' ? 'w-10 h-10' : 'w-8 h-8';
  const titleSize =
    size === 'sm' ? 'text-lg' : size === 'lg' ? 'text-2xl' : 'text-xl';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`${markSize} shrink-0`}
        aria-hidden="true"
      >
        <rect
          width="36"
          height="36"
          rx="9"
          className="fill-teal-700 dark:fill-teal-600"
        />
        <path
          d="M10.5 24.5V11.5L17.5 21V11.5"
          stroke="white"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="23.5"
          cy="17.5"
          r="4.2"
          stroke="#99F6E4"
          strokeWidth="2.4"
        />
        <path
          d="M26 20.5L28 22.5"
          stroke="#99F6E4"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
      <div className="flex flex-col leading-none">
        <span
          className={`font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap ${titleSize}`}
        >
          NextlyQ
        </span>
        {showTagline && (
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap mt-0.5">
            Get your time back
          </span>
        )}
      </div>
    </div>
  );
}
