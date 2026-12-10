import React, { useState, useEffect, useMemo } from 'react';
import {
  MaktabDataStore,
  Branch,
  Student,
  Book,
  BookSale,
  FeePayment,
  Expense,
  Deposit,
  OtherIncome,
  TeacherWithdrawal,
  DailyAttendanceRecord,
  TeacherAccountRecord,
  UserAccount,
} from './types';
import {
  getInitialData,
  saveToStorage,
  syncWithCloudServer,
  fetchFromServer,
  normalizeMaktabData,
  toBnNum,
  toBnCurrency,
  BENGALI_MONTHS,
  BENGALI_DAYS,
  DIRECTOR_NAME,
  DIRECTOR_PHONE,
  DEVELOPER_NAME,
  DEVELOPER_PHONE,
  formatMonthYearString,
  parseRollToNumber,
  matchesMonthYear,
  scopeStoreByAccount,
  mergeMaktabStores,
  getAccountBranchIds,
  getApiUrl,
  normalizeIdentifierClient,
  clearLocalSessionData,
  markPendingSync,
  hasPendingSync,
  formatDateDDMMYYYY,
  isValidMin11Mobile,
} from './utils/storage';
import { PhoneActionTrigger } from './components/PhoneActionTrigger';
import { ADMIN_EMAIL } from './firebase';
import { useFirebase } from './contexts/FirebaseContext';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  clearOfflineQueueItem,
  enqueueOfflineOp,
  flushOfflineSyncQueue,
  getOfflineQueue,
  getPendingBackupCount,
} from './services/offlineSyncQueue';
import {
  DeviceSecurityConfig,
  disableSecurity,
  getSecurityConfig,
  isSecurityEnabled,
} from './utils/appSecurity';
import {
  subscribeMaktabCloud,
  hasAnyCentresInFirestore,
  migrateStoreToFirestore,
  migrateMissingStoreItemsToFirestore,
  forceRefreshStoreFromFirestore,
  upsertCentreToFirestore,
  deleteCentreCascadeFromFirestore,
  upsertStudentToFirestore,
  deleteStudentFromFirestore,
  upsertFeePaymentToFirestore,
  deleteFeePaymentFromFirestore,
  upsertExpenseToFirestore,
  deleteExpenseFromFirestore,
  upsertDepositToFirestore,
  deleteDepositFromFirestore,
  upsertOtherIncomeToFirestore,
  deleteOtherIncomeFromFirestore,
  upsertBookSaleToFirestore,
  deleteBookSaleFromFirestore,
  upsertCentreBookToFirestore,
  upsertAdminBookToFirestore,
  deleteBookFromFirestore,
  upsertWithdrawalToFirestore,
  deleteWithdrawalFromFirestore,
  upsertAttendanceToFirestore,
  claimCentreViaFirestore,
  clearUserSessionMembershipsFromFirestore,
  pruneOtherSessionMembershipsFromFirestore,
} from './services/firestoreSync';
import { translations, Language, ENGLISH_MONTHS, ENGLISH_DAYS } from './utils/translations';
import { MonthYearPicker } from './components/MonthYearPicker';

// Modals
import { BranchModal } from './components/BranchModal';
import { StudentModal } from './components/StudentModal';
import { AttendanceModal } from './components/AttendanceModal';
import { BookModal } from './components/BookModal';
import { DepositModal } from './components/DepositModal';
import { ExpenseModal } from './components/ExpenseModal';
import { IncomeModal } from './components/IncomeModal';
import { FeeCollectionModal } from './components/FeeCollectionModal';
import { MonthlyReportModal } from './components/MonthlyReportModal';
import { AccountBackupModal } from './components/AccountBackupModal';
import { TeacherListModal } from './components/TeacherListModal';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { AppLockScreen } from './components/AppLockScreen';
import { SecuritySettingsPanel } from './components/SecuritySettingsPanel';
import { WaterRippleLogo } from './components/WaterRippleLogo';
import { WaterSurfaceRippleLayer } from './components/WaterSurfaceRippleLayer';
import { PrintPreviewModal, PrintPreviewPayload } from './components/PrintPreviewModal';
import { SuccessFeedbackOverlay, SuccessFeedbackData } from './components/SuccessFeedbackOverlay';
import { playSuccessChime, playButtonTapSound } from './utils/soundEffects';

