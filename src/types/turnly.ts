export type UserRole = 'student' | 'staff' | 'super_admin';

export type ServiceStatus = 'open' | 'paused' | 'closed';

export type TokenStatus =
  | 'Waiting'
  | 'Called'
  | 'Completed'
  | 'Cancelled'
  | 'No-show'
  | 'Carried-over'
  | 'On hold'
  | 'Returning';

export type QueueLane = 'regular' | 'returning';

export type NotificationType =
  | 'approaching'
  | 'called'
  | 'estimate_change'
  | 'queue_status'
  | 'carry_over'
  | 'on_hold'
  | 'expiring'
  | 'info';

export const CORRECTION_REASONS = [
  'Missing income certificate',
  'Unsigned faculty / HOD approval',
  'Incomplete fee receipt',
  'Mismatched roll number or ID',
  'Missing semester grade sheet',
  'Other document correction',
] as const;

export const VALIDATION_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ROLL_PATTERN: /^[a-zA-Z0-9_-]+$/,
  PREFIX_PATTERN: /^[A-Z]{1,3}$/,
  CLOSING_TIME_PATTERN: /^([01][0-9]|2[0-3]):[0-5][0-9]$/,
  NAME_MIN: 2,
  NAME_MAX: 80,
  ROLL_MIN: 2,
  ROLL_MAX: 30,
  NOTE_MAX: 240,
  REASON_MAX: 60,
} as const;

export interface GlobalSettings {
  maxActiveTokens: number;
  graceMinutes: number;
  returningRatio: number;
  carryOverExpireDays: number;
  correctionWindowDays: number;
  noShowWeeklyLimit: number;
  noShowBlockHours: number;
  historyRetentionDays: number;
  joinCutoffMinutesBeforeClose: number;
  updatedAt?: unknown;
  updatedBy?: string;
}

export const DEFAULT_GLOBAL_SETTINGS: GlobalSettings = {
  maxActiveTokens: 3,
  graceMinutes: 5,
  returningRatio: 3,
  carryOverExpireDays: 3,
  correctionWindowDays: 1,
  noShowWeeklyLimit: 2,
  noShowBlockHours: 24,
  historyRetentionDays: 90,
  joinCutoffMinutesBeforeClose: 15,
};

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  rollNumber: string;
  role: 'student';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentLimitState {
  uid: string;
  activeServiceIds: string[];
  weeklyNoShowCount: number;
  noShowWindowStart?: unknown;
  blockedUntil?: unknown;
  lastJoinAt?: unknown;
  lastCancelAt?: unknown;
  lastJoinedTokenId?: string | null;
  lastCancelledTokenId?: string | null;
  updatedAt?: unknown;
}

export interface StaffInvite {
  inviteKey: string;
  email: string;
  name: string;
  serviceIds: string[];
  active: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffMember {
  uid: string;
  email: string;
  name: string;
  role: 'staff' | 'super_admin';
  serviceIds: string[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CampusService {
  id: string;
  name: string;
  department: string;
  counterName: string;
  tokenPrefix: string;
  status: ServiceStatus;
  defaultServiceMinutes: number;
  medianServiceMinutes: number;
  returningMedianMinutes: number;
  recentDurations: number[];
  returningDurations: number[];
  closingTime: string;
  deadline: string;
  checklist: string[];
  completedToday: number;
  cancelledToday: number;
  noShowToday: number;
  hourlyCounts: number[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceCounter {
  serviceId: string;
  nextSeq: number;
  currentTokenId?: string | null;
  currentTokenNumber?: string | null;
  regularSinceReturning: number;
  updatedAt?: unknown;
}

export interface QueueSlot {
  tokenId: string;
  serviceId: string;
  tokenNumber: string;
  seqNumber: number;
  status: TokenStatus;
  lane: QueueLane;
  isCarriedOver: boolean;
  priorityOrder: number;
  calledAt?: unknown;
  updatedAt?: unknown;
}

export interface QueueToken {
  tokenId: string;
  serviceId: string;
  serviceName: string;
  tokenNumber: string;
  seqNumber: number;
  studentUid: string;
  studentName: string;
  studentRollNo: string;
  isWalkIn: boolean;
  status: TokenStatus;
  lane: QueueLane;
  isCarriedOver: boolean;
  originalJoinDate: string;
  carriedOverFromDate?: string | null;
  carryOverExpiresAt?: unknown;
  priorityOrder: number;
  deferUsed: boolean;
  sendBackCount: number;
  correctionReason?: string | null;
  correctionNote?: string | null;
  correctionDeadline?: unknown;
  checklistConfirmed: boolean;
  calledAt?: unknown;
  completedAt?: unknown;
  skippedOnce: boolean;
  recallUntil?: unknown;
  conflictVerifiedTokenId?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StudentNotification {
  id: string;
  recipientUid: string;
  tokenId: string;
  serviceId: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: 'staff' | 'super_admin';
  action: string;
  serviceId: string;
  targetId?: string | null;
  reason: string;
  details: string;
  createdAt?: unknown;
}

export interface StaffUndoSnapshot {
  serviceId: string;
  actionType: string;
  tokenId: string;
  prevTokenStatus: TokenStatus;
  prevLane: QueueLane;
  prevPriorityOrder: number;
  prevCounterTokenId?: string | null;
  prevCounterTokenNumber?: string | null;
  prevRegularSinceReturning: number;
  createdAt?: unknown;
}

export interface TokenComputedInsight {
  token: QueueToken;
  service: CampusService | undefined;
  position: number | null;
  peopleAhead: number;
  carriedOverAhead: number;
  returningAhead: number;
  nowServingNumber: string | null;
  etaMin: number;
  etaMax: number;
  etaRangeLabel: string;
  willExceedClosing: boolean;
  urgencyScore: number;
  recommendationNote: string;
}

export interface ConflictWarning {
  tokenA: TokenComputedInsight;
  tokenB: TokenComputedInsight;
  type: 'simultaneous_call' | 'overlapping_eta';
  suggestedDeferTokenId: string;
  reason: string;
}

export const ACTIVE_TOKEN_STATUSES: TokenStatus[] = [
  'Waiting',
  'Called',
  'Carried-over',
  'On hold',
  'Returning',
];
