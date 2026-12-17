import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  SUPER_ADMIN_EMAIL,
  testConnection,
} from '../lib/firebase';
import { buildDemoCampusState, DemoCampusState } from '../lib/demoSeed';
import {
  calculateMedian,
  formatTokenNumber,
  getTodayDateStr,
  selectNextSlotToCall,
  sortLaneSlots,
  toMillis,
} from '../lib/queueEngine';
import * as fsService from '../services/firestoreService';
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
  UserRole,
} from '../types/turnly';

export type AppMode = 'firebase' | 'demo';
export type AuthPortalView =
  | 'landing'
  | 'how_it_works'
  | 'fairness_rules'
  | 'student_auth'
  | 'admin_auth';

interface TurnlyContextValue {
  mode: AppMode;
  authView: AuthPortalView;
  setAuthView: (view: AuthPortalView) => void;
  theme: 'light' | 'dark';
  toggleTheme: () => void;

  // Auth state
  authReady: boolean;
  firebaseUser: User | null;
  activeRole: UserRole | null;
  studentProfile: UserProfile | null;
  studentLimits: StudentLimitState | null;
  staffProfile: StaffMember | null;
  needsStudentOnboarding: boolean;
  authError: string | null;
  clearAuthError: () => void;

  // Auth actions
  signInStudentGoogle: () => Promise<void>;
  signInStudentEmail: (email: string, password: string, isSignUp: boolean, name?: string, rollNumber?: string) => Promise<void>;
  completeStudentOnboarding: (name: string, rollNumber: string) => Promise<void>;
  signInAdminGoogle: () => Promise<void>;
  signInAdminEmail: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;

  // Demo Sandbox controls
  enterDemoMode: (personaUid?: string) => void;
  exitDemoMode: () => void;
  switchDemoPersona: (personaUid: string) => void;
  demoState: DemoCampusState;

  // Live Campus Data (from Firestore in firebase mode, or DemoState in demo mode)
  settings: GlobalSettings;
  services: CampusService[];
  countersByService: Record<string, ServiceCounter>;
  slotsByService: Record<string, QueueSlot[]>;
  tokens: QueueToken[];
  notifications: StudentNotification[];
  auditLogs: AuditLogEntry[];
  staffInvites: StaffInvite[];
  staffMembers: StaffMember[];

  // Student Queue Actions
  joinQueue: (service: CampusService) => Promise<QueueToken>;
  cancelToken: (token: QueueToken) => Promise<void>;
  deferToken: (token: QueueToken) => Promise<void>;
  markReadyToReturn: (token: QueueToken) => Promise<void>;
  reportCounterConflict: (missedToken: QueueToken, activeCalledTokenId: string) => Promise<void>;
  markNotifRead: (notifId: string) => Promise<void>;

  // Admin / Staff Queue Actions
  callNext: (service: CampusService) => Promise<string | null>;
  completeToken: (service: CampusService, token: QueueToken) => Promise<void>;
  markNoShow: (service: CampusService, token: QueueToken) => Promise<void>;
  skipToken: (service: CampusService, token: QueueToken) => Promise<void>;
  recallToken: (service: CampusService, token: QueueToken) => Promise<void>;
  sendBackCorrection: (service: CampusService, token: QueueToken, reason: string, note: string) => Promise<void>;
  extendCorrectionWindow: (service: CampusService, token: QueueToken) => Promise<void>;
  addWalkIn: (service: CampusService, name: string) => Promise<string>;
  undoLastAction: (service: CampusService) => Promise<string>;
  setServiceStatus: (service: CampusService, status: ServiceStatus) => Promise<number>;
  saveService: (service: CampusService, isNew: boolean) => Promise<void>;
  inviteStaff: (email: string, name: string, serviceIds: string[]) => Promise<void>;
  revokeStaff: (inviteKey: string, staffUid?: string) => Promise<void>;
  updateGlobalSettings: (next: GlobalSettings) => Promise<void>;
  seedDemoIntoFirestore: () => Promise<void>;
  refreshAuditLogs: () => Promise<void>;
}

const TurnlyContext = createContext<TurnlyContextValue | null>(null);

export function useTurnly() {
  const ctx = useContext(TurnlyContext);
  if (!ctx) throw new Error('useTurnly must be used inside TurnlyProvider');
  return ctx;
}

