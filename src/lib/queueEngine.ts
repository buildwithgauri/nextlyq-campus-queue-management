import {
  CampusService,
  ConflictWarning,
  GlobalSettings,
  QueueSlot,
  QueueToken,
  ServiceCounter,
  TokenComputedInsight,
} from '../types/turnly';

export function toMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'object' && val !== null) {
    const maybeTs = val as { toMillis?: () => number; seconds?: number };
    if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
    if (typeof maybeTs.seconds === 'number') return maybeTs.seconds * 1000;
  }
  return 0;
}

export function formatTokenNumber(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(3, '0')}`;
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getYesterdayDateStr(): string {
  const d = new Date(Date.now() - 86400_000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function calculateMedian(durations: number[], fallback: number): number {
  const clean = durations.filter((d) => Number.isFinite(d) && d > 0).slice(-20);
  if (clean.length === 0) return fallback;
  const sorted = [...clean].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const med = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Math.max(1, Math.round(med * 10) / 10);
}

export function computeWaitRange(
  peopleAhead: number,
  medianMinutes: number
): { min: number; max: number; label: string } {
  if (peopleAhead <= 0) {
    return { min: 0, max: Math.max(2, Math.round(medianMinutes)), label: 'Up next (0–5 min)' };
  }
  const base = peopleAhead * medianMinutes;
  const spread = Math.max(3, Math.round(base * 0.22));
  const min = Math.max(1, Math.round(base - spread * 0.4));
  const max = Math.max(min + 2, Math.round(base + spread));
  return { min, max, label: `${min}–${max} min` };
}

/**
 * Parses HH:MM closing time into minutes since midnight today.
 */
export function parseTimeToMinutesToday(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return 17 * 60;
  return h * 60 + m;
}

export function getMinutesUntilClosing(closingTime: string, now = new Date()): number {
  const closeMins = parseTimeToMinutesToday(closingTime);
  const nowMins = now.getHours() * 60 + now.getMinutes();
  return closeMins - nowMins;
}

export function isWithinJoinCutoff(
  closingTime: string,
  cutoffMinutes: number,
  now = new Date()
): boolean {
  const remaining = getMinutesUntilClosing(closingTime, now);
  return remaining <= cutoffMinutes;
}

export function estimateExceedsClosing(
  closingTime: string,
  etaMaxMinutes: number,
  now = new Date()
): boolean {
  const remaining = getMinutesUntilClosing(closingTime, now);
  return remaining > 0 && etaMaxMinutes > remaining;
}

/**
 * Orders slots inside a lane: Carried-over tokens always come BEFORE same-day tokens,
 * preserving original priorityOrder within each group.
 */
export function sortLaneSlots(slots: QueueSlot[]): QueueSlot[] {
  return [...slots].sort((a, b) => {
    if (a.isCarriedOver !== b.isCarriedOver) {
      return a.isCarriedOver ? -1 : 1;
    }
    if (a.priorityOrder !== b.priorityOrder) {
      return a.priorityOrder - b.priorityOrder;
    }
    return a.seqNumber - b.seqNumber;
  });
}

/**
 * Builds the exact fairness-ordered serving sequence for waiting/returning/carried-over slots:
 * - Carried-over regular tokens are always served before new-day regular tokens.
 * - Returning lane gets 1 token after every `returningRatio` (default 3) regular tokens.
 * - If no regular tokens are waiting, returning tokens are served next immediately.
 */
export function buildOrderedWaitingSequence(
  slots: QueueSlot[],
  returningRatio: number,
  regularSinceReturning: number
): QueueSlot[] {
  const waitingRegular = sortLaneSlots(
    slots.filter(
      (s) =>
        (s.status === 'Waiting' || s.status === 'Carried-over') && s.lane === 'regular'
    )
  );
  const waitingReturning = sortLaneSlots(
    slots.filter((s) => s.status === 'Returning' || (s.lane === 'returning' && s.status === 'Waiting'))
  );

  const ordered: QueueSlot[] = [];
  let rIdx = 0;
  let retIdx = 0;
  let streak = regularSinceReturning;

  while (rIdx < waitingRegular.length || retIdx < waitingReturning.length) {
    if (retIdx < waitingReturning.length && (streak >= returningRatio || rIdx >= waitingRegular.length)) {
      ordered.push(waitingReturning[retIdx++]);
      streak = 0;
    } else if (rIdx < waitingRegular.length) {
      ordered.push(waitingRegular[rIdx++]);
      streak += 1;
    }
  }

  return ordered;
}

export function selectNextSlotToCall(
  slots: QueueSlot[],
  returningRatio: number,
  regularSinceReturning: number
): { slot: QueueSlot; nextRegularStreak: number } | null {
  const ordered = buildOrderedWaitingSequence(slots, returningRatio, regularSinceReturning);
  if (ordered.length === 0) return null;
  const next = ordered[0];
  const nextRegularStreak =
    next.lane === 'returning' || next.status === 'Returning'
      ? 0
      : regularSinceReturning + 1;
  return { slot: next, nextRegularStreak };
}

export function computeServiceQueueSummary(
  service: CampusService,
  slots: QueueSlot[],
  counter: ServiceCounter | undefined,
  settings: GlobalSettings
) {
  const orderedWaiting = buildOrderedWaitingSequence(
    slots,
    settings.returningRatio,
    counter?.regularSinceReturning ?? 0
  );
  const regularWaiting = orderedWaiting.filter(
    (s) => s.lane === 'regular' && (s.status === 'Waiting' || s.status === 'Carried-over')
  );
  const returningWaiting = orderedWaiting.filter(
    (s) => s.status === 'Returning' || s.lane === 'returning'
  );
  const carriedOverCount = orderedWaiting.filter((s) => s.isCarriedOver).length;
  const calledSlot = slots.find((s) => s.status === 'Called') || null;
  const onHoldCount = slots.filter((s) => s.status === 'On hold').length;

  const avgRegularMin = service.medianServiceMinutes || service.defaultServiceMinutes;
  const avgReturningMin =
    service.returningMedianMinutes || Math.max(1, Math.round(avgRegularMin * 0.6));

  // New joiner goes behind regularWaiting + proportional returning slots
  const projectedReturningBeforeNew = Math.min(
    returningWaiting.length,
    Math.floor(regularWaiting.length / Math.max(1, settings.returningRatio))
  );
  const totalEtaMin =
    regularWaiting.length * avgRegularMin + projectedReturningBeforeNew * avgReturningMin;
  const waitRange = computeWaitRange(
    regularWaiting.length + projectedReturningBeforeNew,
    regularWaiting.length + projectedReturningBeforeNew > 0
      ? totalEtaMin / (regularWaiting.length + projectedReturningBeforeNew)
      : avgRegularMin
  );

  return {
    waitingTotal: orderedWaiting.length,
    regularCount: regularWaiting.length,
    returningCount: returningWaiting.length,
    carriedOverCount,
    onHoldCount,
    calledSlot,
    nowServingNumber: counter?.currentTokenNumber || calledSlot?.tokenNumber || null,
    orderedWaiting,
    waitRange,
  };
}

export function computeStudentTokenInsights(
  myTokens: QueueToken[],
  slotsByService: Record<string, QueueSlot[]>,
  servicesById: Record<string, CampusService>,
  countersByService: Record<string, ServiceCounter>,
  settings: GlobalSettings
): { insights: TokenComputedInsight[]; conflicts: ConflictWarning[] } {
  const insights: TokenComputedInsight[] = [];

  for (const token of myTokens) {
    const service = servicesById[token.serviceId];
    const slots = slotsByService[token.serviceId] || [];
    const counter = countersByService[token.serviceId];

    const ordered = buildOrderedWaitingSequence(
      slots,
      settings.returningRatio,
      counter?.regularSinceReturning ?? 0
    );

    const calledSlot = slots.find((s) => s.status === 'Called');
    const nowServingNumber = counter?.currentTokenNumber || calledSlot?.tokenNumber || null;

    let position: number | null = null;
    let peopleAhead = 0;
    let carriedOverAhead = 0;
    let returningAhead = 0;

    if (token.status === 'Called') {
      position = 0;
      peopleAhead = 0;
    } else if (
      token.status === 'Waiting' ||
      token.status === 'Carried-over' ||
      token.status === 'Returning'
    ) {
      const idx = ordered.findIndex((s) => s.tokenId === token.tokenId);
      if (idx >= 0) {
        position = idx + 1;
        peopleAhead = idx;
        const aheadSlices = ordered.slice(0, idx);
        carriedOverAhead = aheadSlices.filter((s) => s.isCarriedOver).length;
        returningAhead = aheadSlices.filter(
          (s) => s.status === 'Returning' || s.lane === 'returning'
        ).length;
      } else {
        position = ordered.length + 1;
        peopleAhead = ordered.length;
      }
    }

    const regMin = service?.medianServiceMinutes || service?.defaultServiceMinutes || 5;
    const retMin =
      service?.returningMedianMinutes || Math.max(1, Math.round(regMin * 0.6));

    let etaMin = 0;
    let etaMax = 0;
    let etaRangeLabel = 'Up next';

    if (token.status === 'Called') {
      etaMin = 0;
      etaMax = settings.graceMinutes;
      etaRangeLabel = `At counter now (${settings.graceMinutes} min grace)`;
    } else if (token.status === 'On hold') {
      etaMin = 999;
      etaMax = 999;
      etaRangeLabel = 'Action needed before returning';
    } else if (service?.status === 'paused') {
      const regAhead = Math.max(0, peopleAhead - returningAhead);
      const weighted = regAhead * regMin + returningAhead * retMin;
      const range = computeWaitRange(
        peopleAhead,
        peopleAhead > 0 ? weighted / peopleAhead : regMin
      );
      etaMin = range.min;
      etaMax = range.max;
      etaRangeLabel = `Paused (${range.label} when resumed)`;
    } else {
      const regAhead = Math.max(0, peopleAhead - returningAhead);
      const weighted = regAhead * regMin + returningAhead * retMin;
      const range = computeWaitRange(
        peopleAhead,
        peopleAhead > 0 ? weighted / peopleAhead : regMin
      );
      etaMin = range.min;
      etaMax = range.max;
      etaRangeLabel = range.label;
    }

    const willExceedClosing =
      service && token.status !== 'Called' && token.status !== 'On hold'
        ? estimateExceedsClosing(service.closingTime, etaMax)
        : false;

    // Smart urgency ranking for "What should I do next?"
    let urgencyScore = 1000;
    let recommendationNote = '';

    if (token.status === 'Called') {
      urgencyScore = 0;
      recommendationNote = `Go to ${service?.counterName || 'the counter'} right now — your token is called.`;
    } else if (token.status === 'On hold') {
      urgencyScore = 250;
      recommendationNote = `Fix correction note ("${token.correctionNote || token.correctionReason || 'Required document'}") and tap I'm ready to return.`;
    } else if (service?.status === 'paused') {
      urgencyScore = 400 + etaMin;
      recommendationNote = 'Queue is currently paused; wait time is frozen until resumed.';
    } else {
      const closeBoost = service?.deadline?.toLowerCase().includes('today') ? -15 : 0;
      urgencyScore = etaMin + (peopleAhead <= 2 ? -10 : 0) + closeBoost;
      if (peopleAhead <= 2) {
        recommendationNote = `Head toward ${service?.counterName || 'counter'} soon — only ${peopleAhead} ${peopleAhead === 1 ? 'person' : 'people'} ahead.`;
      } else if (willExceedClosing) {
        recommendationNote =
          'Estimated after closing today — your priority will carry over to tomorrow morning.';
      } else {
        recommendationNote = `Wait comfortably elsewhere. Estimated turn in ${etaRangeLabel}.`;
      }
    }

    insights.push({
      token,
      service,
      position,
      peopleAhead,
      carriedOverAhead,
      returningAhead,
      nowServingNumber,
      etaMin,
      etaMax,
      etaRangeLabel,
      willExceedClosing,
      urgencyScore,
      recommendationNote,
    });
  }

  insights.sort((a, b) => a.urgencyScore - b.urgencyScore);

  // Detect simultaneous Called conflicts AND overlapping ETA warnings
  const conflicts: ConflictWarning[] = [];
  const activeQueueInsights = insights.filter(
    (i) =>
      i.token.status === 'Called' ||
      i.token.status === 'Waiting' ||
      i.token.status === 'Carried-over' ||
      i.token.status === 'Returning'
  );

  for (let i = 0; i < activeQueueInsights.length; i++) {
    for (let j = i + 1; j < activeQueueInsights.length; j++) {
      const a = activeQueueInsights[i];
      const b = activeQueueInsights[j];

      if (a.token.status === 'Called' && b.token.status === 'Called') {
        conflicts.push({
          tokenA: a,
          tokenB: b,
          type: 'simultaneous_call',
          suggestedDeferTokenId: b.token.tokenId,
          reason: `Both ${a.token.tokenNumber} (${a.token.serviceName}) and ${b.token.tokenNumber} (${b.token.serviceName}) are Called right now. Attend one and tap "I'm at another counter" on the other to carry over priority without penalty.`,
        });
      } else if (
        a.token.status !== 'Called' &&
        b.token.status !== 'Called' &&
        a.service?.status === 'open' &&
        b.service?.status === 'open' &&
        Math.abs(a.etaMin - b.etaMin) <= 10 &&
        a.etaMin <= 30
      ) {
        // Suggest deferring whichever has defer available and is NOT urgent today
        const aCanDefer = !a.token.deferUsed && a.token.status === 'Waiting';
        const bCanDefer = !b.token.deferUsed && b.token.status === 'Waiting';
        if (aCanDefer || bCanDefer) {
          const suggest = bCanDefer ? b : a;
          const keep = suggest === b ? a : b;
          conflicts.push({
            tokenA: a,
            tokenB: b,
            type: 'overlapping_eta',
            suggestedDeferTokenId: suggest.token.tokenId,
            reason: `${a.token.tokenNumber} (${a.etaRangeLabel}) and ${b.token.tokenNumber} (${b.etaRangeLabel}) may be called around the same time. Consider deferring ${suggest.token.tokenNumber} by 3 spots so you can finish ${keep.token.tokenNumber} first.`,
          });
        }
      }
    }
  }

  return { insights, conflicts };
}

export function formatRemainingCountdown(targetMillis: number, nowMillis = Date.now()): string {
  const diff = targetMillis - nowMillis;
  if (diff <= 0) return 'Expired';
  const totalSec = Math.floor(diff / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remM = mins % 60;
    return `${hrs}h ${remM}m`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
