import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronRight,
  Clock,
  Compass,
  History,
  LayoutGrid,
  ListChecks,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useTurnly } from '../context/TurnlyContext';
import { formatActionError } from '../lib/firebase';
import {
  computeServiceQueueSummary,
  computeStudentTokenInsights,
  estimateExceedsClosing,
  formatRemainingCountdown,
  isWithinJoinCutoff,
  toMillis,
} from '../lib/queueEngine';
import {
  ACTIVE_TOKEN_STATUSES,
  CampusService,
  QueueToken,
} from '../types/turnly';
import { ServiceStatusBadge, TokenStatusBadge } from './StatusBadge';

type StudentTab = 'dashboard' | 'services' | 'alerts' | 'history';

export function StudentDashboard() {
  const {
    studentProfile,
    studentLimits,
    settings,
    services,
    countersByService,
    slotsByService,
    tokens,
    notifications,
    joinQueue,
    cancelToken,
    deferToken,
    markReadyToReturn,
    reportCounterConflict,
    markNotifRead,
  } = useTurnly();

  const [tab, setTab] = useState<StudentTab>('dashboard');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Join checklist modal
  const [joinTarget, setJoinTarget] = useState<CampusService | null>(null);
  const [checklistChecked, setChecklistChecked] = useState(false);

  // Conflict modal
  const [conflictTarget, setConflictTarget] = useState<QueueToken | null>(null);
  const [selectedActiveCalledId, setSelectedActiveCalledId] = useState<string>('');

  // Live 1s clock for grace/correction countdowns
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const servicesById = useMemo(() => {
    const map: Record<string, CampusService> = {};
    services.forEach((s) => {
      map[s.id] = s;
    });
    return map;
  }, [services]);

  const activeTokens = useMemo(
    () => tokens.filter((t) => ACTIVE_TOKEN_STATUSES.includes(t.status)),
    [tokens]
  );

  const pastTokens = useMemo(
    () => tokens.filter((t) => !ACTIVE_TOKEN_STATUSES.includes(t.status)),
    [tokens]
  );

  const { insights, conflicts } = useMemo(
    () =>
      computeStudentTokenInsights(
        activeTokens,
        slotsByService,
        servicesById,
        countersByService,
        settings
      ),
    [activeTokens, slotsByService, servicesById, countersByService, settings]
  );

  const calledTokens = useMemo(
    () => activeTokens.filter((t) => t.status === 'Called'),
    [activeTokens]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const activeServiceIds = useMemo(() => {
    const fromTokens = activeTokens.map((t) => t.serviceId);
    const fromLimits = studentLimits?.activeServiceIds || [];
    return Array.from(new Set([...fromTokens, ...fromLimits]));
  }, [activeTokens, studentLimits]);

  const blockedUntilMs = studentLimits?.blockedUntil ? toMillis(studentLimits.blockedUntil) : 0;
  const isBlocked = blockedUntilMs > nowMs;

  const topRecommendation = insights[0] || null;

  async function runAction(id: string, fn: () => Promise<void>, successText?: string) {
    setFeedback(null);
    setActionBusy(id);
    try {
      await fn();
      if (successText) setFeedback({ kind: 'ok', text: successText });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatActionError(err, 'Action could not be completed.'),
      });
    } finally {
      setActionBusy(null);
    }
  }

  return (
    <div className="pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Top Greeting & Desktop Segmented Navigation */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
              Hi, {studentProfile?.name?.split(' ')[0] || 'Student'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Roll {studentProfile?.rollNumber || '—'} ·{' '}
              <span className="font-mono tabular-nums font-medium text-slate-800 dark:text-slate-200">
                {activeTokens.length} of {settings.maxActiveTokens}
              </span>{' '}
              active tokens used
            </p>
          </div>

          <div className="hidden md:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('dashboard')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'dashboard'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              My Dashboard ({activeTokens.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('services')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'services'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              All Services ({services.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('alerts')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'alerts'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setTab('history')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'history'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              History ({pastTokens.length})
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-sm flex items-center justify-between gap-3 ${
              feedback.kind === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
              aria-label="Dismiss message"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Temporary No-show Block Notice */}
        {isBlocked && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            <div className="text-sm text-rose-900 dark:text-rose-200 space-y-0.5">
              <div className="font-semibold">
                Queue joining paused ({formatRemainingCountdown(blockedUntilMs, nowMs)} remaining)
              </div>
              <p className="text-xs text-rose-800 dark:text-rose-300">
                You reached {settings.noShowWeeklyLimit} unexplained no-shows this week. Existing active tokens can still be managed.
              </p>
            </div>
          </div>
        )}

        {/* TAB 1: DASHBOARD */}
        {tab === 'dashboard' && (
          <div className="space-y-6">
            {/* Smart Assistant Strip: "What should I do next?" + Conflict Warning */}
            {activeTokens.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {topRecommendation && (
                  <div
                    className={`${
                      conflicts.length > 0 ? 'lg:col-span-7' : 'lg:col-span-12'
                    } bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
                  >
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400">
                        <Compass className="w-4 h-4" />
                        <span>What should I do next?</span>
                      </div>
                      <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-50">
                        Prioritize {topRecommendation.token.tokenNumber} ·{' '}
                        {topRecommendation.token.serviceName}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        {topRecommendation.recommendationNote}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Ranked using live position, estimated wait (estimated, not guaranteed), and counter deadline.
                      </p>
                    </div>
                    <div className="shrink-0 flex sm:flex-col items-end justify-between gap-1 text-right">
                      <span className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-50">
                        {topRecommendation.token.status === 'Called'
                          ? 'NOW'
                          : topRecommendation.position !== null
                          ? `#${topRecommendation.position}`
                          : 'HOLD'}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        {topRecommendation.service?.counterName}
                      </span>
                    </div>
                  </div>
                )}

                {conflicts.length > 0 && (
                  <div className="lg:col-span-5 bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        {conflicts[0].type === 'simultaneous_call'
                          ? 'Called at two counters at once'
                          : 'Overlap warning · Close call times'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-100 leading-relaxed">
                      {conflicts[0].reason}
                    </p>
                    {conflicts[0].type === 'overlapping_eta' && (
                      <button
                        type="button"
                        disabled={actionBusy !== null}
                        onClick={() => {
                          const target = activeTokens.find(
                            (t) => t.tokenId === conflicts[0].suggestedDeferTokenId
                          );
                          if (target) {
                            runAction(
                              target.tokenId,
                              () => deferToken(target),
                              `Deferred ${target.tokenNumber} back by 3 positions to avoid overlap.`
                            );
                          }
                        }}
                        className="min-h-[40px] px-3.5 py-2 rounded-lg bg-amber-800 hover:bg-amber-900 text-white text-xs font-semibold transition-colors"
                      >
                        Defer Suggested Token (+3 spots)
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Active Tokens Grid */}
            {insights.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 sm:p-12 text-center space-y-4">
                <div className="mx-auto w-12 h-12 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                    No active tokens yet
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-slate-400">
                    Join up to {settings.maxActiveTokens} campus services below and watch every queue on this single screen.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setTab('services')}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <span>Browse Campus Services</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {insights.map((insight) => {
                  const { token, service } = insight;
                  const calledAtMs = toMillis(token.calledAt);
                  const graceEndMs = calledAtMs + settings.graceMinutes * 60_000;
                  const correctionEndMs = toMillis(token.correctionDeadline);
                  const carryExpireMs = toMillis(token.carryOverExpiresAt);
                  const isBusy = actionBusy === token.tokenId;

                  return (
                    <div
                      key={token.tokenId}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-4">
                        {/* Card Top: Token Number + Status */}
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                              {token.tokenNumber}
                            </div>
                            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                              {token.serviceName}
                            </h3>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {service?.counterName || 'Campus Counter'} · Closes{' '}
                              <span className="font-mono">{service?.closingTime || '17:00'}</span>
                            </div>
                          </div>
                          <TokenStatusBadge status={token.status} />
                        </div>

                        {/* Position & Live Stats */}
                        <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100 dark:border-slate-800">
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Position
                            </div>
                            <div className="font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                              {token.status === 'Called'
                                ? 'NOW'
                                : token.status === 'On hold'
                                ? 'HOLD'
                                : insight.position !== null
                                ? `#${insight.position}`
                                : '—'}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Ahead
                            </div>
                            <div className="font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                              {token.status === 'On hold' ? '—' : insight.peopleAhead}
                            </div>
                          </div>
                          <div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Now Serving
                            </div>
                            <div className="font-mono text-base font-semibold text-teal-700 dark:text-teal-400 mt-0.5">
                              {insight.nowServingNumber || '—'}
                            </div>
                          </div>
                        </div>

                        {/* Estimated Wait (Explicitly labeled Estimated, not guaranteed) */}
                        <div className="space-y-1.5 text-xs">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-500 dark:text-slate-400">
                              Wait (Estimated, not guaranteed)
                            </span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {service?.status === 'paused' ? 'Paused' : insight.etaRangeLabel}
                            </span>
                          </div>
                          {insight.carriedOverAhead > 0 && (
                            <div className="text-slate-500 dark:text-slate-400">
                              Includes {insight.carriedOverAhead} carried-over token(s) ahead
                            </div>
                          )}
                        </div>

                        {/* Contextual Notices */}
                        {token.status === 'Called' && calledAtMs > 0 && (
                          <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-900 text-xs text-teal-900 dark:text-teal-200 space-y-1">
                            <div className="font-semibold flex items-center justify-between">
                              <span>Counter grace window</span>
                              <span className="font-mono">
                                {formatRemainingCountdown(graceEndMs, nowMs)}
                              </span>
                            </div>
                            <p>Head to {service?.counterName} now.</p>
                          </div>
                        )}

                        {token.isCarriedOver && (
                          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 space-y-0.5">
                            <div className="font-semibold">
                              Carried over from {token.carriedOverFromDate || token.originalJoinDate}
                            </div>
                            <div>
                              Served ahead of today’s new tokens
                              {carryExpireMs > 0
                                ? ` · Expires in ${formatRemainingCountdown(carryExpireMs, nowMs)}`
                                : ''}
                            </div>
                          </div>
                        )}

                        {insight.willExceedClosing && (
                          <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/80 text-xs text-slate-700 dark:text-slate-300">
                            You will probably be served tomorrow. Your priority will be kept.
                          </div>
                        )}

                        {token.status === 'On hold' && (
                          <div className="p-3 rounded-xl bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-900 text-xs text-orange-950 dark:text-orange-200 space-y-1">
                            <div className="font-semibold">
                              Correction needed ({token.sendBackCount}/2):{' '}
                              {token.correctionReason}
                            </div>
                            {token.correctionNote && <p>{token.correctionNote}</p>}
                            {correctionEndMs > 0 && (
                              <div className="font-mono text-[11px] text-orange-800 dark:text-orange-300">
                                Return window: {formatRemainingCountdown(correctionEndMs, nowMs)}
                              </div>
                            )}
                          </div>
                        )}

                        {token.status === 'Returning' && (
                          <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 text-xs text-indigo-900 dark:text-indigo-200">
                            In Returning Lane (1 returning token called per {settings.returningRatio} regular).
                          </div>
                        )}
                      </div>

                      {/* Action Buttons */}
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                        {token.status === 'On hold' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(
                                token.tokenId,
                                () => markReadyToReturn(token),
                                `${token.tokenNumber} joined the Returning Lane.`
                              )
                            }
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            I’m ready to return
                          </button>
                        )}

                        {token.status === 'Called' && calledTokens.length >= 2 && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              const other = calledTokens.find(
                                (t) => t.tokenId !== token.tokenId
                              );
                              setConflictTarget(token);
                              setSelectedActiveCalledId(other?.tokenId || '');
                            }}
                            className="flex-1 min-h-[42px] px-3 py-2 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                          >
                            I’m at another counter
                          </button>
                        )}

                        {token.status === 'Waiting' && !token.deferUsed && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              runAction(
                                token.tokenId,
                                () => deferToken(token),
                                `Moved ${token.tokenNumber} back by 3 positions.`
                              )
                            }
                            className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Defer (+3)
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            runAction(
                              token.tokenId,
                              () => cancelToken(token),
                              `Cancelled ${token.tokenNumber}.`
                            )
                          }
                          className="min-h-[42px] px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900/70 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold transition-colors whitespace-nowrap"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Quick Campus Services Strip */}
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  Campus Counters
                </h2>
                <button
                  type="button"
                  onClick={() => setTab('services')}
                  className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                >
                  <span>View all</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {renderServicesGrid(services.slice(0, 3))}
            </div>
          </div>
        )}

        {/* TAB 2: ALL SERVICES */}
        {tab === 'services' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  All Campus Services
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All wait times are Estimated, not guaranteed. Joining closes{' '}
                  {settings.joinCutoffMinutesBeforeClose} min before closing time.
                </p>
              </div>
              <div className="text-xs font-mono text-slate-600 dark:text-slate-400">
                Active slots: {activeTokens.length}/{settings.maxActiveTokens}
              </div>
            </div>
            {renderServicesGrid(services)}
          </div>
        )}

        {/* TAB 3: NOTIFICATIONS */}
        {tab === 'alerts' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
            <div className="p-4 sm:p-5 flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  Queue Notifications
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Alerts for called turns, carry-overs, pauses, and correction notes.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-500">
                {unreadCount} unread
              </span>
            </div>
            {notifications.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No notifications right now. You’ll be alerted when your turn approaches or changes.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`p-4 sm:p-5 flex items-start justify-between gap-4 ${
                    !n.read ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {n.title}
                      </span>
                      {!n.read && (
                        <span className="text-[11px] font-semibold text-teal-700 dark:text-teal-400">
                          New
                        </span>
                      )}
                    </div>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                      {n.message}
                    </p>
                    <div className="text-[11px] text-slate-400 font-mono">
                      {toMillis(n.createdAt)
                        ? new Date(toMillis(n.createdAt)).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Just now'}
                    </div>
                  </div>
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => markNotifRead(n.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      Mark read
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* TAB 4: HISTORY */}
        {tab === 'history' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  Token History
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Detailed token records are retained for {settings.historyRetentionDays} days before anonymization.
                </p>
              </div>
            </div>
            {pastTokens.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                No completed, cancelled, or past tokens yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {pastTokens.map((t) => (
                  <div
                    key={t.tokenId}
                    className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                          {t.tokenNumber}
                        </span>
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {t.serviceName}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Joined {t.originalJoinDate}
                        {t.correctionReason ? ` · Correction: ${t.correctionReason}` : ''}
                      </div>
                    </div>
                    <TokenStatusBadge status={t.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Mobile Bottom Navigation Bar (<= 64px height, thumb-friendly 44px+ hitboxes) */}
      <nav
        aria-label="Student Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => setTab('dashboard')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            tab === 'dashboard'
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <LayoutGrid className="w-5 h-5" />
          <span className="text-[11px] font-medium">Tokens</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('services')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            tab === 'services'
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ListChecks className="w-5 h-5" />
          <span className="text-[11px] font-medium">Queues</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 relative ${
            tab === 'alerts'
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Bell className="w-5 h-5" />
          <span className="text-[11px] font-medium">
            Alerts{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            tab === 'history'
              ? 'text-teal-700 dark:text-teal-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <History className="w-5 h-5" />
          <span className="text-[11px] font-medium">History</span>
        </button>
      </nav>

      {/* Checklist Modal before Joining Queue */}
      {joinTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  What to bring · {joinTarget.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {joinTarget.counterName} · Prefix {joinTarget.tokenPrefix}-###
                </p>
              </div>
              <button
                type="button"
                onClick={() => setJoinTarget(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close checklist"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Required items at the counter (text checklist only — never upload files):
              </div>
              <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                {joinTarget.checklist.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={checklistChecked}
                onChange={(e) => setChecklistChecked(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-teal-700"
              />
              <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                I have all the required documents ready with me.
              </span>
            </label>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setJoinTarget(null)}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!checklistChecked || actionBusy !== null}
                onClick={async () => {
                  const target = joinTarget;
                  setJoinTarget(null);
                  await runAction(
                    `join_${target.id}`,
                    async () => {
                      const created = await joinQueue(target);
                      setFeedback({
                        kind: 'ok',
                        text: `Joined ${target.name} with token ${created.tokenNumber}.`,
                      });
                      setTab('dashboard');
                    }
                  );
                }}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold disabled:opacity-50 transition-colors"
              >
                Confirm & Get Token
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Counter Conflict Modal ("I'm at another counter") */}
      {conflictTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              Verify simultaneous counter call
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Select the other counter you are currently attending. Server rules will verify that it is also Called right now before carrying{' '}
              <span className="font-mono font-semibold">{conflictTarget.tokenNumber}</span> over to tomorrow with zero penalty.
            </p>
            <div className="space-y-2">
              {calledTokens
                .filter((t) => t.tokenId !== conflictTarget.tokenId)
                .map((other) => (
                  <label
                    key={other.tokenId}
                    className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                  >
                    <input
                      type="radio"
                      name="activeCounterToken"
                      checked={selectedActiveCalledId === other.tokenId}
                      onChange={() => setSelectedActiveCalledId(other.tokenId)}
                      className="accent-teal-700"
                    />
                    <div className="text-sm">
                      <span className="font-mono font-bold">{other.tokenNumber}</span> ·{' '}
                      <span>{other.serviceName}</span>
                    </div>
                  </label>
                ))}
            </div>
            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConflictTarget(null)}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedActiveCalledId || actionBusy !== null}
                onClick={async () => {
                  const target = conflictTarget;
                  const otherId = selectedActiveCalledId;
                  setConflictTarget(null);
                  await runAction(
                    target.tokenId,
                    () => reportCounterConflict(target, otherId),
                    `Conflict verified! ${target.tokenNumber} carried over to tomorrow with priority kept.`
                  );
                }}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-sm font-semibold disabled:opacity-50"
              >
                Verify & Carry Over
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function renderServicesGrid(list: CampusService[]) {
    if (list.length === 0) {
      return (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          No campus services have been published yet. Ask your Super-Admin to seed or create services.
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {list.map((service) => {
          const slots = slotsByService[service.id] || [];
          const summary = computeServiceQueueSummary(
            service,
            slots,
            countersByService[service.id],
            settings
          );
          const alreadyJoined = activeServiceIds.includes(service.id);
          const atMaxTokens = activeTokens.length >= settings.maxActiveTokens;
          const cutoffBlocked = isWithinJoinCutoff(
            service.closingTime,
            settings.joinCutoffMinutesBeforeClose
          );
          const exceedsClosing = estimateExceedsClosing(
            service.closingTime,
            summary.waitRange.max
          );
          const canJoin =
            service.status === 'open' &&
            !alreadyJoined &&
            !atMaxTokens &&
            !isBlocked &&
            !cutoffBlocked;

          return (
            <div
              key={service.id}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                      {service.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {service.department} · {service.counterName}
                    </p>
                  </div>
                  <ServiceStatusBadge status={service.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 py-2.5 border-y border-slate-100 dark:border-slate-800 text-xs">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Waiting</div>
                    <div className="font-mono text-base font-bold text-slate-900 dark:text-slate-50">
                      {summary.waitingTotal}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Now Serving</div>
                    <div className="font-mono text-base font-bold text-teal-700 dark:text-teal-400">
                      {summary.nowServingNumber || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Closes</div>
                    <div className="font-mono text-sm font-semibold text-slate-800 dark:text-slate-200 mt-0.5">
                      {service.closingTime}
                    </div>
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">
                      Wait (Estimated, not guaranteed)
                    </span>
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {service.status === 'paused' ? 'Paused' : summary.waitRange.label}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5" />
                      Deadline
                    </span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      {service.deadline || 'Rolling'}
                    </span>
                  </div>
                </div>

                {exceedsClosing && service.status === 'open' && (
                  <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-900 dark:text-amber-200">
                    You will probably be served tomorrow. Your priority will be kept.
                  </div>
                )}

                {cutoffBlocked && service.status === 'open' && (
                  <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                    Joining closed {settings.joinCutoffMinutesBeforeClose} min before closing time.
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!canJoin || actionBusy !== null}
                onClick={() => {
                  setChecklistChecked(false);
                  setJoinTarget(service);
                }}
                className={`w-full min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
                  alreadyJoined
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900'
                    : canJoin
                    ? 'bg-teal-700 hover:bg-teal-800 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                }`}
              >
                {alreadyJoined ? (
                  <>
                    <CheckSquare className="w-4 h-4" />
                    <span>Already in this queue</span>
                  </>
                ) : service.status !== 'open' ? (
                  <span>Queue {service.status}</span>
                ) : cutoffBlocked ? (
                  <span>Join cutoff reached</span>
                ) : atMaxTokens ? (
                  <span>Max {settings.maxActiveTokens} tokens reached</span>
                ) : (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>Check Requirements & Join</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    );
  }
}