export default function App() {
  const {
    firebaseUser,
    authReady,
    isCloudConnected,
    isCloudAdmin,
    signInGoogle,
    signOutGoogle,
    cloudAuthError,
    clearCloudAuthError,
  } = useFirebase();
  const isOnline = useOnlineStatus();

  // Application Data State
  const [data, setData] = useState<MaktabDataStore>(() => getInitialData());
  const [settingUpEmail, setSettingUpEmail] = useState(false);
  const [emailSetupNotice, setEmailSetupNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Step 1 -> Step 2 Gate States (1st: Centre/Admin ID & Password, 2nd: Gmail / Firebase Cloud)
  const PENDING_CREDS_KEY = 'deeniyat_pending_step1_creds_v1';
  const [pendingStep1Creds, setPendingStep1Creds] = useState<{
    identifier: string;
    password: string;
  } | null>(() => {
    try {
      const raw =
        sessionStorage.getItem('deeniyat_pending_step1_creds_v1') ||
        localStorage.getItem('deeniyat_pending_step1_creds_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.identifier && parsed?.password) return parsed;
      }
    } catch {}
    return null;
  });
  const [step1Id, setStep1Id] = useState('');
  const [step1Pass, setStep1Pass] = useState('');
  const [showStep1Pass, setShowStep1Pass] = useState(false);
  const [step1Loading, setStep1Loading] = useState(false);
  const [step1Error, setStep1Error] = useState<string | null>(null);

  const savePendingStep1Creds = (creds: { identifier: string; password: string } | null) => {
    setPendingStep1Creds(creds);
    try {
      if (creds) {
        const serialized = JSON.stringify(creds);
        sessionStorage.setItem(PENDING_CREDS_KEY, serialized);
        localStorage.setItem(PENDING_CREDS_KEY, serialized);
      } else {
        sessionStorage.removeItem(PENDING_CREDS_KEY);
        localStorage.removeItem(PENDING_CREDS_KEY);
      }
    } catch {}
  };

  // UI States - Requirement 1: Full bilingual English & Bengali support
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);
  const [language, setLanguage] = useState<Language>('bn');
  const isBn = language === 'bn';
  const t = translations[language];

  // Celebratory Success Submission Animation + Chime Sound State
  const [successFeedback, setSuccessFeedback] = useState<SuccessFeedbackData | null>(null);
  const successTimerRef = React.useRef<number | null>(null);

  const triggerSuccessFeedback = (title: string, subtitle?: string) => {
    playSuccessChime();
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setSuccessFeedback({ id, title, subtitle });
    if (successTimerRef.current) {
      window.clearTimeout(successTimerRef.current);
    }
    successTimerRef.current = window.setTimeout(() => {
      setSuccessFeedback(null);
    }, 2250);
  };

  // Clock state - Requirement 2: English AM/PM beside clock
  const [currentTime, setCurrentTime] = useState<Date>(new Date());
  const [selectedBranchId, setSelectedBranchId] = useState<string>('all');

  // Requirement 5 & 6: Toggle behavior for stat cards (Income & Expense)
  const [card3Mode, setCard3Mode] = useState<'expense' | 'income'>('expense');
  const [card6Mode, setCard6Mode] = useState<'income' | 'expense'>('income');
  // Controls whether Income/Expense modal is opened in view-only mode (no add forms)
  const [incomeExpenseViewOnly, setIncomeExpenseViewOnly] = useState<boolean>(false);

  // Default month and year (defaults to current calendar month & year)
  const now = new Date();
  const currentMonthNum = now.getMonth() + 1;
  const currentYearNum = now.getFullYear();
  const [selectedMonth, setSelectedMonth] = useState<number>(currentMonthNum);
  const [selectedYear, setSelectedYear] = useState<number>(currentYearNum);
  const selectedMonthFilterMMYYYY = formatMonthYearString(selectedMonth, selectedYear);

  const isViewingCurrentMonth = selectedMonth === currentMonthNum && selectedYear === currentYearNum;

  const handleSelectLastMonth = () => {
    if (currentMonthNum === 1) {
      setSelectedMonth(12);
      setSelectedYear(currentYearNum - 1);
    } else {
      setSelectedMonth(currentMonthNum - 1);
      setSelectedYear(currentYearNum);
    }
  };

  const handleSelectCurrentMonth = () => {
    setSelectedMonth(currentMonthNum);
    setSelectedYear(currentYearNum);
  };

  // Modal Open States
  const [isBranchModalOpen, setIsBranchModalOpen] = useState(false);
  const [branchModalTab, setBranchModalTab] = useState<'centres' | 'teacher_accounts'>('centres');
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [studentModalMode, setStudentModalMode] = useState<'add_only' | 'list_only' | 'both'>('both');
  const [isAttendanceModalOpen, setIsAttendanceModalOpen] = useState(false);
  const [isBookModalOpen, setIsBookModalOpen] = useState(false);
  const [isDepositModalOpen, setIsDepositModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [isIncomeModalOpen, setIsIncomeModalOpen] = useState(false);
  const [isFeeModalOpen, setIsFeeModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [isTeacherModalOpen, setIsTeacherModalOpen] = useState(false);

  // Startup Device Security Lock (Phone Fingerprint / PIN)
  const [securityConfig, setSecurityConfig] = useState<DeviceSecurityConfig | null>(() =>
    getSecurityConfig()
  );
  const [isSecurityLocked, setIsSecurityLocked] = useState<boolean>(() => isSecurityEnabled());
  const [isSecuritySetupOpen, setIsSecuritySetupOpen] = useState(false);
  const [showSecurityBanner, setShowSecurityBanner] = useState<boolean>(() => !isSecurityEnabled());
  const isOAuthInProgressRef = React.useRef<boolean>(false);
  const hiddenAtRef = React.useRef<number | null>(null);

  // Background auto-lock after 60s when enabled (never triggers mid-OAuth popup/redirect)
  useEffect(() => {
    const handleSecurityVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === 'visible') {
        if (
          securityConfig?.enabled &&
          securityConfig.autoLockOnBackground &&
          !isOAuthInProgressRef.current &&
          hiddenAtRef.current &&
          Date.now() - hiddenAtRef.current >= 60_000
        ) {
          setIsSecurityLocked(true);
        }
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', handleSecurityVisibility);
    return () => document.removeEventListener('visibilitychange', handleSecurityVisibility);
  }, [securityConfig?.enabled, securityConfig?.autoLockOnBackground]);

  // Real-time Clock interval
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Interactive In-App Print Preview state (opened when native print dialog is restricted/async-blocked)
  const [printPreviewPayload, setPrintPreviewPayload] = useState<PrintPreviewPayload | null>(null);

  useEffect(() => {
    const handleOpenPrintPreview = (ev: Event) => {
      const customEv = ev as CustomEvent<PrintPreviewPayload>;
      if (customEv.detail) {
        setPrintPreviewPayload(customEv.detail);
      }
    };
    window.addEventListener('maktab:open-print-preview', handleOpenPrintPreview);
    return () => {
      window.removeEventListener('maktab:open-print-preview', handleOpenPrintPreview);
    };
  }, []);

  // Global soft tap sound whenever any enabled button/action is pressed
  useEffect(() => {
    const handleGlobalButtonSound = (ev: MouseEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      const clickable = target.closest(
        'button:not(:disabled), [role="button"]:not([aria-disabled="true"]), select:not(:disabled)'
      );
      if (clickable) {
        playButtonTapSound();
      }
    };
    document.addEventListener('click', handleGlobalButtonSound, true);
    return () => document.removeEventListener('click', handleGlobalButtonSound, true);
  }, []);

  // Theme Sync
  useEffect(() => {
    const root = document.documentElement;
    if (isDarkMode) {
      root.classList.add('dark');
      root.classList.remove('light');
    } else {
      root.classList.remove('dark');
      root.classList.add('light');
    }
  }, [isDarkMode]);

  // Track whether initial cloud hydration finished so fresh devices never push empty state prematurely
  const isHydratedRef = React.useRef<boolean>(false);
  const accountRef = React.useRef<UserAccount | undefined>(data.account);
  const dataRef = React.useRef<MaktabDataStore>(data);
  useEffect(() => {
    accountRef.current = data.account;
    dataRef.current = data;
  }, [data]);

  const scopedData = useMemo(() => scopeStoreByAccount(data), [data]);
  const hasVerifiedLocalLogin = Boolean(data.account?.isLoggedIn && data.account?.identifier);
  const hasAdminEmailMismatch = Boolean(
    isCloudConnected &&
      hasVerifiedLocalLogin &&
      ((data.account?.role === 'admin' && !isCloudAdmin) ||
        (data.account?.role === 'teacher' && isCloudAdmin && !data.account?.impersonatedFromAdmin))
  );
  const isUnlocked = Boolean(isCloudConnected && hasVerifiedLocalLogin && !hasAdminEmailMismatch);

  // Strict Mandatory Cloud Gate: until BOTH ID/Password AND Firebase Google Cloud are completed, zero data is exposed
  const effectiveData = useMemo(
    () => (isUnlocked ? scopedData : normalizeMaktabData(null)),
    [isUnlocked, scopedData]
  );

  const isLoggedIn = Boolean(
    isUnlocked && effectiveData.account?.isLoggedIn && effectiveData.account?.identifier
  );
  const isAdmin = isLoggedIn && effectiveData.account?.role === 'admin';
  const isTeacher = isLoggedIn && effectiveData.account?.role === 'teacher';

  const effectiveBranchId = useMemo(() => {
    if (!isLoggedIn) return 'none';
    if (isAdmin) return selectedBranchId;
    const branches = effectiveData.branches || [];
    if (branches.length === 0) return 'none';
    if (selectedBranchId === 'all' && branches.length > 1) return 'all';
    if (branches.some((b) => b.id === selectedBranchId)) return selectedBranchId;
    return branches[0].id;
  }, [isLoggedIn, isAdmin, selectedBranchId, effectiveData.branches]);

  // Mandatory 2-Step Gate + Real-Time Firestore Cloud Sync (1st: ID & Pass, 2nd: Gmail)
  useEffect(() => {
    if (!authReady) return;

    let cancelled = false;
    let unsubCloud: (() => void) | null = null;

    // Until Google Email Cloud is enabled, keep dashboard locked/modals closed,
    // while preserving Step 1 ID/Password login state for Step 2 Gmail verification!
    if (!firebaseUser) {
      setSelectedBranchId('none');
      setIsBranchModalOpen(false);
      setIsStudentModalOpen(false);
      setIsAttendanceModalOpen(false);
      setIsBookModalOpen(false);
      setIsDepositModalOpen(false);
      setIsExpenseModalOpen(false);
      setIsIncomeModalOpen(false);
      setIsFeeModalOpen(false);
      setIsReportModalOpen(false);
      setIsAccountModalOpen(false);
      setIsTeacherModalOpen(false);
      isHydratedRef.current = true;
      return;
    }

    // Read current Step 1 state directly so a cached Google session can NEVER bypass Step 1 ID & Password
    const localSnapshot = getInitialData();
    const hasStep1Local = Boolean(
      (accountRef.current?.isLoggedIn && accountRef.current?.identifier) ||
        (localSnapshot.account?.isLoggedIn && localSnapshot.account?.identifier)
    );
    let activePendingCreds = pendingStep1Creds;
    if (!activePendingCreds) {
      try {
        const rawPending =
          sessionStorage.getItem(PENDING_CREDS_KEY) || localStorage.getItem(PENDING_CREDS_KEY);
        if (rawPending) activePendingCreds = JSON.parse(rawPending);
      } catch {}
    }

    if (!hasStep1Local && !activePendingCreds?.identifier) {
      // No Step 1 login performed -> clear cached Google session so Step 1 (ID & Password) is asked first
      signOutGoogle().catch(() => {});
      isHydratedRef.current = true;
      return;
    }

    const startFirebaseSync = async () => {
      const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
      try {
        const localCurrent = getInitialData();
        let combinedLocal: MaktabDataStore = localCurrent;
        let seedTeachers: TeacherAccountRecord[] = [];

        if (isCloudAdmin) {
          const activeAccNow = accountRef.current?.isLoggedIn
            ? accountRef.current
            : localCurrent.account;

          if (activeAccNow?.isLoggedIn && activeAccNow?.role === 'teacher' && !activeAccNow?.impersonatedFromAdmin) {
            if (!cancelled) {
              setEmailSetupNotice({
                type: 'error',
                text: 'এই জিমেইলটি শুধুমাত্র অ্যাডমিনের জন্য। কেন্দ্রের শিক্ষকের অ্যাকাউন্টে ঢুকতে শিক্ষকের জিমেইল ব্যবহার করুন।',
              });
            }
            return;
          }

          if (!activeAccNow?.isLoggedIn && activePendingCreds) {
            try {
              const adminCheckRes = await fetch(getApiUrl('/api/account/login'), {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  identifier: activePendingCreds.identifier,
                  password: activePendingCreds.password,
                }),
              });
              const adminCheckJson = await adminCheckRes.json();
              if (!adminCheckRes.ok || !adminCheckJson?.success || adminCheckJson?.account?.role !== 'admin') {
                if (!cancelled) {
                  savePendingStep1Creds(null);
                  setStep1Error('ভুল অ্যাডমিন ইউজার আইডি বা পাসওয়ার্ড! আগে সঠিক আইডি ও পাসওয়ার্ড দিয়ে লগইন করুন।');
                  setEmailSetupNotice({
                    type: 'error',
                    text: 'ভুল অ্যাডমিন ইউজার আইডি বা পাসওয়ার্ড!',
                  });
                  await signOutGoogle().catch(() => {});
                }
                return;
              }
            } catch {
              if (!cancelled) {
                savePendingStep1Creds(null);
                setStep1Error('অ্যাডমিন আইডি ও পাসওয়ার্ড যাচাই করা যায়নি। আবার চেষ্টা করুন।');
                await signOutGoogle().catch(() => {});
              }
              return;
            }
          }

          if (!cancelled) {
            savePendingStep1Creds(null);
            setData((prev) => {
              if (prev.account?.impersonatedFromAdmin) return prev;
              const nextAcc: UserAccount = {
                identifier: prev.account?.identifier || activePendingCreds?.identifier || firebaseUser.email || ADMIN_EMAIL,
                password: prev.account?.password || activePendingCreds?.password || '',
                name: prev.account?.name || firebaseUser.displayName || 'প্রধান অ্যাডমিন',
                role: 'admin',
                assignedBranchId: 'all',
                isActive: true,
                isLoggedIn: true,
                lastSyncedAt: new Date().toISOString(),
              };
              const next = scopeStoreByAccount({ ...prev, account: nextAcc });
              saveToStorage(next);
              return next;
            });
          }
        }

        if (onlineNow) {
          if (localCurrent.account?.isLoggedIn && localCurrent.account?.identifier && localCurrent.account?.password) {
            try {
              const serverData = await fetchFromServer(localCurrent.account);
              if (serverData) {
                combinedLocal = mergeMaktabStores(localCurrent, normalizeMaktabData(serverData));
              }
            } catch {}
            if (isCloudAdmin && localCurrent.account.role === 'admin') {
              try {
                const tRes = await fetch(getApiUrl('/api/admin/teachers/list'), {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    adminAuth: {
                      identifier: localCurrent.account.identifier,
                      password: localCurrent.account.password,
                    },
                  }),
                });
                const tJson = await tRes.json();
                if (tRes.ok && tJson.success && Array.isArray(tJson.accounts)) {
                  seedTeachers = tJson.accounts;
                }
              } catch {}
            }
          }

          if (getPendingBackupCount() > 0) {
            await flushOfflineSyncQueue({
              firebaseUser,
              isAdmin: isCloudAdmin || localCurrent.account?.role === 'admin',
              isCloudAdmin,
              currentStore: combinedLocal,
            });
          }

          if (isCloudAdmin) {
            const hasRemote = await hasAnyCentresInFirestore();
            if (!hasRemote && !cancelled) {
              if (combinedLocal.branches.length > 0 || seedTeachers.length > 0) {
                await migrateStoreToFirestore(firebaseUser.uid, combinedLocal, seedTeachers);
              }
            } else if (hasRemote && !cancelled && combinedLocal.branches.length > 0) {
              try {
                const remoteStore = await forceRefreshStoreFromFirestore(firebaseUser);
                await migrateMissingStoreItemsToFirestore(firebaseUser.uid, combinedLocal, remoteStore, {
                  isAdmin: true,
                });
              } catch (syncErr) {
                console.warn('Merge missing local admin items notice:', syncErr);
              }
            }
          } else {
            // Non-admin Google session:
            // 1) If Step 1 had pending credentials (e.g. fresh Cloud Run link / another phone), verify them against Firestore now!
            const activeAcc = accountRef.current?.isLoggedIn
              ? accountRef.current
              : localCurrent.account;
            let pendingCreds = pendingStep1Creds;
            if (!pendingCreds) {
              try {
                const rawPending = sessionStorage.getItem(PENDING_CREDS_KEY);
                if (rawPending) pendingCreds = JSON.parse(rawPending);
              } catch {}
            }

            if (activeAcc?.role === 'admin' && activeAcc?.isLoggedIn) {
              // Admin ID was entered in Step 1, but a non-admin Google email was used in Step 2 -> Do not unlock!
              setEmailSetupNotice({
                type: 'error',
                text: `অ্যাডমিন প্যানেল ও ফায়ারবেস ক্লাউড চালু করতে নির্ধারিত অ্যাডমিন Google ইমেইল (${ADMIN_EMAIL}) দিয়ে সাইন-ইন করতে হবে।`,
              });
              return;
            }

            const claimId = pendingCreds?.identifier || (activeAcc?.role === 'teacher' ? activeAcc.identifier : '');
            const claimPass = pendingCreds?.password || (activeAcc?.role === 'teacher' ? activeAcc.password : '');

            if (claimId && claimPass && !activeAcc?.impersonatedFromAdmin) {
              try {
                const keepExistingSession = Boolean(activeAcc?.isLoggedIn && activeAcc?.role === 'teacher');
                const claimed = await claimCentreViaFirestore(firebaseUser, claimId, claimPass);
                if (!keepExistingSession) {
                  await pruneOtherSessionMembershipsFromFirestore(firebaseUser, claimed.branchId);
                }
                savePendingStep1Creds(null);
                const remoteStore = await forceRefreshStoreFromFirestore(firebaseUser);
                const existingAccIds =
                  keepExistingSession && activeAcc ? getAccountBranchIds(activeAcc) : [];
                const mergedBranchIds = Array.from(new Set([claimed.branchId, ...existingAccIds]));
                const verifiedAcc: UserAccount = {
                  identifier: claimId,
                  password: claimPass,
                  name: claimed.teacherName || activeAcc?.name || claimId,
                  role: 'teacher',
                  assignedBranchId: claimed.branchId,
                  assignedBranchIds: mergedBranchIds,
                  teacherEmail: firebaseUser.email || undefined,
                  isActive: true,
                  isLoggedIn: true,
                  lastSyncedAt: new Date().toISOString(),
                };
                setData((prev) => {
                  const next = scopeStoreByAccount({ ...prev, account: verifiedAcc });
                  saveToStorage(next);
                  return next;
                });
                await migrateMissingStoreItemsToFirestore(firebaseUser.uid, combinedLocal, remoteStore, {
                  isAdmin: false,
                  allowedBranchIds: mergedBranchIds,
                });
                if (!cancelled) {
                  setStep1Error(null);
                  setEmailSetupNotice({
                    type: 'success',
                    text: `ইমেইল (${firebaseUser.email}) দিয়ে "${claimed.branchName}" কেন্দ্রের স্থায়ী ফায়ারবেস ক্লাউড চালু হয়েছে!`,
                  });
                }
              } catch (claimErr: any) {
                console.warn('Post-login email auto-claim notice:', claimErr?.message || claimErr);
                if (pendingCreds && !cancelled) {
                  savePendingStep1Creds(null);
                  setStep1Error(
                    claimErr?.message || 'ভুল কেন্দ্রের আইডি বা পাসওয়ার্ড! অনুগ্রহ করে সঠিক আইডি ও পাসওয়ার্ড দিন।'
                  );
                  setEmailSetupNotice({
                    type: 'error',
                    text: claimErr?.message || 'ভুল কেন্দ্রের আইডি বা পাসওয়ার্ড!',
                  });
                  await signOutGoogle().catch(() => {});
                  return;
                }
              }
            }
          }
        }
      } catch (err) {
        console.warn('Initial Firestore migration check error:', err);
      }

      if (cancelled) return;

      unsubCloud = subscribeMaktabCloud(
        firebaseUser,
        (cloudStore, activeBranchIds) => {
          if (cancelled) return;
          setData((prev) => {
            let resolvedAccount: UserAccount = prev.account || { identifier: '', isLoggedIn: false };

            if (isCloudAdmin) {
              if (!prev.account?.impersonatedFromAdmin) {
                if (prev.account?.role === 'teacher' && prev.account?.isLoggedIn) {
                  resolvedAccount = prev.account;
                } else {
                  resolvedAccount = {
                    identifier: prev.account?.identifier || firebaseUser.email || ADMIN_EMAIL,
                    password: prev.account?.password || '',
                    name: prev.account?.name || firebaseUser.displayName || 'প্রধান অ্যাডমিন',
                    role: 'admin',
                    assignedBranchId: 'all',
                    isActive: true,
                    isLoggedIn: Boolean(prev.account?.isLoggedIn),
                    lastSyncedAt: new Date().toISOString(),
                  };
                }
              }
            } else if (prev.account?.role === 'admin' && prev.account?.isLoggedIn) {
              // Preserve admin state cleanly so mismatch gate blocks view until Admin Gmail is used
              resolvedAccount = prev.account;
            } else {
              const sessionBranchIds = prev.account?.isLoggedIn ? getAccountBranchIds(prev.account) : [];
              const primaryBranchId =
                prev.account?.assignedBranchId && prev.account.assignedBranchId !== 'all'
                  ? prev.account.assignedBranchId
                  : sessionBranchIds[0] || '';

              resolvedAccount = {
                identifier: prev.account?.identifier || firebaseUser.email || firebaseUser.uid,
                password: prev.account?.password || '',
                name:
                  prev.account?.name ||
                  cloudStore.branches[0]?.teacherName ||
                  firebaseUser.displayName ||
                  'শিক্ষক',
                role: 'teacher',
                assignedBranchId: primaryBranchId,
                assignedBranchIds: sessionBranchIds,
                teacherEmail: firebaseUser.email || undefined,
                isActive: true,
                isLoggedIn: Boolean(prev.account?.isLoggedIn),
                lastSyncedAt: new Date().toISOString(),
              };
            }

            const prevDeleted = prev.deletedIds || {};
            const filterNotDeleted = <T extends { id?: string }>(arr: T[] = []) =>
              arr.filter((item) => !(item?.id && prevDeleted[item.id]));

            const cloudFiltered = normalizeMaktabData({
              ...cloudStore,
              branches: filterNotDeleted(cloudStore.branches),
              students: filterNotDeleted(cloudStore.students),
              books: filterNotDeleted(cloudStore.books),
              bookSales: filterNotDeleted(cloudStore.bookSales),
              feePayments: filterNotDeleted(cloudStore.feePayments),
              expenses: filterNotDeleted(cloudStore.expenses),
              deposits: filterNotDeleted(cloudStore.deposits),
              otherIncomes: filterNotDeleted(cloudStore.otherIncomes),
              teacherWithdrawals: filterNotDeleted(cloudStore.teacherWithdrawals),
              attendanceRecords: filterNotDeleted(cloudStore.attendanceRecords),
              deletedIds: prevDeleted,
            });

            const keepLocalPriority =
              getOfflineQueue().length > 0 ||
              hasPendingSync() ||
              (typeof navigator !== 'undefined' && !navigator.onLine);

            const baseStore = keepLocalPriority
              ? mergeMaktabStores(prev, { ...cloudFiltered, account: resolvedAccount })
              : { ...cloudFiltered, account: resolvedAccount };

            const next = scopeStoreByAccount({
              ...baseStore,
              account: resolvedAccount,
            });
            saveToStorage(next);
            return next;
          });

          if (!isCloudAdmin) {
            const currentSessionIds = accountRef.current?.isLoggedIn
              ? getAccountBranchIds(accountRef.current)
              : [];
            const visibleBranchIds = currentSessionIds.filter((id) => activeBranchIds.includes(id));
            setSelectedBranchId((prevSel) => {
              if (visibleBranchIds.length === 0) return currentSessionIds[0] || 'none';
              if (prevSel === 'all' && visibleBranchIds.length > 1) return 'all';
              if (visibleBranchIds.includes(prevSel)) return prevSel;
              return visibleBranchIds[0];
            });
          } else {
            setSelectedBranchId((prevSel) => (prevSel === 'none' ? 'all' : prevSel));
          }
          isHydratedRef.current = true;
        },
        (err) => {
          console.warn('Firestore subscription notice:', err);
        }
      );
    };

    startFirebaseSync();

    const handleFirebaseVisibilitySync = async () => {
      if (document.visibilityState === 'visible' && firebaseUser && (typeof navigator === 'undefined' || navigator.onLine)) {
        try {
          if (getPendingBackupCount() > 0) {
            await flushOfflineSyncQueue({
              firebaseUser,
              isAdmin: isCloudAdmin || dataRef.current.account?.role === 'admin',
              isCloudAdmin,
              currentStore: dataRef.current,
            });
          }
          const freshStore = await forceRefreshStoreFromFirestore(firebaseUser);
          if (freshStore && !cancelled && getOfflineQueue().length === 0 && !hasPendingSync()) {
            setData((prev) => {
              if (!prev.account?.isLoggedIn) return scopeStoreByAccount(prev);
              const next = scopeStoreByAccount({
                ...normalizeMaktabData(freshStore),
                deletedIds: prev.deletedIds || {},
                account: { ...prev.account, lastSyncedAt: new Date().toISOString() },
              });
              saveToStorage(next);
              return next;
            });
          }
        } catch {}
      }
    };

    document.addEventListener('visibilitychange', handleFirebaseVisibilitySync);
    return () => {
      cancelled = true;
      if (unsubCloud) unsubCloud();
      document.removeEventListener('visibilitychange', handleFirebaseVisibilitySync);
    };
  }, [authReady, firebaseUser?.uid, isCloudAdmin]);

  // Auto-backup pending offline entries immediately whenever internet reconnects
  useEffect(() => {
    if (!authReady || !isUnlocked || !isOnline) return;
    if (getPendingBackupCount() === 0) return;

    const timer = setTimeout(() => {
      flushOfflineSyncQueue({
        firebaseUser,
        isAdmin: isCloudAdmin || dataRef.current.account?.role === 'admin',
        isCloudAdmin,
        currentStore: dataRef.current,
      }).catch(() => {});
    }, 600);

    return () => clearTimeout(timer);
  }, [authReady, isUnlocked, isOnline, firebaseUser?.uid, isCloudAdmin]);

  // Save to BOTH Account storage (local + immutable backup + Express when credentials available) AND Firebase Cloud
  const updateData = (updater: MaktabDataStore | ((prev: MaktabDataStore) => MaktabDataStore)) => {
    setData((prev) => {
      const nextRaw = typeof updater === 'function' ? updater(prev) : updater;
      const stampedRaw: MaktabDataStore = {
        ...nextRaw,
        lastUpdated: new Date().toISOString(),
        deletedIds: nextRaw.deletedIds ?? prev.deletedIds,
      };
      const scoped = scopeStoreByAccount(stampedRaw);
      saveToStorage(scoped);
      if (
        isHydratedRef.current &&
        scoped.account?.isLoggedIn &&
        scoped.account?.identifier &&
        scoped.account?.password
      ) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          markPendingSync(true);
        } else {
          syncWithCloudServer(scoped);
        }
      }
      return scoped;
    });
  };

  // Offline-resilient Firestore + Auto-Backup queue helper
  const syncMutation = (
    op: Parameters<typeof enqueueOfflineOp>[0],
    firestoreTask?: () => Promise<any>
  ) => {
    const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
    if (!onlineNow || !firebaseUser || !firestoreTask) {
      enqueueOfflineOp(op);
      if (firebaseUser && firestoreTask) {
        firestoreTask().catch(() => {});
      }
      return;
    }

    firestoreTask()
      .then(() => {
        clearOfflineQueueItem(op.entity, op.id);
      })
      .catch((err) => {
        console.warn(`Firestore ${op.entity} ${op.action} queued for auto-backup:`, err);
        enqueueOfflineOp(op);
      });
  };

  // Branch CRUD Handlers (Admin only)
  const handleSaveBranch = (branch: Branch) => {
    if (!data.account?.isLoggedIn || data.account?.role !== 'admin') return;
    if (!isValidMin11Mobile(branch.jimmadarPhone || '', true)) return;
    if (branch.teacherPhone && !branch.teacherPhone.includes('@') && !isValidMin11Mobile(branch.teacherPhone, false)) {
      return;
    }
    const tNorm = normalizeIdentifierClient(branch.teacherPhone || '');
    const jNorm = normalizeIdentifierClient(branch.jimmadarPhone || '');
    const hasDuplicatePhone = (data.branches || []).some((b) => {
      if (b.id === branch.id) return false;
      const bt = normalizeIdentifierClient(b.teacherPhone || '');
      const bj = normalizeIdentifierClient(b.jimmadarPhone || '');
      return (tNorm && (tNorm === bt || tNorm === bj)) || (jNorm && (jNorm === bt || jNorm === bj));
    });
    if (hasDuplicatePhone) return;
    updateData((prev) => {
      const exists = prev.branches.some((b) => b.id === branch.id);
      const updatedBranches = exists
        ? prev.branches.map((b) => (b.id === branch.id ? branch : b))
        : [...prev.branches, branch];
      return { ...prev, branches: updatedBranches };
    });

    if (isCloudAdmin) {
      syncMutation(
        { entity: 'branch', action: 'upsert', id: branch.id, branchId: branch.id, payload: branch },
        firebaseUser ? () => upsertCentreToFirestore(firebaseUser.uid, branch) : undefined
      );
    }

    if (data.branches.length === 0) {
      setSelectedBranchId(branch.id);
    }

    triggerSuccessFeedback(
      isBn ? 'কেন্দ্র সংরক্ষণ সফল!' : 'Centre Saved!',
      branch.name
    );
  };

  const handleDeleteBranch = (branchId: string) => {
    if (!data.account?.isLoggedIn || data.account?.role !== 'admin') return;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      branches: (prev.branches || []).filter((b) => b.id !== branchId),
      students: (prev.students || []).filter((s) => s.branchId !== branchId),
      bookSales: (prev.bookSales || []).filter((s) => s.branchId !== branchId),
      feePayments: (prev.feePayments || []).filter((f) => f.branchId !== branchId),
      expenses: (prev.expenses || []).filter((e) => e.branchId !== branchId),
      deposits: (prev.deposits || []).filter((d) => d.branchId !== branchId),
      otherIncomes: (prev.otherIncomes || []).filter((o) => o.branchId !== branchId),
      teacherWithdrawals: (prev.teacherWithdrawals || []).filter((w) => w.branchId !== branchId),
      attendanceRecords: (prev.attendanceRecords || []).filter((a) => a.branchId !== branchId),
      deletedIds: { ...(prev.deletedIds || {}), [branchId]: nowIso },
    }));
    if (isCloudAdmin) {
      syncMutation(
        { entity: 'branch', action: 'delete', id: branchId, branchId },
        firebaseUser ? () => deleteCentreCascadeFromFirestore(branchId) : undefined
      );
    }
    if (selectedBranchId === branchId) {
      setSelectedBranchId('all');
    }
  };

  // Strict centre ownership helper: no active data is ever saved unless bound to a real created centre
  const hasValidBranch = (branchId?: string, branchList: Branch[] = scopedData.branches) => {
    if (!branchId || branchId === 'all' || branchId === 'general' || branchId === 'no_branch') {
      return false;
    }
    return branchList.some((b) => b.id === branchId);
  };

  // Student CRUD Handlers
  const handleSaveStudent = (student: Student) => {
    if (!hasValidBranch(student.branchId)) return;
    if (!isValidMin11Mobile(student.guardianPhone || '', true)) return;

    // Requirement: শিক্ষার্থীদের এক রোল দ্বিতীয়বার এন্ট্রি হবে না (শুধুমাত্র একই কেন্দ্র ও একই জেন্ডারের মধ্যে)
    const studentGender: 'boy' | 'girl' = student.gender === 'girl' ? 'girl' : 'boy';
    const studentRollNum = parseRollToNumber(student.roll);

    const isDuplicateInCurrent = data.students.some((s) => {
      if (s.id === student.id) return false;
      if (s.branchId !== student.branchId) return false;
      const sGender = s.gender === 'girl' ? 'girl' : 'boy';
      if (sGender !== studentGender) return false;
      const sRollNum = parseRollToNumber(s.roll);
      if (studentRollNum !== null && sRollNum !== null) {
        return studentRollNum === sRollNum;
      }
      return s.roll.trim().toLowerCase() === student.roll.trim().toLowerCase();
    });

    if (isDuplicateInCurrent) return;

    updateData((prev) => {
      if (!hasValidBranch(student.branchId, prev.branches)) return prev;
      const isDuplicate = prev.students.some((s) => {
        if (s.id === student.id) return false;
        if (s.branchId !== student.branchId) return false;
        const sGender = s.gender === 'girl' ? 'girl' : 'boy';
        if (sGender !== studentGender) return false;
        const sRollNum = parseRollToNumber(s.roll);
        if (studentRollNum !== null && sRollNum !== null) {
          return studentRollNum === sRollNum;
        }
        return s.roll.trim().toLowerCase() === student.roll.trim().toLowerCase();
      });

      if (isDuplicate) {
        return prev;
      }

      const exists = prev.students.some((s) => s.id === student.id);
      const updatedStudents = exists
        ? prev.students.map((s) => (s.id === student.id ? student : s))
        : [...prev.students, student];

      const updatedFeePayments: FeePayment[] = (prev.feePayments || []).map((fp) => {
        if (fp.studentId === student.id) {
          return {
            ...fp,
            studentName: student.name,
            studentRoll: student.roll,
            studentGender,
          };
        }
        return fp;
      });

      const updatedBookSales = (prev.bookSales || []).map((bs) => {
        if (bs.studentId === student.id) {
          return {
            ...bs,
            studentName: student.name,
            studentRoll: student.roll,
          };
        }
        return bs;
      });

      return {
        ...prev,
        students: updatedStudents,
        feePayments: updatedFeePayments,
        bookSales: updatedBookSales,
      };
    });

    const existedStudent = data.students.some((s) => s.id === student.id);
    syncMutation(
      { entity: 'student', action: 'upsert', id: student.id, branchId: student.branchId, payload: student },
      firebaseUser ? () => upsertStudentToFirestore(firebaseUser.uid, student) : undefined
    );

    const changedFees: FeePayment[] = (data.feePayments || [])
      .filter(
        (fp) =>
          fp.studentId === student.id &&
          (fp.studentName !== student.name ||
            fp.studentRoll !== student.roll ||
            fp.studentGender !== studentGender)
      )
      .map((fp) => ({
        ...fp,
        studentName: student.name,
        studentRoll: student.roll,
        studentGender,
      }));
    changedFees.forEach((fp) => {
      syncMutation(
        { entity: 'feePayment', action: 'upsert', id: fp.id, branchId: fp.branchId, payload: fp },
        firebaseUser ? () => upsertFeePaymentToFirestore(firebaseUser.uid, fp) : undefined
      );
    });

    const changedBookSales = (data.bookSales || [])
      .filter(
        (bs) =>
          bs.studentId === student.id &&
          (bs.studentName !== student.name || bs.studentRoll !== student.roll)
      )
      .map((bs) => ({
        ...bs,
        studentName: student.name,
        studentRoll: student.roll,
      }));
    changedBookSales.forEach((bs) => {
      syncMutation(
        { entity: 'bookSale', action: 'upsert', id: bs.id, branchId: bs.branchId, payload: bs },
        firebaseUser ? () => upsertBookSaleToFirestore(firebaseUser.uid, bs) : undefined
      );
    });
    triggerSuccessFeedback(
      isBn
        ? existedStudent
          ? 'শিক্ষার্থীর তথ্য আপডেট সফল!'
          : 'শিক্ষার্থী ভর্তি সফল!'
        : existedStudent
        ? 'Student Updated!'
        : 'Student Admitted!',
      student.name
    );
  };

  const handleDeleteStudent = (studentId: string) => {
    const targetBranchId =
      data.students.find((s) => s.id === studentId)?.branchId || effectiveBranchId;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      students: prev.students.filter((s) => s.id !== studentId),
      deletedIds: { ...(prev.deletedIds || {}), [studentId]: nowIso },
    }));
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'none') {
      syncMutation(
        { entity: 'student', action: 'delete', id: studentId, branchId: targetBranchId },
        firebaseUser ? () => deleteStudentFromFirestore(targetBranchId, studentId) : undefined
      );
    }
  };

  // Book Handlers
  const handleSaveBook = (book: Book) => {
    updateData((prev) => {
      const exists = prev.books.some((b) => b.id === book.id);
      const updatedBooks = exists
        ? prev.books.map((b) => (b.id === book.id ? book : b))
        : [...prev.books, book];
      return { ...prev, books: updatedBooks };
    });
    const branchIds = (data.branches || []).map((b) => b.id);
    const bId =
      effectiveBranchId !== 'all' && effectiveBranchId !== 'none'
        ? effectiveBranchId
        : data.branches[0]?.id || 'all';

    syncMutation(
      { entity: 'book', action: 'upsert', id: book.id, branchId: bId, payload: book, branchIds },
      firebaseUser
        ? async () => {
            if (isAdmin && isCloudAdmin) {
              await upsertAdminBookToFirestore(firebaseUser.uid, book);
              for (const b of data.branches || []) {
                await upsertCentreBookToFirestore(firebaseUser.uid, b.id, book);
              }
            } else if (bId && bId !== 'all') {
              await upsertCentreBookToFirestore(firebaseUser.uid, bId, book);
            }
          }
        : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'বইয়ের তথ্য সংরক্ষণ সফল!' : 'Book Saved!',
      book.name
    );
  };

  const handleDeleteBook = (bookId: string) => {
    const branchIds = (data.branches || []).map((b) => b.id);
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      books: prev.books.filter((b) => b.id !== bookId),
      deletedIds: { ...(prev.deletedIds || {}), [bookId]: nowIso },
    }));
    syncMutation(
      { entity: 'book', action: 'delete', id: bookId, branchId: 'all', branchIds },
      firebaseUser ? () => deleteBookFromFirestore(isAdmin && isCloudAdmin, branchIds, bookId) : undefined
    );
  };

  // Atomic book sale recording: adds sale AND optionally decrements stock in the exact same state transaction
  const handleRecordSale = (sale: BookSale, updatedBook?: Book) => {
    if (!hasValidBranch(sale.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(sale.branchId, prev.branches)) return prev;
      const nextSales = [...prev.bookSales, sale];
      const nextBooks = updatedBook
        ? prev.books.map((b) => (b.id === updatedBook.id ? updatedBook : b))
        : prev.books;
      return {
        ...prev,
        bookSales: nextSales,
        books: nextBooks,
      };
    });
    syncMutation(
      { entity: 'bookSale', action: 'upsert', id: sale.id, branchId: sale.branchId, payload: sale, updatedBook },
      firebaseUser ? () => upsertBookSaleToFirestore(firebaseUser.uid, sale, updatedBook) : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'বই বিক্রি হিসাব সংরক্ষণ সফল!' : 'Book Sale Saved!',
      `${sale.bookName} · ${toBnCurrency(sale.totalAmount, isBn)}`
    );
  };

  // Fee, Expense, Deposit & Income Handlers with full Edit & Delete (strictly bound to a valid centre)
  const handleSaveFeePayment = (payment: FeePayment) => {
    if (!hasValidBranch(payment.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(payment.branchId, prev.branches)) return prev;
      const exists = prev.feePayments.some((f) => f.id === payment.id);
      const updated = exists
        ? prev.feePayments.map((f) => (f.id === payment.id ? payment : f))
        : [...prev.feePayments, payment];
      return { ...prev, feePayments: updated };
    });
    syncMutation(
      { entity: 'feePayment', action: 'upsert', id: payment.id, branchId: payment.branchId, payload: payment },
      firebaseUser ? () => upsertFeePaymentToFirestore(firebaseUser.uid, payment) : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'বেতন আদায় সফল হয়েছে!' : 'Fee Payment Saved!',
      `${payment.studentName} · ${toBnCurrency(payment.amount, isBn)}`
    );
  };

  const handleDeleteFeePayment = (paymentId: string) => {
    const targetBranchId =
      data.feePayments.find((f) => f.id === paymentId)?.branchId || effectiveBranchId;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      feePayments: prev.feePayments.filter((f) => f.id !== paymentId),
      deletedIds: { ...(prev.deletedIds || {}), [paymentId]: nowIso },
    }));
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'none') {
      syncMutation(
        { entity: 'feePayment', action: 'delete', id: paymentId, branchId: targetBranchId },
        firebaseUser ? () => deleteFeePaymentFromFirestore(targetBranchId, paymentId) : undefined
      );
    }
  };

  const handleSaveExpense = (expense: Expense) => {
    if (!hasValidBranch(expense.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(expense.branchId, prev.branches)) return prev;
      const exists = prev.expenses.some((e) => e.id === expense.id);
      const updated = exists
        ? prev.expenses.map((e) => (e.id === expense.id ? expense : e))
        : [...prev.expenses, expense];
      return { ...prev, expenses: updated };
    });
    syncMutation(
      { entity: 'expense', action: 'upsert', id: expense.id, branchId: expense.branchId, payload: expense },
      firebaseUser ? () => upsertExpenseToFirestore(firebaseUser.uid, expense) : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'ব্যয় হিসাব সংরক্ষণ সফল!' : 'Expense Saved!',
      `${expense.description || expense.category} · ${toBnCurrency(expense.amount, isBn)}`
    );
  };

  const handleDeleteExpense = (expenseId: string) => {
    const targetBranchId =
      data.expenses.find((e) => e.id === expenseId)?.branchId || effectiveBranchId;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== expenseId),
      deletedIds: { ...(prev.deletedIds || {}), [expenseId]: nowIso },
    }));
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'none') {
      syncMutation(
        { entity: 'expense', action: 'delete', id: expenseId, branchId: targetBranchId },
        firebaseUser ? () => deleteExpenseFromFirestore(targetBranchId, expenseId) : undefined
      );
    }
  };

  const handleSaveDeposit = (deposit: Deposit) => {
    if (!hasValidBranch(deposit.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(deposit.branchId, prev.branches)) return prev;
      const exists = prev.deposits.some((d) => d.id === deposit.id);
      const updated = exists
        ? prev.deposits.map((d) => (d.id === deposit.id ? deposit : d))
        : [...prev.deposits, deposit];
      return { ...prev, deposits: updated };
    });
    syncMutation(
      { entity: 'deposit', action: 'upsert', id: deposit.id, branchId: deposit.branchId, payload: deposit },
      firebaseUser ? () => upsertDepositToFirestore(firebaseUser.uid, deposit) : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'টাকা জমা হিসাব সফল হয়েছে!' : 'Deposit Saved!',
      `${deposit.recipient} · ${toBnCurrency(deposit.amount, isBn)}`
    );
  };

  const handleDeleteDeposit = (depositId: string) => {
    const targetBranchId =
      data.deposits.find((d) => d.id === depositId)?.branchId || effectiveBranchId;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      deposits: prev.deposits.filter((d) => d.id !== depositId),
      deletedIds: { ...(prev.deletedIds || {}), [depositId]: nowIso },
    }));
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'none') {
      syncMutation(
        { entity: 'deposit', action: 'delete', id: depositId, branchId: targetBranchId },
        firebaseUser ? () => deleteDepositFromFirestore(targetBranchId, depositId) : undefined
      );
    }
  };

  const handleAddOtherIncome = (inc: OtherIncome) => {
    if (!hasValidBranch(inc.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(inc.branchId, prev.branches)) return prev;
      const list = prev.otherIncomes || [];
      const exists = list.some((o) => o.id === inc.id);
      const updated = exists
        ? list.map((o) => (o.id === inc.id ? inc : o))
        : [...list, inc];
      return { ...prev, otherIncomes: updated };
    });
    syncMutation(
      { entity: 'otherIncome', action: 'upsert', id: inc.id, branchId: inc.branchId || effectiveBranchId, payload: inc },
      firebaseUser ? () => upsertOtherIncomeToFirestore(firebaseUser.uid, inc) : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'আয় হিসাব সংরক্ষণ সফল!' : 'Income Saved!',
      `${inc.title || inc.source || inc.category} · ${toBnCurrency(inc.amount, isBn)}`
    );
  };

  const handleDeleteOtherIncome = (id: string) => {
    const targetBranchId =
      (data.otherIncomes || []).find((o) => o.id === id)?.branchId || effectiveBranchId;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      otherIncomes: (prev.otherIncomes || []).filter((o) => o.id !== id),
      deletedIds: { ...(prev.deletedIds || {}), [id]: nowIso },
    }));
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'none') {
      syncMutation(
        { entity: 'otherIncome', action: 'delete', id, branchId: targetBranchId },
        firebaseUser ? () => deleteOtherIncomeFromFirestore(targetBranchId, id) : undefined
      );
    }
  };

  const handleSaveBookSale = (sale: BookSale) => {
    if (!hasValidBranch(sale.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(sale.branchId, prev.branches)) return prev;
      const list = prev.bookSales || [];
      const exists = list.some((s) => s.id === sale.id);
      const updated = exists
        ? list.map((s) => (s.id === sale.id ? sale : s))
        : [...list, sale];
      return { ...prev, bookSales: updated };
    });
    syncMutation(
      { entity: 'bookSale', action: 'upsert', id: sale.id, branchId: sale.branchId, payload: sale },
      firebaseUser ? () => upsertBookSaleToFirestore(firebaseUser.uid, sale) : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'বই বিক্রি হিসাব সফল হয়েছে!' : 'Book Sale Saved!',
      `${sale.bookName} · ${toBnCurrency(sale.totalAmount, isBn)}`
    );
  };

  const handleDeleteBookSale = (saleId: string) => {
    const targetBranchId =
      (data.bookSales || []).find((s) => s.id === saleId)?.branchId || effectiveBranchId;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      bookSales: (prev.bookSales || []).filter((s) => s.id !== saleId),
      deletedIds: { ...(prev.deletedIds || {}), [saleId]: nowIso },
    }));
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'none') {
      syncMutation(
        { entity: 'bookSale', action: 'delete', id: saleId, branchId: targetBranchId },
        firebaseUser ? () => deleteBookSaleFromFirestore(targetBranchId, saleId) : undefined
      );
    }
  };

  const handleSaveWithdrawal = (withdrawal: TeacherWithdrawal) => {
    if (!hasValidBranch(withdrawal.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(withdrawal.branchId, prev.branches)) return prev;
      return {
        ...prev,
        teacherWithdrawals: [...(prev.teacherWithdrawals || []), withdrawal],
      };
    });
    syncMutation(
      { entity: 'withdrawal', action: 'upsert', id: withdrawal.id, branchId: withdrawal.branchId, payload: withdrawal },
      firebaseUser ? () => upsertWithdrawalToFirestore(firebaseUser.uid, withdrawal) : undefined
    );
  };

  const handleDeleteWithdrawal = (id: string) => {
    const targetBranchId =
      (data.teacherWithdrawals || []).find((w) => w.id === id)?.branchId || effectiveBranchId;
    const nowIso = new Date().toISOString();
    updateData((prev) => ({
      ...prev,
      teacherWithdrawals: (prev.teacherWithdrawals || []).filter((w) => w.id !== id),
      deletedIds: { ...(prev.deletedIds || {}), [id]: nowIso },
    }));
    if (targetBranchId && targetBranchId !== 'all' && targetBranchId !== 'none') {
      syncMutation(
        { entity: 'withdrawal', action: 'delete', id, branchId: targetBranchId },
        firebaseUser ? () => deleteWithdrawalFromFirestore(targetBranchId, id) : undefined
      );
    }
  };

  const handleSaveAttendance = (record: DailyAttendanceRecord) => {
    if (!hasValidBranch(record.branchId)) return;
    updateData((prev) => {
      if (!hasValidBranch(record.branchId, prev.branches)) return prev;
      return { ...prev, attendanceRecords: [...prev.attendanceRecords, record] };
    });
    syncMutation(
      { entity: 'attendance', action: 'upsert', id: record.id, branchId: record.branchId, payload: record },
      firebaseUser ? () => upsertAttendanceToFirestore(firebaseUser.uid, record) : undefined
    );
    triggerSuccessFeedback(
      isBn ? 'দৈনিক উপস্থিতি সংরক্ষণ সফল!' : 'Attendance Saved!',
      isBn ? `মোট উপস্থিত: ${toBnNum(record.totalCount, true)} জন` : `Total: ${record.totalCount}`
    );
  };

  const handleUpdateAccount = (acc: UserAccount) => {
    setData((prev) => {
      const next = scopeStoreByAccount({ ...prev, account: acc });
      saveToStorage(next);
      return next;
    });
  };

  const handleLoginSuccess = (loggedInAcc: UserAccount, serverData: MaktabDataStore | null) => {
    setData((prev) => {
      const keepOldTeacherCentres =
        prev.account?.isLoggedIn &&
        prev.account?.role === 'teacher' &&
        loggedInAcc.role === 'teacher';

      const unionedBranchIds = keepOldTeacherCentres
        ? Array.from(
            new Set([
              ...getAccountBranchIds(prev.account),
              ...getAccountBranchIds(loggedInAcc),
            ])
          )
        : getAccountBranchIds(loggedInAcc);

      const finalAcc: UserAccount = {
        ...loggedInAcc,
        assignedBranchId:
          loggedInAcc.role === 'admin'
            ? 'all'
            : loggedInAcc.assignedBranchId && loggedInAcc.assignedBranchId !== 'all'
            ? loggedInAcc.assignedBranchId
            : unionedBranchIds[0] || '',
        assignedBranchIds: loggedInAcc.role === 'teacher' ? unionedBranchIds : [],
        teacherEmail: loggedInAcc.teacherEmail || firebaseUser?.email || prev.account?.teacherEmail,
      };

      const incomingNorm = serverData ? normalizeMaktabData(serverData) : normalizeMaktabData(prev);
      const base = keepOldTeacherCentres && serverData
        ? mergeMaktabStores(normalizeMaktabData(prev), incomingNorm)
        : incomingNorm;
      const next = scopeStoreByAccount({ ...base, account: finalAcc });
      saveToStorage(next);
      return next;
    });

    if (
      loggedInAcc.role === 'teacher' &&
      loggedInAcc.assignedBranchId &&
      loggedInAcc.assignedBranchId !== 'all'
    ) {
      setSelectedBranchId(loggedInAcc.assignedBranchId);
    } else if (loggedInAcc.role === 'admin') {
      setSelectedBranchId('all');
    } else {
      setSelectedBranchId('none');
    }
  };

  const handleStep1LoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = normalizeIdentifierClient(step1Id);
    const cleanPass = step1Pass.trim();
    if (!cleanId || !cleanPass) {
      setStep1Error('অনুগ্রহ করে কেন্দ্রের/অ্যাডমিনের ইউজার আইডি ও পাসওয়ার্ড দিন।');
      return;
    }

    setStep1Loading(true);
    setStep1Error(null);
    setEmailSetupNotice(null);
    clearCloudAuthError();

    try {
      // Always ensure Step 2 asks for Gmail AFTER Step 1 Username & Password login
      if (firebaseUser) {
        await signOutGoogle().catch(() => {});
      }

      const res = await fetch(getApiUrl('/api/account/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: cleanId, password: cleanPass }),
      });
      const result = await res.json();

      if (res.ok && result.success && result.account) {
        const incomingIds = Array.isArray(result.account.assignedBranchIds)
          ? result.account.assignedBranchIds
          : result.account.assignedBranchId && result.account.assignedBranchId !== 'all'
          ? [result.account.assignedBranchId]
          : [];
        const loggedInAccount: UserAccount = {
          identifier: result.account.identifier,
          password: cleanPass,
          name: result.account.name || cleanId,
          role: result.account.role === 'teacher' ? 'teacher' : 'admin',
          assignedBranchId: result.account.assignedBranchId || incomingIds[0] || 'all',
          assignedBranchIds: result.account.role === 'teacher' ? incomingIds : [],
          isActive: true,
          isLoggedIn: true,
          lastSyncedAt: new Date().toISOString(),
        };
        const serverStore = result.backup ? normalizeMaktabData(result.backup) : null;
        savePendingStep1Creds(null);
        handleLoginSuccess(loggedInAccount, serverStore);
        setStep1Id('');
        setStep1Pass('');
        return;
      }

      if (res.status === 403 || result?.code === 'WRONG_PASSWORD') {
        setStep1Error(result?.error || 'ভুল ইউজার আইডি বা পাসওয়ার্ড! সঠিক তথ্য দিন।');
        return;
      }

      // On fresh published links or other phones, centre credentials created by Admin live in Firebase Cloud!
      // Save them as Step 1 credentials so Step 2 (Gmail sign-in) verifies & unlocks the centre right after.
      savePendingStep1Creds({ identifier: cleanId, password: cleanPass });
      setStep1Id('');
      setStep1Pass('');
    } catch {
      // Offline or Express unreachable -> proceed to Step 2 Gmail verification
      savePendingStep1Creds({ identifier: cleanId, password: cleanPass });
      setStep1Id('');
      setStep1Pass('');
    } finally {
      setStep1Loading(false);
    }
  };

  const handleResetStep1Gate = async () => {
    savePendingStep1Creds(null);
    if (firebaseUser) {
      if (!isCloudAdmin) {
        await clearUserSessionMembershipsFromFirestore(firebaseUser).catch(() => {});
      }
      await signOutGoogle().catch(() => {});
    }
    clearLocalSessionData();
    setStep1Error(null);
    setEmailSetupNotice(null);
    setData((prev) => {
      const cleared = {
        ...prev,
        account: { identifier: '', isLoggedIn: false } as UserAccount,
      };
      saveToStorage(cleared);
      return cleared;
    });
  };

  const handleMandatoryCloudActivate = async () => {
    setSettingUpEmail(true);
    setEmailSetupNotice(null);
    clearCloudAuthError();
    isOAuthInProgressRef.current = true;
    try {
      if (firebaseUser) {
        await signOutGoogle().catch(() => {});
      }
      const user = await signInGoogle();
      setEmailSetupNotice({
        type: 'success',
        text: isBootstrappedAdminEmailCheck(user.email)
          ? `Google ইমেইল (${user.email}) দিয়ে প্রধান অ্যাডমিন ফায়ারবেস ক্লাউড চালু হয়েছে!`
          : `Google ইমেইল (${user.email}) দিয়ে স্থায়ী ফায়ারবেস ক্লাউড চালু হয়েছে!`,
      });
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (errMsg === 'GOOGLE_REDIRECT_STARTED') return;
      if (errMsg.includes('popup-closed-by-user') || errMsg.includes('cancelled-popup-request')) {
        setEmailSetupNotice({ type: 'error', text: 'Google ইমেইল সাইন-ইন বাতিল করা হয়েছে।' });
      } else {
        setEmailSetupNotice({
          type: 'error',
          text: errMsg || 'Google ইমেইল দিয়ে ক্লাউড চালু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
        });
      }
    } finally {
      isOAuthInProgressRef.current = false;
      setSettingUpEmail(false);
    }
  };

  function isBootstrappedAdminEmailCheck(email?: string | null) {
    return String(email || '').trim().toLowerCase() === ADMIN_EMAIL;
  }

  const handleReturnToAdmin = async () => {
    const adminInfo = data.account?.impersonatedFromAdmin;
    if (!adminInfo?.identifier) return;
    const restoredAdminAcc: UserAccount = {
      identifier: adminInfo.identifier,
      password: adminInfo.password,
      name: adminInfo.name || 'প্রধান অ্যাডমিন',
      role: 'admin',
      assignedBranchId: 'all',
      isActive: true,
      isLoggedIn: true,
      lastSyncedAt: new Date().toISOString(),
    };
    handleUpdateAccount(restoredAdminAcc);
    setSelectedBranchId('all');
    try {
      if (firebaseUser && isCloudAdmin) {
        const freshCloud = await forceRefreshStoreFromFirestore(firebaseUser);
        if (freshCloud) {
          const next = scopeStoreByAccount({
            ...normalizeMaktabData(freshCloud),
            account: restoredAdminAcc,
          });
          saveToStorage(next);
          setData(next);
          return;
        }
      }
      const serverData = await fetchFromServer(restoredAdminAcc);
      if (serverData) {
        const next = scopeStoreByAccount({
          ...normalizeMaktabData(serverData),
          account: restoredAdminAcc,
        });
        saveToStorage(next);
        setData(next);
      }
    } catch {}
  };

  const handleRestoreFullData = (restored: MaktabDataStore) => {
    updateData(restored);
  };

  // Branch & Month-Year Filtered Statistics from strictly scopedData (and empty unless Cloud connected)
  const stats = useMemo(() => {
    if (!isLoggedIn || effectiveBranchId === 'none') {
      return {
        studentCount: 0,
        feeSum: 0,
        feeTeacher50: 0,
        feeNet50: 0,
        expenseSum: 0,
        bookSum: 0,
        depositSum: 0,
        totalIncome: 0,
        netMoney: 0,
      };
    }

    const isAll = effectiveBranchId === 'all' && (isAdmin || effectiveData.branches.length > 1);

    const branchStudents = isAll
      ? (effectiveData.students || [])
      : (effectiveData.students || []).filter((s) => s.branchId === effectiveBranchId);

    const branchFeesAll = (effectiveData.feePayments || []).filter((f) =>
      isAll || f.branchId === effectiveBranchId
    );
    const branchSalesAll = (effectiveData.bookSales || []).filter((s) =>
      isAll || s.branchId === effectiveBranchId
    );
    const branchOtherIncomesAll = (effectiveData.otherIncomes || []).filter((o) =>
      isAll || o.branchId === effectiveBranchId
    );
    const branchExpensesAll = (effectiveData.expenses || []).filter((exp) =>
      isAll || exp.branchId === effectiveBranchId
    );
    const branchDepositsAll = (effectiveData.deposits || []).filter((dep) =>
      isAll || dep.branchId === effectiveBranchId
    );

    const allTimeFeeNet50 = branchFeesAll.reduce((sum, f) => sum + f.amount, 0) * 0.5;
    const allTimeBookSum = branchSalesAll.reduce((sum, s) => sum + s.totalAmount, 0);
    const allTimeOtherSum = branchOtherIncomesAll.reduce((sum, o) => sum + o.amount, 0);
    const allTimeExpenseSum = branchExpensesAll.reduce((sum, e) => sum + e.amount, 0);
    const allTimeDepositSum = branchDepositsAll.reduce((sum, d) => sum + d.amount, 0);
    const netMoney = (allTimeFeeNet50 + allTimeBookSum + allTimeOtherSum) - allTimeExpenseSum - allTimeDepositSum;

    const monthlyFees = branchFeesAll.filter((f) => matchesMonthYear(f, selectedMonth, selectedYear));
    const monthlySales = branchSalesAll.filter((s) => matchesMonthYear(s, selectedMonth, selectedYear));
    const monthlyOtherIncomes = branchOtherIncomesAll.filter((o) => matchesMonthYear(o, selectedMonth, selectedYear));
    const monthlyExpenses = branchExpensesAll.filter((e) => matchesMonthYear(e, selectedMonth, selectedYear));
    const monthlyDeposits = branchDepositsAll.filter((d) => matchesMonthYear(d, selectedMonth, selectedYear));

    const feeSum = monthlyFees.reduce((sum, f) => sum + f.amount, 0);
    const feeTeacher50 = feeSum * 0.5;
    const feeNet50 = feeSum * 0.5;

    const bookSum = monthlySales.reduce((sum, s) => sum + s.totalAmount, 0);
    const otherSum = monthlyOtherIncomes.reduce((sum, o) => sum + o.amount, 0);
    const totalIncome = feeSum + bookSum + otherSum;

    const expenseSum = monthlyExpenses.reduce((sum, e) => sum + e.amount, 0);
    const depositSum = monthlyDeposits.reduce((sum, d) => sum + d.amount, 0);

    return {
      studentCount: branchStudents.length,
      feeSum,
      feeTeacher50,
      feeNet50,
      expenseSum,
      bookSum,
      depositSum,
      totalIncome,
      netMoney,
    };
  }, [effectiveData, isLoggedIn, isAdmin, effectiveBranchId, selectedMonth, selectedYear]);

  // Current Branch Display Name
  const currentBranch = effectiveData.branches.find((b) => b.id === effectiveBranchId);
  const currentBranchDisplayName = !isLoggedIn
    ? (isBn ? 'কেন্দ্র যুক্ত করা হয়নি' : 'No Centre Connected')
    : isAdmin
    ? effectiveBranchId === 'all'
      ? effectiveData.branches.length === 0
        ? t.noBranchesYetName
        : t.allBranchesName
      : currentBranch?.name || t.appTitle
    : effectiveBranchId === 'all' && effectiveData.branches.length > 1
    ? (isBn
        ? `সকল যুক্ত কেন্দ্র (${toBnNum(effectiveData.branches.length, isBn)}টি)`
        : `All Connected Centres (${effectiveData.branches.length})`)
    : currentBranch?.name || (isBn ? 'কেন্দ্র নির্ধারিত নয়' : 'Centre Not Connected');

  // Requirement 2: English AM/PM beside Clock
  const dayNameFormatted = isBn
    ? BENGALI_DAYS[currentTime.getDay()]
    : ENGLISH_DAYS[currentTime.getDay()];

  const dateFormatted = formatDateDDMMYYYY(currentTime, isBn);

  const hours24 = currentTime.getHours();
  const ampmEnglish = hours24 >= 12 ? 'PM' : 'AM'; // Requirement 2: Explicitly English AM/PM
  const hours12 = hours24 % 12 || 12;
  const hh = hours12 < 10 ? `0${hours12}` : `${hours12}`;
  const mm = currentTime.getMinutes() < 10 ? `0${currentTime.getMinutes()}` : `${currentTime.getMinutes()}`;
  const ss = currentTime.getSeconds() < 10 ? `0${currentTime.getSeconds()}` : `${currentTime.getSeconds()}`;

  if (isSecurityLocked && securityConfig?.enabled) {
    return (
      <AppLockScreen
        config={securityConfig}
        accountName={data.account?.name || data.account?.identifier}
        onUnlock={() => setIsSecurityLocked(false)}
        onForgotPinReset={async () => {
          disableSecurity();
          setSecurityConfig(null);
          setIsSecurityLocked(false);
          setShowSecurityBanner(true);
          await handleResetStep1Gate();
        }}
        language={language}
      />
    );
  }

  return (
    <div
      className={`min-h-screen ${
        isAdmin ? 'theme-admin' : 'theme-user'
      } ${
        isDarkMode ? 'dark text-gray-100' : 'light text-slate-900'
      } transition-colors duration-300 font-sans touch-pan-y select-none overflow-x-hidden`}
    >
      {/* Mobile Wrapper Container - Fixed width with zero horizontal swipe */}
      <div className="max-w-md mx-auto min-h-screen pb-10 relative overflow-x-hidden flex flex-col justify-between shadow-2xl">
        <div>
          {/* ========================================================
              TOP BANNER (STICKY & FROZEN AT TOP)
              ======================================================== */}
          <div
            className={`${
              isAdmin ? 'admin-banner' : 'user-banner'
            } live-banner-shell live-banner-animated rounded-b-3xl px-4 py-3.5 text-white text-center sticky top-0 z-40 shadow-2xl backdrop-blur-xl`}
          >
            {/* Dedicated z-0 Background Layer (Strictly Behind All Text & Controls) */}
            <div className="live-banner-bg-layer" aria-hidden="true">
              {/* Visibly Flowing Live Aurora Light Clouds */}
              <div
                className={`absolute -top-8 -left-8 w-36 h-36 ${
                  isAdmin ? 'bg-yellow-300/28' : 'bg-cyan-300/28'
                } rounded-full blur-2xl pointer-events-none live-aurora-orb-1`}
              ></div>
              <div
                className={`absolute -bottom-10 -right-8 w-36 h-36 ${
                  isAdmin ? 'bg-amber-300/25' : 'bg-emerald-300/28'
                } rounded-full blur-2xl pointer-events-none live-aurora-orb-2`}
              ></div>

              {/* Bubbles Rising All the Way Up to the Top & Bursting Strictly Behind Text */}
              {[
                { left: '5%', size: 'w-4 h-4', delay: '-0.8s', dur: '5.2s', tintAdmin: 'bg-yellow-100/35', tintUser: 'bg-cyan-100/35' },
                { left: '12%', size: 'w-6 h-6', delay: '-2.6s', dur: '6.4s', tintAdmin: 'bg-amber-100/30', tintUser: 'bg-emerald-100/30' },
                { left: '19%', size: 'w-3.5 h-3.5', delay: '-1.4s', dur: '4.9s', tintAdmin: 'bg-yellow-50/35', tintUser: 'bg-sky-100/35' },
                { left: '26%', size: 'w-7 h-7', delay: '-3.9s', dur: '6.8s', tintAdmin: 'bg-amber-200/30', tintUser: 'bg-teal-100/30' },
                { left: '34%', size: 'w-5 h-5', delay: '-0.4s', dur: '5.7s', tintAdmin: 'bg-yellow-100/35', tintUser: 'bg-cyan-100/35' },
                { left: '42%', size: 'w-4 h-4', delay: '-3.1s', dur: '6.0s', tintAdmin: 'bg-amber-100/30', tintUser: 'bg-emerald-100/30' },
                { left: '49%', size: 'w-6 h-6', delay: '-1.9s', dur: '6.5s', tintAdmin: 'bg-yellow-50/30', tintUser: 'bg-sky-100/30' },
                { left: '56%', size: 'w-3.5 h-3.5', delay: '-4.5s', dur: '5.0s', tintAdmin: 'bg-yellow-100/35', tintUser: 'bg-cyan-100/35' },
                { left: '63%', size: 'w-5 h-5', delay: '-2.2s', dur: '6.2s', tintAdmin: 'bg-amber-200/30', tintUser: 'bg-teal-100/30' },
                { left: '70%', size: 'w-7 h-7', delay: '-0.9s', dur: '7.0s', tintAdmin: 'bg-yellow-100/30', tintUser: 'bg-emerald-100/30' },
                { left: '77%', size: 'w-4 h-4', delay: '-3.6s', dur: '5.4s', tintAdmin: 'bg-amber-100/35', tintUser: 'bg-sky-100/35' },
                { left: '84%', size: 'w-6 h-6', delay: '-1.5s', dur: '6.3s', tintAdmin: 'bg-yellow-50/30', tintUser: 'bg-cyan-100/30' },
                { left: '90%', size: 'w-3.5 h-3.5', delay: '-4.2s', dur: '5.1s', tintAdmin: 'bg-amber-200/35', tintUser: 'bg-teal-100/35' },
                { left: '95%', size: 'w-5 h-5', delay: '-2.9s', dur: '5.9s', tintAdmin: 'bg-yellow-100/30', tintUser: 'bg-emerald-100/30' },
              ].map((bubble, idx) => (
                <span
                  key={idx}
                  className={`live-banner-mote ${bubble.size} ${isAdmin ? bubble.tintAdmin : bubble.tintUser}`}
                  style={{
                    left: bubble.left,
                    animationDelay: bubble.delay,
                    animationDuration: bubble.dur,
                  }}
                />
              ))}

              {/* Gliding Luminous Bottom Edge Wave */}
              <div
                className={`live-banner-edge-glow ${
                  isAdmin
                    ? 'bg-gradient-to-r from-transparent via-yellow-200 to-transparent'
                    : 'bg-gradient-to-r from-transparent via-cyan-200 to-transparent'
                }`}
              />
            </div>

            {/* Interactive Touch Water Surface Ripples on Top Banner */}
            <WaterSurfaceRippleLayer isAdmin={isAdmin} />

            {/* Header Row: Compact Language (Left), Larger Ornate Title (Center), Compact Theme (Right) */}
            <div className="mb-2.5 relative z-10 flex flex-col items-center">
              <div className="w-full flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => setLanguage(language === 'bn' ? 'en' : 'bn')}
                  title={isBn ? 'Switch to English' : 'বাংলায় দেখুন'}
                  aria-label={isBn ? 'Switch to English' : 'বাংলায় দেখুন'}
                  className={`flex items-center justify-center gap-1 border ${
                    isAdmin
                      ? 'bg-amber-600/85 hover:bg-amber-500/90 border-yellow-200/70 text-yellow-50'
                      : 'bg-teal-700/85 hover:bg-cyan-600/90 border-cyan-200/60 text-cyan-50'
                  } h-6.5 px-1.5 rounded-full text-[9.5px] font-black transition active:scale-95 shadow-md cursor-pointer shrink-0`}
                >
                  <i className="fa-solid fa-language text-[10px] text-cyan-200"></i>
                  <span>{isBn ? 'EN' : 'বাং'}</span>
                </button>

                <div className="min-w-0 flex-1 flex flex-col items-center">
                  <div className="flex items-center justify-center gap-1 max-w-full">
                    <span className={`text-[11px] ${isAdmin ? 'text-yellow-100' : 'text-amber-300'} drop-shadow shrink-0`} aria-hidden="true">✦</span>
                    <h2
                      className={`brand-title-ornate ${
                        isAdmin ? 'brand-title-admin' : 'brand-title-user'
                      } ${isBn ? 'text-[clamp(21px,5.8vw,27px)] sm:text-[27px]' : 'text-[clamp(17px,4.8vw,22px)] sm:text-[22px]'} text-center whitespace-nowrap tracking-normal`}
                    >
                      {t.appTitle}
                    </h2>
                    <span className={`text-[11px] ${isAdmin ? 'text-yellow-100' : 'text-amber-300'} drop-shadow shrink-0`} aria-hidden="true">✦</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setIsDarkMode(!isDarkMode)}
                  title={isDarkMode ? t.themeLight : t.themeDark}
                  aria-label={isDarkMode ? t.themeLight : t.themeDark}
                  className={`flex items-center justify-center gap-1 border ${
                    isAdmin
                      ? 'bg-amber-600/85 hover:bg-amber-500/90 border-yellow-200/70 text-yellow-50'
                      : 'bg-teal-700/85 hover:bg-cyan-600/90 border-cyan-200/60 text-cyan-50'
                  } h-6.5 w-6.5 sm:w-auto sm:px-2 rounded-full text-[9.5px] font-black transition active:scale-95 shadow-md cursor-pointer shrink-0`}
                >
                  <i className={`fa-solid ${isDarkMode ? 'fa-sun text-yellow-200' : 'fa-moon text-cyan-100'} text-[11px]`}></i>
                  <span className="hidden sm:inline">{isDarkMode ? t.themeLight : t.themeDark}</span>
                </button>
              </div>

              <div
                className={`h-[2px] w-52 sm:w-64 mt-0.5 rounded-full bg-gradient-to-r from-transparent ${
                  isAdmin ? 'via-yellow-100/90' : 'via-amber-300/90'
                } to-transparent`}
                aria-hidden="true"
              />
              {isUnlocked && isAdmin && (
                <span className="text-[9px] font-black tracking-wider uppercase px-2 py-0.5 rounded-md mt-1 bg-yellow-300/25 text-yellow-100 border border-yellow-200/50">
                  {isBn ? 'অ্যাডমিন তদারকি প্যানেল' : 'Admin Governance'}
                </span>
              )}
            </div>

            {/* Live Date (DD - MM - YYYY) & Crisp Clock with English AM/PM */}
            <div className={`relative z-10 ${isAdmin ? 'bg-amber-950/65 border-yellow-200/45' : 'bg-slate-950/60 border-cyan-200/40'} border rounded-2xl py-2 px-3 mb-2.5 backdrop-blur-md shadow-inner tabular-nums`}>
              <p className="text-xs sm:text-sm text-white font-bold tracking-wide flex items-center justify-center gap-2 drop-shadow-sm">
                <span className="flex items-center">
                  <i className="fa-regular fa-calendar-days text-yellow-300 mr-1"></i>
                  <span>{t.dateLabel} </span>
                  <span className="text-yellow-200 ml-1 font-extrabold">{dateFormatted}</span>
                </span>
                <span className={isAdmin ? 'text-yellow-300/70' : 'text-cyan-200/70'}>|</span>
                <span>
                  <span>{t.dayLabel} </span>
                  <span className={`${isAdmin ? 'text-amber-100' : 'text-emerald-100'} ml-1 font-extrabold`}>{dayNameFormatted}</span>
                </span>
              </p>
              <div className="mt-1.5 flex items-center justify-center">
                <span className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-xl border ${
                  isAdmin
                    ? 'bg-amber-900/70 border-yellow-300/45 text-yellow-100'
                    : 'bg-slate-900/75 border-cyan-200/45 text-white'
                } shadow-sm`}>
                  <i className="fa-regular fa-clock text-yellow-300 text-xs sm:text-sm"></i>
                  <span className="text-xs sm:text-sm font-bold text-yellow-200">{t.timeLabel}</span>
                  <span className="text-[15px] sm:text-base font-black text-white tracking-wider tabular-nums drop-shadow-sm">
                    {toBnNum(`${hh}:${mm}:${ss}`, isBn)}
                  </span>
                  <span className="text-[11px] font-black tracking-wide text-yellow-200 bg-white/15 px-1.5 py-0.5 rounded-md">
                    {ampmEnglish}
                  </span>
                </span>
              </div>

              </div>

            {/* Top Balance & Branch Strip — Only shown AFTER BOTH ID/Pass AND Cloud Activation */}
            <div className={`relative z-10 flex items-center justify-between gap-2 pt-2 border-t ${isAdmin ? 'border-yellow-300/35' : 'border-cyan-200/30'}`}>
              {!isUnlocked ? (
                <div className="w-full bg-slate-900/55 border border-cyan-300/45 rounded-xl px-3 py-2 text-xs text-emerald-100 font-black flex items-center justify-center gap-2 shadow-md">
                  <i className={`fa-solid ${(hasVerifiedLocalLogin || pendingStep1Creds) ? 'fa-cloud-arrow-up' : 'fa-key'} text-yellow-300`}></i>
                  <span>
                    {(hasVerifiedLocalLogin || pendingStep1Creds)
                      ? isBn
                        ? '২য় ধাপ: এখন আপনার জিমেইল (Gmail) দিয়ে ভেরিফাই করুন'
                        : 'Step 2: Sign in with Gmail to unlock'
                      : isBn
                      ? '১ম ধাপ: আগে ইউজার আইডি ও পাসওয়ার্ড দিয়ে লগইন করুন'
                      : 'Step 1: Enter User ID & Password first'}
                  </span>
                </div>
              ) : isAdmin ? (
                <>
                  <div
                    className="bg-amber-950/55 border border-yellow-300/55 rounded-xl px-2.5 py-1.5 text-xs text-yellow-100 font-bold flex items-center shadow-md select-text tabular-nums"
                    title={isBn ? 'কেন্দ্রের মোট টাকা' : 'Centre Total Money'}
                  >
                    <i className="fa-solid fa-vault text-yellow-300 mr-1 text-xs"></i>
                    <span className="text-[11px]">{t.allBranchesTotalMoney}</span>
                    <span className="text-yellow-300 ml-1.5 font-black text-xs">
                      {toBnCurrency(stats.netMoney, isBn)}
                    </span>
                  </div>

                  {/* Admin Branch Selector */}
                  <div className="relative flex-1">
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="w-full bg-amber-700/90 hover:bg-amber-600 border border-yellow-300/60 text-white text-xs font-bold rounded-xl px-2 py-1.5 outline-none cursor-pointer appearance-none pr-6 shadow-md text-ellipsis overflow-hidden whitespace-nowrap"
                    >
                      {effectiveData.branches.length === 0 ? (
                        <option value="none" className="bg-amber-950 text-white">{t.noBranchOption}</option>
                      ) : (
                        <>
                          <option value="all" className="bg-amber-950 text-white">{t.allBranchesOption}</option>
                          {effectiveData.branches.map((b) => (
                            <option key={b.id} value={b.id} className="bg-amber-950 text-white">
                              {b.name}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
                    <i className="fa-solid fa-chevron-down absolute right-2 top-1/2 -translate-y-1/2 text-yellow-200 text-[10px] pointer-events-none"></i>
                  </div>
                </>
              ) : isTeacher && effectiveData.branches.length > 0 ? (
                <>
                  <div className="bg-slate-900/55 border border-cyan-300/50 rounded-xl px-2.5 py-1.5 text-xs text-emerald-100 font-bold flex items-center shadow-md tabular-nums">
                    <i className="fa-solid fa-wallet text-cyan-300 mr-1 text-xs"></i>
                    <span className="text-[11px]">
                      {effectiveData.branches.length > 1
                        ? (isBn ? 'কেন্দ্রের নিট:' : 'Centre Net:')
                        : t.allBranchesTotalMoney}
                    </span>
                    <span className="text-yellow-200 ml-1.5 font-black text-xs">
                      {toBnCurrency(stats.netMoney, isBn)}
                    </span>
                  </div>
                  {effectiveData.branches.length > 1 ? (
                    <div className="relative flex-1">
                      <select
                        value={effectiveBranchId}
                        onChange={(e) => setSelectedBranchId(e.target.value)}
                        className="w-full bg-teal-800/90 hover:bg-cyan-700 border border-cyan-300/55 text-white text-xs font-bold rounded-xl px-2 py-1.5 outline-none cursor-pointer appearance-none pr-6 shadow-md text-ellipsis overflow-hidden whitespace-nowrap"
                      >
                        <option value="all" className="bg-slate-900 text-white">
                          {isBn
                            ? `সকল যুক্ত কেন্দ্র (${toBnNum(effectiveData.branches.length, isBn)}টি)`
                            : `All Connected (${effectiveData.branches.length})`}
                        </option>
                        {effectiveData.branches.map((b) => (
                          <option key={b.id} value={b.id} className="bg-slate-900 text-white">
                            {b.name}
                          </option>
                        ))}
                      </select>
                      <i className="fa-solid fa-chevron-down absolute right-2 top-1/2 -translate-y-1/2 text-cyan-200 text-[10px] pointer-events-none"></i>
                    </div>
                  ) : (
                    <div className="flex-1 bg-teal-800/75 border border-cyan-300/50 text-white text-xs font-bold rounded-xl px-2.5 py-1.5 text-center truncate shadow-md">
                      <i className="fa-solid fa-mosque text-emerald-300 mr-1 text-[10px]"></i>
                      <span>{effectiveData.branches[0].name}</span>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="bg-slate-900/55 border border-cyan-300/45 rounded-xl px-2.5 py-1.5 text-[11px] text-emerald-100 font-bold flex items-center shadow-md">
                    <i className="fa-solid fa-link-slash text-cyan-300 mr-1.5 text-xs"></i>
                    <span>{isBn ? 'কেন্দ্র যুক্ত নেই' : 'No Centre Linked'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBranchModalTab('centres');
                      setIsBranchModalOpen(true);
                    }}
                    className="flex-1 bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 hover:from-emerald-500 hover:via-teal-500 hover:to-sky-500 text-white text-xs font-black rounded-xl px-2.5 py-1.5 flex items-center justify-center gap-1.5 shadow-md cursor-pointer active:scale-95 transition border border-cyan-200/50"
                  >
                    <i className="fa-solid fa-link text-[10px]"></i>
                    <span>{isBn ? 'কেন্দ্র যুক্ত করুন' : 'Connect Centre'}</span>
                  </button>
                </>
              )}
            </div>
            <div className="relative z-10">
              <PWAInstallButton language={language} />
            </div>
          </div>

          {!authReady ? (
            <div className="px-3 mt-6">
              <div className="bg-gradient-to-br from-emerald-950/95 via-teal-950 to-sky-950/90 border border-cyan-400/45 rounded-3xl p-6 text-center space-y-3 shadow-2xl">
                <i className="fa-solid fa-spinner fa-spin text-cyan-300 text-2xl"></i>
                <p className="text-sm font-black text-emerald-100">
                  {isBn ? 'অ্যাকাউন্ট ও ক্লাউড সংযোগ যাচাই হচ্ছে...' : 'Checking Account & Cloud status...'}
                </p>
              </div>
            </div>
          ) : !isUnlocked ? (
            !(hasVerifiedLocalLogin || pendingStep1Creds) ? (
              /* STEP 1: STRICTLY USERNAME/ID & PASSWORD FIRST */
              <div className="px-3 mt-4">
                <div className="bg-gradient-to-br from-emerald-950/95 via-teal-950/95 to-sky-950/95 border-2 border-cyan-400/50 rounded-3xl p-5 space-y-4 shadow-2xl">
                  <div className="flex items-center gap-3 border-b border-cyan-400/30 pb-3">
                    <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-emerald-500/30 to-sky-500/30 border border-cyan-300/55 flex items-center justify-center text-cyan-200 text-xl shadow shrink-0">
                      <i className="fa-solid fa-key"></i>
                    </div>
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-cyan-400/20 text-cyan-200 border border-cyan-300/45">
                        ধাপ ১ / ২ — ইউজার আইডি ও পাসওয়ার্ড
                      </span>
                      <h3 className="text-base font-black text-white mt-1">
                        ইউজার আইডি ও পাসওয়ার্ড দিয়ে লগইন করুন
                      </h3>
                    </div>
                  </div>

                  <p className="text-xs text-emerald-100/90 leading-relaxed">
                    অ্যাপে প্রবেশ করতে প্রথমে আপনার কেন্দ্রের (অথবা অ্যাডমিনের) নির্ধারিত ইউজার আইডি ও পাসওয়ার্ড দিন। এর পরের ধাপে আপনার জিমেইল (Gmail) চাওয়া হবে।
                  </p>

                  {step1Error && (
                    <div className="p-3 bg-rose-950/90 border border-rose-400/70 rounded-2xl text-xs font-bold text-rose-100 leading-relaxed">
                      {step1Error}
                    </div>
                  )}

                  {emailSetupNotice && (
                    <div
                      className={`p-3 rounded-2xl text-xs font-bold border leading-relaxed ${
                        emailSetupNotice.type === 'success'
                          ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                          : 'bg-rose-950/90 border-rose-500/60 text-rose-200'
                      }`}
                    >
                      {emailSetupNotice.text}
                    </div>
                  )}

                  <form onSubmit={handleStep1LoginSubmit} className="space-y-3.5">
                    <div>
                      <label className="text-xs font-bold text-emerald-100 flex items-center gap-1.5 mb-1.5">
                        <i className="fa-solid fa-user text-cyan-300"></i>
                        <span>কেন্দ্র / ইউজার আইডি (মোবাইল নম্বর)</span>
                      </label>
                      <input
                        type="text"
                        value={step1Id}
                        onChange={(e) => setStep1Id(e.target.value)}
                        placeholder="আপনার আইডি বা মোবাইল নম্বর লিখুন"
                        className="w-full bg-slate-900/80 border border-cyan-400/45 focus:border-emerald-300 rounded-2xl px-4 py-3 text-sm text-white font-bold placeholder-cyan-200/45 outline-none transition font-mono"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-emerald-100 flex items-center gap-1.5 mb-1.5">
                        <i className="fa-solid fa-lock text-cyan-300"></i>
                        <span>পাসওয়ার্ড বা পিন</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showStep1Pass ? 'text' : 'password'}
                          value={step1Pass}
                          onChange={(e) => setStep1Pass(e.target.value)}
                          placeholder="গোপন পাসওয়ার্ড দিন"
                          className="w-full bg-slate-900/80 border border-cyan-400/45 focus:border-emerald-300 rounded-2xl px-4 py-3 pr-12 text-sm text-white font-bold placeholder-cyan-200/45 outline-none transition font-mono"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowStep1Pass((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 text-cyan-200 hover:text-emerald-300 cursor-pointer"
                          title={showStep1Pass ? 'লুকান' : 'দেখুন'}
                        >
                          <i className={`fa-solid ${showStep1Pass ? 'fa-eye-slash text-emerald-300' : 'fa-eye'}`}></i>
                        </button>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={step1Loading}
                      className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 hover:from-emerald-500 hover:via-teal-500 hover:to-sky-500 text-white font-black text-sm rounded-2xl shadow-xl flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer disabled:opacity-60 border border-cyan-200/40"
                    >
                      <i className={`fa-solid ${step1Loading ? 'fa-spinner fa-spin' : 'fa-right-to-bracket'}`}></i>
                      <span>{step1Loading ? 'যাচাই হচ্ছে...' : 'লগইন করুন (পরবর্তী ধাপে জিমেইল) →'}</span>
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              /* STEP 2: AFTER ENTERING USER ID & PASSWORD, ASK FOR GMAIL BEFORE SHOWING ANY DATA */
              <div className="px-3 mt-4">
                <div className="bg-gradient-to-br from-emerald-950/95 via-teal-950/95 to-sky-950/95 border-2 border-cyan-300/50 rounded-3xl p-5 space-y-4 shadow-2xl text-center">
                  <div className="flex items-center justify-between gap-2 bg-slate-900/70 border border-cyan-400/40 rounded-2xl px-3 py-2 text-left">
                    <div className="min-w-0">
                      <p className="text-[10px] font-black text-emerald-200 flex items-center gap-1">
                        <i className="fa-solid fa-circle-check text-emerald-300"></i>
                        <span>ধাপ ১ সম্পন্ন — ইউজার ও পাসওয়ার্ড প্রবেশকৃত</span>
                      </p>
                      <p className="text-xs font-bold text-white truncate font-mono">
                        আইডি: {data.account?.identifier || pendingStep1Creds?.identifier}
                        {data.account?.role === 'admin' ? ' (অ্যাডমিন)' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetStep1Gate}
                      className="px-2.5 py-1 rounded-xl bg-teal-700 hover:bg-sky-600 border border-cyan-300/50 text-[11px] font-bold text-white shrink-0 cursor-pointer shadow"
                    >
                      অন্য আইডি দিন
                    </button>
                  </div>

                  <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-emerald-500/30 to-sky-500/30 border border-cyan-300/55 flex items-center justify-center text-cyan-200 text-2xl shadow-lg">
                    <i className="fa-brands fa-google"></i>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-cyan-400/20 text-cyan-200 border border-cyan-300/45">
                      ধাপ ২ / ২ — জিমেইল যাচাই
                    </span>
                    <h3 className="text-base sm:text-lg font-black text-white">
                      {hasAdminEmailMismatch
                        ? 'সঠিক অ্যাডমিন জিমেইল (Gmail) দিয়ে সাইন-ইন করুন'
                        : 'এখন আপনার জিমেইল (Gmail) দিন'}
                    </h3>
                    <p className="text-xs text-emerald-100/90 leading-relaxed">
                      ইউজার আইডি ও পাসওয়ার্ডের পর এখন নির্ধারিত জিমেইল (Google ইমেইল) দিয়ে সাইন-ইন করলেই ক্লাউড সংযোগসহ অ্যাপের সকল হিসাব ও তথ্য চালু হবে।
                    </p>
                  </div>

                  {(cloudAuthError || emailSetupNotice?.type === 'error') && (
                    <div className="p-3 bg-rose-950/90 border border-rose-500/60 rounded-2xl text-xs font-bold text-rose-200 text-left leading-relaxed">
                      {cloudAuthError || emailSetupNotice?.text}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleMandatoryCloudActivate}
                    disabled={settingUpEmail}
                    className="w-full py-3.5 px-4 bg-white hover:bg-emerald-50 text-slate-950 font-black text-sm rounded-2xl shadow-xl flex items-center justify-center gap-2.5 active:scale-95 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className={`fa-brands fa-google text-teal-700 text-base ${settingUpEmail ? 'fa-spin' : ''}`}></i>
                    <span>
                      {settingUpEmail
                        ? 'জিমেইল যাচাই হচ্ছে...'
                        : hasAdminEmailMismatch
                        ? 'সঠিক জিমেইল নির্বাচন করুন'
                        : 'জিমেইল (Google) দিয়ে লগইন সম্পন্ন করুন'}
                    </span>
                  </button>
                </div>
              </div>
            )
          ) : (
            <>
              {/* Admin Oversight Impersonation Banner */}
              {effectiveData.account?.impersonatedFromAdmin && (
                <div className="px-3 mt-2.5">
                  <div className="bg-gradient-to-r from-amber-950/95 via-slate-900 to-amber-950/95 border border-amber-400/70 rounded-2xl px-3 py-2 flex items-center justify-between gap-2 shadow-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm shrink-0">👁️</span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-amber-200 truncate">
                          তদারকি মোড: {effectiveData.account.name || effectiveData.account.identifier}
                        </p>
                        <p className="text-[10px] text-amber-100/75 truncate">
                          অ্যাডমিন ({effectiveData.account.impersonatedFromAdmin.name || effectiveData.account.impersonatedFromAdmin.identifier}) হিসেবে তদারকি চলছে
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleReturnToAdmin}
                      className="px-2.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] rounded-xl shadow active:scale-95 transition cursor-pointer shrink-0 flex items-center gap-1"
                    >
                      <i className="fa-solid fa-shield-halved text-[10px]"></i>
                      <span>অ্যাডমিনে ফিরুন</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Prompt Banner when Cloud is connected but no centre is connected yet */}
              {(!isLoggedIn || (!isAdmin && effectiveData.branches.length === 0)) && (
                <div className="px-3 mt-2.5">
                  <div className="bg-amber-950/70 border border-amber-500/50 rounded-2xl p-3 flex items-center justify-between gap-2 shadow-lg">
                    <div className="text-[11px] text-amber-100 leading-snug">
                      <span className="font-black text-amber-300 block">
                        {isLoggedIn
                          ? 'আপনার অ্যাকাউন্টে এখনো কোনো কেন্দ্র নির্ধারিত নেই।'
                          : 'অন্য কোনো কেন্দ্র বা অ্যাডমিনের তথ্য এখানে দেখা যাবে না।'}
                      </span>
                      <span className="text-amber-100/80">
                        হিসাব ও তালিকা দেখতে আপনার কেন্দ্রের আইডি ও পাসওয়ার্ড দিয়ে যুক্ত করুন।
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setBranchModalTab('centres');
                        setIsBranchModalOpen(true);
                      }}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] rounded-xl shrink-0 cursor-pointer shadow"
                    >
                      কেন্দ্র যুক্ত
                    </button>
                  </div>
                </div>
              )}

              {emailSetupNotice && (
                <div className="px-3 mt-2.5">
                  <div
                    className={`rounded-2xl p-3 flex items-center justify-between gap-2 text-xs font-bold border shadow-lg ${
                      emailSetupNotice.type === 'success'
                        ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
                        : 'bg-rose-950/90 border-rose-500/60 text-rose-200'
                    }`}
                  >
                    <span className="leading-snug">{emailSetupNotice.text}</span>
                    <button
                      type="button"
                      onClick={() => setEmailSetupNotice(null)}
                      className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <i className="fa-solid fa-xmark text-[10px]"></i>
                    </button>
                  </div>
                </div>
              )}

              {/* Startup Fingerprint & PIN Security Prompt Banner (Admin Only — never shown on User screen) */}
              {isAdmin && !securityConfig?.enabled && showSecurityBanner && (
                <div className="px-3 mt-2.5">
                  <div className="bg-gradient-to-r from-amber-900/95 via-amber-800/90 to-yellow-800/90 border border-yellow-300/55 rounded-2xl p-3 flex items-center justify-between gap-2 shadow-lg">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-yellow-400/20 border border-yellow-300/55 flex items-center justify-center text-yellow-200 shrink-0">
                        <i className="fa-solid fa-fingerprint text-sm"></i>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-yellow-100 truncate">
                          {isBn ? 'অ্যাডমিন নিরাপত্তায় ফিঙ্গারপ্রিন্ট বা পিন সেট করুন' : 'Set Fingerprint or PIN Lock'}
                        </p>
                        <p className="text-[10px] text-amber-100/85 truncate">
                          {isBn ? 'শুরুতে প্রবেশে অতিরিক্ত সুরক্ষা ও অফলাইন আনলক' : 'Quick offline biometric or PIN protection'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsSecuritySetupOpen(true)}
                        className="px-2.5 py-1.5 bg-gradient-to-r from-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 border border-yellow-200 text-slate-950 font-black text-[11px] rounded-xl cursor-pointer shadow"
                      >
                        {isBn ? 'সেটআপ' : 'Set Up'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSecurityBanner(false)}
                        className="w-6 h-6 rounded-lg bg-amber-950/60 hover:bg-rose-600 border border-yellow-300/35 text-yellow-100 flex items-center justify-center cursor-pointer"
                        title={t.close}
                      >
                        <i className="fa-solid fa-xmark text-[10px]"></i>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {isAdmin ? (
                /* ============================================================================
                   ADMIN ACCOUNT VIEW — ROYAL GOLDEN EXECUTIVE OVERSIGHT LAYOUT
                   (Zero Duplicate Buttons • Every Option Appears Once • Strictly Read-Only Data)
                   ============================================================================ */
                <>
                  {/* Executive Command Hero Card (Golden Theme with Live Animation) */}
                  <div className="px-3 mt-3">
                    <div className="admin-hero-card centre-banner-animated rounded-2xl p-3.5 relative overflow-hidden shadow-xl text-white">
                      {/* Animated Background Layer Strictly Behind Content */}
                      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0" aria-hidden="true">
                        <div className="absolute -top-6 -right-6 w-28 h-28 rounded-full bg-yellow-200/25 blur-2xl live-aurora-orb-1" />
                        <div className="absolute -bottom-8 -left-6 w-28 h-28 rounded-full bg-amber-300/25 blur-2xl live-aurora-orb-2" />
                        <div className="centre-banner-shimmer" />
                        <span className="centre-banner-sparkle w-1.5 h-1.5 bg-yellow-100/75" style={{ top: '20%', left: '56%', animationDelay: '0s' }} />
                        <span className="centre-banner-sparkle w-2 h-2 bg-amber-100/65" style={{ top: '64%', left: '38%', animationDelay: '1.1s' }} />
                        <span className="centre-banner-sparkle w-1.5 h-1.5 bg-yellow-200/75" style={{ top: '28%', left: '84%', animationDelay: '2.1s' }} />
                      </div>

                      {/* Interactive Touch Water Surface Ripples on Admin Centre Banner */}
                      <WaterSurfaceRippleLayer isAdmin={true} />

                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <WaterRippleLogo
                            sizeClass="w-10 h-10"
                            imgPaddingClass="p-0"
                            borderClass="border-2 border-yellow-200/95"
                            isLiveGlow={true}
                            isAdmin={true}
                            alt={currentBranchDisplayName}
                            title={isBn ? 'লোগোতে চাপ দিন — পানির ঢেউ দেখুন' : 'Tap logo for water ripple'}
                          />
                          <h3 className="font-extrabold text-sm sm:text-base text-yellow-100 drop-shadow truncate">
                            {currentBranchDisplayName}
                          </h3>
                        </div>
                        <div className="bg-amber-900/85 border border-yellow-300/60 rounded-xl px-2.5 py-1 text-xs font-bold text-yellow-100 flex items-center gap-1 shrink-0 tabular-nums shadow-sm">
                          <i className="fa-solid fa-sack-dollar text-[10px] text-yellow-300"></i>
                          <span>{toBnCurrency(stats.totalIncome, isBn)}</span>
                        </div>
                      </div>

                      <div className="relative z-10 flex items-center justify-between gap-2 mt-2.5">
                        <p className="text-[11px] text-yellow-100/95 font-medium leading-snug">
                          {isBn
                            ? 'প্রশাসনিক তদারকি প্যানেল — সকল হিসাব শুধু দেখা ও রিপোর্ট'
                            : 'Executive Oversight — Read-Only Ledger & Reports'}
                        </p>

                        <button
                          type="button"
                          onClick={() => setIsReportModalOpen(true)}
                          className="bg-gradient-to-r from-yellow-300 via-amber-400 to-yellow-500 hover:from-yellow-200 hover:to-amber-300 text-slate-950 font-black py-1.5 px-3 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-md transition active:scale-95 cursor-pointer shrink-0 border border-yellow-100/80"
                        >
                          <i className="fa-solid fa-file-invoice text-xs"></i>
                          <span>{t.btnMonthlyReport}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Month & Year Filter Bar (Royal Golden Surface) */}
                  <div className="px-3 mt-3">
                    <div className="admin-surface rounded-2xl p-2.5 shadow-md space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-amber-800 dark:text-yellow-200 flex items-center gap-1.5">
                          <i className="fa-solid fa-calendar-days text-amber-600 dark:text-yellow-300"></i>
                          <span>
                            {isBn
                              ? `মাসিক সারসংক্ষেপ: ${BENGALI_MONTHS[selectedMonth - 1]}, ${toBnNum(selectedYear, true)}`
                              : `Monthly Summary: ${ENGLISH_MONTHS[selectedMonth - 1]} ${selectedYear}`}
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleSelectLastMonth}
                            className="px-2.5 py-0.5 rounded-lg bg-amber-400/75 hover:bg-amber-400 dark:bg-amber-500/25 dark:hover:bg-amber-500/40 border border-amber-600/60 dark:border-amber-500/60 text-amber-950 dark:text-yellow-100 text-[10px] font-bold transition cursor-pointer"
                          >
                            {isBn ? 'গত মাস' : 'Last Month'}
                          </button>
                          {!isViewingCurrentMonth && (
                            <button
                              type="button"
                              onClick={handleSelectCurrentMonth}
                              className="px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-[10px] font-black transition cursor-pointer shadow-sm"
                            >
                              {isBn ? 'চলতি মাস' : 'Current'}
                            </button>
                          )}
                        </div>
                      </div>

                      <MonthYearPicker
                        month={selectedMonth}
                        year={selectedYear}
                        onChange={(m, y) => {
                          setSelectedMonth(m);
                          setSelectedYear(y);
                        }}
                        isBn={isBn}
                      />
                    </div>
                  </div>

                  {/* ALL 6 STAT CARDS GRID (Royal Golden Surface, Read-Only) */}
                  <div className="px-3 mt-2.5">
                    <div className="grid grid-cols-3 gap-2 tabular-nums">
                      {/* Card 1: মোট শিক্ষার্থী */}
                      <div
                        className="admin-surface rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblTotalStudents}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-amber-950 dark:text-yellow-100">{t.lblTotalStudents}</span>
                          <i className="fa-solid fa-graduation-cap text-amber-700 dark:text-yellow-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-amber-800 dark:text-yellow-300">
                          {toBnNum(stats.studentCount, isBn)} {t.studentsSuffix}
                        </div>
                        <div className="text-[9px] text-amber-900/75 dark:text-amber-100/80 truncate">
                          {isBn ? `${toBnNum(effectiveData.branches.length, true)} টি সক্রিয় কেন্দ্র` : `${effectiveData.branches.length} Active Centres`}
                        </div>
                      </div>

                      {/* Card 2: আদায়কৃত বেতন */}
                      <div
                        className="admin-surface rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblCollectedFee}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-amber-950 dark:text-yellow-100">{t.lblCollectedFee}</span>
                          <i className="fa-solid fa-money-bill-wave text-emerald-700 dark:text-emerald-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-emerald-800 dark:text-emerald-300">
                          {toBnCurrency(stats.feeSum, isBn)}
                        </div>
                        <div className="text-[9px] text-amber-900/75 dark:text-amber-100/80 truncate">{t.subCollectedFee}</div>
                      </div>

                      {/* Card 3: মক্তবের ব্যয় / আয় toggle */}
                      <button
                        type="button"
                        onClick={() => {
                          setCard3Mode((prev) => (prev === 'expense' ? 'income' : 'expense'));
                        }}
                        className={`admin-surface rounded-2xl p-2.5 border ${
                          card3Mode === 'expense' ? 'border-rose-500/45 hover:border-rose-400' : 'border-yellow-400/55 hover:border-yellow-300'
                        } relative overflow-hidden flex flex-col justify-between text-left transition active:scale-95 group shadow-sm cursor-pointer select-none`}
                        title={isBn ? 'চাপলে ব্যয় ও আয় পরিবর্তন হবে' : 'Tap to toggle Expense and Income'}
                      >
                        <div className="flex items-center justify-between mb-1 w-full">
                          <span className={`text-[11px] font-bold ${card3Mode === 'expense' ? 'text-rose-700 dark:text-rose-200' : 'text-amber-900 dark:text-yellow-200'} flex items-center gap-1`}>
                            <span>{card3Mode === 'expense' ? t.lblExpense : t.mIncome}</span>
                            <i className="fa-solid fa-repeat text-[9px]"></i>
                          </span>
                          <i className={`fa-solid ${card3Mode === 'expense' ? 'fa-receipt text-rose-600 dark:text-rose-300' : 'fa-sack-dollar text-amber-700 dark:text-yellow-300'} text-xs`}></i>
                        </div>
                        <div className={`text-sm sm:text-base font-black ${card3Mode === 'expense' ? 'text-rose-700 dark:text-rose-300' : 'text-amber-900 dark:text-yellow-300'}`}>
                          {toBnCurrency(card3Mode === 'expense' ? stats.expenseSum : stats.totalIncome, isBn)}
                        </div>
                        <div className="text-[9px] text-amber-900/75 dark:text-amber-100/80 truncate">
                          {card3Mode === 'expense'
                            ? (isBn ? 'চাপলে আয় হিসাব' : 'Tap for Income')
                            : (isBn ? 'চাপলে ব্যয় হিসাব' : 'Tap for Expense')}
                        </div>
                      </button>

                      {/* Card 4: বই বিক্রি */}
                      <div
                        className="admin-surface rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblBookSales}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-amber-950 dark:text-yellow-100">{t.lblBookSales}</span>
                          <i className="fa-solid fa-book-open text-amber-700 dark:text-yellow-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-amber-800 dark:text-amber-200">
                          {toBnCurrency(stats.bookSum, isBn)}
                        </div>
                        <div className="text-[9px] text-amber-900/75 dark:text-amber-100/80 truncate">{t.subBookSales}</div>
                      </div>

                      {/* Card 5: জমা হয়েছে */}
                      <div
                        className="admin-surface rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblDeposited}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-amber-950 dark:text-yellow-100">{t.lblDeposited}</span>
                          <i className="fa-solid fa-building-columns text-amber-700 dark:text-yellow-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-amber-900 dark:text-yellow-200">
                          {toBnCurrency(stats.depositSum, isBn)}
                        </div>
                        <div className="text-[9px] text-amber-900/75 dark:text-amber-100/80 truncate">{t.subDeposited}</div>
                      </div>

                      {/* Card 6: মোট আয় / মোট ব্যয় toggle */}
                      <button
                        type="button"
                        onClick={() => {
                          setCard6Mode((prev) => (prev === 'income' ? 'expense' : 'income'));
                        }}
                        className={`admin-surface rounded-2xl p-2.5 border ${
                          card6Mode === 'income' ? 'border-yellow-400/55 hover:border-yellow-300' : 'border-rose-500/45 hover:border-rose-400'
                        } relative overflow-hidden flex flex-col justify-between text-left transition active:scale-95 group shadow-sm cursor-pointer select-none`}
                        title={isBn ? 'চাপলে মোট আয় ও মোট ব্যয় পরিবর্তন হবে' : 'Tap to toggle Total Income and Total Expense'}
                      >
                        <div className="flex items-center justify-between mb-1 w-full">
                          <span className={`text-[11px] font-bold ${card6Mode === 'income' ? 'text-amber-900 dark:text-yellow-200' : 'text-rose-700 dark:text-rose-200'} flex items-center gap-1`}>
                            <span>{card6Mode === 'income' ? t.lblTotalIncome : t.lblExpense}</span>
                            <i className="fa-solid fa-repeat text-[9px]"></i>
                          </span>
                          <i className={`fa-solid ${card6Mode === 'income' ? 'fa-chart-line text-amber-600 dark:text-yellow-300' : 'fa-receipt text-rose-600 dark:text-rose-300'} text-xs`}></i>
                        </div>
                        <div className={`text-sm sm:text-base font-black ${card6Mode === 'income' ? 'text-amber-900 dark:text-yellow-300' : 'text-rose-700 dark:text-rose-300'}`}>
                          {toBnCurrency(card6Mode === 'income' ? stats.totalIncome : stats.expenseSum, isBn)}
                        </div>
                        <div className="text-[9px] text-amber-900/75 dark:text-amber-100/80 truncate">
                          {card6Mode === 'income'
                            ? (isBn ? 'চাপলে মোট ব্যয় হিসাব' : 'Tap for Total Expense')
                            : (isBn ? 'চাপলে মোট আয় হিসাব' : 'Tap for Total Income')}
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* Admin Read-Only Data Inspection & Centre Creation Menu (6 Unique Tiles, Golden Theme) */}
                  <div className="px-3 mt-4 space-y-2.5">
                    <h3 className="text-xs font-black text-amber-800 dark:text-yellow-300 uppercase tracking-wider flex items-center justify-between gap-1.5">
                      <span className="flex items-center gap-1.5">
                        <i className="fa-solid fa-crown text-amber-600 dark:text-yellow-300"></i>
                        <span>{t.mainMenuTitle}</span>
                      </span>
                      <span className="text-[9px] font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-900 dark:text-yellow-200 border border-amber-500/45">
                        {isBn ? 'শুধু দেখা ও পরিচালনা' : 'View & Manage'}
                      </span>
                    </h3>

                    <div className="grid grid-cols-3 gap-2.5">
                      {/* 1. শিক্ষার্থী (তালিকা - Read Only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setStudentModalMode('list_only');
                          setIsStudentModalOpen(true);
                        }}
                        className="admin-surface rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-yellow-400 text-slate-950 flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-users text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-amber-950 dark:text-yellow-100">{t.mStudents}</span>
                      </button>

                      {/* 2. আয় (Read Only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setIncomeExpenseViewOnly(true);
                          setIsIncomeModalOpen(true);
                        }}
                        className="admin-surface rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-yellow-400 to-amber-500 text-slate-950 flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-sack-dollar text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-amber-950 dark:text-yellow-100">{t.mIncome}</span>
                      </button>

                      {/* 3. ব্যয় (Read Only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setIncomeExpenseViewOnly(true);
                          setIsExpenseModalOpen(true);
                        }}
                        className="admin-surface rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-orange-500 to-amber-500 text-white flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-file-circle-minus text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-amber-950 dark:text-yellow-100">{t.mExpense}</span>
                      </button>

                      {/* 4. জমা (Read Only) */}
                      <button
                        type="button"
                        onClick={() => setIsDepositModalOpen(true)}
                        className="admin-surface rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-600 to-yellow-500 text-slate-950 flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-wallet text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-amber-950 dark:text-yellow-100">{t.mDeposit}</span>
                      </button>

                      {/* 5. বই বিক্রি ও স্টক (Read Only) */}
                      <button
                        type="button"
                        onClick={() => setIsBookModalOpen(true)}
                        className="admin-surface rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-yellow-500 to-orange-500 text-slate-950 flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-book-open text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-amber-950 dark:text-yellow-100">{isBn ? 'বই বিক্রি ও স্টক' : 'Books & Stock'}</span>
                      </button>

                      {/* 6. কেন্দ্র তৈরি করুন (The ONLY place for creating/managing centres & teachers) */}
                      <button
                        type="button"
                        onClick={() => {
                          setBranchModalTab('centres');
                          setIsBranchModalOpen(true);
                        }}
                        className="admin-surface rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-400 to-yellow-300 text-slate-950 flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-mosque text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-amber-950 dark:text-yellow-100">{isBn ? 'কেন্দ্র তৈরি করুন' : 'Create Centre'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Admin Bottom Compact Row (Teachers 50%, Monthly Attendance, Admin Panel) */}
                  <div className="px-3 mt-3 mb-4">
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setIsTeacherModalOpen(true)}
                        className="admin-surface rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-1 text-center text-amber-950 dark:text-yellow-100 text-[11px] leading-tight font-bold shadow transition active:scale-95 cursor-pointer"
                      >
                        <i className="fa-solid fa-chalkboard-user text-sm text-amber-700 dark:text-yellow-300 shrink-0"></i>
                        <span className="break-words">{t.btnTeacherList}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsAttendanceModalOpen(true)}
                        className="admin-surface rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-1 text-center text-amber-950 dark:text-yellow-100 text-[11px] leading-tight font-bold shadow transition active:scale-95 cursor-pointer"
                      >
                        <i className="fa-solid fa-calendar-check text-sm text-amber-700 dark:text-yellow-300 shrink-0"></i>
                        <span className="break-words">{t.btnDailyAttendance}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setIsAccountModalOpen(true)}
                        className="bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 hover:from-amber-400 hover:to-yellow-400 border border-yellow-200/75 rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-1 text-center text-slate-950 text-[11px] leading-tight font-black shadow-lg transition active:scale-95 cursor-pointer"
                      >
                        <i className="fa-solid fa-user-shield text-sm text-amber-950 shrink-0"></i>
                        <span className="break-words">{isBn ? 'অ্যাডমিন প্যানেল' : 'Admin Panel'}</span>
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                /* ============================================================================
                   USER / TEACHER ACCOUNT VIEW — ROSE PINK + GOLDEN YELLOW + RUBY RED BLENDED THEME
                   (Full operational entry options: Student Add, Fee, Income, Expense, Deposit, Book)
                   ============================================================================ */
                <>
                  {/* Hero Operations Card (Centre Banner with Live Animation + Pure Round Logo) */}
                  <div className="px-3 mt-3">
                    <div className="user-hero-card centre-banner-animated rounded-2xl p-3.5 relative overflow-hidden shadow-xl text-white">
                      {/* Animated Background Layer Strictly Behind Content */}
                      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0" aria-hidden="true">
                        <div className="absolute -top-6 -right-6 w-28 h-28 rounded-full bg-cyan-300/25 blur-2xl live-aurora-orb-1" />
                        <div className="absolute -bottom-8 -left-6 w-28 h-28 rounded-full bg-emerald-300/25 blur-2xl live-aurora-orb-2" />
                        <div className="centre-banner-shimmer" />
                        <span className="centre-banner-sparkle w-1.5 h-1.5 bg-cyan-100/80" style={{ top: '18%', left: '54%', animationDelay: '0.2s' }} />
                        <span className="centre-banner-sparkle w-2 h-2 bg-emerald-100/70" style={{ top: '56%', left: '34%', animationDelay: '1.3s' }} />
                        <span className="centre-banner-sparkle w-1.5 h-1.5 bg-yellow-100/80" style={{ top: '26%', left: '82%', animationDelay: '2.2s' }} />
                      </div>

                      {/* Interactive Touch Water Surface Ripples on User Centre Banner */}
                      <WaterSurfaceRippleLayer isAdmin={false} />

                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 min-w-0">
                          <WaterRippleLogo
                            sizeClass="w-10 h-10"
                            imgPaddingClass="p-0"
                            borderClass="border-2 border-cyan-200/95"
                            isLiveGlow={true}
                            isAdmin={false}
                            alt={currentBranchDisplayName}
                            title={isBn ? 'লোগোতে চাপ দিন — পানির ঢেউ দেখুন' : 'Tap logo for water ripple'}
                          />
                          <h3 className="font-extrabold text-sm sm:text-base text-emerald-50 drop-shadow truncate">
                            {currentBranchDisplayName}
                          </h3>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                          {effectiveData.branches.length > 1 && (
                            <div className="bg-slate-900/55 border border-cyan-300/50 rounded-xl px-2 py-1 text-[11px] font-bold text-cyan-200 flex items-center gap-1 tabular-nums shadow-sm">
                              <i className="fa-solid fa-chart-line text-[10px] text-emerald-300"></i>
                              <span>{t.netLabel} {toBnCurrency(stats.netMoney, isBn)}</span>
                            </div>
                          )}
                          <div className="bg-slate-900/85 border border-cyan-300/60 rounded-xl px-2.5 py-1 text-xs font-bold text-cyan-100 flex items-center gap-1 tabular-nums shadow-sm">
                            <i className="fa-solid fa-sack-dollar text-[10px] text-emerald-300"></i>
                            <span>{toBnCurrency(stats.totalIncome, isBn)}</span>
                          </div>
                        </div>
                      </div>

                      <p className="relative z-10 text-[11px] text-cyan-100/95 mt-1.5 font-medium">
                        {t.subHeader}
                      </p>

                      {/* Top 3 Quick Action Buttons (Full Unclipped Text) */}
                      <div className="relative z-10 grid grid-cols-3 gap-1.5 mt-3">
                        {/* 1. বেতন আদায় */}
                        <button
                          type="button"
                          onClick={() => setIsFeeModalOpen(true)}
                          className="bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold py-2 px-1 rounded-xl text-[11px] leading-tight text-center flex flex-col items-center justify-center gap-1 shadow-md transition active:scale-95 border border-cyan-200/55 cursor-pointer"
                        >
                          <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-[#064e3b] to-[#0284c7] border border-cyan-200/80 flex items-center justify-center shrink-0 shadow-sm">
                            <i className="fa-solid fa-hand-holding-dollar text-[10px] text-white"></i>
                          </span>
                          <span className="break-words">{t.btnFeeCollect}</span>
                        </button>

                        {/* 2. শিক্ষার্থী যুক্ত করুন */}
                        <button
                          type="button"
                          onClick={() => {
                            setStudentModalMode('add_only');
                            setIsStudentModalOpen(true);
                          }}
                          className="bg-gradient-to-r from-teal-600 to-sky-600 hover:from-teal-500 hover:to-sky-500 text-white font-extrabold py-2 px-1 rounded-xl text-[11px] leading-tight text-center flex flex-col items-center justify-center gap-1 shadow-md transition active:scale-95 border border-cyan-200/55 cursor-pointer"
                        >
                          <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-[#064e3b] to-[#0284c7] border border-cyan-200/80 flex items-center justify-center shrink-0 shadow-sm">
                            <i className="fa-solid fa-user-plus text-[10px] text-white"></i>
                          </span>
                          <span className="break-words">{t.btnNewStudent}</span>
                        </button>

                        {/* 3. মাসিক রিপোর্ট (Unified with Emerald-Teal-Cyan User Theme) */}
                        <button
                          type="button"
                          onClick={() => setIsReportModalOpen(true)}
                          className="bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-extrabold py-2 px-1 rounded-xl text-[11px] leading-tight text-center flex flex-col items-center justify-center gap-1 shadow-md transition active:scale-95 border border-cyan-200/55 cursor-pointer"
                        >
                          <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-[#064e3b] to-[#0284c7] border border-cyan-200/80 flex items-center justify-center shrink-0 shadow-sm">
                            <i className="fa-solid fa-file-invoice text-[10px] text-white"></i>
                          </span>
                          <span className="break-words">{t.btnMonthlyReport}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* MONTH & YEAR FILTER BAR FOR MONTHLY CALCULATIONS */}
                  <div className="px-3 mt-3">
                    <div className="glass-card rounded-2xl p-2.5 shadow-md space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-black text-teal-900 dark:text-cyan-200 flex items-center gap-1.5">
                          <i className="fa-solid fa-calendar-days text-emerald-700 dark:text-emerald-300"></i>
                          <span>
                            {isBn
                              ? `মাসিক হিসাব: ${BENGALI_MONTHS[selectedMonth - 1]}, ${toBnNum(selectedYear, true)}`
                              : `Monthly Stats: ${ENGLISH_MONTHS[selectedMonth - 1]} ${selectedYear}`}
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleSelectLastMonth}
                            className="px-2.5 py-0.5 rounded-lg bg-teal-400/70 hover:bg-teal-400 dark:bg-teal-500/20 dark:hover:bg-teal-500/35 border border-teal-600/60 dark:border-teal-500/45 text-teal-950 dark:text-cyan-100 text-[10px] font-bold transition cursor-pointer"
                          >
                            {isBn ? 'গত মাস' : 'Last Month'}
                          </button>
                          {!isViewingCurrentMonth && (
                            <button
                              type="button"
                              onClick={handleSelectCurrentMonth}
                              className="px-2.5 py-0.5 rounded-lg bg-gradient-to-r from-emerald-600 to-sky-600 hover:from-emerald-500 hover:to-sky-500 text-white text-[10px] font-bold transition cursor-pointer shadow-sm"
                            >
                              {isBn ? 'চলতি মাস' : 'Current'}
                            </button>
                          )}
                        </div>
                      </div>

                      <MonthYearPicker
                        month={selectedMonth}
                        year={selectedYear}
                        onChange={(m, y) => {
                          setSelectedMonth(m);
                          setSelectedYear(y);
                        }}
                        isBn={isBn}
                      />
                    </div>
                  </div>

                  {/* STAT CARDS GRID (6 CARDS) */}
                  <div className="px-3 mt-2.5">
                    <div className="grid grid-cols-3 gap-2 tabular-nums">
                      {/* Card 1: মোট শিক্ষার্থী */}
                      <div
                        className="glass-card rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblTotalStudents}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-teal-950 dark:text-cyan-100">{t.lblTotalStudents}</span>
                          <i className="fa-solid fa-graduation-cap text-emerald-700 dark:text-cyan-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-teal-800 dark:text-emerald-200">
                          {toBnNum(stats.studentCount, isBn)} {t.studentsSuffix}
                        </div>
                        <div className="text-[9px] text-teal-900/75 dark:text-cyan-100/75 truncate">{t.subTotalStudents}</div>
                      </div>

                      {/* Card 2: আদায়কৃত বেতন */}
                      <div
                        className="glass-card rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblCollectedFee}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-teal-950 dark:text-cyan-100">{t.lblCollectedFee}</span>
                          <i className="fa-solid fa-money-bill-wave text-sky-700 dark:text-yellow-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-sky-800 dark:text-yellow-300">
                          {toBnCurrency(stats.feeSum, isBn)}
                        </div>
                        <div className="text-[9px] text-teal-900/75 dark:text-cyan-100/75 truncate">{t.subCollectedFee}</div>
                      </div>

                      {/* Card 3: মক্তবের ব্যয় / আয় */}
                      <button
                        type="button"
                        onClick={() => {
                          setCard3Mode((prev) => (prev === 'expense' ? 'income' : 'expense'));
                        }}
                        className={`glass-card rounded-2xl p-2.5 border ${
                          card3Mode === 'expense' ? 'border-rose-400/55 hover:border-cyan-300' : 'border-emerald-400/55 hover:border-cyan-300'
                        } relative overflow-hidden flex flex-col justify-between text-left transition active:scale-95 group shadow-sm cursor-pointer select-none`}
                        title={isBn ? 'চাপলে ব্যয় ও আয় পরিবর্তন হবে' : 'Tap to toggle Expense and Income'}
                      >
                        <div className="flex items-center justify-between mb-1 w-full">
                          <span className={`text-[11px] font-bold ${card3Mode === 'expense' ? 'text-rose-800 dark:text-rose-200' : 'text-emerald-800 dark:text-emerald-200'} flex items-center gap-1`}>
                            <span>{card3Mode === 'expense' ? t.lblExpense : t.mIncome}</span>
                            <i className="fa-solid fa-repeat text-[9px]"></i>
                          </span>
                          <i className={`fa-solid ${card3Mode === 'expense' ? 'fa-receipt text-rose-600 dark:text-rose-300' : 'fa-sack-dollar text-emerald-700 dark:text-emerald-300'} text-xs`}></i>
                        </div>
                        <div className={`text-sm sm:text-base font-black ${card3Mode === 'expense' ? 'text-rose-700 dark:text-rose-200' : 'text-emerald-800 dark:text-emerald-200'}`}>
                          {toBnCurrency(card3Mode === 'expense' ? stats.expenseSum : stats.totalIncome, isBn)}
                        </div>
                        <div className="text-[9px] text-teal-900/75 dark:text-cyan-100/80 truncate">
                          {card3Mode === 'expense'
                            ? (isBn ? 'চাপলে আয় হিসাব' : 'Tap for Income')
                            : (isBn ? 'চাপলে ব্যয় হিসাব' : 'Tap for Expense')}
                        </div>
                      </button>

                      {/* Card 4: বই বিক্রি */}
                      <div
                        className="glass-card rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblBookSales}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-teal-950 dark:text-cyan-100">{t.lblBookSales}</span>
                          <i className="fa-solid fa-book-open text-cyan-700 dark:text-cyan-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-cyan-800 dark:text-cyan-200">
                          {toBnCurrency(stats.bookSum, isBn)}
                        </div>
                        <div className="text-[9px] text-teal-900/75 dark:text-cyan-100/75 truncate">{t.subBookSales}</div>
                      </div>

                      {/* Card 5: জমা হয়েছে */}
                      <div
                        className="glass-card rounded-2xl p-2.5 relative overflow-hidden flex flex-col justify-between cursor-default"
                        title={t.lblDeposited}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-semibold text-teal-950 dark:text-cyan-100">{t.lblDeposited}</span>
                          <i className="fa-solid fa-building-columns text-blue-700 dark:text-sky-300 text-xs"></i>
                        </div>
                        <div className="text-sm sm:text-base font-black text-blue-800 dark:text-sky-200">
                          {toBnCurrency(stats.depositSum, isBn)}
                        </div>
                        <div className="text-[9px] text-teal-900/75 dark:text-cyan-100/75 truncate">{t.subDeposited}</div>
                      </div>

                      {/* Card 6: মোট আয় / মোট ব্যয় */}
                      <button
                        type="button"
                        onClick={() => {
                          setCard6Mode((prev) => (prev === 'income' ? 'expense' : 'income'));
                        }}
                        className={`glass-card rounded-2xl p-2.5 border ${
                          card6Mode === 'income' ? 'border-emerald-400/55 hover:border-cyan-300' : 'border-rose-400/55 hover:border-cyan-300'
                        } relative overflow-hidden flex flex-col justify-between text-left transition active:scale-95 group shadow-sm cursor-pointer select-none`}
                        title={isBn ? 'চাপলে মোট আয় ও মোট ব্যয় পরিবর্তন হবে' : 'Tap to toggle Total Income and Total Expense'}
                      >
                        <div className="flex items-center justify-between mb-1 w-full">
                          <span className={`text-[11px] font-bold ${card6Mode === 'income' ? 'text-emerald-800 dark:text-emerald-200' : 'text-rose-800 dark:text-rose-200'} flex items-center gap-1`}>
                            <span>{card6Mode === 'income' ? t.lblTotalIncome : t.lblExpense}</span>
                            <i className="fa-solid fa-repeat text-[9px]"></i>
                          </span>
                          <i className={`fa-solid ${card6Mode === 'income' ? 'fa-chart-line text-emerald-700 dark:text-emerald-300' : 'fa-receipt text-rose-600 dark:text-rose-300'} text-xs`}></i>
                        </div>
                        <div className={`text-sm sm:text-base font-black ${card6Mode === 'income' ? 'text-emerald-800 dark:text-emerald-200' : 'text-rose-700 dark:text-rose-200'}`}>
                          {toBnCurrency(card6Mode === 'income' ? stats.totalIncome : stats.expenseSum, isBn)}
                        </div>
                        <div className="text-[9px] text-teal-900/75 dark:text-cyan-100/80 truncate">
                          {card6Mode === 'income'
                            ? (isBn ? 'চাপলে মোট ব্যয় হিসাব' : 'Tap for Total Expense')
                            : (isBn ? 'চাপলে মোট আয় হিসাব' : 'Tap for Total Income')}
                        </div>
                      </button>
                    </div>
                  </div>

                  {/* MAIN OPERATIONAL MENU (6 CARDS — GREEN + BLUE HARMONY) */}
                  <div className="px-3 mt-4">
                    <h3 className="text-xs font-bold text-teal-900 dark:text-cyan-200 mb-2.5 uppercase tracking-wider flex items-center gap-1.5">
                      <i className="fa-solid fa-grid-2 text-emerald-700 dark:text-emerald-300"></i>
                      <span>{t.mainMenuTitle}</span>
                    </h3>

                    <div className="grid grid-cols-3 gap-2.5">
                      {/* Menu 1: শিক্ষার্থী (তালিকা) */}
                      <button
                        type="button"
                        onClick={() => {
                          setStudentModalMode('list_only');
                          setIsStudentModalOpen(true);
                        }}
                        className="glass-card rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#064e3b] via-[#15803d] to-[#76b82a] border-2 border-[#e9bd78] text-[#fef3c7] flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-users text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-[#064e3b] dark:text-[#e9bd78]">{t.mStudents}</span>
                      </button>

                      {/* Menu 2: আয় */}
                      <button
                        type="button"
                        onClick={() => {
                          setIncomeExpenseViewOnly(false);
                          setIsIncomeModalOpen(true);
                        }}
                        className="glass-card rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#064e3b] via-[#15803d] to-[#76b82a] border-2 border-[#e9bd78] text-[#fef3c7] flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-sack-dollar text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-[#064e3b] dark:text-[#e9bd78]">{t.mIncome}</span>
                      </button>

                      {/* Menu 3: ব্যয় */}
                      <button
                        type="button"
                        onClick={() => {
                          setIncomeExpenseViewOnly(false);
                          setIsExpenseModalOpen(true);
                        }}
                        className="glass-card rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#064e3b] via-[#15803d] to-[#76b82a] border-2 border-[#e9bd78] text-[#fef3c7] flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-file-circle-minus text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-[#064e3b] dark:text-[#e9bd78]">{t.mExpense}</span>
                      </button>

                      {/* Menu 4: জমা */}
                      <button
                        type="button"
                        onClick={() => setIsDepositModalOpen(true)}
                        className="glass-card rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#064e3b] via-[#15803d] to-[#76b82a] border-2 border-[#e9bd78] text-[#fef3c7] flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-wallet text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-[#064e3b] dark:text-[#e9bd78]">{t.mDeposit}</span>
                      </button>

                      {/* Menu 5: বই কেনা / বিক্রি */}
                      <button
                        type="button"
                        onClick={() => setIsBookModalOpen(true)}
                        className="glass-card rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#064e3b] via-[#15803d] to-[#76b82a] border-2 border-[#e9bd78] text-[#fef3c7] flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-cart-shopping text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-[#064e3b] dark:text-[#e9bd78]">{t.mBooks}</span>
                      </button>

                      {/* Menu 6: কেন্দ্র যুক্ত করুন */}
                      <button
                        type="button"
                        onClick={() => {
                          setBranchModalTab('centres');
                          setIsBranchModalOpen(true);
                        }}
                        className="glass-card rounded-2xl p-3 flex flex-col items-center justify-center text-center shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-95 group cursor-pointer"
                      >
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#064e3b] via-[#15803d] to-[#76b82a] border-2 border-[#e9bd78] text-[#fef3c7] flex items-center justify-center mb-1.5 shadow-md group-hover:rotate-6 transition">
                          <i className="fa-solid fa-link text-base"></i>
                        </div>
                        <span className="text-xs font-extrabold text-[#064e3b] dark:text-[#e9bd78]">
                          {isBn ? 'কেন্দ্র যুক্ত করুন' : 'Connect Centre'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* BOTTOM COMPACT SINGLE ROW (3 OPTIONS — UNIFIED THEME & FULL UNCLIPPED TEXT) */}
                  <div className="px-3 mt-3 mb-4">
                    <div className="grid grid-cols-3 gap-1.5">
                      {/* Option 1: শিক্ষক তালিকা */}
                      <button
                        type="button"
                        onClick={() => setIsTeacherModalOpen(true)}
                        className="glass-card rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-1 text-center text-teal-950 dark:text-cyan-100 text-[11px] leading-tight font-extrabold shadow transition active:scale-95 cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-emerald-700 to-cyan-600 border border-cyan-200/80 flex items-center justify-center shrink-0 shadow-sm">
                          <i className="fa-solid fa-chalkboard-user text-[10px] text-white"></i>
                        </span>
                        <span className="break-words">{t.btnTeacherList}</span>
                      </button>

                      {/* Option 2: দৈনিক উপস্থিতি */}
                      <button
                        type="button"
                        onClick={() => setIsAttendanceModalOpen(true)}
                        className="glass-card rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-1 text-center text-teal-950 dark:text-cyan-100 text-[11px] leading-tight font-extrabold shadow transition active:scale-95 cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-emerald-700 to-cyan-600 border border-cyan-200/80 flex items-center justify-center shrink-0 shadow-sm">
                          <i className="fa-solid fa-calendar-check text-[10px] text-white"></i>
                        </span>
                        <span className="break-words">{t.btnDailyAttendance}</span>
                      </button>

                      {/* Option 3: লগইন / একাউন্ট */}
                      <button
                        type="button"
                        onClick={() => setIsAccountModalOpen(true)}
                        className="glass-card rounded-2xl py-2 px-1 flex flex-col items-center justify-center gap-1 text-center text-teal-950 dark:text-cyan-100 text-[11px] leading-tight font-extrabold shadow transition active:scale-95 cursor-pointer"
                      >
                        <span className="w-5 h-5 rounded-md bg-gradient-to-tr from-emerald-700 to-cyan-600 border border-cyan-200/80 flex items-center justify-center shrink-0 shadow-sm">
                          <i className="fa-solid fa-circle-user text-[10px] text-white"></i>
                        </span>
                        <span className="break-words">
                          {effectiveData.account?.isLoggedIn && effectiveData.account.identifier
                            ? effectiveData.account.name || 'শিক্ষক একাউন্ট'
                            : 'লগইন / একাউন্ট'}
                        </span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

        </div>

        {/* ========================================================
            COMPACT FOOTER
            পরিচালক: হাফেজ মাওঃ আব্দুর রহমান | মোবাইল: ০১৭২৭-৮২৩৭৮৭
            এপস প্রস্তুতকারক: মোঃ শাহেদ আল মাহমুদ | মোবাইল: ০১৯৯৮-২২৯৬৩০
            ======================================================== */}
        <footer className="mt-5 px-3">
          <div className={`${
            isAdmin
              ? 'admin-surface border-amber-400/35'
              : 'glass-card border-cyan-400/35'
          } rounded-2xl px-2.5 py-2 text-center shadow-lg backdrop-blur-md`}>
            <div className="text-[9.5px] font-semibold text-slate-800 dark:text-amber-100/90 leading-snug space-y-1">
              <div className="flex items-center justify-center gap-1.5 flex-wrap">
                <span className="font-bold text-slate-950 dark:text-white">{t.directorLabel} {DIRECTOR_NAME}</span>
                <span className="text-slate-400 dark:text-amber-300/60">|</span>
                <PhoneActionTrigger
                  phone={DIRECTOR_PHONE}
                  contactName={DIRECTOR_NAME}
                  roleLabel={isBn ? 'পরিচালক' : 'Director'}
                  displayText={`${t.mobileLabel} ${toBnNum(DIRECTOR_PHONE, isBn)}`}
                  language={language}
                  className={`text-[9px] ${
                    isAdmin ? 'text-amber-800 dark:text-yellow-300' : 'text-teal-800 dark:text-cyan-300'
                  } hover:underline font-mono`}
                  title={isBn ? 'পরিচালকের সাথে যোগাযোগ (কল / হোয়াটসঅ্যাপ)' : 'Contact Director (Call / WhatsApp)'}
                />
              </div>
              <div className={`flex items-center justify-center gap-1.5 flex-wrap pt-1 border-t ${isAdmin ? 'border-amber-300/30 dark:border-yellow-400/20' : 'border-teal-200 dark:border-cyan-400/25'}`}>
                <span className="font-semibold text-slate-800 dark:text-emerald-100">{t.developerLabel} {DEVELOPER_NAME}</span>
                <span className="text-slate-400 dark:text-cyan-300/60">|</span>
                <PhoneActionTrigger
                  phone={DEVELOPER_PHONE}
                  contactName={DEVELOPER_NAME}
                  roleLabel={isBn ? 'অ্যাপস প্রস্তুতকারক' : 'App Developer'}
                  displayText={`${t.mobileLabel} ${toBnNum(DEVELOPER_PHONE, isBn)}`}
                  language={language}
                  className={`text-[9px] ${
                    isAdmin ? 'text-amber-700 dark:text-yellow-200' : 'text-sky-700 dark:text-emerald-200'
                  } hover:underline font-mono`}
                  title={isBn ? 'অ্যাপ প্রস্তুতকারকের সাথে যোগাযোগ (কল / হোয়াটসঅ্যাপ)' : 'Contact App Developer (Call / WhatsApp)'}
                />
              </div>
            </div>
            <div className="text-[8px] text-slate-600 dark:text-amber-100/60 mt-1">
              {t.rightsReserved}
            </div>
          </div>
        </footer>
      </div>

      {/* ========================================================
          MODALS WITH BILINGUAL & FEATURE UPDATES (Gated Strictly Behind Step 1 Login + Step 2 Cloud Connection)
          ======================================================== */}
      {isUnlocked && (
        <>
          {/* 1. Branch Modal (কেন্দ্র যুক্ত করুন ও কেন্দ্র তৈরি করুন) */}
          <BranchModal
            isOpen={isBranchModalOpen}
            onClose={() => setIsBranchModalOpen(false)}
            data={effectiveData}
            onSaveBranch={handleSaveBranch}
            onDeleteBranch={handleDeleteBranch}
            account={effectiveData.account || { identifier: '', isLoggedIn: false }}
            onLoginSuccess={handleLoginSuccess}
            initialTab={branchModalTab}
            language={language}
          />

          {/* 2. Student Modal (Admin strictly list_only; Teachers add/list) */}
          <StudentModal
            isOpen={isStudentModalOpen}
            onClose={() => setIsStudentModalOpen(false)}
            students={effectiveData.students}
            branches={effectiveData.branches}
            feePayments={effectiveData.feePayments}
            mode={isAdmin ? 'list_only' : studentModalMode}
            onSaveStudent={handleSaveStudent}
            onDeleteStudent={handleDeleteStudent}
            defaultBranchId={effectiveBranchId}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 3. Attendance Modal (Admin strictly Monthly Sheet only; Teachers Daily + Monthly) */}
          <AttendanceModal
            isOpen={isAttendanceModalOpen}
            onClose={() => setIsAttendanceModalOpen(false)}
            branches={effectiveData.branches}
            records={effectiveData.attendanceRecords}
            students={effectiveData.students}
            onSaveRecord={handleSaveAttendance}
            defaultBranchId={effectiveBranchId}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 4. Book Modal (Admin strictly read-only sales & stock view; Teachers full sell/buy) */}
          <BookModal
            isOpen={isBookModalOpen}
            onClose={() => setIsBookModalOpen(false)}
            books={effectiveData.books}
            students={effectiveData.students}
            branches={effectiveData.branches}
            sales={effectiveData.bookSales}
            onSaveBook={handleSaveBook}
            onDeleteBook={handleDeleteBook}
            onRecordSale={handleRecordSale}
            onUpdateSale={handleSaveBookSale}
            onDeleteSale={handleDeleteBookSale}
            viewOnly={isAdmin}
            defaultBranchId={effectiveBranchId}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 5. Deposit Modal (Admin strictly read-only view; Teachers can add/delete) */}
          <DepositModal
            isOpen={isDepositModalOpen}
            onClose={() => setIsDepositModalOpen(false)}
            deposits={effectiveData.deposits}
            branches={effectiveData.branches}
            onSaveDeposit={handleSaveDeposit}
            onDeleteDeposit={handleDeleteDeposit}
            viewOnly={isAdmin}
            defaultBranchId={effectiveBranchId}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 6. Expense Modal (Admin strictly read-only view; Teachers can add/delete) */}
          <ExpenseModal
            isOpen={isExpenseModalOpen}
            onClose={() => setIsExpenseModalOpen(false)}
            expenses={effectiveData.expenses}
            branches={effectiveData.branches}
            onSaveExpense={handleSaveExpense}
            onDeleteExpense={handleDeleteExpense}
            onToggleToIncome={() => {
              setIsExpenseModalOpen(false);
              setIsIncomeModalOpen(true);
            }}
            viewOnly={isAdmin || incomeExpenseViewOnly}
            defaultBranchId={effectiveBranchId}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 7. Income Modal (Admin strictly read-only view; Teachers can add/delete) */}
          <IncomeModal
            isOpen={isIncomeModalOpen}
            onClose={() => setIsIncomeModalOpen(false)}
            students={effectiveData.students}
            feePayments={effectiveData.feePayments}
            bookSales={effectiveData.bookSales}
            otherIncomes={effectiveData.otherIncomes || []}
            branches={effectiveData.branches}
            onAddOtherIncome={handleAddOtherIncome}
            onDeleteOtherIncome={handleDeleteOtherIncome}
            onToggleToExpense={() => {
              setIsIncomeModalOpen(false);
              setIsExpenseModalOpen(true);
            }}
            viewOnly={isAdmin || incomeExpenseViewOnly}
            defaultBranchId={effectiveBranchId}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 8. Fee Collection Entry Modal — User / Teacher Accounts Only (NEVER rendered for Admin) */}
          {!isAdmin && (
            <FeeCollectionModal
              isOpen={isFeeModalOpen}
              onClose={() => setIsFeeModalOpen(false)}
              students={effectiveData.students}
              branches={effectiveData.branches}
              feePayments={effectiveData.feePayments}
              allFeePayments={data.feePayments}
              onSavePayment={handleSaveFeePayment}
              defaultMonthYear={selectedMonthFilterMMYYYY}
              defaultBranchId={effectiveBranchId}
              isAdmin={isAdmin}
              language={language}
            />
          )}

          {/* 9. Monthly Report Modal (6 separate tabs with A4 PDF exports) */}
          <MonthlyReportModal
            isOpen={isReportModalOpen}
            onClose={() => setIsReportModalOpen(false)}
            data={effectiveData}
            branches={effectiveData.branches}
            defaultMonthYear={selectedMonthFilterMMYYYY}
            defaultBranchId={effectiveBranchId}
            allFeePayments={data.feePayments}
            onSaveFeePayment={handleSaveFeePayment}
            onDeleteFeePayment={handleDeleteFeePayment}
            onSaveExpense={handleSaveExpense}
            onDeleteExpense={handleDeleteExpense}
            onSaveDeposit={handleSaveDeposit}
            onDeleteDeposit={handleDeleteDeposit}
            onAddOtherIncome={handleAddOtherIncome}
            onDeleteOtherIncome={handleDeleteOtherIncome}
            onSaveBookSale={handleSaveBookSale}
            onDeleteBookSale={handleDeleteBookSale}
            onSaveStudent={handleSaveStudent}
            onDeleteStudent={handleDeleteStudent}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 10. Account & Admin Panel Modal */}
          <AccountBackupModal
            isOpen={isAccountModalOpen}
            onClose={() => setIsAccountModalOpen(false)}
            data={effectiveData}
            account={effectiveData.account || { identifier: '', isLoggedIn: false }}
            onUpdateAccount={handleUpdateAccount}
            onRestoreData={handleRestoreFullData}
            onLoginSuccess={handleLoginSuccess}
            onOpenBranchAccounts={() => {
              setIsAccountModalOpen(false);
              setBranchModalTab('centres');
              setIsBranchModalOpen(true);
            }}
            onReturnToAdmin={handleReturnToAdmin}
            onSecurityConfigChanged={(cfg) => {
              setSecurityConfig(cfg);
              setShowSecurityBanner(!cfg?.enabled);
            }}
            onLockAppNow={() => setIsSecurityLocked(true)}
            language={language}
          />

          {/* 11. Teacher List Modal (Teacher 50% account, withdrawal form, balance) */}
          <TeacherListModal
            isOpen={isTeacherModalOpen}
            onClose={() => setIsTeacherModalOpen(false)}
            branches={effectiveData.branches}
            students={effectiveData.students}
            feePayments={effectiveData.feePayments}
            withdrawals={effectiveData.teacherWithdrawals || []}
            onSaveWithdrawal={handleSaveWithdrawal}
            onDeleteWithdrawal={handleDeleteWithdrawal}
            defaultBranchId={effectiveBranchId}
            isAdmin={isAdmin}
            language={language}
          />

          {/* 12. Quick Security Lock Setup Modal */}
          {isSecuritySetupOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-md">
              <div className="w-full max-w-md space-y-2.5">
                <SecuritySettingsPanel
                  accountName={effectiveData.account?.name}
                  accountIdentifier={effectiveData.account?.identifier}
                  onSecurityChanged={(cfg) => {
                    setSecurityConfig(cfg);
                    setShowSecurityBanner(!cfg?.enabled);
                  }}
                  onLockNow={() => {
                    setIsSecuritySetupOpen(false);
                    setIsSecurityLocked(true);
                  }}
                  language={language}
                />
                <button
                  type="button"
                  onClick={() => setIsSecuritySetupOpen(false)}
                  className="w-full py-3 bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-black text-xs rounded-2xl cursor-pointer shadow-xl"
                >
                  {t.close}
                </button>
              </div>
            </div>
          )}
        </>
      )}
      <PrintPreviewModal
        payload={printPreviewPayload}
        onClose={() => {
          setPrintPreviewPayload(null);
          const printRoot = document.getElementById('maktab-print-root');
          if (printRoot && printRoot.parentNode) {
            printRoot.parentNode.removeChild(printRoot);
          }
          const receiptStyle = document.getElementById('maktab-receipt-page-style');
          if (receiptStyle && receiptStyle.parentNode) {
            receiptStyle.parentNode.removeChild(receiptStyle);
          }
        }}
        isBn={isBn}
      />
      <SuccessFeedbackOverlay feedback={successFeedback} isAdmin={isAdmin} />
      <OfflineIndicator language={language} />
    </div>
  );
}
