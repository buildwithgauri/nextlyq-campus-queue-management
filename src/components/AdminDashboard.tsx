import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Database,
  PauseCircle,
  PlayCircle,
  Plus,
  RotateCcw,
  Settings,
  SkipForward,
  Sliders,
  Trash2,
  Undo2,
  UserPlus,
  Users,
  Volume2,
  X,
  XCircle,
} from 'lucide-react';
import { useTurnly } from '../context/TurnlyContext';
import { formatActionError } from '../lib/firebase';
import {
  buildOrderedWaitingSequence,
  formatRemainingCountdown,
  toMillis,
} from '../lib/queueEngine';
import {
  CampusService,
  CORRECTION_REASONS,
  GlobalSettings,
  QueueToken,
} from '../types/turnly';
import { ServiceStatusBadge, TokenStatusBadge } from './StatusBadge';

type AdminTab = 'desk' | 'services' | 'analytics' | 'audit' | 'team';

export function AdminDashboard() {
  const {
    mode,
    activeRole,
    staffProfile,
    settings,
    services,
    countersByService,
    slotsByService,
    tokens,
    auditLogs,
    staffInvites,
    callNext,
    completeToken,
    markNoShow,
    skipToken,
    recallToken,
    sendBackCorrection,
    extendCorrectionWindow,
    addWalkIn,
    undoLastAction,
    setServiceStatus,
    saveService,
    inviteStaff,
    revokeStaff,
    updateGlobalSettings,
    seedDemoIntoFirestore,
  } = useTurnly();

  const isSuperAdmin = activeRole === 'super_admin';
  const allowedServices = useMemo(() => {
    if (isSuperAdmin) return services;
    const assigned = staffProfile?.serviceIds || [];
    return services.filter((s) => assigned.includes(s.id));
  }, [isSuperAdmin, services, staffProfile?.serviceIds]);

  const [tab, setTab] = useState<AdminTab>('desk');
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Walk-in modal
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInName, setWalkInName] = useState('');

  // Send-back correction modal
  const [sendBackTarget, setSendBackTarget] = useState<QueueToken | null>(null);
  const [correctionReason, setCorrectionReason] = useState<string>(CORRECTION_REASONS[0]);
  const [correctionNote, setCorrectionNote] = useState('');

  // Service Editor modal
  const [editingService, setEditingService] = useState<CampusService | null>(null);
  const [isNewService, setIsNewService] = useState(false);
  const [svcChecklistText, setSvcChecklistText] = useState('');

  // Staff Invite form (Super-Admin)
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteServiceIds, setInviteServiceIds] = useState<string[]>([]);

  // Global Settings draft
  const [settingsDraft, setSettingsDraft] = useState<GlobalSettings>(settings);

  useEffect(() => {
    setSettingsDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (
      allowedServices.length > 0 &&
      (!selectedServiceId || !allowedServices.some((s) => s.id === selectedServiceId))
    ) {
      setSelectedServiceId(allowedServices[0].id);
    }
  }, [allowedServices, selectedServiceId]);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const currentService = useMemo(
    () => allowedServices.find((s) => s.id === selectedServiceId) || allowedServices[0] || null,
    [allowedServices, selectedServiceId]
  );

  const currentSlots = currentService ? slotsByService[currentService.id] || [] : [];
  const currentCounter = currentService ? countersByService[currentService.id] : undefined;

  const serviceTokens = useMemo(() => {
    if (!currentService) return [];
    return tokens.filter((t) => t.serviceId === currentService.id);
  }, [tokens, currentService]);

  const tokenById = useMemo(() => {
    const map: Record<string, QueueToken> = {};
    serviceTokens.forEach((t) => {
      map[t.tokenId] = t;
    });
    return map;
  }, [serviceTokens]);

  const calledToken = useMemo(
    () => serviceTokens.find((t) => t.status === 'Called') || null,
    [serviceTokens]
  );

  const orderedWaitingTokens = useMemo(() => {
    const orderedSlots = buildOrderedWaitingSequence(
      currentSlots,
      settings.returningRatio,
      currentCounter?.regularSinceReturning ?? 0
    );
    return orderedSlots
      .map((slot) => tokenById[slot.tokenId])
      .filter((t): t is QueueToken => Boolean(t));
  }, [currentSlots, settings.returningRatio, currentCounter?.regularSinceReturning, tokenById]);

  const onHoldTokens = useMemo(
    () => serviceTokens.filter((t) => t.status === 'On hold'),
    [serviceTokens]
  );

  const carriedOverCount = useMemo(
    () => serviceTokens.filter((t) => t.status === 'Carried-over').length,
    [serviceTokens]
  );

  // Analytics: Busiest Hours & Correction Reasons across allowed services
  const hourlyTotals = useMemo(() => {
    const totals = new Array(24).fill(0);
    allowedServices.forEach((s) => {
      (s.hourlyCounts || []).forEach((cnt, hr) => {
        totals[hr] += cnt;
      });
    });
    return totals.slice(8, 19).map((count, idx) => ({ hour: idx + 8, count }));
  }, [allowedServices]);

  const correctionStats = useMemo(() => {
    const counts: Record<string, number> = {};
    tokens.forEach((t) => {
      if (t.correctionReason) {
        counts[t.correctionReason] = (counts[t.correctionReason] || 0) + 1;
      }
    });
    auditLogs.forEach((l) => {
      if (l.action === 'SEND_BACK_CORRECTION' && l.reason) {
        if (!counts[l.reason]) counts[l.reason] = 1;
      }
    });
    return Object.entries(counts)
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  }, [tokens, auditLogs]);

  async function runAdminAction(fn: () => Promise<void>, okMessage?: string) {
    setFeedback(null);
    setBusy(true);
    try {
      await fn();
      if (okMessage) setFeedback({ kind: 'ok', text: okMessage });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: formatActionError(err, 'Operation failed.'),
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Admin Header & Tabs */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
          <div>
            <div className="text-xs font-semibold text-teal-700 dark:text-teal-400">
              {isSuperAdmin ? 'Super-Admin Console' : 'Counter Staff Console'}
            </div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
              {staffProfile?.name || 'Campus Admin'}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Managing {allowedServices.length} service{allowedServices.length === 1 ? '' : 's'} · Student view strictly limited to Name, Roll No, and Token
            </p>
          </div>

          <div className="hidden md:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('desk')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'desk'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Queue Desk
            </button>
            <button
              type="button"
              onClick={() => setTab('services')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'services'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Services ({allowedServices.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('analytics')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'analytics'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Charts & Stats
            </button>
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                tab === 'audit'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Audit Log ({auditLogs.length})
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => setTab('team')}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                  tab === 'team'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-50 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Staff & Settings
              </button>
            )}
          </div>
        </div>

        {/* Seed Demo Data Prompt for Fresh Firebase Super-Admin */}
        {mode === 'firebase' && isSuperAdmin && services.length === 0 && (
          <div className="bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-900 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold text-teal-900 dark:text-teal-200 text-sm">
                <Database className="w-4 h-4" />
                <span>Database is empty — Load Campus Demo Data</span>
              </div>
              <p className="text-xs text-teal-800 dark:text-teal-300">
                Populate 5 services (Assignment, Scholarship, Exam Form, Bonafide, Library), 2 staff invites, and sample carried-over/on-hold tokens into Firestore.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                runAdminAction(
                  () => seedDemoIntoFirestore(),
                  'Demo campus data seeded into Firestore!'
                )
              }
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Seed 5 Services & Demo Tokens
            </button>
          </div>
        )}

        {feedback && (
          <div
            className={`p-3.5 rounded-xl border text-sm flex items-center justify-between gap-3 ${
              feedback.kind === 'ok'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
            }`}
          >
            <span>{feedback.text}</span>
            <button type="button" onClick={() => setFeedback(null)} aria-label="Close alert">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 1: QUEUE DESK */}
        {tab === 'desk' && (
          <div className="space-y-6">
            {allowedServices.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
                No services assigned to your account yet. Contact the Super-Admin.
              </div>
            ) : (
              <>
                {/* Service Selector Strip */}
                <div className="flex flex-wrap items-center gap-2">
                  {allowedServices.map((svc) => (
                    <button
                      key={svc.id}
                      type="button"
                      onClick={() => setSelectedServiceId(svc.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                        currentService?.id === svc.id
                          ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                          : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="font-mono">{svc.tokenPrefix}</span>
                      <span>{svc.name}</span>
                    </button>
                  ))}
                </div>

                {currentService && (
                  <>
                    {/* Live Numbers KPI Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Waiting</div>
                        <div className="font-mono text-2xl font-bold text-slate-900 dark:text-slate-50">
                          {orderedWaitingTokens.length}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Carried-over</div>
                        <div className="font-mono text-2xl font-bold text-amber-700 dark:text-amber-400">
                          {carriedOverCount}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">On Hold</div>
                        <div className="font-mono text-2xl font-bold text-orange-700 dark:text-orange-400">
                          {onHoldTokens.length}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Completed</div>
                        <div className="font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400">
                          {currentService.completedToday}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Cancelled</div>
                        <div className="font-mono text-2xl font-bold text-slate-700 dark:text-slate-300">
                          {currentService.cancelledToday}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">No-show</div>
                        <div className="font-mono text-2xl font-bold text-rose-700 dark:text-rose-400">
                          {currentService.noShowToday}
                        </div>
                      </div>
                      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 col-span-2 sm:col-span-1">
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">Median Time</div>
                        <div className="font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                          {currentService.medianServiceMinutes}m
                        </div>
                      </div>
                    </div>

                    {/* Primary Queue Controls & Current Token */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                      {/* Left: Counter Control + Now Serving */}
                      <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                              {currentService.name}
                            </h2>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              {currentService.counterName} · Closes {currentService.closingTime}
                            </p>
                          </div>
                          <ServiceStatusBadge status={currentService.status} />
                        </div>

                        {/* BIG CALL NEXT BUTTON */}
                        <button
                          type="button"
                          disabled={
                            busy ||
                            currentService.status !== 'open' ||
                            Boolean(calledToken) ||
                            orderedWaitingTokens.length === 0
                          }
                          onClick={() =>
                            runAdminAction(async () => {
                              const calledNum = await callNext(currentService);
                              if (calledNum) {
                                setFeedback({
                                  kind: 'ok',
                                  text: `Called ${calledNum} to ${currentService.counterName}.`,
                                });
                              }
                            })
                          }
                          className="w-full min-h-[56px] px-5 py-3.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white text-base font-bold flex items-center justify-center gap-2.5 transition-colors"
                        >
                          <Volume2 className="w-5 h-5" />
                          <span>
                            {calledToken
                              ? `Serving ${calledToken.tokenNumber} — Complete or Skip First`
                              : orderedWaitingTokens.length === 0
                              ? 'Queue Empty'
                              : `Call Next (${orderedWaitingTokens[0]?.tokenNumber})`}
                          </span>
                        </button>

                        {/* Current Token Serving Panel */}
                        {calledToken ? (
                          <div className="p-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-900 space-y-4">
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="text-xs font-semibold text-teal-800 dark:text-teal-300">
                                  Currently Called
                                </div>
                                <div className="font-mono text-3xl font-bold text-slate-900 dark:text-slate-50">
                                  {calledToken.tokenNumber}
                                </div>
                                <div className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                                  {calledToken.studentName}
                                </div>
                                <div className="text-xs font-mono text-slate-600 dark:text-slate-400">
                                  Roll: {calledToken.studentRollNo}
                                  {calledToken.lane === 'returning' ? ' · Returning Lane' : ''}
                                  {calledToken.isCarriedOver ? ' · Carried-over' : ''}
                                </div>
                              </div>
                              <div className="text-right">
                                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                  Grace Window
                                </div>
                                <div className="font-mono text-sm font-bold text-teal-800 dark:text-teal-300">
                                  {formatRemainingCountdown(
                                    toMillis(calledToken.calledAt) +
                                      settings.graceMinutes * 60_000,
                                    nowMs
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runAdminAction(
                                    () => completeToken(currentService, calledToken),
                                    `Completed ${calledToken.tokenNumber}.`
                                  )
                                }
                                className="min-h-[44px] px-3 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                              >
                                <CheckCircle2 className="w-4 h-4" />
                                Complete
                              </button>
                              <button
                                type="button"
                                disabled={busy || calledToken.sendBackCount >= 2}
                                onClick={() => {
                                  setSendBackTarget(calledToken);
                                  setCorrectionReason(CORRECTION_REASONS[0]);
                                  setCorrectionNote('');
                                }}
                                className="min-h-[44px] px-3 py-2 rounded-lg bg-orange-700 hover:bg-orange-800 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                              >
                                <AlertCircle className="w-4 h-4" />
                                Send Back ({calledToken.sendBackCount}/2)
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runAdminAction(
                                    () => skipToken(currentService, calledToken),
                                    `Skipped ${calledToken.tokenNumber}; recall window opened.`
                                  )
                                }
                                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                              >
                                <SkipForward className="w-4 h-4" />
                                Skip (Recall)
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  runAdminAction(
                                    () => markNoShow(currentService, calledToken),
                                    `Marked ${calledToken.tokenNumber} as No-show.`
                                  )
                                }
                                className="min-h-[44px] px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-900 text-rose-700 dark:text-rose-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <XCircle className="w-4 h-4" />
                                No-show
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                            No token is currently at the counter. Tap <strong>Call Next</strong> to bring up the next student.
                          </div>
                        )}

                        {/* Quick Service Toolbar: Pause / Resume / Close / Walk-in / Undo */}
                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                          {currentService.status === 'open' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                runAdminAction(
                                  async () => {
                                    await setServiceStatus(currentService, 'paused');
                                  },
                                  `Paused ${currentService.name}. Wait timer frozen.`
                                )
                              }
                              className="min-h-[42px] px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                            >
                              <PauseCircle className="w-4 h-4" />
                              Pause Queue
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                runAdminAction(
                                  async () => {
                                    await setServiceStatus(currentService, 'open');
                                  },
                                  `Opened ${currentService.name}.`
                                )
                              }
                              className="min-h-[42px] px-3 py-2 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                            >
                              <PlayCircle className="w-4 h-4" />
                              {currentService.status === 'paused' ? 'Resume Queue' : 'Open Queue'}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busy || currentService.status === 'closed'}
                            onClick={() =>
                              runAdminAction(async () => {
                                const carried = await setServiceStatus(currentService, 'closed');
                                setFeedback({
                                  kind: 'ok',
                                  text: `Closed ${currentService.name}. Carried over ${carried} waiting token(s) to tomorrow.`,
                                });
                              })
                            }
                            className="min-h-[42px] px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-400 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                          >
                            <XCircle className="w-4 h-4" />
                            Close & Carry Over
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setWalkInName('');
                              setWalkInOpen(true);
                            }}
                            className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <UserPlus className="w-4 h-4" />
                            Add Walk-in
                          </button>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              runAdminAction(async () => {
                                const restored = await undoLastAction(currentService);
                                setFeedback({
                                  kind: 'ok',
                                  text: `Undid last action on ${restored}.`,
                                });
                              })
                            }
                            className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Undo2 className="w-4 h-4" />
                            Undo Last
                          </button>
                        </div>
                      </div>

                      {/* Right: Live Waiting Line + On Hold Correction List */}
                      <div className="lg:col-span-7 space-y-5">
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                          <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                            <div>
                              <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                                Next in Line ({orderedWaitingTokens.length})
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                Carried-over tokens appear first · Returning Lane serves 1 per {settings.returningRatio} regular
                              </p>
                            </div>
                            <span className="font-mono text-xs text-slate-500">
                              Streak: {currentCounter?.regularSinceReturning ?? 0}/{settings.returningRatio}
                            </span>
                          </div>

                          {orderedWaitingTokens.length === 0 ? (
                            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                              No students waiting in this queue right now.
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {orderedWaitingTokens.map((t, idx) => (
                                <div
                                  key={t.tokenId}
                                  className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="font-mono text-xs text-slate-400 w-5">
                                      #{idx + 1}
                                    </span>
                                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-50 shrink-0">
                                      {t.tokenNumber}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                        {t.studentName}
                                      </div>
                                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                                        {t.studentRollNo}
                                        {t.isWalkIn ? ' · Walk-in' : ''}
                                        {t.isCarriedOver
                                          ? ` · Carried over from ${t.carriedOverFromDate || t.originalJoinDate}`
                                          : ''}
                                        {t.lane === 'returning' ? ' · Returning Lane' : ''}
                                        {t.skippedOnce ? ' · Skipped once' : ''}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-2 shrink-0">
                                    <TokenStatusBadge status={t.status} />
                                    {t.skippedOnce && !calledToken && (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() =>
                                          runAdminAction(
                                            () => recallToken(currentService, t),
                                            `Recalled ${t.tokenNumber}.`
                                          )
                                        }
                                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                                      >
                                        Recall
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* On Hold (Correction Needed) Tokens */}
                        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                          <div className="p-4 sm:px-5 border-b border-slate-100 dark:border-slate-800">
                            <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                              On Hold for Correction ({onHoldTokens.length})
                            </h3>
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Students return to the Returning Lane when ready. Extend window if a student needs extra time.
                            </p>
                          </div>
                          {onHoldTokens.length === 0 ? (
                            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                              No tokens currently on hold for correction.
                            </div>
                          ) : (
                            <div className="divide-y divide-slate-100 dark:divide-slate-800">
                              {onHoldTokens.map((t) => (
                                <div
                                  key={t.tokenId}
                                  className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div>
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-50">
                                        {t.tokenNumber}
                                      </span>
                                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                                        {t.studentName} ({t.studentRollNo})
                                      </span>
                                    </div>
                                    <div className="text-xs text-orange-700 dark:text-orange-400 mt-0.5">
                                      {t.correctionReason} — {t.correctionNote} ({t.sendBackCount}/2)
                                    </div>
                                    {toMillis(t.correctionDeadline) > 0 && (
                                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                        Window: {formatRemainingCountdown(toMillis(t.correctionDeadline), nowMs)}
                                      </div>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() =>
                                      runAdminAction(
                                        () => extendCorrectionWindow(currentService, t),
                                        `Extended correction window for ${t.tokenNumber} by 1 day.`
                                      )
                                    }
                                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                                  >
                                    Extend Window (+1d)
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        )}

        {/* TAB 2: SERVICES MANAGEMENT */}
        {tab === 'services' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  Manage Campus Services
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isSuperAdmin
                    ? 'Super-Admin can create and edit all services.'
                    : 'Staff Admin can edit details for assigned services.'}
                </p>
              </div>
              {isSuperAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    const blank: CampusService = {
                      id: `svc_${Date.now().toString().slice(-5)}`,
                      name: '',
                      department: '',
                      counterName: 'Counter 1',
                      tokenPrefix: 'C',
                      status: 'open',
                      defaultServiceMinutes: 5,
                      medianServiceMinutes: 5,
                      returningMedianMinutes: 3,
                      recentDurations: [],
                      returningDurations: [],
                      closingTime: '17:00',
                      deadline: 'Rolling',
                      checklist: ['College ID card'],
                      completedToday: 0,
                      cancelledToday: 0,
                      noShowToday: 0,
                      hourlyCounts: new Array(24).fill(0),
                    };
                    setIsNewService(true);
                    setEditingService(blank);
                    setSvcChecklistText(blank.checklist.join('\n'));
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  New Service
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {allowedServices.map((svc) => (
                <div
                  key={svc.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs font-semibold text-teal-700 dark:text-teal-400">
                        Prefix: {svc.tokenPrefix}-###
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {svc.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {svc.department} · {svc.counterName}
                      </p>
                    </div>
                    <ServiceStatusBadge status={svc.status} />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                    <div>Default time: {svc.defaultServiceMinutes}m · Median: {svc.medianServiceMinutes}m</div>
                    <div>Closing: {svc.closingTime} · Deadline: {svc.deadline}</div>
                    <div>Checklist items: {svc.checklist.length}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setIsNewService(false);
                      setEditingService({ ...svc });
                      setSvcChecklistText(svc.checklist.join('\n'));
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    Edit Service Details
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: ANALYTICS CHARTS */}
        {tab === 'analytics' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Chart 1: Busiest Hours */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  Busiest Campus Hours
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Completed tokens per hour across your services (8 AM – 6 PM).
                </p>
              </div>
              <div className="h-52 flex items-end gap-2 pt-4">
                {(() => {
                  const maxVal = Math.max(1, ...hourlyTotals.map((h) => h.count));
                  return hourlyTotals.map((h) => {
                    const pct = Math.round((h.count / maxVal) * 100);
                    return (
                      <div key={h.hour} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                        <span className="font-mono text-[10px] text-slate-500">{h.count}</span>
                        <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-t-md h-36 flex items-end overflow-hidden">
                          <div
                            className="w-full bg-teal-600 dark:bg-teal-500 rounded-t-md transition-all"
                            style={{ height: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                        <span className="font-mono text-[10px] text-slate-500">
                          {h.hour}h
                        </span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Chart 2: Most Common Correction Reasons */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                  Most Common Correction Reasons
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Top reasons students are sent back for document corrections.
                </p>
              </div>
              {correctionStats.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No correction send-backs recorded yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {(() => {
                    const maxC = Math.max(1, ...correctionStats.map((c) => c.count));
                    return correctionStats.map((item) => (
                      <div key={item.reason} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {item.reason}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                            {item.count}
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-orange-600 dark:bg-orange-500 rounded-full"
                            style={{ width: `${Math.round((item.count / maxC) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ));
                  })()}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: AUDIT LOG */}
        {tab === 'audit' && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-50">
                Immutable Admin Audit Log
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tracks who performed every action, when, on which service, and why.
              </p>
            </div>
            {auditLogs.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No audit entries recorded yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950/60">
                      <th className="py-2.5 px-4 font-semibold">When</th>
                      <th className="py-2.5 px-4 font-semibold">Who</th>
                      <th className="py-2.5 px-4 font-semibold">Action</th>
                      <th className="py-2.5 px-4 font-semibold">Service</th>
                      <th className="py-2.5 px-4 font-semibold">Reason & Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {auditLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-4 font-mono text-slate-500 whitespace-nowrap">
                          {toMillis(log.createdAt)
                            ? new Date(toMillis(log.createdAt)).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })
                            : 'Just now'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {log.actorName}
                          </div>
                          <div className="text-[11px] text-slate-500">{log.actorRole}</div>
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                          {log.action}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {log.serviceId}
                        </td>
                        <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          <div className="font-medium">{log.reason}</div>
                          <div className="text-slate-500 dark:text-slate-400">{log.details}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: TEAM & POLICY SETTINGS (Super-Admin Only) */}
        {tab === 'team' && isSuperAdmin && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Staff Admin Manager */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                  <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  Staff Admin Invites & Assignments
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Staff Admins can only be created here and can control only their assigned services.
                </p>
              </div>

              <form
                className="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (inviteServiceIds.length === 0) {
                    setFeedback({ kind: 'err', text: 'Select at least 1 service for this staff admin.' });
                    return;
                  }
                  await runAdminAction(async () => {
                    await inviteStaff(inviteEmail, inviteName, inviteServiceIds);
                    setInviteEmail('');
                    setInviteName('');
                    setInviteServiceIds([]);
                  }, 'Staff admin invite saved.');
                }}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Staff Full Name"
                    value={inviteName}
                    onChange={(e) => setInviteName(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                  <input
                    type="email"
                    required
                    placeholder="staff@college.edu"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Assigned Services:
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {services.map((s) => {
                      const checked = inviteServiceIds.includes(s.id);
                      return (
                        <label
                          key={s.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              setInviteServiceIds((prev) =>
                                e.target.checked
                                  ? [...prev, s.id]
                                  : prev.filter((id) => id !== s.id)
                              );
                            }}
                            className="accent-teal-700"
                          />
                          <span>{s.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                >
                  Create / Update Staff Access
                </button>
              </form>

              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {staffInvites.map((inv) => (
                  <div key={inv.inviteKey} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {inv.name}
                      </div>
                      <div className="text-xs text-slate-500">{inv.email}</div>
                      <div className="text-[11px] font-mono text-teal-700 dark:text-teal-400 mt-0.5">
                        Services: {inv.serviceIds.join(', ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAdminAction(
                          () => revokeStaff(inv.inviteKey),
                          `Removed access for ${inv.email}.`
                        )
                      }
                      className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      aria-label={`Remove ${inv.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Global Policy Settings */}
            <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-5">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  Campus Queue Policy Settings
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Enforced across student limits, grace windows, returning lanes, and retention.
                </p>
              </div>

              <form
                className="grid grid-cols-1 sm:grid-cols-2 gap-4"
                onSubmit={async (e) => {
                  e.preventDefault();
                  await runAdminAction(
                    () => updateGlobalSettings(settingsDraft),
                    'Global NextlyQ policy settings saved.'
                  );
                }}
              >
                {[
                  { key: 'maxActiveTokens', label: 'Max active tokens per student', min: 1, max: 5 },
                  { key: 'graceMinutes', label: 'Called grace window (min)', min: 1, max: 30 },
                  { key: 'returningRatio', label: 'Regular calls per 1 returning', min: 1, max: 10 },
                  { key: 'carryOverExpireDays', label: 'Carry-over expiry (days)', min: 1, max: 14 },
                  { key: 'correctionWindowDays', label: 'Correction window (days)', min: 1, max: 14 },
                  { key: 'noShowWeeklyLimit', label: 'Weekly no-shows before block', min: 1, max: 10 },
                  { key: 'noShowBlockHours', label: 'No-show block duration (hrs)', min: 1, max: 168 },
                  { key: 'historyRetentionDays', label: 'Detailed history retention (days)', min: 7, max: 365 },
                  { key: 'joinCutoffMinutesBeforeClose', label: 'Join cutoff before close (min)', min: 0, max: 60 },
                ].map((field) => (
                  <div key={field.key}>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      {field.label}
                    </label>
                    <input
                      type="number"
                      min={field.min}
                      max={field.max}
                      value={(settingsDraft as unknown as Record<string, number>)[field.key]}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({
                          ...prev,
                          [field.key]: Number(e.target.value),
                        }))
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm"
                    />
                  </div>
                ))}

                <div className="sm:col-span-2 pt-2">
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
                  >
                    Save Global Policy Settings
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Admin Navigation"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid ${
          isSuperAdmin ? 'grid-cols-5' : 'grid-cols-4'
        } items-center`}
      >
        <button
          type="button"
          onClick={() => setTab('desk')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            tab === 'desk' ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500'
          }`}
        >
          <Activity className="w-5 h-5" />
          <span className="text-[10px] font-medium">Desk</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('services')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            tab === 'services' ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500'
          }`}
        >
          <Settings className="w-5 h-5" />
          <span className="text-[10px] font-medium">Services</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('analytics')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            tab === 'analytics' ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500'
          }`}
        >
          <BarChart3 className="w-5 h-5" />
          <span className="text-[10px] font-medium">Charts</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 ${
            tab === 'audit' ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500'
          }`}
        >
          <ClipboardList className="w-5 h-5" />
          <span className="text-[10px] font-medium">Audit</span>
        </button>
        {isSuperAdmin && (
          <button
            type="button"
            onClick={() => setTab('team')}
            className={`h-full flex flex-col items-center justify-center gap-0.5 ${
              tab === 'team' ? 'text-teal-700 dark:text-teal-400' : 'text-slate-500'
            }`}
          >
            <Users className="w-5 h-5" />
            <span className="text-[10px] font-medium">Team</span>
          </button>
        )}
      </nav>

      {/* Walk-in Modal */}
      {walkInOpen && currentService && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const targetSvc = currentService;
              const name = walkInName;
              setWalkInOpen(false);
              await runAdminAction(async () => {
                const tok = await addWalkIn(targetSvc, name);
                setFeedback({ kind: 'ok', text: `Issued walk-in token ${tok} for ${name}.` });
              });
            }}
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              Add Walk-in Token · {currentService.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              For students without the app. Enter their name only to issue a sequential token.
            </p>
            <input
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={walkInName}
              onChange={(e) => setWalkInName(e.target.value)}
              placeholder="Student full name"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setWalkInOpen(false)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                Issue Walk-in
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Send Back for Correction Modal */}
      {sendBackTarget && currentService && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            className="w-full sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const tok = sendBackTarget;
              const svc = currentService;
              setSendBackTarget(null);
              await runAdminAction(
                () => sendBackCorrection(svc, tok, correctionReason, correctionNote),
                `Sent ${tok.tokenNumber} back for correction (On hold).`
              );
            }}
          >
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
              Send Back for Correction · {sendBackTarget.tokenNumber}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Required reason is recorded in the audit log. Student keeps token number and enters Returning Lane once fixed.
            </p>
            <div>
              <label className="block text-xs font-medium mb-1">Reason (required)</label>
              <select
                value={correctionReason}
                onChange={(e) => setCorrectionReason(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                {CORRECTION_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Short note to student</label>
              <textarea
                rows={3}
                maxLength={240}
                value={correctionNote}
                onChange={(e) => setCorrectionNote(e.target.value)}
                placeholder="e.g. Attach the income certificate and return."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setSendBackTarget(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-orange-700 hover:bg-orange-800 text-white text-sm font-semibold"
              >
                Put On Hold
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Service Editor Modal */}
      {editingService && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl sm:rounded-2xl p-6 space-y-4"
            onSubmit={async (e) => {
              e.preventDefault();
              const checklist = svcChecklistText
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean)
                .slice(0, 10);
              const payload: CampusService = {
                ...editingService,
                tokenPrefix: editingService.tokenPrefix.toUpperCase(),
                medianServiceMinutes: editingService.defaultServiceMinutes,
                checklist: checklist.length > 0 ? checklist : ['College ID card'],
              };
              const isNew = isNewService;
              setEditingService(null);
              await runAdminAction(
                () => saveService(payload, isNew),
                `${isNew ? 'Created' : 'Updated'} ${payload.name}.`
              );
            }}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-50">
                {isNewService ? 'Create Service' : `Edit ${editingService.name}`}
              </h3>
              <button type="button" onClick={() => setEditingService(null)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium mb-1">Service Name</label>
                <input
                  type="text"
                  required
                  value={editingService.name}
                  onChange={(e) =>
                    setEditingService({ ...editingService, name: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Department</label>
                <input
                  type="text"
                  required
                  value={editingService.department}
                  onChange={(e) =>
                    setEditingService({ ...editingService, department: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Counter Label</label>
                <input
                  type="text"
                  required
                  value={editingService.counterName}
                  onChange={(e) =>
                    setEditingService({ ...editingService, counterName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Token Letter (1-3 A-Z)</label>
                <input
                  type="text"
                  required
                  maxLength={3}
                  pattern="[A-Za-z]{1,3}"
                  value={editingService.tokenPrefix}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      tokenPrefix: e.target.value.toUpperCase(),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Usual Service Time (min)</label>
                <input
                  type="number"
                  required
                  min={1}
                  max={120}
                  value={editingService.defaultServiceMinutes}
                  onChange={(e) =>
                    setEditingService({
                      ...editingService,
                      defaultServiceMinutes: Number(e.target.value),
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Closing Time (HH:MM)</label>
                <input
                  type="time"
                  required
                  value={editingService.closingTime}
                  onChange={(e) =>
                    setEditingService({ ...editingService, closingTime: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">Deadline Label</label>
                <input
                  type="text"
                  value={editingService.deadline}
                  onChange={(e) =>
                    setEditingService({ ...editingService, deadline: e.target.value })
                  }
                  placeholder="e.g. Today 5:00 PM or Rolling"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium mb-1">
                  "What to bring" Checklist (1 item per line)
                </label>
                <textarea
                  rows={3}
                  value={svcChecklistText}
                  onChange={(e) => setSvcChecklistText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditingService(null)}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
              >
                Save Service
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
