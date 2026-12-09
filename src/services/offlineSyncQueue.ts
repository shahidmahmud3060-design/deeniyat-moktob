import { User } from '../firebase';
import { MaktabDataStore } from '../types';
import { getAccountBranchIds, hasPendingSync, markPendingSync, syncWithCloudServer } from '../utils/storage';
import {
  deleteBookFromFirestore,
  deleteBookSaleFromFirestore,
  deleteCentreCascadeFromFirestore,
  deleteDepositFromFirestore,
  deleteExpenseFromFirestore,
  deleteFeePaymentFromFirestore,
  deleteOtherIncomeFromFirestore,
  deleteStudentFromFirestore,
  deleteWithdrawalFromFirestore,
  forceRefreshStoreFromFirestore,
  migrateMissingStoreItemsToFirestore,
  upsertAdminBookToFirestore,
  upsertAttendanceToFirestore,
  upsertBookSaleToFirestore,
  upsertCentreBookToFirestore,
  upsertCentreToFirestore,
  upsertDepositToFirestore,
  upsertExpenseToFirestore,
  upsertFeePaymentToFirestore,
  upsertOtherIncomeToFirestore,
  upsertStudentToFirestore,
  upsertWithdrawalToFirestore,
  waitForFirestorePendingWrites,
} from './firestoreSync';

export type OfflineEntityType =
  | 'branch'
  | 'student'
  | 'feePayment'
  | 'expense'
  | 'deposit'
  | 'otherIncome'
  | 'book'
  | 'bookSale'
  | 'withdrawal'
  | 'attendance';

export interface OfflineSyncOp {
  key: string; // `${entity}:${id}`
  entity: OfflineEntityType;
  action: 'upsert' | 'delete';
  id: string;
  branchId: string;
  payload?: any;
  updatedBook?: any;
  branchIds?: string[];
  timestamp: string;
}

export type SyncPhase = 'idle' | 'syncing' | 'synced' | 'error';

export interface SyncStatusSnapshot {
  phase: SyncPhase;
  pendingCount: number;
  lastAutoBackupAt: string | null;
  lastError: string | null;
}

const OFFLINE_QUEUE_KEY = 'deeniyat_offline_ops_queue_v1';
const LAST_AUTOBACKUP_KEY = 'deeniyat_last_autobackup_at_v1';

type SyncListener = (snapshot: SyncStatusSnapshot) => void;
const listeners = new Set<SyncListener>();

let currentPhase: SyncPhase = 'idle';
let lastErrorMsg: string | null = null;
let syncedResetTimer: ReturnType<typeof setTimeout> | null = null;
let isFlushing = false;

export function getOfflineQueue(): OfflineSyncOp[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOfflineQueue(ops: OfflineSyncOp[]) {
  try {
    if (ops.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(ops));
    }
  } catch {}
}

export function getLastAutoBackupAt(): string | null {
  try {
    return localStorage.getItem(LAST_AUTOBACKUP_KEY);
  } catch {
    return null;
  }
}

function setLastAutoBackupAt(iso: string) {
  try {
    localStorage.setItem(LAST_AUTOBACKUP_KEY, iso);
  } catch {}
}

export function getPendingBackupCount(): number {
  const queueLen = getOfflineQueue().length;
  if (queueLen > 0) return queueLen;
  return hasPendingSync() ? 1 : 0;
}

export function getSyncStatusSnapshot(): SyncStatusSnapshot {
  return {
    phase: currentPhase,
    pendingCount: getPendingBackupCount(),
    lastAutoBackupAt: getLastAutoBackupAt(),
    lastError: lastErrorMsg,
  };
}

function notifyListeners() {
  const snap = getSyncStatusSnapshot();
  listeners.forEach((cb) => {
    try {
      cb(snap);
    } catch {}
  });
}

export function subscribeSyncStatus(cb: SyncListener): () => void {
  listeners.add(cb);
  cb(getSyncStatusSnapshot());
  return () => {
    listeners.delete(cb);
  };
}

export function enqueueOfflineOp(op: Omit<OfflineSyncOp, 'key' | 'timestamp'>) {
  const key = `${op.entity}:${op.id}`;
  const queue = getOfflineQueue().filter((item) => item.key !== key);
  queue.push({
    ...op,
    key,
    timestamp: new Date().toISOString(),
  });
  saveOfflineQueue(queue);
  markPendingSync(true);
  if (currentPhase === 'synced') {
    currentPhase = 'idle';
  }
  notifyListeners();
}

export function clearOfflineQueueItem(entity: OfflineEntityType, id: string) {
  const key = `${entity}:${id}`;
  const queue = getOfflineQueue();
  const next = queue.filter((item) => item.key !== key);
  if (next.length !== queue.length) {
    saveOfflineQueue(next);
    if (next.length === 0 && !hasPendingSync()) {
      setLastAutoBackupAt(new Date().toISOString());
    }
    notifyListeners();
  }
}