export function TurnlyProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<AppMode>('firebase');
  const [authView, setAuthView] = useState<AuthPortalView>('landing');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('turnly_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  // Apply theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('turnly_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'light' ? 'dark' : 'light'));
  }, []);

  // Firebase Auth & Role states
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [portalIntent, setPortalIntent] = useState<'student' | 'admin'>(() => {
    return localStorage.getItem('turnly_portal_intent') === 'admin' ? 'admin' : 'student';
  });
  const [activeRole, setActiveRole] = useState<UserRole | null>(null);
  const [studentProfile, setStudentProfile] = useState<UserProfile | null>(null);
  const [studentLimits, setStudentLimits] = useState<StudentLimitState | null>(null);
  const [staffProfile, setStaffProfile] = useState<StaffMember | null>(null);
  const [needsStudentOnboarding, setNeedsStudentOnboarding] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Live Firestore collections
  const [settings, setSettings] = useState<GlobalSettings>(DEFAULT_GLOBAL_SETTINGS);
  const [services, setServices] = useState<CampusService[]>([]);
  const [countersByService, setCountersByService] = useState<Record<string, ServiceCounter>>({});
  const [slotsByService, setSlotsByService] = useState<Record<string, QueueSlot[]>>({});
  const [tokens, setTokens] = useState<QueueToken[]>([]);
  const [notifications, setNotifications] = useState<StudentNotification[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [staffInvites, setStaffInvites] = useState<StaffInvite[]>([]);
  const [staffMembers, setStaffMembers] = useState<StaffMember[]>([]);

  // Demo Sandbox state
  const [demoState, setDemoState] = useState<DemoCampusState>(() => buildDemoCampusState());
  const [demoPersonaUid, setDemoPersonaUid] = useState<string>('demo_student_1');
  const [demoUndoByService, setDemoUndoByService] = useState<Record<string, StaffUndoSnapshot>>({});

  // Boot connection probe
  useEffect(() => {
    testConnection();
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setActiveRole(null);
        setStudentProfile(null);
        setStudentLimits(null);
        setStaffProfile(null);
        setNeedsStudentOnboarding(false);
        setAuthReady(true);
        return;
      }

      if (mode === 'demo') {
        setAuthReady(true);
        return;
      }

      try {
        const intent = localStorage.getItem('turnly_portal_intent') === 'admin' ? 'admin' : 'student';
        if (intent === 'admin') {
          const staff = await fsService.resolveAdminLogin(
            user.uid,
            user.email || '',
            user.displayName || 'Campus Staff'
          );
          if (!staff) {
            setAuthError(
              'Access denied: This account is not registered as Staff or Super-Admin. Students must use the Student Login page.'
            );
            await signOut(auth);
            setAuthReady(true);
            return;
          }
          setStaffProfile(staff);
          setActiveRole(staff.role);
          setStudentProfile(null);
          setNeedsStudentOnboarding(false);
        } else {
          // Student portal: never elevates to admin even if email is staff/super-admin
          const profile = await fsService.getUserProfile(user.uid);
          if (!profile) {
            setNeedsStudentOnboarding(true);
            setActiveRole(null);
          } else {
            setStudentProfile(profile);
            setActiveRole('student');
            setNeedsStudentOnboarding(false);
          }
          setStaffProfile(null);
        }
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify account role.');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [mode, portalIntent]);

  // Live Firestore subscriptions (strictly gated on authReady && firebaseUser && mode === 'firebase' && activeRole)
  useEffect(() => {
    if (mode !== 'firebase' || !authReady || !firebaseUser || !activeRole) return;

    const unsubs: Array<() => void> = [];

    // 1. Global settings
    unsubs.push(
      onSnapshot(
        doc(db, 'appSettings', 'global'),
        (snap) => {
          if (snap.exists()) setSettings(snap.data() as GlobalSettings);
        },
        (err) => {
          console.warn('Settings read fallback to defaults:', err.message);
        }
      )
    );

    // 2. Services
    unsubs.push(
      onSnapshot(
        query(collection(db, 'services'), limit(50)),
        (snap) => {
          const list = snap.docs.map((d) => d.data() as CampusService);
          setServices(list.sort((a, b) => a.name.localeCompare(b.name)));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'services')
      )
    );

    // 3. Service Counters
    unsubs.push(
      onSnapshot(
        query(collection(db, 'serviceCounters'), limit(50)),
        (snap) => {
          const map: Record<string, ServiceCounter> = {};
          snap.docs.forEach((d) => {
            map[d.id] = d.data() as ServiceCounter;
          });
          setCountersByService(map);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'serviceCounters')
      )
    );

    // 4. Role-scoped tokens & limits / notifications
    if (activeRole === 'student') {
      unsubs.push(
        onSnapshot(
          doc(db, 'studentLimits', firebaseUser.uid),
          (snap) => {
            if (snap.exists()) setStudentLimits(snap.data() as StudentLimitState);
          },
          (err) => handleFirestoreError(err, OperationType.GET, `studentLimits/${firebaseUser.uid}`)
        )
      );

      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'tokens'),
            where('studentUid', '==', firebaseUser.uid),
            limit(60)
          ),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as QueueToken);
            setTokens(list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tokens')
        )
      );

      unsubs.push(
        onSnapshot(
          query(
            collection(db, 'notifications'),
            where('recipientUid', '==', firebaseUser.uid),
            limit(40)
          ),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as StudentNotification);
            setNotifications(list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
        )
      );
    } else if (activeRole === 'super_admin') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'tokens'), limit(200)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as QueueToken);
            setTokens(list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tokens')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'staffInvites'), limit(50)),
          (snap) => setStaffInvites(snap.docs.map((d) => d.data() as StaffInvite)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffInvites')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'staffMembers'), limit(50)),
          (snap) => setStaffMembers(snap.docs.map((d) => d.data() as StaffMember)),
          (err) => handleFirestoreError(err, OperationType.LIST, 'staffMembers')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), limit(80)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as AuditLogEntry);
            setAuditLogs(list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
        )
      );
    } else if (activeRole === 'staff' && staffProfile && staffProfile.serviceIds.length > 0) {
      const assigned = staffProfile.serviceIds.slice(0, 10);
      unsubs.push(
        onSnapshot(
          query(collection(db, 'tokens'), where('serviceId', 'in', assigned), limit(150)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as QueueToken);
            setTokens(list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tokens')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), where('serviceId', 'in', assigned), limit(60)),
          (snap) => {
            const list = snap.docs.map((d) => d.data() as AuditLogEntry);
            setAuditLogs(list.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt)));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
        )
      );
    }

    return () => unsubs.forEach((u) => u());
  }, [mode, authReady, firebaseUser?.uid, activeRole, staffProfile?.uid]);

  // Live anonymous queue slots subscription per service
  const serviceIdsKey = services.map((s) => s.id).join(',');
  useEffect(() => {
    if (mode !== 'firebase' || !authReady || !firebaseUser || !activeRole || services.length === 0) {
      return;
    }
    const unsubs = services.map((s) =>
      onSnapshot(
        query(collection(db, 'services', s.id, 'slots'), limit(200)),
        (snap) => {
          const slotList = snap.docs.map((d) => d.data() as QueueSlot);
          setSlotsByService((prev) => ({ ...prev, [s.id]: slotList }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, `services/${s.id}/slots`)
      )
    );
    return () => unsubs.forEach((u) => u());
  }, [mode, authReady, firebaseUser?.uid, activeRole, serviceIdsKey]);

  // ---------------------------------------------------------------------------
  // Auth Methods
  // ---------------------------------------------------------------------------
  const clearAuthError = useCallback(() => setAuthError(null), []);

  const signInStudentGoogle = useCallback(async () => {
    setAuthError(null);
    localStorage.setItem('turnly_portal_intent', 'student');
    setPortalIntent('student');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  }, []);

  const signInStudentEmail = useCallback(
    async (
      email: string,
      password: string,
      isSignUp: boolean,
      name?: string,
      rollNumber?: string
    ) => {
      setAuthError(null);
      localStorage.setItem('turnly_portal_intent', 'student');
      setPortalIntent('student');
      try {
        if (isSignUp) {
          if (!name?.trim() || !rollNumber?.trim()) {
            throw new Error('Please enter your full name and college roll number.');
          }
          const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
          await fsService.createStudentProfile(
            cred.user.uid,
            name.trim(),
            email.trim(),
            rollNumber.trim()
          );
          const profile = await fsService.getUserProfile(cred.user.uid);
          setStudentProfile(profile);
          setActiveRole('student');
          setNeedsStudentOnboarding(false);
        } else {
          await signInWithEmailAndPassword(auth, email.trim(), password);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('operation-not-allowed')) {
          setAuthError(
            'Email/Password sign-in is not enabled in the Firebase console yet. Use "Continue with Google" above or enable Email/Password under Authentication > Sign-in method.'
          );
        } else {
          setAuthError(msg);
        }
      }
    },
    []
  );

  const completeStudentOnboarding = useCallback(
    async (name: string, rollNumber: string) => {
      if (!firebaseUser) return;
      setAuthError(null);
      await fsService.createStudentProfile(
        firebaseUser.uid,
        name,
        firebaseUser.email || '',
        rollNumber
      );
      const profile = await fsService.getUserProfile(firebaseUser.uid);
      setStudentProfile(profile);
      setActiveRole('student');
      setNeedsStudentOnboarding(false);
    },
    [firebaseUser]
  );

  const signInAdminGoogle = useCallback(async () => {
    setAuthError(null);
    localStorage.setItem('turnly_portal_intent', 'admin');
    setPortalIntent('admin');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin Google Sign-In failed.');
    }
  }, []);

  const signInAdminEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    localStorage.setItem('turnly_portal_intent', 'admin');
    setPortalIntent('admin');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed')) {
        setAuthError(
          'Email/Password sign-in is not enabled in Firebase Console. Use "Continue with Google" on the Admin login.'
        );
      } else {
        setAuthError(msg);
      }
    }
  }, []);

  const logout = useCallback(async () => {
    if (mode === 'demo') {
      setMode('firebase');
      setActiveRole(null);
      setAuthView('landing');
      return;
    }
    await signOut(auth);
    setActiveRole(null);
    setStudentProfile(null);
    setStaffProfile(null);
    setNeedsStudentOnboarding(false);
    setAuthView('landing');
  }, [mode]);

  // ---------------------------------------------------------------------------
  // Demo Sandbox Methods
  // ---------------------------------------------------------------------------
  const enterDemoMode = useCallback((personaUid = 'demo_student_1') => {
    setMode('demo');
    setDemoPersonaUid(personaUid);
    setAuthError(null);
  }, []);

  const exitDemoMode = useCallback(() => {
    setMode('firebase');
    setAuthView('landing');
  }, []);

  const switchDemoPersona = useCallback((personaUid: string) => {
    setDemoPersonaUid(personaUid);
  }, []);

  const demoStudent = useMemo(
    () => demoState.students.find((s) => s.uid === demoPersonaUid) || null,
    [demoState.students, demoPersonaUid]
  );

  const demoStaff = useMemo(
    () => demoState.staffMembers.find((s) => s.uid === demoPersonaUid) || null,
    [demoState.staffMembers, demoPersonaUid]
  );

  // Resolved state depending on mode
  const effectiveRole: UserRole | null =
    mode === 'demo'
      ? demoStaff
        ? demoStaff.role
        : demoStudent
        ? 'student'
        : null
      : activeRole;

  const effectiveStudentProfile = mode === 'demo' ? demoStudent : studentProfile;
  const effectiveStudentLimits =
    mode === 'demo' && demoStudent
      ? demoState.studentLimits[demoStudent.uid] || null
      : studentLimits;
  const effectiveStaffProfile = mode === 'demo' ? demoStaff : staffProfile;
  const effectiveSettings = mode === 'demo' ? demoState.settings : settings;
  const effectiveServices = mode === 'demo' ? demoState.services : services;
  const effectiveCounters = mode === 'demo' ? demoState.counters : countersByService;
  const effectiveSlots = mode === 'demo' ? demoState.slots : slotsByService;

  const effectiveTokens = useMemo(() => {
    if (mode !== 'demo') return tokens;
    if (demoStaff) {
      if (demoStaff.role === 'super_admin') return demoState.tokens;
      return demoState.tokens.filter((t) => demoStaff.serviceIds.includes(t.serviceId));
    }
    if (demoStudent) {
      return demoState.tokens.filter((t) => t.studentUid === demoStudent.uid);
    }
    return [];
  }, [mode, tokens, demoStaff, demoStudent, demoState.tokens]);

  const effectiveNotifications = useMemo(() => {
    if (mode !== 'demo') return notifications;
    if (demoStudent) {
      return demoState.notifications
        .filter((n) => n.recipientUid === demoStudent.uid)
        .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    }
    return [];
  }, [mode, notifications, demoStudent, demoState.notifications]);

  const effectiveAuditLogs = useMemo(() => {
    if (mode !== 'demo') return auditLogs;
    if (!demoStaff) return [];
    if (demoStaff.role === 'super_admin') {
      return [...demoState.auditLogs].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    }
    return demoState.auditLogs
      .filter((l) => demoStaff.serviceIds.includes(l.serviceId))
      .sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
  }, [mode, auditLogs, demoStaff, demoState.auditLogs]);

  // ---------------------------------------------------------------------------
  // Action Implementations (Firebase + Demo Parity)
  // ---------------------------------------------------------------------------
  const joinQueue = useCallback(
    async (service: CampusService): Promise<QueueToken> => {
      if (mode === 'firebase') {
        if (!studentProfile) throw new Error('Student profile required.');
        return fsService.joinQueueTx(studentProfile, service, settings);
      }

      if (!demoStudent) throw new Error('Select a student persona first.');
      let createdToken!: QueueToken;
      setDemoState((prev) => {
        const liveService = prev.services.find((s) => s.id === service.id);
        if (!liveService || liveService.status !== 'open') {
          throw new Error(`This queue is currently ${liveService?.status || 'closed'}.`);
        }
        const lim = prev.studentLimits[demoStudent.uid] || {
          uid: demoStudent.uid,
          activeServiceIds: [],
          weeklyNoShowCount: 0,
        };
        if (lim.blockedUntil && toMillis(lim.blockedUntil) > Date.now()) {
          throw new Error('Joining is temporarily blocked due to repeated no-shows.');
        }
        if (lim.activeServiceIds.includes(service.id)) {
          throw new Error('You already hold an active token for this service.');
        }
        if (lim.activeServiceIds.length >= prev.settings.maxActiveTokens) {
          throw new Error(`You can hold at most ${prev.settings.maxActiveTokens} active tokens at once.`);
        }

        const ctr = prev.counters[service.id] || {
          serviceId: service.id,
          nextSeq: 1,
          regularSinceReturning: 0,
        };
        const seq = ctr.nextSeq;
        const tokenId = `${service.id}_${seq}`;
        const tokenNumber = formatTokenNumber(liveService.tokenPrefix, seq);
        const now = Date.now();
        createdToken = {
          tokenId,
          serviceId: service.id,
          serviceName: liveService.name,
          tokenNumber,
          seqNumber: seq,
          studentUid: demoStudent.uid,
          studentName: demoStudent.name,
          studentRollNo: demoStudent.rollNumber,
          isWalkIn: false,
          status: 'Waiting',
          lane: 'regular',
          isCarriedOver: false,
          originalJoinDate: getTodayDateStr(),
          priorityOrder: now,
          deferUsed: false,
          sendBackCount: 0,
          checklistConfirmed: true,
          skippedOnce: false,
          createdAt: now,
          updatedAt: now,
        };

        const newSlot: QueueSlot = {
          tokenId,
          serviceId: service.id,
          tokenNumber,
          seqNumber: seq,
          status: 'Waiting',
          lane: 'regular',
          isCarriedOver: false,
          priorityOrder: now,
          updatedAt: now,
        };

        return {
          ...prev,
          counters: {
            ...prev.counters,
            [service.id]: { ...ctr, nextSeq: seq + 1, updatedAt: now },
          },
          tokens: [createdToken, ...prev.tokens],
          slots: {
            ...prev.slots,
            [service.id]: [...(prev.slots[service.id] || []), newSlot],
          },
          studentLimits: {
            ...prev.studentLimits,
            [demoStudent.uid]: {
              ...lim,
              activeServiceIds: [...lim.activeServiceIds, service.id],
              lastJoinAt: now,
              updatedAt: now,
            },
          },
        };
      });
      return createdToken;
    },
    [mode, studentProfile, settings, demoStudent]
  );

  const cancelToken = useCallback(
    async (token: QueueToken) => {
      if (mode === 'firebase') {
        if (!firebaseUser) return;
        await fsService.cancelTokenTx(firebaseUser.uid, token);
        return;
      }
      if (!demoStudent) return;
      const now = Date.now();
      setDemoState((prev) => ({
        ...prev,
        tokens: prev.tokens.map((t) =>
          t.tokenId === token.tokenId ? { ...t, status: 'Cancelled', updatedAt: now } : t
        ),
        slots: {
          ...prev.slots,
          [token.serviceId]: (prev.slots[token.serviceId] || []).map((s) =>
            s.tokenId === token.tokenId ? { ...s, status: 'Cancelled', updatedAt: now } : s
          ),
        },
        services: prev.services.map((s) =>
          s.id === token.serviceId ? { ...s, cancelledToday: s.cancelledToday + 1 } : s
        ),
        studentLimits: {
          ...prev.studentLimits,
          [demoStudent.uid]: {
            ...prev.studentLimits[demoStudent.uid],
            activeServiceIds: (prev.studentLimits[demoStudent.uid]?.activeServiceIds || []).filter(
              (id) => id !== token.serviceId
            ),
            lastCancelAt: now,
          },
        },
      }));
    },
    [mode, firebaseUser, demoStudent]
  );

  const deferToken = useCallback(
    async (token: QueueToken) => {
      if (mode === 'firebase') {
        await fsService.deferTokenTx(token, slotsByService[token.serviceId] || []);
        return;
      }
      const now = Date.now();
      setDemoState((prev) => {
        if (token.deferUsed) return prev;
        const serviceSlots = prev.slots[token.serviceId] || [];
        const sameLaneWaiting = sortLaneSlots(
          serviceSlots.filter(
            (s) =>
              s.status === 'Waiting' &&
              s.lane === token.lane &&
              s.isCarriedOver === token.isCarriedOver
          )
        );
        const currentIdx = sameLaneWaiting.findIndex((s) => s.tokenId === token.tokenId);
        let newPriority = token.priorityOrder + 300_000;
        if (currentIdx >= 0 && sameLaneWaiting.length > currentIdx + 1) {
          const targetIdx = Math.min(sameLaneWaiting.length - 1, currentIdx + 3);
          const afterSlot = sameLaneWaiting[targetIdx];
          const nextAfter = sameLaneWaiting[targetIdx + 1];
          newPriority = nextAfter
            ? (afterSlot.priorityOrder + nextAfter.priorityOrder) / 2
            : afterSlot.priorityOrder + 60_000;
        }
        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === token.tokenId
              ? { ...t, deferUsed: true, priorityOrder: newPriority, updatedAt: now }
              : t
          ),
          slots: {
            ...prev.slots,
            [token.serviceId]: serviceSlots.map((s) =>
              s.tokenId === token.tokenId ? { ...s, priorityOrder: newPriority, updatedAt: now } : s
            ),
          },
        };
      });
    },
    [mode, slotsByService]
  );

  const markReadyToReturn = useCallback(
    async (token: QueueToken) => {
      if (mode === 'firebase') {
        await fsService.readyToReturnTx(token);
        return;
      }
      const now = Date.now();
      if (token.correctionDeadline && toMillis(token.correctionDeadline) < now) {
        throw new Error('Correction window has expired.');
      }
      setDemoState((prev) => ({
        ...prev,
        tokens: prev.tokens.map((t) =>
          t.tokenId === token.tokenId
            ? { ...t, status: 'Returning', lane: 'returning', priorityOrder: now, updatedAt: now }
            : t
        ),
        slots: {
          ...prev.slots,
          [token.serviceId]: (prev.slots[token.serviceId] || []).map((s) =>
            s.tokenId === token.tokenId
              ? { ...s, status: 'Returning', lane: 'returning', priorityOrder: now, updatedAt: now }
              : s
          ),
        },
      }));
    },
    [mode]
  );

  const reportCounterConflict = useCallback(
    async (missedToken: QueueToken, activeCalledTokenId: string) => {
      if (mode === 'firebase') {
        if (!firebaseUser) return;
        await fsService.conflictAtAnotherCounterTx(
          firebaseUser.uid,
          missedToken,
          activeCalledTokenId,
          settings
        );
        return;
      }
      if (!demoStudent) return;
      const now = Date.now();
      const other = demoState.tokens.find((t) => t.tokenId === activeCalledTokenId);
      if (!other || other.studentUid !== demoStudent.uid || other.status !== 'Called') {
        throw new Error('Could not verify another active Called token.');
      }
      const todayStr = getTodayDateStr();
      const expireMs = now + demoState.settings.carryOverExpireDays * 86400_000;
      setDemoState((prev) => ({
        ...prev,
        tokens: prev.tokens.map((t) =>
          t.tokenId === missedToken.tokenId
            ? {
                ...t,
                status: 'Carried-over',
                isCarriedOver: true,
                carriedOverFromDate: todayStr,
                carryOverExpiresAt: expireMs,
                conflictVerifiedTokenId: activeCalledTokenId,
                updatedAt: now,
              }
            : t
        ),
        slots: {
          ...prev.slots,
          [missedToken.serviceId]: (prev.slots[missedToken.serviceId] || []).map((s) =>
            s.tokenId === missedToken.tokenId
              ? { ...s, status: 'Carried-over', isCarriedOver: true, updatedAt: now }
              : s
          ),
        },
        notifications: [
          {
            id: `notif_${now}`,
            recipientUid: demoStudent.uid,
            tokenId: missedToken.tokenId,
            serviceId: missedToken.serviceId,
            type: 'carry_over',
            title: `${missedToken.tokenNumber} carried over`,
            message: `Conflict verified with ${other.tokenNumber}. Priority preserved for tomorrow with zero penalty.`,
            read: false,
            createdAt: now,
          },
          ...prev.notifications,
        ],
      }));
    },
    [mode, firebaseUser, settings, demoStudent, demoState.tokens, demoState.settings.carryOverExpireDays]
  );

  const markNotifRead = useCallback(
    async (notifId: string) => {
      if (mode === 'firebase') {
        await fsService.markNotificationRead(notifId);
        return;
      }
      setDemoState((prev) => ({
        ...prev,
        notifications: prev.notifications.map((n) =>
          n.id === notifId ? { ...n, read: true } : n
        ),
      }));
    },
    [mode]
  );

  // ---------------------------------------------------------------------------
  // Admin Actions
  // ---------------------------------------------------------------------------
  const callNext = useCallback(
    async (service: CampusService): Promise<string | null> => {
      if (mode === 'firebase') {
        if (!staffProfile) throw new Error('Staff session required.');
        return fsService.callNextTx(staffProfile, service, settings);
      }
      if (!demoStaff) throw new Error('Staff session required.');
      let calledNumber: string | null = null;
      const now = Date.now();
      setDemoState((prev) => {
        const slots = prev.slots[service.id] || [];
        const ctr = prev.counters[service.id];
        if (slots.some((s) => s.status === 'Called')) {
          throw new Error('Finish or skip the currently Called token before calling next.');
        }
        const pick = selectNextSlotToCall(
          slots,
          prev.settings.returningRatio,
          ctr?.regularSinceReturning ?? 0
        );
        if (!pick) return prev;
        const tok = prev.tokens.find((t) => t.tokenId === pick.slot.tokenId);
        if (!tok) return prev;
        calledNumber = tok.tokenNumber;

        setDemoUndoByService((u) => ({
          ...u,
          [service.id]: {
            serviceId: service.id,
            actionType: 'CALL_NEXT',
            tokenId: tok.tokenId,
            prevTokenStatus: tok.status,
            prevLane: tok.lane,
            prevPriorityOrder: tok.priorityOrder,
            prevCounterTokenId: ctr?.currentTokenId ?? null,
            prevCounterTokenNumber: ctr?.currentTokenNumber ?? null,
            prevRegularSinceReturning: ctr?.regularSinceReturning ?? 0,
            createdAt: now,
          },
        }));

        const nextNotifs =
          !tok.isWalkIn && tok.studentUid !== 'walkin'
            ? [
                {
                  id: `notif_${now}`,
                  recipientUid: tok.studentUid,
                  tokenId: tok.tokenId,
                  serviceId: service.id,
                  type: 'called' as const,
                  title: `Turn called: ${tok.tokenNumber}`,
                  message: `Head to ${service.counterName} within ${prev.settings.graceMinutes} minutes.`,
                  read: false,
                  createdAt: now,
                },
                ...prev.notifications,
              ]
            : prev.notifications;

        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === tok.tokenId ? { ...t, status: 'Called', calledAt: now, updatedAt: now } : t
          ),
          slots: {
            ...prev.slots,
            [service.id]: slots.map((s) =>
              s.tokenId === tok.tokenId ? { ...s, status: 'Called', calledAt: now, updatedAt: now } : s
            ),
          },
          counters: {
            ...prev.counters,
            [service.id]: {
              ...ctr,
              currentTokenId: tok.tokenId,
              currentTokenNumber: tok.tokenNumber,
              regularSinceReturning: pick.nextRegularStreak,
              updatedAt: now,
            },
          },
          notifications: nextNotifs,
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'CALL_NEXT',
              serviceId: service.id,
              targetId: tok.tokenId,
              reason: 'Called next token in queue',
              details: `Called ${tok.tokenNumber} (${tok.lane} lane)`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
      return calledNumber;
    },
    [mode, staffProfile, settings, demoStaff]
  );

  const completeToken = useCallback(
    async (service: CampusService, token: QueueToken) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.completeTokenTx(staffProfile, service, token);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      setDemoState((prev) => {
        const ctr = prev.counters[service.id];
        const calledMs = toMillis(token.calledAt) || now - service.defaultServiceMinutes * 60_000;
        const duration = Math.max(1, Math.min(60, Math.round((now - calledMs) / 60_000) || service.defaultServiceMinutes));
        const isRet = token.lane === 'returning' || token.sendBackCount > 0;
        const recentDurations = isRet
          ? service.recentDurations
          : [...service.recentDurations, duration].slice(-20);
        const returningDurations = isRet
          ? [...service.returningDurations, duration].slice(-20)
          : service.returningDurations;

        setDemoUndoByService((u) => ({
          ...u,
          [service.id]: {
            serviceId: service.id,
            actionType: 'COMPLETE',
            tokenId: token.tokenId,
            prevTokenStatus: token.status,
            prevLane: token.lane,
            prevPriorityOrder: token.priorityOrder,
            prevCounterTokenId: ctr?.currentTokenId ?? null,
            prevCounterTokenNumber: ctr?.currentTokenNumber ?? null,
            prevRegularSinceReturning: ctr?.regularSinceReturning ?? 0,
            createdAt: now,
          },
        }));

        const nextLimits = { ...prev.studentLimits };
        if (!token.isWalkIn && nextLimits[token.studentUid]) {
          nextLimits[token.studentUid] = {
            ...nextLimits[token.studentUid],
            activeServiceIds: nextLimits[token.studentUid].activeServiceIds.filter(
              (id) => id !== service.id
            ),
          };
        }

        const hr = new Date().getHours();
        const hourlyCounts = [...service.hourlyCounts];
        hourlyCounts[hr] = (hourlyCounts[hr] || 0) + 1;

        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === token.tokenId
              ? { ...t, status: 'Completed', completedAt: now, updatedAt: now }
              : t
          ),
          slots: {
            ...prev.slots,
            [service.id]: (prev.slots[service.id] || []).map((s) =>
              s.tokenId === token.tokenId ? { ...s, status: 'Completed', updatedAt: now } : s
            ),
          },
          counters: {
            ...prev.counters,
            [service.id]: {
              ...ctr,
              currentTokenId: null,
              currentTokenNumber: null,
              updatedAt: now,
            },
          },
          services: prev.services.map((s) =>
            s.id === service.id
              ? {
                  ...s,
                  recentDurations,
                  returningDurations,
                  medianServiceMinutes: calculateMedian(recentDurations, s.defaultServiceMinutes),
                  returningMedianMinutes: calculateMedian(returningDurations, Math.max(1, Math.round(s.defaultServiceMinutes * 0.6))),
                  completedToday: s.completedToday + 1,
                  hourlyCounts,
                  updatedAt: now,
                }
              : s
          ),
          studentLimits: nextLimits,
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'COMPLETE_TOKEN',
              serviceId: service.id,
              targetId: token.tokenId,
              reason: 'Completed counter verification',
              details: `Completed ${token.tokenNumber} in ~${duration}m`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
    },
    [mode, staffProfile, demoStaff]
  );

  const markNoShow = useCallback(
    async (service: CampusService, token: QueueToken) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.noShowTokenTx(staffProfile, service, token, settings);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      setDemoState((prev) => {
        const ctr = prev.counters[service.id];
        setDemoUndoByService((u) => ({
          ...u,
          [service.id]: {
            serviceId: service.id,
            actionType: 'NO_SHOW',
            tokenId: token.tokenId,
            prevTokenStatus: token.status,
            prevLane: token.lane,
            prevPriorityOrder: token.priorityOrder,
            prevCounterTokenId: ctr?.currentTokenId ?? null,
            prevCounterTokenNumber: ctr?.currentTokenNumber ?? null,
            prevRegularSinceReturning: ctr?.regularSinceReturning ?? 0,
            createdAt: now,
          },
        }));

        const nextLimits = { ...prev.studentLimits };
        let extraNotifs = prev.notifications;
        if (!token.isWalkIn && nextLimits[token.studentUid]) {
          const lim = nextLimits[token.studentUid];
          const strikes = (lim.weeklyNoShowCount || 0) + 1;
          const shouldBlock = strikes >= prev.settings.noShowWeeklyLimit;
          nextLimits[token.studentUid] = {
            ...lim,
            activeServiceIds: lim.activeServiceIds.filter((id) => id !== service.id),
            weeklyNoShowCount: strikes,
            blockedUntil: shouldBlock
              ? now + prev.settings.noShowBlockHours * 3600_000
              : lim.blockedUntil,
          };
          extraNotifs = [
            {
              id: `notif_${now}`,
              recipientUid: token.studentUid,
              tokenId: token.tokenId,
              serviceId: service.id,
              type: 'info',
              title: `${token.tokenNumber} marked No-show`,
              message: shouldBlock
                ? `2 unexplained no-shows this week. Joining paused for ${prev.settings.noShowBlockHours}h.`
                : 'Missed turn without conflict verification.',
              read: false,
              createdAt: now,
            },
            ...prev.notifications,
          ];
        }

        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === token.tokenId ? { ...t, status: 'No-show', updatedAt: now } : t
          ),
          slots: {
            ...prev.slots,
            [service.id]: (prev.slots[service.id] || []).map((s) =>
              s.tokenId === token.tokenId ? { ...s, status: 'No-show', updatedAt: now } : s
            ),
          },
          counters: {
            ...prev.counters,
            [service.id]: { ...ctr, currentTokenId: null, currentTokenNumber: null, updatedAt: now },
          },
          services: prev.services.map((s) =>
            s.id === service.id ? { ...s, noShowToday: s.noShowToday + 1 } : s
          ),
          studentLimits: nextLimits,
          notifications: extraNotifs,
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'MARK_NO_SHOW',
              serviceId: service.id,
              targetId: token.tokenId,
              reason: 'Student absent after grace window',
              details: `Marked ${token.tokenNumber} as No-show`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
    },
    [mode, staffProfile, settings, demoStaff]
  );

  const skipToken = useCallback(
    async (service: CampusService, token: QueueToken) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.skipTokenTx(staffProfile, service, token, settings);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      setDemoState((prev) => {
        const ctr = prev.counters[service.id];
        const recallUntil = now + prev.settings.graceMinutes * 60_000;
        const bumped = now + 180_000;
        setDemoUndoByService((u) => ({
          ...u,
          [service.id]: {
            serviceId: service.id,
            actionType: 'SKIP',
            tokenId: token.tokenId,
            prevTokenStatus: token.status,
            prevLane: token.lane,
            prevPriorityOrder: token.priorityOrder,
            prevCounterTokenId: ctr?.currentTokenId ?? null,
            prevCounterTokenNumber: ctr?.currentTokenNumber ?? null,
            prevRegularSinceReturning: ctr?.regularSinceReturning ?? 0,
            createdAt: now,
          },
        }));
        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === token.tokenId
              ? { ...t, status: 'Waiting', skippedOnce: true, recallUntil, priorityOrder: bumped, updatedAt: now }
              : t
          ),
          slots: {
            ...prev.slots,
            [service.id]: (prev.slots[service.id] || []).map((s) =>
              s.tokenId === token.tokenId ? { ...s, status: 'Waiting', priorityOrder: bumped, updatedAt: now } : s
            ),
          },
          counters: {
            ...prev.counters,
            [service.id]: { ...ctr, currentTokenId: null, currentTokenNumber: null, updatedAt: now },
          },
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'SKIP_RECALL_WINDOW',
              serviceId: service.id,
              targetId: token.tokenId,
              reason: 'Skipped with short recall window',
              details: `Skipped ${token.tokenNumber}; recall open for ${prev.settings.graceMinutes}m`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
    },
    [mode, staffProfile, settings, demoStaff]
  );

  const recallToken = useCallback(
    async (service: CampusService, token: QueueToken) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.recallTokenTx(staffProfile, service, token, settings);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      setDemoState((prev) => {
        const ctr = prev.counters[service.id];
        if (ctr?.currentTokenId && ctr.currentTokenId !== token.tokenId) {
          throw new Error(`Finish ${ctr.currentTokenNumber} before recalling.`);
        }
        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === token.tokenId ? { ...t, status: 'Called', calledAt: now, updatedAt: now } : t
          ),
          slots: {
            ...prev.slots,
            [service.id]: (prev.slots[service.id] || []).map((s) =>
              s.tokenId === token.tokenId ? { ...s, status: 'Called', calledAt: now, updatedAt: now } : s
            ),
          },
          counters: {
            ...prev.counters,
            [service.id]: { ...ctr, currentTokenId: token.tokenId, currentTokenNumber: token.tokenNumber, updatedAt: now },
          },
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'RECALL_TOKEN',
              serviceId: service.id,
              targetId: token.tokenId,
              reason: 'Recalled skipped student',
              details: `Recalled ${token.tokenNumber}`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
    },
    [mode, staffProfile, settings, demoStaff]
  );

  const sendBackCorrection = useCallback(
    async (service: CampusService, token: QueueToken, reason: string, note: string) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.sendBackForCorrectionTx(staffProfile, service, token, reason, note, settings);
        return;
      }
      if (!demoStaff) return;
      if (!reason.trim()) throw new Error('Correction reason is required.');
      if (token.sendBackCount >= 2) {
        throw new Error('Max 2 send-backs reached for this token.');
      }
      const now = Date.now();
      setDemoState((prev) => {
        const ctr = prev.counters[service.id];
        const deadlineMs = now + prev.settings.correctionWindowDays * 86400_000;
        setDemoUndoByService((u) => ({
          ...u,
          [service.id]: {
            serviceId: service.id,
            actionType: 'SEND_BACK',
            tokenId: token.tokenId,
            prevTokenStatus: token.status,
            prevLane: token.lane,
            prevPriorityOrder: token.priorityOrder,
            prevCounterTokenId: ctr?.currentTokenId ?? null,
            prevCounterTokenNumber: ctr?.currentTokenNumber ?? null,
            prevRegularSinceReturning: ctr?.regularSinceReturning ?? 0,
            createdAt: now,
          },
        }));
        const nextNotifs =
          !token.isWalkIn && token.studentUid !== 'walkin'
            ? [
                {
                  id: `notif_${now}`,
                  recipientUid: token.studentUid,
                  tokenId: token.tokenId,
                  serviceId: service.id,
                  type: 'on_hold' as const,
                  title: `Correction needed: ${token.tokenNumber}`,
                  message: `${reason.trim()}${note.trim() ? ` — ${note.trim()}` : ''}`,
                  read: false,
                  createdAt: now,
                },
                ...prev.notifications,
              ]
            : prev.notifications;
        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === token.tokenId
              ? {
                  ...t,
                  status: 'On hold',
                  sendBackCount: t.sendBackCount + 1,
                  correctionReason: reason.trim(),
                  correctionNote: note.trim() || reason.trim(),
                  correctionDeadline: deadlineMs,
                  updatedAt: now,
                }
              : t
          ),
          slots: {
            ...prev.slots,
            [service.id]: (prev.slots[service.id] || []).map((s) =>
              s.tokenId === token.tokenId ? { ...s, status: 'On hold', updatedAt: now } : s
            ),
          },
          counters: {
            ...prev.counters,
            [service.id]: { ...ctr, currentTokenId: null, currentTokenNumber: null, updatedAt: now },
          },
          notifications: nextNotifs,
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'SEND_BACK_CORRECTION',
              serviceId: service.id,
              targetId: token.tokenId,
              reason: reason.trim(),
              details: `${token.tokenNumber} placed On hold (${note.trim() || reason.trim()})`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
    },
    [mode, staffProfile, settings, demoStaff]
  );

  const extendCorrectionWindow = useCallback(
    async (service: CampusService, token: QueueToken) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.extendCorrectionWindowTx(staffProfile, service, token, 1);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      const base = Math.max(now, toMillis(token.correctionDeadline) || now);
      const extended = base + 86400_000;
      setDemoState((prev) => ({
        ...prev,
        tokens: prev.tokens.map((t) =>
          t.tokenId === token.tokenId ? { ...t, correctionDeadline: extended, updatedAt: now } : t
        ),
        auditLogs: [
          {
            id: `audit_${now}`,
            actorUid: demoStaff.uid,
            actorName: demoStaff.name,
            actorRole: demoStaff.role,
            action: 'EXTEND_CORRECTION_WINDOW',
            serviceId: service.id,
            targetId: token.tokenId,
            reason: 'Extended correction window by 1 day',
            details: `Extended deadline for ${token.tokenNumber}`,
            createdAt: now,
          },
          ...prev.auditLogs,
        ],
      }));
    },
    [mode, staffProfile, demoStaff]
  );

  const addWalkIn = useCallback(
    async (service: CampusService, name: string): Promise<string> => {
      if (mode === 'firebase') {
        if (!staffProfile) throw new Error('Staff session required.');
        return fsService.addWalkInTx(staffProfile, service, name);
      }
      if (!demoStaff) throw new Error('Staff session required.');
      let tokNum = '';
      const now = Date.now();
      setDemoState((prev) => {
        const ctr = prev.counters[service.id];
        const seq = ctr?.nextSeq || 1;
        const tokenId = `${service.id}_${seq}`;
        tokNum = formatTokenNumber(service.tokenPrefix, seq);
        const newTok: QueueToken = {
          tokenId,
          serviceId: service.id,
          serviceName: service.name,
          tokenNumber: tokNum,
          seqNumber: seq,
          studentUid: 'walkin',
          studentName: name.trim(),
          studentRollNo: 'Walk-in',
          isWalkIn: true,
          status: 'Waiting',
          lane: 'regular',
          isCarriedOver: false,
          originalJoinDate: getTodayDateStr(),
          priorityOrder: now,
          deferUsed: false,
          sendBackCount: 0,
          checklistConfirmed: true,
          skippedOnce: false,
          createdAt: now,
          updatedAt: now,
        };
        const newSlot: QueueSlot = {
          tokenId,
          serviceId: service.id,
          tokenNumber: tokNum,
          seqNumber: seq,
          status: 'Waiting',
          lane: 'regular',
          isCarriedOver: false,
          priorityOrder: now,
          updatedAt: now,
        };
        return {
          ...prev,
          tokens: [newTok, ...prev.tokens],
          slots: { ...prev.slots, [service.id]: [...(prev.slots[service.id] || []), newSlot] },
          counters: { ...prev.counters, [service.id]: { ...ctr, nextSeq: seq + 1, updatedAt: now } },
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'ADD_WALK_IN',
              serviceId: service.id,
              targetId: tokenId,
              reason: 'Issued walk-in counter token',
              details: `Issued ${tokNum} for ${name.trim()}`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
      return tokNum;
    },
    [mode, staffProfile, demoStaff]
  );

  const undoLastAction = useCallback(
    async (service: CampusService): Promise<string> => {
      if (mode === 'firebase') {
        if (!staffProfile) throw new Error('Staff session required.');
        return fsService.undoLastActionTx(staffProfile, service);
      }
      if (!demoStaff) throw new Error('Staff session required.');
      const snap = demoUndoByService[service.id];
      if (!snap) throw new Error('No recent action to undo.');
      const now = Date.now();
      let restoredNum = snap.tokenId;
      setDemoState((prev) => {
        const tok = prev.tokens.find((t) => t.tokenId === snap.tokenId);
        if (tok) restoredNum = tok.tokenNumber;
        return {
          ...prev,
          tokens: prev.tokens.map((t) =>
            t.tokenId === snap.tokenId
              ? { ...t, status: snap.prevTokenStatus, lane: snap.prevLane, priorityOrder: snap.prevPriorityOrder, updatedAt: now }
              : t
          ),
          slots: {
            ...prev.slots,
            [service.id]: (prev.slots[service.id] || []).map((s) =>
              s.tokenId === snap.tokenId
                ? { ...s, status: snap.prevTokenStatus, lane: snap.prevLane, priorityOrder: snap.prevPriorityOrder, updatedAt: now }
                : s
            ),
          },
          counters: {
            ...prev.counters,
            [service.id]: {
              ...prev.counters[service.id],
              currentTokenId: snap.prevCounterTokenId ?? null,
              currentTokenNumber: snap.prevCounterTokenNumber ?? null,
              regularSinceReturning: snap.prevRegularSinceReturning,
              updatedAt: now,
            },
          },
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: 'UNDO_LAST_ACTION',
              serviceId: service.id,
              targetId: snap.tokenId,
              reason: `Reverted ${snap.actionType}`,
              details: `Restored ${restoredNum} to ${snap.prevTokenStatus}`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
      setDemoUndoByService((u) => {
        const copy = { ...u };
        delete copy[service.id];
        return copy;
      });
      return restoredNum;
    },
    [mode, staffProfile, demoStaff, demoUndoByService]
  );

  const setServiceStatus = useCallback(
    async (service: CampusService, status: ServiceStatus): Promise<number> => {
      if (mode === 'firebase') {
        if (!staffProfile) return 0;
        return fsService.toggleServiceStatusTx(staffProfile, service, status, settings);
      }
      if (!demoStaff) return 0;
      const now = Date.now();
      const todayStr = getTodayDateStr();
      const expireMs = now + demoState.settings.carryOverExpireDays * 86400_000;
      let carriedCount = 0;

      setDemoState((prev) => {
        const newNotifs = [...prev.notifications];
        const nextTokens = prev.tokens.map((t) => {
          if (t.serviceId === service.id && status === 'closed' && t.status === 'Waiting') {
            carriedCount += 1;
            if (!t.isWalkIn) {
              newNotifs.unshift({
                id: `notif_${now}_${t.tokenId}`,
                recipientUid: t.studentUid,
                tokenId: t.tokenId,
                serviceId: service.id,
                type: 'carry_over',
                title: `${t.tokenNumber} carried over to tomorrow`,
                message: `${service.name} closed for today. Original priority preserved.`,
                read: false,
                createdAt: now,
              });
            }
            return {
              ...t,
              status: 'Carried-over' as const,
              isCarriedOver: true,
              carriedOverFromDate: todayStr,
              carryOverExpiresAt: expireMs,
              updatedAt: now,
            };
          }
          return t;
        });

        const nextSlots = (prev.slots[service.id] || []).map((s) =>
          status === 'closed' && s.status === 'Waiting'
            ? { ...s, status: 'Carried-over' as const, isCarriedOver: true, updatedAt: now }
            : s
        );

        return {
          ...prev,
          services: prev.services.map((s) =>
            s.id === service.id ? { ...s, status, updatedAt: now } : s
          ),
          tokens: nextTokens,
          slots: { ...prev.slots, [service.id]: nextSlots },
          notifications: newNotifs,
          auditLogs: [
            {
              id: `audit_${now}`,
              actorUid: demoStaff.uid,
              actorName: demoStaff.name,
              actorRole: demoStaff.role,
              action: `SET_QUEUE_${status.toUpperCase()}`,
              serviceId: service.id,
              targetId: service.id,
              reason: `Changed service status to ${status}`,
              details:
                status === 'closed'
                  ? `Closed queue and carried over ${carriedCount} waiting token(s)`
                  : `Set ${service.name} to ${status}`,
              createdAt: now,
            },
            ...prev.auditLogs,
          ],
        };
      });
      return carriedCount;
    },
    [mode, staffProfile, settings, demoStaff, demoState.settings.carryOverExpireDays]
  );

  const saveService = useCallback(
    async (service: CampusService, isNew: boolean) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.saveServiceTx(staffProfile, service, isNew);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      setDemoState((prev) => ({
        ...prev,
        services: isNew
          ? [...prev.services, service]
          : prev.services.map((s) => (s.id === service.id ? service : s)),
        counters: isNew
          ? {
              ...prev.counters,
              [service.id]: { serviceId: service.id, nextSeq: 1, regularSinceReturning: 0, updatedAt: now },
            }
          : prev.counters,
        slots: isNew ? { ...prev.slots, [service.id]: [] } : prev.slots,
        auditLogs: [
          {
            id: `audit_${now}`,
            actorUid: demoStaff.uid,
            actorName: demoStaff.name,
            actorRole: demoStaff.role,
            action: isNew ? 'CREATE_SERVICE' : 'UPDATE_SERVICE',
            serviceId: service.id,
            targetId: service.id,
            reason: isNew ? 'Created service' : 'Updated service config',
            details: `${service.name} (${service.tokenPrefix})`,
            createdAt: now,
          },
          ...prev.auditLogs,
        ],
      }));
    },
    [mode, staffProfile, demoStaff]
  );

  const inviteStaff = useCallback(
    async (email: string, name: string, serviceIds: string[]) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.createStaffInviteTx(staffProfile, email, name, serviceIds);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      const key = email.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '_');
      setDemoState((prev) => ({
        ...prev,
        staffInvites: [
          ...prev.staffInvites.filter((i) => i.inviteKey !== key),
          {
            inviteKey: key,
            email: email.trim().toLowerCase(),
            name: name.trim(),
            serviceIds,
            active: true,
            createdBy: demoStaff.uid,
            createdAt: now,
            updatedAt: now,
          },
        ],
        auditLogs: [
          {
            id: `audit_${now}`,
            actorUid: demoStaff.uid,
            actorName: demoStaff.name,
            actorRole: demoStaff.role,
            action: 'CREATE_STAFF_INVITE',
            serviceId: 'admin',
            targetId: key,
            reason: 'Created staff assignment',
            details: `Assigned ${email} to ${serviceIds.join(', ')}`,
            createdAt: now,
          },
          ...prev.auditLogs,
        ],
      }));
    },
    [mode, staffProfile, demoStaff]
  );

  const revokeStaff = useCallback(
    async (inviteKey: string, staffUid?: string) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.removeStaffAccessTx(staffProfile, inviteKey, staffUid);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      setDemoState((prev) => ({
        ...prev,
        staffInvites: prev.staffInvites.filter((i) => i.inviteKey !== inviteKey),
        staffMembers: staffUid ? prev.staffMembers.filter((m) => m.uid !== staffUid) : prev.staffMembers,
        auditLogs: [
          {
            id: `audit_${now}`,
            actorUid: demoStaff.uid,
            actorName: demoStaff.name,
            actorRole: demoStaff.role,
            action: 'REVOKE_STAFF_ACCESS',
            serviceId: 'admin',
            targetId: inviteKey,
            reason: 'Removed staff access',
            details: `Removed invite ${inviteKey}`,
            createdAt: now,
          },
          ...prev.auditLogs,
        ],
      }));
    },
    [mode, staffProfile, demoStaff]
  );

  const updateGlobalSettings = useCallback(
    async (next: GlobalSettings) => {
      if (mode === 'firebase') {
        if (!staffProfile) return;
        await fsService.saveGlobalSettings(staffProfile.uid, staffProfile.name, next);
        return;
      }
      if (!demoStaff) return;
      const now = Date.now();
      setDemoState((prev) => ({
        ...prev,
        settings: next,
        auditLogs: [
          {
            id: `audit_${now}`,
            actorUid: demoStaff.uid,
            actorName: demoStaff.name,
            actorRole: demoStaff.role,
            action: 'UPDATE_SETTINGS',
            serviceId: 'global',
            targetId: 'global',
            reason: 'Updated campus policy settings',
            details: `Max tokens: ${next.maxActiveTokens}, Grace: ${next.graceMinutes}m`,
            createdAt: now,
          },
          ...prev.auditLogs,
        ],
      }));
    },
    [mode, staffProfile, demoStaff]
  );

  const seedDemoIntoFirestore = useCallback(async () => {
    if (!staffProfile || staffProfile.role !== 'super_admin') {
      throw new Error('Only Super-Admin can seed demo campus data.');
    }
    await fsService.seedDemoCampusData(staffProfile);
  }, [staffProfile]);

  const refreshAuditLogs = useCallback(async () => {
    if (mode !== 'firebase' || !staffProfile) return;
    const rows = await fsService.fetchAuditLogs(
      staffProfile.serviceIds,
      staffProfile.role === 'super_admin'
    );
    setAuditLogs(rows);
  }, [mode, staffProfile]);

  const value: TurnlyContextValue = {
    mode,
    authView,
    setAuthView,
    theme,
    toggleTheme,
    authReady: mode === 'demo' ? true : authReady,
    firebaseUser,
    activeRole: effectiveRole,
    studentProfile: effectiveStudentProfile,
    studentLimits: effectiveStudentLimits,
    staffProfile: effectiveStaffProfile,
    needsStudentOnboarding: mode === 'demo' ? false : needsStudentOnboarding,
    authError,
    clearAuthError,
    signInStudentGoogle,
    signInStudentEmail,
    completeStudentOnboarding,
    signInAdminGoogle,
    signInAdminEmail,
    logout,
    enterDemoMode,
    exitDemoMode,
    switchDemoPersona,
    demoState,
    settings: effectiveSettings,
    services: effectiveServices,
    countersByService: effectiveCounters,
    slotsByService: effectiveSlots,
    tokens: effectiveTokens,
    notifications: effectiveNotifications,
    auditLogs: effectiveAuditLogs,
    staffInvites: mode === 'demo' ? demoState.staffInvites : staffInvites,
    staffMembers: mode === 'demo' ? demoState.staffMembers : staffMembers,
    joinQueue,
    cancelToken,
    deferToken,
    markReadyToReturn,
    reportCounterConflict,
    markNotifRead,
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
    refreshAuditLogs,
  };

  return <TurnlyContext.Provider value={value}>{children}</TurnlyContext.Provider>;
}

export { SUPER_ADMIN_EMAIL };
