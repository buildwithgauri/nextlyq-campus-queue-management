import React from 'react';
import {
  AlertCircle,
  ArrowRightCircle,
  CheckCircle2,
  Clock,
  PauseCircle,
  RotateCcw,
  Volume2,
  XCircle,
} from 'lucide-react';
import { ServiceStatus, TokenStatus } from '../types/turnly';

export function TokenStatusBadge({ status }: { status: TokenStatus }) {
  switch (status) {
    case 'Called':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-teal-50 text-teal-800 border border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800 whitespace-nowrap">
          <Volume2 className="w-3.5 h-3.5" />
          Called
        </span>
      );
    case 'Waiting':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 whitespace-nowrap">
          <Clock className="w-3.5 h-3.5" />
          Waiting
        </span>
      );
    case 'Carried-over':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
          <ArrowRightCircle className="w-3.5 h-3.5" />
          Carried-over
        </span>
      );
    case 'On hold':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-orange-50 text-orange-800 border border-orange-200 dark:bg-orange-950/60 dark:text-orange-300 dark:border-orange-800 whitespace-nowrap">
          <AlertCircle className="w-3.5 h-3.5" />
          On hold
        </span>
      );
    case 'Returning':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800 whitespace-nowrap">
          <RotateCcw className="w-3.5 h-3.5" />
          Returning
        </span>
      );
    case 'Completed':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 whitespace-nowrap">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Completed
        </span>
      );
    case 'Cancelled':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800/80 dark:text-slate-400 dark:border-slate-700 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5" />
          Cancelled
        </span>
      );
    case 'No-show':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap">
          <XCircle className="w-3.5 h-3.5" />
          No-show
        </span>
      );
  }
}

export function ServiceStatusBadge({ status }: { status: ServiceStatus }) {
  if (status === 'open') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800 whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Open
      </span>
    );
  }
  if (status === 'paused') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 whitespace-nowrap">
        <PauseCircle className="w-3.5 h-3.5" />
        Paused
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800 whitespace-nowrap">
      <XCircle className="w-3.5 h-3.5" />
      Closed
    </span>
  );
}