async function executeQueuedOpOnFirestore(
  op: OfflineSyncOp,
  uid: string,
  isAdmin: boolean,
  isCloudAdmin: boolean
): Promise<void> {
  if (op.action === 'delete') {
    switch (op.entity) {
      case 'branch':
        if (isCloudAdmin) await deleteCentreCascadeFromFirestore(op.id);
        return;
      case 'student':
        await deleteStudentFromFirestore(op.branchId, op.id);
        return;
      case 'feePayment':
        await deleteFeePaymentFromFirestore(op.branchId, op.id);
        return;
      case 'expense':
        await deleteExpenseFromFirestore(op.branchId, op.id);
        return;
      case 'deposit':
        await deleteDepositFromFirestore(op.branchId, op.id);
        return;
      case 'otherIncome':
        await deleteOtherIncomeFromFirestore(op.branchId, op.id);
        return;
      case 'bookSale':
        await deleteBookSaleFromFirestore(op.branchId, op.id);
        return;
      case 'withdrawal':
        await deleteWithdrawalFromFirestore(op.branchId, op.id);
        return;
      case 'book':
        await deleteBookFromFirestore(isAdmin && isCloudAdmin, op.branchIds || [], op.id);
        return;
      case 'attendance':
        return;
    }
  }

  // Upsert
  switch (op.entity) {
    case 'branch':
      if (isCloudAdmin && op.payload) await upsertCentreToFirestore(uid, op.payload);
      return;
    case 'student':
      if (op.payload) await upsertStudentToFirestore(uid, op.payload);
      return;
    case 'feePayment':
      if (op.payload) await upsertFeePaymentToFirestore(uid, op.payload);
      return;
    case 'expense':
      if (op.payload) await upsertExpenseToFirestore(uid, op.payload);
      return;
    case 'deposit':
      if (op.payload) await upsertDepositToFirestore(uid, op.payload);
      return;
    case 'otherIncome':
      if (op.payload) await upsertOtherIncomeToFirestore(uid, op.payload);
      return;
    case 'bookSale':
      if (op.payload) await upsertBookSaleToFirestore(uid, op.payload, op.updatedBook);
      return;
    case 'withdrawal':
      if (op.payload) await upsertWithdrawalToFirestore(uid, op.payload);
      return;
    case 'attendance':
      if (op.payload) await upsertAttendanceToFirestore(uid, op.payload);
      return;
    case 'book':
      if (!op.payload) return;
      if (isAdmin && isCloudAdmin) {
        await upsertAdminBookToFirestore(uid, op.payload);
        for (const bId of op.branchIds || []) {
          await upsertCentreBookToFirestore(uid, bId, op.payload);
        }
      } else if (op.branchId && op.branchId !== 'all' && op.branchId !== 'none') {
        await upsertCentreBookToFirestore(uid, op.branchId, op.payload);
      }
      return;
  }
}

export async function flushOfflineSyncQueue(opts: {
  firebaseUser: User | null;
  isAdmin: boolean;
  isCloudAdmin: boolean;
  currentStore: MaktabDataStore;
  force?: boolean;
}): Promise<{ ok: boolean; syncedCount: number }> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, syncedCount: 0 };
  }
  if (isFlushing) {
    return { ok: false, syncedCount: 0 };
  }

  const queue = getOfflineQueue();
  const pendingFlag = hasPendingSync();
  if (!opts.force && queue.length === 0 && !pendingFlag) {
    return { ok: true, syncedCount: 0 };
  }

  isFlushing = true;
  currentPhase = 'syncing';
  lastErrorMsg = null;
  if (syncedResetTimer) {
    clearTimeout(syncedResetTimer);
    syncedResetTimer = null;
  }
  notifyListeners();

  let syncedCount = 0;
  try {
    const remainingOps: OfflineSyncOp[] = [];
    if (opts.firebaseUser) {
      for (const op of queue) {
        try {
          await executeQueuedOpOnFirestore(
            op,
            opts.firebaseUser.uid,
            opts.isAdmin,
            opts.isCloudAdmin
          );
          syncedCount++;
        } catch (err) {
          console.warn('Queued Firestore op deferred:', op.key, err);
          remainingOps.push(op);
        }
      }

      // Also reconcile any locally saved entries that weren't in Firestore yet
      try {
        const remoteStore = await forceRefreshStoreFromFirestore(opts.firebaseUser);
        const allowedBranchIds = opts.currentStore.account
          ? getAccountBranchIds(opts.currentStore.account)
          : (opts.currentStore.branches || []).map((b) => b.id);
        const pushedMissing = await migrateMissingStoreItemsToFirestore(
          opts.firebaseUser.uid,
          opts.currentStore,
          remoteStore,
          {
            isAdmin: opts.isCloudAdmin,
            allowedBranchIds,
          }
        );
        syncedCount += pushedMissing;
      } catch {}

      await waitForFirestorePendingWrites(5000);
    } else {
      remainingOps.push(...queue);
    }

    saveOfflineQueue(remainingOps);

    // Sync to Express server immutable auto-backup too if account credentials exist
    let serverOk = true;
    if (
      opts.currentStore.account?.isLoggedIn &&
      opts.currentStore.account?.identifier &&
      opts.currentStore.account?.password
    ) {
      const serverRes = await syncWithCloudServer(opts.currentStore);
      serverOk = Boolean(serverRes.success);
    } else if (remainingOps.length === 0) {
      markPendingSync(false);
    }

    if (remainingOps.length === 0 && (opts.firebaseUser || serverOk)) {
      markPendingSync(false);
      setLastAutoBackupAt(new Date().toISOString());
      currentPhase = 'synced';
      notifyListeners();
      syncedResetTimer = setTimeout(() => {
        currentPhase = 'idle';
        notifyListeners();
      }, 5000);
      return { ok: true, syncedCount };
    }

    currentPhase = remainingOps.length > 0 ? 'error' : 'idle';
    notifyListeners();
    return { ok: false, syncedCount };
  } catch (err: any) {
    currentPhase = 'error';
    lastErrorMsg = err?.message || 'সিঙ্ক সম্পন্ন করা যায়নি';
    notifyListeners();
    return { ok: false, syncedCount };
  } finally {
    isFlushing = false;
  }
}
