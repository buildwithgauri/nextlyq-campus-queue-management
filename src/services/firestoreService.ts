import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  emailToInviteKey,
  handleFirestoreError,
  OperationType,
  SUPER_ADMIN_EMAIL,
} from '../lib/firebase';
import { buildDemoCampusState } from '../lib/demoSeed';
import {
  calculateMedian,
  formatTokenNumber,
  getTodayDateStr,
  selectNextSlotToCall,
  sortLaneSlots,
  toMillis,
} from '../lib/queueEngine';
import {
  AuditLogEntry,
  CampusService,
  DEFAULT_GLOBAL_SETTINGS,
  GlobalSettings,
  QueueSlot,
  QueueToken,
  ServiceCounter,
  ServiceStatus,
  StaffInvite,
  StaffMember,
  StaffUndoSnapshot,
  StudentLimitState,
  StudentNotification,
  UserProfile,
} from '../types/turnly';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function fetchGlobalSettings(): Promise<GlobalSettings> {
  const path = 'appSettings/global';
  try {
    const snap = await getDoc(doc(db, 'appSettings', 'global'));
    if (!snap.exists()) return { ...DEFAULT_GLOBAL_SETTINGS };
    return snap.data() as GlobalSettings;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveGlobalSettings(
  actorUid: string,
  actorName: string,
  settings: GlobalSettings
): Promise<void> {
  const path = 'appSettings/global';
  try {
    await setDoc(doc(db, 'appSettings', 'global'), {
      maxActiveTokens: Number(settings.maxActiveTokens),
      graceMinutes: Number(settings.graceMinutes),
      returningRatio: Number(settings.returningRatio),
      carryOverExpireDays: Number(settings.carryOverExpireDays),
      correctionWindowDays: Number(settings.correctionWindowDays),
      noShowWeeklyLimit: Number(settings.noShowWeeklyLimit),
      noShowBlockHours: Number(settings.noShowBlockHours),
      historyRetentionDays: Number(settings.historyRetentionDays),
      joinCutoffMinutesBeforeClose: Number(settings.joinCutoffMinutesBeforeClose),
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    });
    const logId = makeId('audit');
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid,
      actorName,
      actorRole: 'super_admin',
      action: 'UPDATE_SETTINGS',
      serviceId: 'global',
      targetId: 'global',
      reason: 'Updated global queue policy settings',
      details: `Max tokens: ${settings.maxActiveTokens}, Grace: ${settings.graceMinutes}m, Return ratio: 1:${settings.returningRatio}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createStudentProfile(
  uid: string,
  name: string,
  email: string,
  rollNumber: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid), {
      uid,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      rollNumber: rollNumber.trim().toUpperCase(),
      role: 'student',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'studentLimits', uid), {
      uid,
      activeServiceIds: [],
      weeklyNoShowCount: 0,
      noShowWindowStart: null,
      blockedUntil: null,
      lastJoinAt: null,
      lastCancelAt: null,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function resolveAdminLogin(
  uid: string,
  email: string,
  displayName: string
): Promise<StaffMember | null> {
  const lowerEmail = email.trim().toLowerCase();
  try {
    // 1. Check super-admin bootstrap email or superAdmins collection
    let isSuper = lowerEmail === SUPER_ADMIN_EMAIL;
    if (!isSuper) {
      const saSnap = await getDoc(doc(db, 'superAdmins', uid));
      if (saSnap.exists()) isSuper = true;
    }

    const existingStaffSnap = await getDoc(doc(db, 'staffMembers', uid));
    if (isSuper) {
      const servicesSnap = await getDocs(query(collection(db, 'services'), limit(50)));
      const allServiceIds = servicesSnap.docs.map((d) => d.id);
      const superProfile: StaffMember = {
        uid,
        email: lowerEmail,
        name: displayName || 'Super Admin',
        role: 'super_admin',
        serviceIds: allServiceIds,
        active: true,
      };
      await setDoc(doc(db, 'staffMembers', uid), {
        ...superProfile,
        createdAt: existingStaffSnap.exists()
          ? existingStaffSnap.data().createdAt
          : serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return superProfile;
    }

    // 2. Check staffInvites for pre-authorized staff email
    const inviteKey = emailToInviteKey(lowerEmail);
    const inviteSnap = await getDoc(doc(db, 'staffInvites', inviteKey));
    if (inviteSnap.exists()) {
      const invite = inviteSnap.data() as StaffInvite;
      if (invite.active) {
        const staffProfile: StaffMember = {
          uid,
          email: lowerEmail,
          name: invite.name || displayName || 'Staff Admin',
          role: 'staff',
          serviceIds: invite.serviceIds,
          active: true,
        };
        await setDoc(doc(db, 'staffMembers', uid), {
          ...staffProfile,
          createdAt: existingStaffSnap.exists()
            ? existingStaffSnap.data().createdAt
            : serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return staffProfile;
      }
    }

    if (existingStaffSnap.exists()) {
      const data = existingStaffSnap.data() as StaffMember;
      if (data.active) return data;
    }

    return null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `staffMembers/${uid}`);
  }
}

export async function joinQueueTx(
  student: UserProfile,
  service: CampusService,
  settings: GlobalSettings
): Promise<QueueToken> {
  const path = `tokens/${service.id}_join`;
  try {
    return await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'serviceCounters', service.id);
      const limitsRef = doc(db, 'studentLimits', student.uid);
      const serviceRef = doc(db, 'services', service.id);

      const [counterSnap, limitsSnap, serviceSnap] = await Promise.all([
        tx.get(counterRef),
        tx.get(limitsRef),
        tx.get(serviceRef),
      ]);

      if (!serviceSnap.exists()) throw new Error('Service does not exist.');
      const liveService = serviceSnap.data() as CampusService;
      if (liveService.status !== 'open') {
        throw new Error(`This queue is currently ${liveService.status}.`);
      }

      const limitsData = limitsSnap.exists()
        ? (limitsSnap.data() as StudentLimitState)
        : {
            uid: student.uid,
            activeServiceIds: [],
            weeklyNoShowCount: 0,
          };

      if (limitsData.blockedUntil && toMillis(limitsData.blockedUntil) > Date.now()) {
        throw new Error('Joining is temporarily blocked due to repeated unexplained no-shows.');
      }
      if (limitsData.activeServiceIds.includes(service.id)) {
        throw new Error('You already hold an active token for this service.');
      }
      if (limitsData.activeServiceIds.length >= settings.maxActiveTokens) {
        throw new Error(`You can hold at most ${settings.maxActiveTokens} active tokens at once.`);
      }

      const counterData = counterSnap.exists()
        ? (counterSnap.data() as ServiceCounter)
        : { serviceId: service.id, nextSeq: 1, regularSinceReturning: 0 };

      const seq = counterData.nextSeq;
      const tokenId = `${service.id}_${seq}`;
      const tokenNumber = formatTokenNumber(liveService.tokenPrefix, seq);
      const nowMs = Date.now();
      const todayStr = getTodayDateStr();

      const tokenPayload: QueueToken = {
        tokenId,
        serviceId: service.id,
        serviceName: liveService.name,
        tokenNumber,
        seqNumber: seq,
        studentUid: student.uid,
        studentName: student.name,
        studentRollNo: student.rollNumber,
        isWalkIn: false,
        status: 'Waiting',
        lane: 'regular',
        isCarriedOver: false,
        originalJoinDate: todayStr,
        priorityOrder: nowMs,
        deferUsed: false,
        sendBackCount: 0,
        checklistConfirmed: true,
        skippedOnce: false,
      };

      tx.update(counterRef, {
        nextSeq: seq + 1,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'tokens', tokenId), {
        ...tokenPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'services', service.id, 'slots', tokenId), {
        tokenId,
        serviceId: service.id,
        tokenNumber,
        seqNumber: seq,
        status: 'Waiting',
        lane: 'regular',
        isCarriedOver: false,
        priorityOrder: nowMs,
        updatedAt: serverTimestamp(),
      });

      tx.update(limitsRef, {
        activeServiceIds: [...limitsData.activeServiceIds, service.id],
        lastJoinAt: serverTimestamp(),
        lastJoinedTokenId: tokenId,
        updatedAt: serverTimestamp(),
      });

      return tokenPayload;
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function cancelTokenTx(uid: string, token: QueueToken): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', token.serviceId, 'slots', token.tokenId);
      const limitsRef = doc(db, 'studentLimits', uid);

      const [tokenSnap, limitsSnap] = await Promise.all([
        tx.get(tokenRef),
        tx.get(limitsRef),
      ]);
      if (!tokenSnap.exists()) throw new Error('Token not found.');
      const liveToken = tokenSnap.data() as QueueToken;
      if (['Completed', 'Cancelled', 'No-show'].includes(liveToken.status)) {
        throw new Error('Token is already closed.');
      }

      const limitsData = limitsSnap.data() as StudentLimitState;
      const nextServices = (limitsData.activeServiceIds || []).filter(
        (id) => id !== token.serviceId
      );

      tx.update(tokenRef, {
        status: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'Cancelled',
        updatedAt: serverTimestamp(),
      });
      tx.update(limitsRef, {
        activeServiceIds: nextServices,
        lastCancelAt: serverTimestamp(),
        lastCancelledTokenId: token.tokenId,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deferTokenTx(
  token: QueueToken,
  serviceSlots: QueueSlot[]
): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', token.serviceId, 'slots', token.tokenId);
      const tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists()) throw new Error('Token not found.');
      const live = tokenSnap.data() as QueueToken;
      if (live.deferUsed) throw new Error('Defer can only be used once per token.');
      if (live.status !== 'Waiting') throw new Error('Only Waiting tokens can be deferred.');

      const sameLaneWaiting = sortLaneSlots(
        serviceSlots.filter(
          (s) => s.status === 'Waiting' && s.lane === live.lane && s.isCarriedOver === live.isCarriedOver
        )
      );
      const currentIdx = sameLaneWaiting.findIndex((s) => s.tokenId === token.tokenId);
      let newPriority = live.priorityOrder + 300_000;
      if (currentIdx >= 0 && sameLaneWaiting.length > currentIdx + 1) {
        const targetIdx = Math.min(sameLaneWaiting.length - 1, currentIdx + 3);
        const afterSlot = sameLaneWaiting[targetIdx];
        const nextAfterSlot = sameLaneWaiting[targetIdx + 1];
        newPriority = nextAfterSlot
          ? (afterSlot.priorityOrder + nextAfterSlot.priorityOrder) / 2
          : afterSlot.priorityOrder + 60_000;
      }

      tx.update(tokenRef, {
        deferUsed: true,
        priorityOrder: newPriority,
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        priorityOrder: newPriority,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function readyToReturnTx(token: QueueToken): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', token.serviceId, 'slots', token.tokenId);
      const snap = await tx.get(tokenRef);
      if (!snap.exists()) throw new Error('Token not found.');
      const live = snap.data() as QueueToken;
      if (live.status !== 'On hold') {
        throw new Error('Only tokens On hold can enter the returning lane.');
      }
      if (live.correctionDeadline && toMillis(live.correctionDeadline) < Date.now()) {
        throw new Error('Correction window has expired. Please join the queue normally.');
      }
      const nowOrder = Date.now();
      tx.update(tokenRef, {
        status: 'Returning',
        lane: 'returning',
        priorityOrder: nowOrder,
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'Returning',
        lane: 'returning',
        priorityOrder: nowOrder,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function conflictAtAnotherCounterTx(
  uid: string,
  missedToken: QueueToken,
  activeCalledTokenId: string,
  settings: GlobalSettings
): Promise<void> {
  const path = `tokens/${missedToken.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const missedRef = doc(db, 'tokens', missedToken.tokenId);
      const otherRef = doc(db, 'tokens', activeCalledTokenId);
      const slotRef = doc(db, 'services', missedToken.serviceId, 'slots', missedToken.tokenId);

      const [missedSnap, otherSnap] = await Promise.all([
        tx.get(missedRef),
        tx.get(otherRef),
      ]);
      if (!missedSnap.exists() || !otherSnap.exists()) {
        throw new Error('Could not verify both tokens.');
      }
      const other = otherSnap.data() as QueueToken;
      if (other.studentUid !== uid || other.status !== 'Called') {
        throw new Error('Verification failed: your other token is not currently Called.');
      }

      const todayStr = getTodayDateStr();
      const expiresAt = Timestamp.fromMillis(
        Date.now() + settings.carryOverExpireDays * 86400_000
      );

      tx.update(missedRef, {
        status: 'Carried-over',
        isCarriedOver: true,
        carriedOverFromDate: todayStr,
        carryOverExpiresAt: expiresAt,
        conflictVerifiedTokenId: activeCalledTokenId,
        updatedAt: serverTimestamp(),
      });

      tx.update(slotRef, {
        status: 'Carried-over',
        isCarriedOver: true,
        updatedAt: serverTimestamp(),
      });

      const notifId = makeId('notif');
      tx.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: uid,
        tokenId: missedToken.tokenId,
        serviceId: missedToken.serviceId,
        type: 'carry_over',
        title: `${missedToken.tokenNumber} carried over`,
        message: `Conflict verified with ${other.tokenNumber}. Priority preserved for the next working day.`,
        read: false,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  const path = `notifications/${notifId}`;
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// ---------------------------------------------------------------------------
// Staff & Super-Admin Queue Operations (with Audit Log + Undo Snapshots)
// ---------------------------------------------------------------------------

export async function callNextTx(
  actor: StaffMember,
  service: CampusService,
  settings: GlobalSettings
): Promise<string | null> {
  const path = `serviceCounters/${service.id}`;
  try {
    return await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'serviceCounters', service.id);
      const slotsSnap = await getDocs(
        query(collection(db, 'services', service.id, 'slots'), limit(200))
      );
      const slots = slotsSnap.docs.map((d) => d.data() as QueueSlot);
      const counterSnap = await tx.get(counterRef);
      const counter = counterSnap.data() as ServiceCounter;

      const existingCalled = slots.find((s) => s.status === 'Called');
      if (existingCalled) {
        throw new Error(`Token ${existingCalled.tokenNumber} is already Called at this counter.`);
      }

      const pick = selectNextSlotToCall(
        slots,
        settings.returningRatio,
        counter?.regularSinceReturning ?? 0
      );
      if (!pick) return null;

      const tokenRef = doc(db, 'tokens', pick.slot.tokenId);
      const tokenSnap = await tx.get(tokenRef);
      if (!tokenSnap.exists()) throw new Error('Selected token no longer exists.');
      const tokenData = tokenSnap.data() as QueueToken;
      if (['Called', 'Completed', 'Cancelled', 'No-show'].includes(tokenData.status)) {
        throw new Error('Token state changed concurrently. Please try again.');
      }

      const slotRef = doc(db, 'services', service.id, 'slots', pick.slot.tokenId);

      tx.set(doc(db, 'staffUndo', service.id), {
        serviceId: service.id,
        actionType: 'CALL_NEXT',
        tokenId: tokenData.tokenId,
        prevTokenStatus: tokenData.status,
        prevLane: tokenData.lane,
        prevPriorityOrder: tokenData.priorityOrder,
        prevCounterTokenId: counter?.currentTokenId ?? null,
        prevCounterTokenNumber: counter?.currentTokenNumber ?? null,
        prevRegularSinceReturning: counter?.regularSinceReturning ?? 0,
        createdAt: serverTimestamp(),
      } as StaffUndoSnapshot);

      tx.update(tokenRef, {
        status: 'Called',
        calledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'Called',
        calledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(counterRef, {
        currentTokenId: tokenData.tokenId,
        currentTokenNumber: tokenData.tokenNumber,
        regularSinceReturning: pick.nextRegularStreak,
        updatedAt: serverTimestamp(),
      });

      if (!tokenData.isWalkIn && tokenData.studentUid !== 'walkin') {
        const notifId = makeId('notif');
        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: tokenData.studentUid,
          tokenId: tokenData.tokenId,
          serviceId: service.id,
          type: 'called',
          title: `Turn called: ${tokenData.tokenNumber}`,
          message: `Please go to ${service.counterName} within ${settings.graceMinutes} minutes.`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'CALL_NEXT',
        serviceId: service.id,
        targetId: tokenData.tokenId,
        reason: 'Called next student in queue',
        details: `Called ${tokenData.tokenNumber} (${tokenData.lane} lane)`,
        createdAt: serverTimestamp(),
      });

      return tokenData.tokenNumber;
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function completeTokenTx(
  actor: StaffMember,
  service: CampusService,
  token: QueueToken
): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', service.id, 'slots', token.tokenId);
      const serviceRef = doc(db, 'services', service.id);
      const counterRef = doc(db, 'serviceCounters', service.id);

      const [serviceSnap, counterSnap] = await Promise.all([
        tx.get(serviceRef),
        tx.get(counterRef),
      ]);
      const liveService = serviceSnap.data() as CampusService;
      const counter = counterSnap.data() as ServiceCounter;

      let limitsSnap = null;
      if (!token.isWalkIn && token.studentUid !== 'walkin') {
        limitsSnap = await tx.get(doc(db, 'studentLimits', token.studentUid));
      }

      const calledMs = toMillis(token.calledAt) || Date.now() - liveService.defaultServiceMinutes * 60_000;
      const durationMin = Math.max(
        1,
        Math.min(60, Math.round((Date.now() - calledMs) / 60_000) || liveService.defaultServiceMinutes)
      );

      const isReturning = token.lane === 'returning' || token.sendBackCount > 0;
      const recentDurations = isReturning
        ? liveService.recentDurations
        : [...liveService.recentDurations, durationMin].slice(-20);
      const returningDurations = isReturning
        ? [...liveService.returningDurations, durationMin].slice(-20)
        : liveService.returningDurations;

      const hourlyCounts = [...liveService.hourlyCounts];
      const hr = new Date().getHours();
      hourlyCounts[hr] = (hourlyCounts[hr] || 0) + 1;

      tx.set(doc(db, 'staffUndo', service.id), {
        serviceId: service.id,
        actionType: 'COMPLETE',
        tokenId: token.tokenId,
        prevTokenStatus: token.status,
        prevLane: token.lane,
        prevPriorityOrder: token.priorityOrder,
        prevCounterTokenId: counter?.currentTokenId ?? null,
        prevCounterTokenNumber: counter?.currentTokenNumber ?? null,
        prevRegularSinceReturning: counter?.regularSinceReturning ?? 0,
        createdAt: serverTimestamp(),
      });

      tx.update(tokenRef, {
        status: 'Completed',
        completedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'Completed',
        updatedAt: serverTimestamp(),
      });
      tx.update(counterRef, {
        currentTokenId: null,
        currentTokenNumber: null,
        updatedAt: serverTimestamp(),
      });
      tx.update(serviceRef, {
        recentDurations,
        returningDurations,
        medianServiceMinutes: calculateMedian(recentDurations, liveService.defaultServiceMinutes),
        returningMedianMinutes: calculateMedian(
          returningDurations,
          Math.max(1, Math.round(liveService.defaultServiceMinutes * 0.6))
        ),
        completedToday: (liveService.completedToday || 0) + 1,
        hourlyCounts,
        updatedAt: serverTimestamp(),
      });

      if (limitsSnap && limitsSnap.exists()) {
        const lData = limitsSnap.data() as StudentLimitState;
        tx.update(doc(db, 'studentLimits', token.studentUid), {
          activeServiceIds: (lData.activeServiceIds || []).filter((id) => id !== service.id),
          updatedAt: serverTimestamp(),
        });
      }

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'COMPLETE_TOKEN',
        serviceId: service.id,
        targetId: token.tokenId,
        reason: 'Service completed at counter',
        details: `Completed ${token.tokenNumber} in ~${durationMin}m`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function noShowTokenTx(
  actor: StaffMember,
  service: CampusService,
  token: QueueToken,
  settings: GlobalSettings
): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', service.id, 'slots', token.tokenId);
      const serviceRef = doc(db, 'services', service.id);
      const counterRef = doc(db, 'serviceCounters', service.id);

      const [serviceSnap, counterSnap] = await Promise.all([
        tx.get(serviceRef),
        tx.get(counterRef),
      ]);
      const liveService = serviceSnap.data() as CampusService;
      const counter = counterSnap.data() as ServiceCounter;

      let limitsSnap = null;
      if (!token.isWalkIn && token.studentUid !== 'walkin') {
        limitsSnap = await tx.get(doc(db, 'studentLimits', token.studentUid));
      }

      tx.set(doc(db, 'staffUndo', service.id), {
        serviceId: service.id,
        actionType: 'NO_SHOW',
        tokenId: token.tokenId,
        prevTokenStatus: token.status,
        prevLane: token.lane,
        prevPriorityOrder: token.priorityOrder,
        prevCounterTokenId: counter?.currentTokenId ?? null,
        prevCounterTokenNumber: counter?.currentTokenNumber ?? null,
        prevRegularSinceReturning: counter?.regularSinceReturning ?? 0,
        createdAt: serverTimestamp(),
      });

      tx.update(tokenRef, {
        status: 'No-show',
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'No-show',
        updatedAt: serverTimestamp(),
      });
      tx.update(counterRef, {
        currentTokenId: null,
        currentTokenNumber: null,
        updatedAt: serverTimestamp(),
      });
      tx.update(serviceRef, {
        noShowToday: (liveService.noShowToday || 0) + 1,
        updatedAt: serverTimestamp(),
      });

      if (limitsSnap && limitsSnap.exists()) {
        const lData = limitsSnap.data() as StudentLimitState;
        const weekAgo = Date.now() - 7 * 86400_000;
        const windowValid =
          lData.noShowWindowStart && toMillis(lData.noShowWindowStart) > weekAgo;
        const newStrikes = windowValid ? (lData.weeklyNoShowCount || 0) + 1 : 1;
        const shouldBlock = newStrikes >= settings.noShowWeeklyLimit;
        tx.update(doc(db, 'studentLimits', token.studentUid), {
          activeServiceIds: (lData.activeServiceIds || []).filter((id) => id !== service.id),
          weeklyNoShowCount: newStrikes,
          noShowWindowStart: windowValid ? lData.noShowWindowStart : serverTimestamp(),
          blockedUntil: shouldBlock
            ? Timestamp.fromMillis(Date.now() + settings.noShowBlockHours * 3600_000)
            : lData.blockedUntil ?? null,
          updatedAt: serverTimestamp(),
        });

        const notifId = makeId('notif');
        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: token.studentUid,
          tokenId: token.tokenId,
          serviceId: service.id,
          type: 'info',
          title: `${token.tokenNumber} marked No-show`,
          message: shouldBlock
            ? `2 unexplained no-shows this week. Joining is paused for ${settings.noShowBlockHours} hours.`
            : 'Missed turn without conflict verification.',
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'MARK_NO_SHOW',
        serviceId: service.id,
        targetId: token.tokenId,
        reason: 'Student did not arrive within grace window',
        details: `Marked ${token.tokenNumber} as No-show`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function skipTokenTx(
  actor: StaffMember,
  service: CampusService,
  token: QueueToken,
  settings: GlobalSettings
): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', service.id, 'slots', token.tokenId);
      const counterRef = doc(db, 'serviceCounters', service.id);
      const counterSnap = await tx.get(counterRef);
      const counter = counterSnap.data() as ServiceCounter;

      const recallMs = Date.now() + settings.graceMinutes * 60_000;
      const bumpedOrder = Date.now() + 180_000;

      tx.set(doc(db, 'staffUndo', service.id), {
        serviceId: service.id,
        actionType: 'SKIP',
        tokenId: token.tokenId,
        prevTokenStatus: token.status,
        prevLane: token.lane,
        prevPriorityOrder: token.priorityOrder,
        prevCounterTokenId: counter?.currentTokenId ?? null,
        prevCounterTokenNumber: counter?.currentTokenNumber ?? null,
        prevRegularSinceReturning: counter?.regularSinceReturning ?? 0,
        createdAt: serverTimestamp(),
      });

      tx.update(tokenRef, {
        status: 'Waiting',
        skippedOnce: true,
        recallUntil: Timestamp.fromMillis(recallMs),
        priorityOrder: bumpedOrder,
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'Waiting',
        priorityOrder: bumpedOrder,
        updatedAt: serverTimestamp(),
      });
      tx.update(counterRef, {
        currentTokenId: null,
        currentTokenNumber: null,
        updatedAt: serverTimestamp(),
      });

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'SKIP_RECALL_WINDOW',
        serviceId: service.id,
        targetId: token.tokenId,
        reason: 'Temporarily skipped; short recall window opened',
        details: `Skipped ${token.tokenNumber}; recall window ${settings.graceMinutes}m`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function recallTokenTx(
  actor: StaffMember,
  service: CampusService,
  token: QueueToken,
  settings: GlobalSettings
): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'serviceCounters', service.id);
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', service.id, 'slots', token.tokenId);
      const counterSnap = await tx.get(counterRef);
      const counter = counterSnap.data() as ServiceCounter;
      if (counter?.currentTokenId && counter.currentTokenId !== token.tokenId) {
        throw new Error(`Finish or skip ${counter.currentTokenNumber} before recalling.`);
      }

      tx.update(tokenRef, {
        status: 'Called',
        calledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'Called',
        calledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(counterRef, {
        currentTokenId: token.tokenId,
        currentTokenNumber: token.tokenNumber,
        updatedAt: serverTimestamp(),
      });

      if (!token.isWalkIn && token.studentUid !== 'walkin') {
        const notifId = makeId('notif');
        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: token.studentUid,
          tokenId: token.tokenId,
          serviceId: service.id,
          type: 'called',
          title: `Recalled: ${token.tokenNumber}`,
          message: `Counter is calling you again at ${service.counterName} (${settings.graceMinutes}m grace).`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'RECALL_TOKEN',
        serviceId: service.id,
        targetId: token.tokenId,
        reason: 'Recalled skipped student',
        details: `Recalled ${token.tokenNumber} to counter`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function sendBackForCorrectionTx(
  actor: StaffMember,
  service: CampusService,
  token: QueueToken,
  reason: string,
  note: string,
  settings: GlobalSettings
): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  if (!reason.trim()) throw new Error('Correction reason is required.');
  if (token.sendBackCount >= 2) {
    throw new Error('This token has already been sent back twice. Student must take a new token.');
  }

  try {
    await runTransaction(db, async (tx) => {
      const tokenRef = doc(db, 'tokens', token.tokenId);
      const slotRef = doc(db, 'services', service.id, 'slots', token.tokenId);
      const counterRef = doc(db, 'serviceCounters', service.id);
      const counterSnap = await tx.get(counterRef);
      const counter = counterSnap.data() as ServiceCounter;

      const deadlineMs = Date.now() + settings.correctionWindowDays * 86400_000;

      tx.set(doc(db, 'staffUndo', service.id), {
        serviceId: service.id,
        actionType: 'SEND_BACK',
        tokenId: token.tokenId,
        prevTokenStatus: token.status,
        prevLane: token.lane,
        prevPriorityOrder: token.priorityOrder,
        prevCounterTokenId: counter?.currentTokenId ?? null,
        prevCounterTokenNumber: counter?.currentTokenNumber ?? null,
        prevRegularSinceReturning: counter?.regularSinceReturning ?? 0,
        createdAt: serverTimestamp(),
      });

      tx.update(tokenRef, {
        status: 'On hold',
        sendBackCount: (token.sendBackCount || 0) + 1,
        correctionReason: reason.trim(),
        correctionNote: note.trim() || reason.trim(),
        correctionDeadline: Timestamp.fromMillis(deadlineMs),
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: 'On hold',
        updatedAt: serverTimestamp(),
      });
      tx.update(counterRef, {
        currentTokenId: null,
        currentTokenNumber: null,
        updatedAt: serverTimestamp(),
      });

      if (!token.isWalkIn && token.studentUid !== 'walkin') {
        const notifId = makeId('notif');
        tx.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: token.studentUid,
          tokenId: token.tokenId,
          serviceId: service.id,
          type: 'on_hold',
          title: `Correction needed: ${token.tokenNumber}`,
          message: `${reason.trim()}${note.trim() ? ` — ${note.trim()}` : ''}`,
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'SEND_BACK_CORRECTION',
        serviceId: service.id,
        targetId: token.tokenId,
        reason: reason.trim(),
        details: `${token.tokenNumber} placed On hold (${note.trim() || 'No extra note'})`,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function extendCorrectionWindowTx(
  actor: StaffMember,
  service: CampusService,
  token: QueueToken,
  extraDays = 1
): Promise<void> {
  const path = `tokens/${token.tokenId}`;
  try {
    const baseMs = Math.max(Date.now(), toMillis(token.correctionDeadline) || Date.now());
    const extendedMs = baseMs + extraDays * 86400_000;
    const batch = writeBatch(db);
    batch.update(doc(db, 'tokens', token.tokenId), {
      correctionDeadline: Timestamp.fromMillis(extendedMs),
      updatedAt: serverTimestamp(),
    });
    if (!token.isWalkIn && token.studentUid !== 'walkin') {
      const notifId = makeId('notif');
      batch.set(doc(db, 'notifications', notifId), {
        id: notifId,
        recipientUid: token.studentUid,
        tokenId: token.tokenId,
        serviceId: service.id,
        type: 'info',
        title: `Correction window extended: ${token.tokenNumber}`,
        message: `Staff extended your correction window by ${extraDays} day(s).`,
        read: false,
        createdAt: serverTimestamp(),
      });
    }
    const logId = makeId('audit');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'EXTEND_CORRECTION_WINDOW',
      serviceId: service.id,
      targetId: token.tokenId,
      reason: `Extended correction window by ${extraDays} day(s)`,
      details: `Extended deadline for ${token.tokenNumber}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function addWalkInTx(
  actor: StaffMember,
  service: CampusService,
  studentName: string
): Promise<string> {
  const path = `tokens/${service.id}_walkin`;
  try {
    return await runTransaction(db, async (tx) => {
      const counterRef = doc(db, 'serviceCounters', service.id);
      const counterSnap = await tx.get(counterRef);
      const counter = counterSnap.data() as ServiceCounter;
      const seq = counter?.nextSeq || 1;
      const tokenId = `${service.id}_${seq}`;
      const tokenNumber = formatTokenNumber(service.tokenPrefix, seq);
      const nowMs = Date.now();

      tx.update(counterRef, {
        nextSeq: seq + 1,
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'tokens', tokenId), {
        tokenId,
        serviceId: service.id,
        serviceName: service.name,
        tokenNumber,
        seqNumber: seq,
        studentUid: 'walkin',
        studentName: studentName.trim(),
        studentRollNo: 'Walk-in',
        isWalkIn: true,
        status: 'Waiting',
        lane: 'regular',
        isCarriedOver: false,
        originalJoinDate: getTodayDateStr(),
        priorityOrder: nowMs,
        deferUsed: false,
        sendBackCount: 0,
        checklistConfirmed: true,
        skippedOnce: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.set(doc(db, 'services', service.id, 'slots', tokenId), {
        tokenId,
        serviceId: service.id,
        tokenNumber,
        seqNumber: seq,
        status: 'Waiting',
        lane: 'regular',
        isCarriedOver: false,
        priorityOrder: nowMs,
        updatedAt: serverTimestamp(),
      });

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'ADD_WALK_IN',
        serviceId: service.id,
        targetId: tokenId,
        reason: 'Issued walk-in counter token',
        details: `Issued ${tokenNumber} for walk-in ${studentName.trim()}`,
        createdAt: serverTimestamp(),
      });

      return tokenNumber;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function undoLastActionTx(
  actor: StaffMember,
  service: CampusService
): Promise<string> {
  const path = `staffUndo/${service.id}`;
  try {
    return await runTransaction(db, async (tx) => {
      const undoRef = doc(db, 'staffUndo', service.id);
      const undoSnap = await tx.get(undoRef);
      if (!undoSnap.exists()) {
        throw new Error('No recent action available to undo for this service.');
      }
      const snap = undoSnap.data() as StaffUndoSnapshot;
      const tokenRef = doc(db, 'tokens', snap.tokenId);
      const slotRef = doc(db, 'services', service.id, 'slots', snap.tokenId);
      const counterRef = doc(db, 'serviceCounters', service.id);

      const tokenSnap = await tx.get(tokenRef);
      const tokenData = tokenSnap.data() as QueueToken;

      tx.update(tokenRef, {
        status: snap.prevTokenStatus,
        lane: snap.prevLane,
        priorityOrder: snap.prevPriorityOrder,
        updatedAt: serverTimestamp(),
      });
      tx.update(slotRef, {
        status: snap.prevTokenStatus,
        lane: snap.prevLane,
        priorityOrder: snap.prevPriorityOrder,
        updatedAt: serverTimestamp(),
      });
      tx.update(counterRef, {
        currentTokenId: snap.prevCounterTokenId ?? null,
        currentTokenNumber: snap.prevCounterTokenNumber ?? null,
        regularSinceReturning: snap.prevRegularSinceReturning,
        updatedAt: serverTimestamp(),
      });

      if (
        (snap.actionType === 'COMPLETE' || snap.actionType === 'NO_SHOW') &&
        tokenData &&
        !tokenData.isWalkIn &&
        tokenData.studentUid !== 'walkin'
      ) {
        const limRef = doc(db, 'studentLimits', tokenData.studentUid);
        const limSnap = await tx.get(limRef);
        if (limSnap.exists()) {
          const lim = limSnap.data() as StudentLimitState;
          const nextActive = lim.activeServiceIds.includes(service.id)
            ? lim.activeServiceIds
            : [...lim.activeServiceIds, service.id];
          tx.update(limRef, {
            activeServiceIds: nextActive,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.delete(undoRef);

      const logId = makeId('audit');
      tx.set(doc(db, 'auditLogs', logId), {
        id: logId,
        actorUid: actor.uid,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'UNDO_LAST_ACTION',
        serviceId: service.id,
        targetId: snap.tokenId,
        reason: `Reverted ${snap.actionType}`,
        details: `Restored ${tokenData?.tokenNumber || snap.tokenId} to ${snap.prevTokenStatus}`,
        createdAt: serverTimestamp(),
      });

      return tokenData?.tokenNumber || snap.tokenId;
    });
  } catch (err) {
    if (err instanceof Error && !err.message.toLowerCase().includes('permission')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleServiceStatusTx(
  actor: StaffMember,
  service: CampusService,
  nextStatus: ServiceStatus,
  settings: GlobalSettings
): Promise<number> {
  const path = `services/${service.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'services', service.id), {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });

    let carriedCount = 0;
    const tokensSnap = await getDocs(
      query(collection(db, 'tokens'), where('serviceId', '==', service.id), limit(200))
    );
    const todayStr = getTodayDateStr();
    const expireTs = Timestamp.fromMillis(
      Date.now() + settings.carryOverExpireDays * 86400_000
    );

    for (const d of tokensSnap.docs) {
      const t = d.data() as QueueToken;
      if (nextStatus === 'closed' && t.status === 'Waiting') {
        carriedCount += 1;
        batch.update(doc(db, 'tokens', t.tokenId), {
          status: 'Carried-over',
          isCarriedOver: true,
          carriedOverFromDate: todayStr,
          carryOverExpiresAt: expireTs,
          updatedAt: serverTimestamp(),
        });
        batch.update(doc(db, 'services', service.id, 'slots', t.tokenId), {
          status: 'Carried-over',
          isCarriedOver: true,
          updatedAt: serverTimestamp(),
        });
        if (!t.isWalkIn && t.studentUid !== 'walkin') {
          const notifId = makeId('notif');
          batch.set(doc(db, 'notifications', notifId), {
            id: notifId,
            recipientUid: t.studentUid,
            tokenId: t.tokenId,
            serviceId: service.id,
            type: 'carry_over',
            title: `${t.tokenNumber} carried over to tomorrow`,
            message: `${service.name} closed for today. Your original priority is saved for the next working day.`,
            read: false,
            createdAt: serverTimestamp(),
          });
        }
      } else if ((nextStatus === 'paused' || nextStatus === 'closed') && !t.isWalkIn && t.studentUid !== 'walkin' && ['Waiting', 'Returning', 'Carried-over'].includes(t.status)) {
        const notifId = makeId('notif');
        batch.set(doc(db, 'notifications', notifId), {
          id: notifId,
          recipientUid: t.studentUid,
          tokenId: t.tokenId,
          serviceId: service.id,
          type: 'queue_status',
          title: `${service.name} is now ${nextStatus}`,
          message:
            nextStatus === 'paused'
              ? 'Queue is paused; wait time is frozen until resumed.'
              : 'Queue closed for today.',
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    }

    const logId = makeId('audit');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      action: `SET_QUEUE_${nextStatus.toUpperCase()}`,
      serviceId: service.id,
      targetId: service.id,
      reason: `Changed service status to ${nextStatus}`,
      details:
        nextStatus === 'closed'
          ? `Closed queue and carried over ${carriedCount} waiting token(s)`
          : `Set ${service.name} to ${nextStatus}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return carriedCount;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function saveServiceTx(
  actor: StaffMember,
  service: CampusService,
  isNew: boolean
): Promise<void> {
  const path = `services/${service.id}`;
  try {
    const batch = writeBatch(db);
    if (isNew) {
      batch.set(doc(db, 'services', service.id), {
        ...service,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'serviceCounters', service.id), {
        serviceId: service.id,
        nextSeq: 1,
        currentTokenId: null,
        currentTokenNumber: null,
        regularSinceReturning: 0,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(doc(db, 'services', service.id), {
        name: service.name,
        department: service.department,
        counterName: service.counterName,
        tokenPrefix: service.tokenPrefix,
        defaultServiceMinutes: service.defaultServiceMinutes,
        closingTime: service.closingTime,
        deadline: service.deadline,
        checklist: service.checklist,
        updatedAt: serverTimestamp(),
      });
    }

    const logId = makeId('audit');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      action: isNew ? 'CREATE_SERVICE' : 'UPDATE_SERVICE',
      serviceId: service.id,
      targetId: service.id,
      reason: isNew ? 'Created new campus counter service' : 'Updated service details',
      details: `${service.name} (${service.tokenPrefix}-001, closes ${service.closingTime})`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function createStaffInviteTx(
  actor: StaffMember,
  email: string,
  name: string,
  serviceIds: string[]
): Promise<void> {
  const inviteKey = emailToInviteKey(email);
  const path = `staffInvites/${inviteKey}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'staffInvites', inviteKey), {
      inviteKey,
      email: email.trim().toLowerCase(),
      name: name.trim(),
      serviceIds,
      active: true,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const logId = makeId('audit');
    batch.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'CREATE_STAFF_INVITE',
      serviceId: 'admin',
      targetId: inviteKey,
      reason: 'Assigned staff admin to services',
      details: `Invited ${email.trim().toLowerCase()} for [${serviceIds.join(', ')}]`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function removeStaffAccessTx(
  actor: StaffMember,
  inviteKey: string,
  staffUid?: string
): Promise<void> {
  const path = `staffInvites/${inviteKey}`;
  try {
    await deleteDoc(doc(db, 'staffInvites', inviteKey));
    if (staffUid) {
      await deleteDoc(doc(db, 'staffMembers', staffUid));
    }
    const logId = makeId('audit');
    await setDoc(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'REVOKE_STAFF_ACCESS',
      serviceId: 'admin',
      targetId: inviteKey,
      reason: 'Removed staff admin access',
      details: `Revoked staff invite ${inviteKey}`,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function seedDemoCampusData(actor: StaffMember): Promise<void> {
  const path = 'services/seed';
  try {
    const demo = buildDemoCampusState();

    // Batch 1: settings, services, counters, and staff invites must exist before tokens
    const batch1 = writeBatch(db);
    batch1.set(doc(db, 'appSettings', 'global'), {
      ...demo.settings,
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });

    for (const s of demo.services) {
      batch1.set(doc(db, 'services', s.id), {
        ...s,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const ctr = demo.counters[s.id];
      batch1.set(doc(db, 'serviceCounters', s.id), {
        ...ctr,
        updatedAt: serverTimestamp(),
      });
    }

    for (const inv of demo.staffInvites) {
      batch1.set(doc(db, 'staffInvites', inv.inviteKey), {
        ...inv,
        createdBy: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch1.commit();

    // Batch 2: sample tokens, anonymous slots, and audit log
    const batch2 = writeBatch(db);
    for (const t of demo.tokens.slice(0, 8)) {
      const tokenForDb = {
        ...t,
        studentUid: t.studentUid.startsWith('demo_student_') ? 'walkin_demo_' + t.studentRollNo : t.studentUid,
        isWalkIn: true,
        carryOverExpiresAt: t.carryOverExpiresAt ? Timestamp.fromMillis(Number(t.carryOverExpiresAt)) : null,
        correctionDeadline: t.correctionDeadline ? Timestamp.fromMillis(Number(t.correctionDeadline)) : null,
        calledAt: t.calledAt ? Timestamp.fromMillis(Number(t.calledAt)) : null,
        completedAt: t.completedAt ? Timestamp.fromMillis(Number(t.completedAt)) : null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      batch2.set(doc(db, 'tokens', t.tokenId), tokenForDb);
      batch2.set(doc(db, 'services', t.serviceId, 'slots', t.tokenId), {
        tokenId: t.tokenId,
        serviceId: t.serviceId,
        tokenNumber: t.tokenNumber,
        seqNumber: t.seqNumber,
        status: t.status,
        lane: t.lane,
        isCarriedOver: t.isCarriedOver,
        priorityOrder: t.priorityOrder,
        calledAt: t.calledAt ? Timestamp.fromMillis(Number(t.calledAt)) : null,
        updatedAt: serverTimestamp(),
      });
    }

    const logId = makeId('audit');
    batch2.set(doc(db, 'auditLogs', logId), {
      id: logId,
      actorUid: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'SEED_CAMPUS_DEMO',
      serviceId: 'global',
      targetId: 'demo',
      reason: 'Seeded initial 5 campus services and sample tokens',
      details: 'Populated 5 services, 2 staff invites, and sample carried-over/on-hold tokens.',
      createdAt: serverTimestamp(),
    });

    await batch2.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchAuditLogs(serviceIds: string[], isSuper: boolean): Promise<AuditLogEntry[]> {
  const path = 'auditLogs';
  try {
    if (!isSuper && serviceIds.length === 0) return [];
    const q = isSuper
      ? query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(60))
      : query(
          collection(db, 'auditLogs'),
          where('serviceId', 'in', serviceIds.slice(0, 10)),
          limit(60)
        );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data() as AuditLogEntry);
    return rows.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
