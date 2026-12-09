import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import JSZip from 'jszip';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_BOOKS = [
  { id: 'book-1', name: 'দ্বীনিয়াত মক্তব কোর্স প্রথম বর্ষ', stock: 25, buyPrice: 85, sellPrice: 100, classLevel: 'মক্তব ১ম বর্ষ' },
  { id: 'book-2', name: 'দ্বীনিয়াত মক্তব কোর্স দ্বিতীয় বর্ষ', stock: 20, buyPrice: 105, sellPrice: 125, classLevel: 'মক্তব ২য় বর্ষ' },
  { id: 'book-3', name: 'দ্বীনিয়াত মক্তব কোর্স তৃতীয় বর্ষ', stock: 15, buyPrice: 130, sellPrice: 150, classLevel: 'মক্তব ৩য় বর্ষ' },
  { id: 'book-4', name: 'দ্বীনিয়াত নূরানী কায়দা', stock: 50, buyPrice: 40, sellPrice: 50, classLevel: 'কায়দা বিভাগ' },
  { id: 'book-5', name: 'আমপারা শরীফ (দ্বীনিয়াত সংস্করণ)', stock: 30, buyPrice: 50, sellPrice: 65, classLevel: 'আমপারা বিভাগ' },
  { id: 'book-6', name: 'কুরআনুল কারীম (দ্বীনিয়াত নাযেরা)', stock: 20, buyPrice: 260, sellPrice: 300, classLevel: 'নাযেরা বিভাগ' },
  { id: 'book-7', name: "দ্বীনিয়াত দু'আ ও মাসায়েল শিক্ষা", stock: 35, buyPrice: 40, sellPrice: 55, classLevel: 'সকল শ্রেণী' },
  { id: 'book-8', name: 'দ্বীনিয়াত তাজবীদ শিক্ষা', stock: 25, buyPrice: 45, sellPrice: 60, classLevel: 'সকল শ্রেণী' },
  { id: 'book-9', name: 'দ্বীনিয়াত আকাঈদ ও মাসায়েল', stock: 20, buyPrice: 55, sellPrice: 70, classLevel: 'সকল শ্রেণী' },
  { id: 'book-10', name: 'দ্বীনিয়াত সীরাতুন্নবী (সা.)', stock: 18, buyPrice: 60, sellPrice: 80, classLevel: 'সকল শ্রেণী' },
];

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
const DIRECTOR_ADMIN_ID = '01727823787';
const DIRECTOR_ADMIN_PASS = '7823787';

function normalizeDigits(raw: string): string {
  return String(raw || '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

function normalizeIdentifier(raw: string): string {
  if (!raw) return '';
  let str = normalizeDigits(String(raw).trim().toLowerCase());
  if (!str.includes('@')) {
    str = str.replace(/[\s-]+/g, '');
    if (str.startsWith('+8801') && str.length === 14) {
      str = str.slice(3);
    } else if (str.startsWith('8801') && str.length === 13) {
      str = str.slice(2);
    }
  }
  return str;
}

function passwordMatches(storedPass: string, inputPass: string): boolean {
  const s = String(storedPass || '').trim();
  const i = String(inputPass || '').trim();
  if (!s || !i) return false;
  if (s === i) return true;
  if (/^\d+$/.test(s) && normalizeDigits(i) === s) return true;
  return false;
}

function countMaktabEntries(data: any): number {
  if (!data || typeof data !== 'object') return 0;
  return (
    (Array.isArray(data.branches) ? data.branches.length : 0) +
    (Array.isArray(data.students) ? data.students.length : 0) +
    (Array.isArray(data.feePayments) ? data.feePayments.length : 0) +
    (Array.isArray(data.expenses) ? data.expenses.length : 0) +
    (Array.isArray(data.deposits) ? data.deposits.length : 0) +
    (Array.isArray(data.otherIncomes) ? data.otherIncomes.length : 0) +
    (Array.isArray(data.teacherWithdrawals) ? data.teacherWithdrawals.length : 0) +
    (Array.isArray(data.attendanceRecords) ? data.attendanceRecords.length : 0) +
    (Array.isArray(data.bookSales) ? data.bookSales.length : 0)
  );
}

function pruneDeletedIds(raw: any): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const out: Record<string, string> = {};
  for (const [id, ts] of Object.entries(raw)) {
    const cleanId = String(id || '').trim();
    if (!cleanId) continue;
    const ms = Date.parse(String(ts || ''));
    if (!isNaN(ms) && ms >= cutoff) {
      out[cleanId] = new Date(ms).toISOString();
    }
  }
  return out;
}

function mergeDeletedIds(a?: Record<string, string>, b?: Record<string, string>): Record<string, string> {
  const cleanA = pruneDeletedIds(a);
  const cleanB = pruneDeletedIds(b);
  const out: Record<string, string> = { ...cleanA };
  for (const [id, tsB] of Object.entries(cleanB)) {
    const msA = Date.parse(out[id] || '') || 0;
    const msB = Date.parse(tsB || '') || 0;
    if (msB >= msA) out[id] = tsB;
  }
  return out;
}

function sanitizeMaktabPayload(raw: any) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    branches: Array.isArray(src.branches) ? src.branches : [],
    students: Array.isArray(src.students) ? src.students : [],
    books: Array.isArray(src.books) && src.books.length > 0 ? src.books : DEFAULT_BOOKS,
    bookSales: Array.isArray(src.bookSales) ? src.bookSales : [],
    feePayments: Array.isArray(src.feePayments) ? src.feePayments : [],
    expenses: Array.isArray(src.expenses) ? src.expenses : [],
    deposits: Array.isArray(src.deposits) ? src.deposits : [],
    otherIncomes: Array.isArray(src.otherIncomes) ? src.otherIncomes : [],
    teacherWithdrawals: Array.isArray(src.teacherWithdrawals) ? src.teacherWithdrawals : [],
    attendanceRecords: Array.isArray(src.attendanceRecords) ? src.attendanceRecords : [],
    lastUpdated: typeof src.lastUpdated === 'string' ? src.lastUpdated : undefined,
    deletedIds: pruneDeletedIds(src.deletedIds),
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // CORS headers so installed PWA, downloaded HTML (file://), or APK WebView can sync directly
  app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: '25mb' }));

  // Ensure persistent data directory safely (never crash on read-only / non-root Cloud Run mounts)
  const DATA_DIR = path.resolve(__dirname, 'data');
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch (e) {
    console.warn('Could not create DATA_DIR:', e);
  }

  const DB_FILE = path.join(DATA_DIR, 'maktab_database.json');
  const BACKUP_DB_FILE = path.join(DATA_DIR, 'maktab_backup_last_good.json');
  const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
  const AUTO_BACKUP_DIR = path.join(DATA_DIR, 'auto_backups');
  const BRANCH_BACKUP_DIR = path.join(AUTO_BACKUP_DIR, 'branches');
  const MASTER_IMMUTABLE_BACKUP = path.join(AUTO_BACKUP_DIR, 'master_immutable_latest.json');
  const MASTER_HISTORY_BACKUP = path.join(AUTO_BACKUP_DIR, 'master_daily_history.json');
  const ACCOUNTS_IMMUTABLE_BACKUP = path.join(AUTO_BACKUP_DIR, 'accounts_immutable_backup.json');

  try {
    if (!fs.existsSync(BRANCH_BACKUP_DIR)) {
      fs.mkdirSync(BRANCH_BACKUP_DIR, { recursive: true });
    }
  } catch (e) {
    console.warn('Could not create BRANCH_BACKUP_DIR:', e);
  }

  app.get('/health', (_req, res) => res.status(200).json({ ok: true }));
  app.get('/api/health', (_req, res) => res.status(200).json({ ok: true }));

  const readJSON = (filePath: string, fallback: any = null) => {
    try {
      if (fs.existsSync(filePath)) {
        const content = fs.readFileSync(filePath, 'utf-8');
        return JSON.parse(content);
      }
    } catch (e) {
      console.error(`Error reading ${filePath}:`, e);
    }
    return fallback;
  };

  const writeJSON = (filePath: string, data: any) => {
    try {
      const parentDir = path.dirname(filePath);
      if (!fs.existsSync(parentDir)) {
        fs.mkdirSync(parentDir, { recursive: true, mode: 0o777 });
      }
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), { encoding: 'utf-8', mode: 0o666 });
      try {
        fs.chmodSync(filePath, 0o666);
      } catch {}
      return true;
    } catch (e) {
      console.error(`Error writing ${filePath}:`, e);
      return false;
    }
  };

  const saveAccountsStore = (store: Record<string, any>) => {
    writeJSON(ACCOUNTS_FILE, store);
    const hasTeachers = Object.entries(store).some(
      ([k, v]) => k !== '_meta' && v?.role === 'teacher'
    );
    if (hasTeachers) {
      writeJSON(ACCOUNTS_IMMUTABLE_BACKUP, store);
    }
  };

  // Ensure accounts store has migrated roles, default admin & auto-recovers teacher accounts if lost
  const loadAccountsStore = (): Record<string, any> => {
    const raw = readJSON(ACCOUNTS_FILE, {}) || {};
    let changed = false;

    const meta = raw._meta || { adminConfigured: false };
    const store: Record<string, any> = { _meta: meta };

    for (const [k, v] of Object.entries(raw)) {
      if (k === '_meta' || !v || typeof v !== 'object') continue;
      const entry = v as any;
      const normKey = normalizeIdentifier(entry.identifier || k);
      if (!normKey) continue;

      const upgraded: any = {
        identifier: normKey,
        password: String(entry.password || ''),
        name: entry.name || (entry.role === 'teacher' ? normKey : 'প্রধান অ্যাডমিন'),
        address: String(entry.address || '').trim(),
        phone: String(entry.phone || normKey).trim(),
        qualification: String(entry.qualification || '').trim(),
        role: entry.role === 'teacher' ? 'teacher' : 'admin',
        assignedBranchId: entry.assignedBranchId || 'all',
        assignedBranchIds: Array.isArray(entry.assignedBranchIds)
          ? Array.from(new Set(entry.assignedBranchIds.map((x: any) => String(x || '').trim()).filter((x: string) => Boolean(x) && x !== 'all')))
          : entry.assignedBranchId && entry.assignedBranchId !== 'all'
          ? [String(entry.assignedBranchId).trim()]
          : [],
        centreLogins: entry.centreLogins && typeof entry.centreLogins === 'object' ? entry.centreLogins : {},
        isActive: entry.isActive !== false,
        createdAt: entry.createdAt || new Date().toISOString(),
        lastUpdated: entry.lastUpdated || new Date().toISOString(),
      };

      if (normKey !== k || entry.role !== upgraded.role || entry.isActive === undefined) {
        changed = true;
      }
      store[normKey] = upgraded;
    }

    // Recover teacher accounts from immutable backup if ACCOUNTS_FILE lost them (unless explicitly deleted)
    const currentTeachersCount = Object.entries(store).filter(
      ([k, v]) => k !== '_meta' && v?.role === 'teacher'
    ).length;
    if (currentTeachersCount === 0 && !meta.teachersClearedExplicitly) {
      const backupAcc = readJSON(ACCOUNTS_IMMUTABLE_BACKUP, null);
      if (backupAcc && typeof backupAcc === 'object') {
        for (const [k, v] of Object.entries(backupAcc)) {
          if (k === '_meta' || !v || typeof v !== 'object') continue;
          const entry = v as any;
          if (entry.role !== 'teacher') continue;
          const normKey = normalizeIdentifier(entry.identifier || k);
          if (normKey && !store[normKey]) {
            store[normKey] = {
              ...entry,
              identifier: normKey,
              phone: String(entry.phone || normKey).trim(),
              qualification: String(entry.qualification || '').trim(),
            };
            changed = true;
          }
        }
      }
    }

    // Seed Director Admin account (Director phone: 01727823787, password: last 7 digits 7823787)
    if (!meta.directorAdminSeeded) {
      if (!store[DIRECTOR_ADMIN_ID]) {
        store[DIRECTOR_ADMIN_ID] = {
          identifier: DIRECTOR_ADMIN_ID,
          password: DIRECTOR_ADMIN_PASS,
          name: 'হাফেজ মাওঃ আব্দুর রহমান (পরিচালক)',
          role: 'admin',
          assignedBranchId: 'all',
          isActive: true,
          createdAt: new Date().toISOString(),
          lastUpdated: new Date().toISOString(),
        };
      }
      // Remove legacy placeholder 'admin'/'admin123' if it wasn't explicitly customized
      if (store['admin'] && store['admin'].password === 'admin123' && !meta.adminConfigured) {
        delete store['admin'];
      }
      store._meta = { ...meta, directorAdminSeeded: true };
      changed = true;
    }

    const activeAdmins = Object.entries(store).filter(
      ([k, v]) => k !== '_meta' && v?.role === 'admin' && v?.isActive !== false
    );
    if (activeAdmins.length === 0) {
      store[DIRECTOR_ADMIN_ID] = {
        identifier: DIRECTOR_ADMIN_ID,
        password: DIRECTOR_ADMIN_PASS,
        name: 'হাফেজ মাওঃ আব্দুর রহমান (পরিচালক)',
        role: 'admin',
        assignedBranchId: 'all',
        isActive: true,
        createdAt: new Date().toISOString(),
        lastUpdated: new Date().toISOString(),
      };
      changed = true;
    }

    if (changed) {
      saveAccountsStore(store);
    }
    return store;
  };

  // Enforce strict rule: NO data exists in Admin account without belonging to a valid created centre, and respect deletedIds tombstones
  const enforceStrictBranchOwnership = (rawDb: any) => {
    const clean = sanitizeMaktabPayload(rawDb);
    const deletedMap = pruneDeletedIds(rawDb?.deletedIds || clean.deletedIds);
    const notDeleted = (item: any) => !(item?.id && deletedMap[item.id]);

    const keptBranches = (clean.branches || []).filter(notDeleted);
    const validBranchIds = new Set(
      keptBranches.map((b: any) => String(b?.id || '').trim()).filter(Boolean)
    );
    const belongsToValidBranch = (item: any) => {
      if (!notDeleted(item)) return false;
      const bId = String(item?.branchId || '').trim();
      return Boolean(bId) && bId !== 'all' && bId !== 'general' && bId !== 'no_branch' && validBranchIds.has(bId);
    };
    return {
      branches: keptBranches,
      books: (clean.books || []).filter(notDeleted),
      students: (clean.students || []).filter(belongsToValidBranch),
      bookSales: (clean.bookSales || []).filter(belongsToValidBranch),
      feePayments: (clean.feePayments || []).filter(belongsToValidBranch),
      expenses: (clean.expenses || []).filter(belongsToValidBranch),
      deposits: (clean.deposits || []).filter(belongsToValidBranch),
      otherIncomes: (clean.otherIncomes || []).filter(belongsToValidBranch),
      teacherWithdrawals: (clean.teacherWithdrawals || []).filter(belongsToValidBranch),
      attendanceRecords: (clean.attendanceRecords || []).filter(belongsToValidBranch),
      deletedIds: deletedMap,
      lastUpdated: rawDb?.lastUpdated || clean.lastUpdated || new Date().toISOString(),
      updatedBy: rawDb?.updatedBy || 'server',
    };
  };

  const safeFileSlug = (raw: string) => String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80);

  const buildBranchBundle = (db: any, branchObj: any) => {
    const bId = branchObj.id;
    return {
      branchId: bId,
      branchName: branchObj.name,
      backupSavedAt: new Date().toISOString(),
      entryCount:
        1 +
        (db.students || []).filter((s: any) => s.branchId === bId).length +
        (db.feePayments || []).filter((f: any) => f.branchId === bId).length +
        (db.expenses || []).filter((e: any) => e.branchId === bId).length +
        (db.deposits || []).filter((d: any) => d.branchId === bId).length +
        (db.otherIncomes || []).filter((o: any) => o.branchId === bId).length +
        (db.bookSales || []).filter((s: any) => s.branchId === bId).length +
        (db.teacherWithdrawals || []).filter((w: any) => w.branchId === bId).length +
        (db.attendanceRecords || []).filter((a: any) => a.branchId === bId).length,
      data: {
        branches: [branchObj],
        books: db.books || DEFAULT_BOOKS,
        students: (db.students || []).filter((s: any) => s.branchId === bId),
        bookSales: (db.bookSales || []).filter((s: any) => s.branchId === bId),
        feePayments: (db.feePayments || []).filter((f: any) => f.branchId === bId),
        expenses: (db.expenses || []).filter((e: any) => e.branchId === bId),
        deposits: (db.deposits || []).filter((d: any) => d.branchId === bId),
        otherIncomes: (db.otherIncomes || []).filter((o: any) => o.branchId === bId),
        teacherWithdrawals: (db.teacherWithdrawals || []).filter((w: any) => w.branchId === bId),
        attendanceRecords: (db.attendanceRecords || []).filter((a: any) => a.branchId === bId),
      },
    };
  };

  // Permanent Immutable Auto-Backup: NEVER overwritten with empty, NEVER deleted on reset
  const writeImmutableAutoBackup = (rawDb: any, reason = 'sync') => {
    try {
      const strictDb = enforceStrictBranchOwnership(rawDb);
      const totalEntries = countMaktabEntries(strictDb);
      if (totalEntries <= 0) return;

      const nowIso = new Date().toISOString();
      const snapshot = {
        ...strictDb,
        backupSavedAt: nowIso,
        reason,
        entryCount: totalEntries,
      };
      writeJSON(MASTER_IMMUTABLE_BACKUP, snapshot);

      // Update per-centre permanent snapshots (preserves deleted centres too)
      for (const b of strictDb.branches || []) {
        if (!b?.id) continue;
        const branchBundle = buildBranchBundle(strictDb, b);
        writeJSON(path.join(BRANCH_BACKUP_DIR, `branch_${safeFileSlug(b.id)}.json`), branchBundle);
      }

      // Rolling daily snapshot history (keeps up to 14 distinct days)
      const dateKey = nowIso.split('T')[0];
      const historyRaw = readJSON(MASTER_HISTORY_BACKUP, []);
      const historyArr = Array.isArray(historyRaw) ? historyRaw : [];
      const existingIdx = historyArr.findIndex((h: any) => h?.dateKey === dateKey);
      const dayEntry = { dateKey, savedAt: nowIso, entryCount: totalEntries, reason, data: strictDb };
      if (existingIdx >= 0) {
        historyArr[existingIdx] = dayEntry;
      } else {
        historyArr.unshift(dayEntry);
      }
      writeJSON(MASTER_HISTORY_BACKUP, historyArr.slice(0, 14));
    } catch (e) {
      console.error('Immutable auto-backup write failed:', e);
    }
  };

  // Authoritative central maktab database reader
  const getMasterDatabase = () => {
    const db = readJSON(DB_FILE, null);
    const backupDb = readJSON(BACKUP_DB_FILE, null);

    // Recover automatically from BACKUP_DB_FILE ONLY if DB_FILE is missing/uninitialized OR BACKUP_DB_FILE is strictly newer (without intentional reset)
    if (!db?.isReset && countMaktabEntries(backupDb) > 0) {
      const dbTime = Date.parse(db?.lastUpdated || '') || 0;
      const backupTime = Date.parse(backupDb?.lastUpdated || '') || 0;
      const hasIntentionalEmpty = Boolean(
        db?.lastUpdated && Object.keys(pruneDeletedIds(db?.deletedIds)).length > 0 && dbTime >= backupTime
      );
      if ((!hasIntentionalEmpty && countMaktabEntries(db) === 0 && !db?.lastUpdated) || backupTime > dbTime) {
        const clean = enforceStrictBranchOwnership({
          ...backupDb,
          deletedIds: mergeDeletedIds(db?.deletedIds, backupDb?.deletedIds),
          lastUpdated: backupDb.lastUpdated || new Date().toISOString(),
          updatedBy: backupDb.updatedBy || 'backup_recovery',
        });
        writeJSON(DB_FILE, clean);
        return clean;
      }
    }

    if (db && (countMaktabEntries(db) > 0 || db.isReset || db.lastUpdated)) {
      return enforceStrictBranchOwnership(db);
    }

    // Check legacy user_*.json files if DB_FILE had not migrated yet
    try {
      const files = fs.readdirSync(DATA_DIR);
      for (const file of files) {
        if (file.startsWith('user_') && file.endsWith('.json')) {
          const u = readJSON(path.join(DATA_DIR, file), null);
          const p = u?.payload || u;
          if (countMaktabEntries(p) > 0) {
            const clean = enforceStrictBranchOwnership({
              ...p,
              lastUpdated: new Date().toISOString(),
              updatedBy: 'legacy_recovery',
            });
            writeJSON(DB_FILE, clean);
            writeJSON(BACKUP_DB_FILE, clean);
            return clean;
          }
        }
      }
    } catch {}

    return enforceStrictBranchOwnership(db);
  };

  const verifyAdminAuth = (adminAuth: any): { ok: boolean; admin?: any; store: Record<string, any> } => {
    const store = loadAccountsStore();
    if (!adminAuth || !adminAuth.identifier || !adminAuth.password) {
      return { ok: false, store };
    }
    const id = normalizeIdentifier(adminAuth.identifier);
    const acc = store[id];
    if (!acc || acc.role !== 'admin' || acc.isActive === false || !passwordMatches(acc.password, String(adminAuth.password || ''))) {
      return { ok: false, store };
    }
    return { ok: true, admin: acc, store };
  };

  const getServerAccountBranchIds = (acc: any): string[] => {
    if (!acc) return [];
    const list: string[] = [];
    if (Array.isArray(acc.assignedBranchIds)) list.push(...acc.assignedBranchIds);
    if (acc.assignedBranchId) list.push(acc.assignedBranchId);
    if (acc.centreLogins && typeof acc.centreLogins === 'object') {
      list.push(...Object.keys(acc.centreLogins));
    }
    return Array.from(
      new Set(
        list
          .map((x) => String(x || '').trim())
          .filter((x) => Boolean(x) && x !== 'all' && x !== 'none' && x !== 'general' && x !== 'no_branch')
      )
    );
  };

  const verifyCallerAccount = (account: any): { valid: boolean; account?: any; store: Record<string, any> } => {
    const store = loadAccountsStore();
    const id = normalizeIdentifier(account?.identifier || '');
    const pass = String(account?.password || '').trim();
    if (!id || !pass) return { valid: false, store };
    const acc = store[id];
    if (!acc || acc.isActive === false) {
      return { valid: false, store };
    }
    const matchesDirect = Boolean(acc.password && passwordMatches(acc.password, pass));
    const matchesCentreLogin = Boolean(
      acc.centreLogins &&
        typeof acc.centreLogins === 'object' &&
        Object.values(acc.centreLogins).some((cl: any) => cl?.password && passwordMatches(cl.password, pass))
    );
    if (!matchesDirect && !matchesCentreLogin) {
      return { valid: false, store };
    }
    return { valid: true, account: acc, store };
  };

  const filterDatabaseForScope = (db: any, callerAcc: any | null) => {
    const baseBooks = Array.isArray(db?.books) && db.books.length > 0 ? db.books : DEFAULT_BOOKS;
    const emptyScoped = {
      branches: [],
      students: [],
      books: baseBooks,
      bookSales: [],
      feePayments: [],
      expenses: [],
      deposits: [],
      otherIncomes: [],
      teacherWithdrawals: [],
      attendanceRecords: [],
      lastUpdated: db?.lastUpdated || new Date().toISOString(),
      updatedBy: 'scoped',
    };

    if (!callerAcc) {
      return emptyScoped;
    }

    if (callerAcc.role === 'admin') {
      return enforceStrictBranchOwnership(db);
    }

    // Teacher / Centre account: supports ONE OR MULTIPLE assigned centres
    const candidateIds = getServerAccountBranchIds(callerAcc);
    if (candidateIds.length === 0) {
      return emptyScoped;
    }

    const existingBranchIds = new Set((db.branches || []).map((b: any) => String(b?.id || '').trim()));
    const allowedSet = new Set(candidateIds.filter((id) => existingBranchIds.has(id)));
    if (allowedSet.size === 0) {
      return emptyScoped;
    }

    const belongs = (item: any) => Boolean(item?.branchId && allowedSet.has(String(item.branchId).trim()));

    return {
      branches: (db.branches || []).filter((b: any) => allowedSet.has(String(b?.id || '').trim())),
      students: (db.students || []).filter(belongs),
      books: baseBooks,
      bookSales: (db.bookSales || []).filter(belongs),
      feePayments: (db.feePayments || []).filter(belongs),
      expenses: (db.expenses || []).filter(belongs),
      deposits: (db.deposits || []).filter(belongs),
      otherIncomes: (db.otherIncomes || []).filter(belongs),
      teacherWithdrawals: (db.teacherWithdrawals || []).filter(belongs),
      attendanceRecords: (db.attendanceRecords || []).filter(belongs),
      deletedIds: pruneDeletedIds(db?.deletedIds),
      lastUpdated: db?.lastUpdated || new Date().toISOString(),
      updatedBy: callerAcc.identifier,
    };
  };

  const listPublicAccounts = (store: Record<string, any>) => {
    return Object.entries(store)
      .filter(([k]) => k !== '_meta')
      .map(([, v]: [string, any]) => ({
        identifier: v.identifier,
        password: v.password || '',
        name: v.name,
        address: v.address || '',
        phone: v.phone || v.identifier,
        qualification: v.qualification || '',
        role: v.role,
        assignedBranchId: v.assignedBranchId || 'all',
        assignedBranchIds: getServerAccountBranchIds(v),
        centreLogins: v.centreLogins || {},
        isActive: v.isActive !== false,
        createdAt: v.createdAt,
        lastUpdated: v.lastUpdated,
      }))
      .sort((a, b) => (a.role === b.role ? a.name.localeCompare(b.name) : a.role === 'admin' ? -1 : 1));
  };

  // Initialize accounts, reconcile master DB & ensure immutable auto-backup exists on startup
  loadAccountsStore();
  const reconciledBootDb = getMasterDatabase();
  if (!fs.existsSync(MASTER_IMMUTABLE_BACKUP) && countMaktabEntries(reconciledBootDb) > 0) {
    writeImmutableAutoBackup(reconciledBootDb, 'startup_seed');
  }

  // 1. Get scoped maktab data (NEVER leaks Admin or other centres' data without valid credentials)
  app.get('/api/data', (req, res) => {
    const callerCheck = verifyCallerAccount({
      identifier: req.headers['x-account-id'],
      password: req.headers['x-account-password'],
    });
    const masterData = getMasterDatabase();
    return res.json({
      success: true,
      data: filterDatabaseForScope(masterData, callerCheck.valid ? callerCheck.account : null),
    });
  });

  app.post('/api/data', (req, res) => {
    const callerCheck = verifyCallerAccount(req.body?.account);
    const masterData = getMasterDatabase();
    return res.json({
      success: true,
      data: filterDatabaseForScope(masterData, callerCheck.valid ? callerCheck.account : null),
    });
  });

  // 2. Sync / Save maktab data to centralized cloud server (Strict Role & Branch Isolation)
  app.post('/api/sync', (req, res) => {
    try {
      const { payload, account, allowEmpty } = req.body;
      if (!payload || typeof payload !== 'object') {
        return res.status(400).json({ error: 'Payload is required' });
      }

      const incomingClean = sanitizeMaktabPayload(payload);
      const incomingCount = countMaktabEntries(incomingClean);
      const existingDb = getMasterDatabase();
      const existingCount = countMaktabEntries(existingDb);

      const callerCheck = verifyCallerAccount(account);
      const callerAcc = callerCheck.valid ? callerCheck.account : null;

      if (!callerCheck.valid) {
        return res.json({
          success: true,
          timestamp: Date.now(),
          preservedExisting: true,
          data: filterDatabaseForScope(existingDb, null),
        });
      }

      const mergedDeletedIds = mergeDeletedIds(existingDb.deletedIds, incomingClean.deletedIds);
      const hasIntentionalDeletions = Object.keys(incomingClean.deletedIds || {}).length > 0;

      // CRITICAL PROTECTION: Never let a fresh/empty install wipe existing server data unless intentional reset/delete!
      if (incomingCount === 0 && existingCount > 0 && !allowEmpty && !hasIntentionalDeletions) {
        return res.json({
          success: true,
          timestamp: Date.now(),
          preservedExisting: true,
          data: filterDatabaseForScope(existingDb, callerAcc),
        });
      }

      if (callerAcc.role === 'admin') {
        const mergeAdminArr = (existingArr: any[], incomingArr: any[]) => {
          const map = new Map<string, any>();
          for (const item of existingArr || []) {
            if (item?.id && !mergedDeletedIds[item.id]) map.set(item.id, item);
          }
          for (const item of incomingArr || []) {
            if (item?.id && !mergedDeletedIds[item.id]) map.set(item.id, item);
          }
          return Array.from(map.values());
        };

        const toSave = enforceStrictBranchOwnership({
          branches: mergeAdminArr(existingDb.branches, incomingClean.branches),
          books: incomingClean.books?.length ? incomingClean.books : existingDb.books,
          students: mergeAdminArr(existingDb.students, incomingClean.students),
          bookSales: mergeAdminArr(existingDb.bookSales, incomingClean.bookSales),
          feePayments: mergeAdminArr(existingDb.feePayments, incomingClean.feePayments),
          expenses: mergeAdminArr(existingDb.expenses, incomingClean.expenses),
          deposits: mergeAdminArr(existingDb.deposits, incomingClean.deposits),
          otherIncomes: mergeAdminArr(existingDb.otherIncomes, incomingClean.otherIncomes),
          teacherWithdrawals: mergeAdminArr(existingDb.teacherWithdrawals, incomingClean.teacherWithdrawals),
          attendanceRecords: mergeAdminArr(existingDb.attendanceRecords, incomingClean.attendanceRecords),
          deletedIds: mergedDeletedIds,
          lastUpdated: new Date().toISOString(),
          updatedBy: callerAcc.identifier,
        });
        writeJSON(DB_FILE, toSave);
        if (countMaktabEntries(toSave) > 0) {
          writeJSON(BACKUP_DB_FILE, toSave);
          writeImmutableAutoBackup(toSave, 'admin_sync');
        }
        return res.json({ success: true, timestamp: Date.now(), data: toSave });
      }

      // Teacher / Centre account: can ONLY merge & write records within its assignedBranchIds
      const allowedBranchIds = getServerAccountBranchIds(callerAcc).filter((bId) =>
        (existingDb.branches || []).some((b: any) => b.id === bId && !mergedDeletedIds[b.id])
      );

      if (allowedBranchIds.length === 0) {
        return res.json({
          success: true,
          timestamp: Date.now(),
          preservedExisting: true,
          data: filterDatabaseForScope(existingDb, callerAcc),
        });
      }

      const allowedSet = new Set(allowedBranchIds);
      const fallbackBranchId = allowedBranchIds[0];

      const mergeBranchScoped = (existingArr: any[], incomingArr: any[]) => {
        const map = new Map<string, any>();
        for (const item of existingArr || []) {
          if (item?.id && !mergedDeletedIds[item.id]) {
            map.set(item.id, item);
          }
        }
        for (const item of incomingArr || []) {
          if (!item?.id || mergedDeletedIds[item.id]) continue;
          const bId = String(item.branchId || fallbackBranchId).trim();
          if (allowedSet.has(bId)) {
            map.set(item.id, { ...item, branchId: bId });
          }
        }
        return Array.from(map.values());
      };

      const toSave = enforceStrictBranchOwnership({
        branches: existingDb.branches || [],
        books: incomingClean.books?.length ? incomingClean.books : existingDb.books,
        students: mergeBranchScoped(existingDb.students, incomingClean.students),
        bookSales: mergeBranchScoped(existingDb.bookSales, incomingClean.bookSales),
        feePayments: mergeBranchScoped(existingDb.feePayments, incomingClean.feePayments),
        expenses: mergeBranchScoped(existingDb.expenses, incomingClean.expenses),
        deposits: mergeBranchScoped(existingDb.deposits, incomingClean.deposits),
        otherIncomes: mergeBranchScoped(existingDb.otherIncomes, incomingClean.otherIncomes),
        teacherWithdrawals: mergeBranchScoped(existingDb.teacherWithdrawals, incomingClean.teacherWithdrawals),
        attendanceRecords: mergeBranchScoped(existingDb.attendanceRecords, incomingClean.attendanceRecords),
        deletedIds: mergedDeletedIds,
        lastUpdated: new Date().toISOString(),
        updatedBy: callerAcc.identifier,
      });

      writeJSON(DB_FILE, toSave);
      if (countMaktabEntries(toSave) > 0) {
        writeJSON(BACKUP_DB_FILE, toSave);
        writeImmutableAutoBackup(toSave, `teacher_sync:${callerAcc.identifier}`);
      }

      return res.json({
        success: true,
        timestamp: Date.now(),
        data: filterDatabaseForScope(toSave, callerAcc),
      });
    } catch (e: any) {
      console.error('Sync error:', e);
      return res.status(500).json({ error: 'Failed to sync data to server' });
    }
  });

  // 3. Account Login (Admin & Admin-created Teachers) + Full Authoritative Data Restore
  app.post('/api/account/login', (req, res) => {
    try {
      const { identifier, password } = req.body;
      const normId = normalizeIdentifier(identifier || '');
      const cleanPass = String(password || '').trim();

      if (!normId || !cleanPass) {
        return res.status(400).json({ error: 'অনুগ্রহ করে ইউজার আইডি ও পাসওয়ার্ড দিন।' });
      }

      const store = loadAccountsStore();
      const acc = store[normId];

      if (!acc) {
        return res.status(401).json({
          code: 'ACCOUNT_NOT_FOUND',
          error: 'এই ইউজার আইডিটি পাওয়া যায়নি! শিক্ষক হলে অ্যাডমিনের তৈরি করা ইউজার আইডি ও পাসওয়ার্ড ব্যবহার করুন।',
        });
      }

      const hasCentreLogins = Boolean(acc.centreLogins && Object.keys(acc.centreLogins).length > 0);
      if (!acc.password && !hasCentreLogins) {
        return res.status(403).json({
          code: 'NO_PASSWORD',
          error: 'এই শিক্ষক অ্যাকাউন্টের জন্য এখনো কেন্দ্র তৈরি ও পাসওয়ার্ড নির্ধারণ করা হয়নি। অনুগ্রহ করে অ্যাডমিনের সাথে যোগাযোগ করুন।',
        });
      }

      // Check per-centre passwords first for exact centre match
      let matchedCentreIds: string[] = [];
      if (acc.centreLogins && typeof acc.centreLogins === 'object') {
        matchedCentreIds = Object.values(acc.centreLogins)
          .filter((cl: any) => cl?.branchId && cl?.password && passwordMatches(cl.password, cleanPass))
          .map((cl: any) => String(cl.branchId));
      }

      const directPassOk = Boolean(acc.password && passwordMatches(acc.password, cleanPass));
      if (!directPassOk && matchedCentreIds.length === 0) {
        return res.status(401).json({
          code: 'WRONG_PASSWORD',
          role: acc.role,
          error: 'ভুল পাসওয়ার্ড বা পিন! অনুগ্রহ করে সঠিক তথ্য দিন।',
        });
      }

      if (acc.isActive === false) {
        return res.status(403).json({ error: 'আপনার শিক্ষক অ্যাকাউন্টটি অ্যাডমিন কর্তৃক বন্ধ রয়েছে। অ্যাডমিনের সাথে যোগাযোগ করুন।' });
      }

      const resolvedBranchIds =
        matchedCentreIds.length > 0 ? matchedCentreIds : getServerAccountBranchIds(acc);
      const effectiveAcc =
        acc.role === 'teacher' && resolvedBranchIds.length > 0
          ? {
              ...acc,
              assignedBranchId: resolvedBranchIds[0],
              assignedBranchIds: resolvedBranchIds,
            }
          : acc;

      const masterData = getMasterDatabase();
      const scopedBackup = filterDatabaseForScope(masterData, effectiveAcc);

      return res.json({
        success: true,
        account: {
          identifier: effectiveAcc.identifier,
          name: effectiveAcc.name,
          address: effectiveAcc.address || '',
          phone: effectiveAcc.phone || effectiveAcc.identifier,
          qualification: effectiveAcc.qualification || '',
          role: effectiveAcc.role,
          assignedBranchId: effectiveAcc.assignedBranchId || 'all',
          assignedBranchIds: resolvedBranchIds,
          isActive: true,
          isLoggedIn: true,
          lastSyncedAt: new Date().toISOString(),
        },
        backup: scopedBackup,
      });
    } catch (e) {
      console.error('Login error:', e);
      return res.status(500).json({ error: 'লগইন প্রক্রিয়ায় সার্ভার সমস্যা হয়েছে।' });
    }
  });

  // 3.1 Admin Panel: List all teacher & admin accounts
  app.post('/api/admin/teachers/list', (req, res) => {
    const auth = verifyAdminAuth(req.body?.adminAuth);
    if (!auth.ok) {
      return res.status(403).json({ error: 'শুধুমাত্র অনুমোদিত অ্যাডমিন এই তালিকা দেখতে পারবেন।' });
    }
    return res.json({ success: true, accounts: listPublicAccounts(auth.store) });
  });

  // 3.2 Admin Panel: Create or update teacher account
  app.post('/api/admin/teachers/save', (req, res) => {
    const auth = verifyAdminAuth(req.body?.adminAuth);
    if (!auth.ok) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন শিক্ষকদের একাউন্ট তৈরি ও পরিবর্তন করতে পারবেন।' });
    }

    const teacher = req.body?.teacher;
    const normId = normalizeIdentifier(teacher?.identifier || teacher?.phone || '');
    const originalId = normalizeIdentifier(teacher?.originalIdentifier || '');
    const cleanPass = String(teacher?.password || '').trim();
    const cleanName = String(teacher?.name || '').trim();
    const cleanAddress = String(teacher?.address || '').trim();
    const cleanPhone = normalizeDigits(String(teacher?.phone || teacher?.identifier || normId).trim());
    const cleanQualification = String(teacher?.qualification || '').trim();

    if (!normId || !cleanName) {
      return res.status(400).json({ error: 'শিক্ষকের নাম এবং ফোন নাম্বার অবশ্যই দিতে হবে।' });
    }

    if (!normId.includes('@')) {
      let localDigits = cleanPhone.replace(/\D/g, '');
      if (localDigits.startsWith('008801')) {
        localDigits = localDigits.slice(4);
      } else if (localDigits.startsWith('8801')) {
        localDigits = localDigits.slice(2);
      }
      if (localDigits.length < 11) {
        return res.status(400).json({
          error: 'মোবাইল নাম্বার ১১ ডিজিটের নিচে সেভ করা যাবে না! অনুগ্রহ করে কমপক্ষে ১১ ডিজিটের মোবাইল নাম্বার দিন।',
        });
      }
    }

    const store = auth.store;

    // Prevent overwriting an admin account when creating a teacher
    if (!originalId && store[normId]?.role === 'admin') {
      return res.status(400).json({ error: 'এই নাম্বারটি একটি অ্যাডমিন অ্যাকাউন্ট হিসেবে ব্যবহৃত হচ্ছে।' });
    }
    if (originalId && originalId !== normId && store[normId]) {
      return res.status(400).json({ error: 'এই ফোন নাম্বারটি ইতিমধ্যে অন্য অ্যাকাউন্টে ব্যবহৃত হচ্ছে।' });
    }

    const existingRecord = originalId ? store[originalId] : store[normId];
    const requestedBranchId = String(teacher?.assignedBranchId || '').trim();

    // Prevent (identifier, password) collision across different centres
    if (requestedBranchId && requestedBranchId !== 'all' && cleanPass && existingRecord?.centreLogins) {
      for (const [bId, cl] of Object.entries<any>(existingRecord.centreLogins)) {
        if (bId !== requestedBranchId && cl?.password && passwordMatches(cl.password, cleanPass)) {
          return res.status(400).json({
            error: 'এই ইউজার আইডি ও পাসওয়ার্ড ইতিমধ্যেই অন্য একটি কেন্দ্রে ব্যবহৃত হচ্ছে! প্রতিটি কেন্দ্রের জন্য আলাদা পাসওয়ার্ড দিন।',
          });
        }
      }
    }

    if (originalId && originalId !== normId && store[originalId]) {
      delete store[originalId];
    }

    const prevBranchIds = getServerAccountBranchIds(existingRecord);
    const nextCentreLogins = { ...(existingRecord?.centreLogins || {}) };
    if (requestedBranchId && requestedBranchId !== 'all' && cleanPass) {
      nextCentreLogins[requestedBranchId] = {
        branchId: requestedBranchId,
        branchName: String(teacher?.branchName || nextCentreLogins[requestedBranchId]?.branchName || ''),
        identifier: normId,
        password: cleanPass,
      };
    }

    const nextBranchIds = Array.from(
      new Set([
        ...prevBranchIds,
        ...(requestedBranchId && requestedBranchId !== 'all' ? [requestedBranchId] : []),
      ])
    );

    store[normId] = {
      identifier: normId,
      password: cleanPass || existingRecord?.password || '',
      name: cleanName,
      address: cleanAddress || existingRecord?.address || '',
      phone: cleanPhone || existingRecord?.phone || normId,
      qualification: cleanQualification || existingRecord?.qualification || '',
      role: existingRecord?.role === 'admin' ? 'admin' : 'teacher',
      assignedBranchId:
        requestedBranchId && requestedBranchId !== 'all'
          ? requestedBranchId
          : existingRecord?.assignedBranchId || 'all',
      assignedBranchIds: nextBranchIds,
      centreLogins: nextCentreLogins,
      isActive: teacher?.isActive !== false,
      createdAt: existingRecord?.createdAt || new Date().toISOString(),
      lastUpdated: new Date().toISOString(),
    };

    if (store._meta) {
      store._meta = { ...store._meta, teachersClearedExplicitly: false };
    }
    saveAccountsStore(store);
    return res.json({ success: true, accounts: listPublicAccounts(store) });
  });

  // 3.3 Admin Panel: Delete teacher account
  app.post('/api/admin/teachers/delete', (req, res) => {
    const auth = verifyAdminAuth(req.body?.adminAuth);
    if (!auth.ok) {
      return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন অ্যাকাউন্ট মুছতে পারবেন।' });
    }

    const targetId = normalizeIdentifier(req.body?.targetIdentifier || '');
    if (!targetId || !auth.store[targetId]) {
      return res.status(404).json({ error: 'অ্যাকাউন্টটি পাওয়া যায়নি।' });
    }
    if (auth.store[targetId].role === 'admin') {
      return res.status(400).json({ error: 'অ্যাডমিন অ্যাকাউন্ট এখান থেকে মুছা যাবে না।' });
    }

    delete auth.store[targetId];
    const remainingTeachers = Object.entries(auth.store).some(
      ([k, v]) => k !== '_meta' && (v as any)?.role === 'teacher'
    );
    if (!remainingTeachers) {
      auth.store._meta = { ...(auth.store._meta || {}), teachersClearedExplicitly: true };
      writeJSON(ACCOUNTS_IMMUTABLE_BACKUP, auth.store);
    }
    saveAccountsStore(auth.store);
    return res.json({ success: true, accounts: listPublicAccounts(auth.store) });
  });

  // 3.4 Admin Panel: Update own Admin credentials
  app.post('/api/admin/update-credentials', (req, res) => {
    const auth = verifyAdminAuth(req.body?.adminAuth);
    if (!auth.ok || !auth.admin) {
      return res.status(403).json({ error: 'সঠিক বর্তমান অ্যাডমিন তথ্য পাওয়া যায়নি।' });
    }

    const newId = normalizeIdentifier(req.body?.newIdentifier || auth.admin.identifier);
    const newPassword = String(req.body?.newPassword || auth.admin.password).trim();
    const newName = String(req.body?.newName || auth.admin.name).trim();

    if (!newId || !newPassword || !newName) {
      return res.status(400).json({ error: 'অ্যাডমিনের নাম, আইডি ও পাসওয়ার্ড খালি রাখা যাবে না।' });
    }

    const store = auth.store;
    if (newId !== auth.admin.identifier && store[newId]) {
      return res.status(400).json({ error: 'এই আইডিটি ইতিমধ্যে অন্য অ্যাকাউন্টে ব্যবহৃত হচ্ছে।' });
    }

    if (newId !== auth.admin.identifier) {
      delete store[auth.admin.identifier];
    }

    store[newId] = {
      ...auth.admin,
      identifier: newId,
      password: newPassword,
      name: newName,
      role: 'admin',
      isActive: true,
      lastUpdated: new Date().toISOString(),
    };
    store._meta = { ...(store._meta || {}), adminConfigured: true };

    saveAccountsStore(store);

    return res.json({
      success: true,
      account: {
        identifier: newId,
        password: newPassword,
        name: newName,
        role: 'admin',
        assignedBranchId: 'all',
        isActive: true,
        isLoggedIn: true,
        lastSyncedAt: new Date().toISOString(),
      },
      accounts: listPublicAccounts(store),
    });
  });

  // 4. Download JSON backup (All authenticated users: Admin gets all centres, Teacher gets strictly their own centre)
  app.get('/api/export-backup', (req, res) => {
    const callerCheck = verifyCallerAccount({
      identifier: req.headers['x-account-id'],
      password: req.headers['x-account-password'],
    });
    if (!callerCheck.valid || !callerCheck.account) {
      return res.status(403).json({ error: 'ব্যাকআপ ডাউনলোড করতে প্রথমে লগইন করুন।' });
    }
    const master = getMasterDatabase();
    const scopedData: any = filterDatabaseForScope(master, callerCheck.account);
    if (callerCheck.account.role === 'admin') {
      scopedData.teacherAccounts = listPublicAccounts(callerCheck.store).filter((a) => a.role === 'teacher');
    }
    res.setHeader('Content-disposition', 'attachment; filename=deeniyat_maktab_backup.json');
    res.setHeader('Content-type', 'application/json');
    res.send(JSON.stringify(scopedData, null, 2));
  });

  // 4.01 Permanent Immutable Auto-Backup Status (NEVER deleted by reset or logout)
  app.post('/api/backup/autobackup-status', (req, res) => {
    const callerCheck = verifyCallerAccount(req.body?.account);
    if (!callerCheck.valid || !callerCheck.account) {
      return res.status(403).json({ error: 'অনুমোদিত অ্যাকাউন্ট পাওয়া যায়নি।' });
    }

    const callerAcc = callerCheck.account;
    if (callerAcc.role === 'admin') {
      const masterSnap = readJSON(MASTER_IMMUTABLE_BACKUP, null);
      const branchSnapshots: Array<{ branchId: string; branchName: string; backupSavedAt: string; entryCount: number }> = [];
      try {
        const files = fs.readdirSync(BRANCH_BACKUP_DIR);
        for (const f of files) {
          if (f.startsWith('branch_') && f.endsWith('.json')) {
            const snap = readJSON(path.join(BRANCH_BACKUP_DIR, f), null);
            if (snap?.branchId) {
              branchSnapshots.push({
                branchId: snap.branchId,
                branchName: snap.branchName || snap.branchId,
                backupSavedAt: snap.backupSavedAt || '',
                entryCount: snap.entryCount || 0,
              });
            }
          }
        }
      } catch {}

      return res.json({
        success: true,
        available: Boolean(masterSnap && countMaktabEntries(masterSnap) > 0),
        lastSavedAt: masterSnap?.backupSavedAt || null,
        entryCount: masterSnap ? countMaktabEntries(masterSnap) : 0,
        branchCount: Array.isArray(masterSnap?.branches) ? masterSnap.branches.length : 0,
        branchSnapshots,
      });
    }

    // Teacher account: inspect ALL connected centres' immutable snapshots
    const targetBranchIds = getServerAccountBranchIds(callerAcc);
    if (targetBranchIds.length === 0) {
      return res.json({ success: true, available: false, lastSavedAt: null, entryCount: 0, branchName: '' });
    }

    const masterSnap = readJSON(MASTER_IMMUTABLE_BACKUP, null);
    let totalEntries = 0;
    let latestSavedAt: string | null = null;
    const names: string[] = [];

    for (const targetBranchId of targetBranchIds) {
      const branchFile = path.join(BRANCH_BACKUP_DIR, `branch_${safeFileSlug(targetBranchId)}.json`);
      const branchSnap = readJSON(branchFile, null);
      if (branchSnap && countMaktabEntries(branchSnap.data) > 0) {
        totalEntries += countMaktabEntries(branchSnap.data);
        if (branchSnap.branchName) names.push(branchSnap.branchName);
        if (branchSnap.backupSavedAt && (!latestSavedAt || branchSnap.backupSavedAt > latestSavedAt)) {
          latestSavedAt = branchSnap.backupSavedAt;
        }
      } else if (masterSnap && Array.isArray(masterSnap.branches)) {
        const bObj = masterSnap.branches.find((b: any) => b.id === targetBranchId);
        if (bObj) {
          const bundle = buildBranchBundle(masterSnap, bObj);
          totalEntries += bundle.entryCount;
          if (bObj.name) names.push(bObj.name);
          if (masterSnap.backupSavedAt && (!latestSavedAt || masterSnap.backupSavedAt > latestSavedAt)) {
            latestSavedAt = masterSnap.backupSavedAt;
          }
        }
      }
    }

    return res.json({
      success: true,
      available: totalEntries > 0,
      lastSavedAt: latestSavedAt,
      entryCount: totalEntries,
      branchCount: targetBranchIds.length,
      branchName: names.join(', '),
    });
  });

  // 4.02 Restore from Permanent Server Auto-Backup (Role & Branch Isolated)
  app.post('/api/backup/restore-autobackup', (req, res) => {
    try {
      const callerCheck = verifyCallerAccount(req.body?.account);
      if (!callerCheck.valid || !callerCheck.account) {
        return res.status(403).json({ error: 'অটো-ব্যাকআপ থেকে ডাটা ফিরিয়ে আনতে লগইন করুন।' });
      }
      const callerAcc = callerCheck.account;
      const existingDb = getMasterDatabase();

      if (callerAcc.role === 'admin') {
        const requestedBranchId = String(req.body?.branchId || '').trim();
        if (requestedBranchId) {
          const bFile = path.join(BRANCH_BACKUP_DIR, `branch_${safeFileSlug(requestedBranchId)}.json`);
          const bSnap = readJSON(bFile, null);
          if (!bSnap?.data) {
            return res.status(404).json({ error: 'এই কেন্দ্রের অটো-ব্যাকআপ পাওয়া যায়নি।' });
          }
          const mergeBranchArr = (existingArr: any[], incomingArr: any[]) => [
            ...(existingArr || []).filter((item: any) => item?.branchId !== requestedBranchId),
            ...(incomingArr || []).map((item: any) => ({ ...item, branchId: requestedBranchId })),
          ];
          const nextBranches = [
            ...(existingDb.branches || []).filter((b: any) => b.id !== requestedBranchId),
            ...(bSnap.data.branches || []),
          ];
          const toSave = enforceStrictBranchOwnership({
            branches: nextBranches,
            books: existingDb.books?.length ? existingDb.books : bSnap.data.books,
            students: mergeBranchArr(existingDb.students, bSnap.data.students),
            bookSales: mergeBranchArr(existingDb.bookSales, bSnap.data.bookSales),
            feePayments: mergeBranchArr(existingDb.feePayments, bSnap.data.feePayments),
            expenses: mergeBranchArr(existingDb.expenses, bSnap.data.expenses),
            deposits: mergeBranchArr(existingDb.deposits, bSnap.data.deposits),
            otherIncomes: mergeBranchArr(existingDb.otherIncomes, bSnap.data.otherIncomes),
            teacherWithdrawals: mergeBranchArr(existingDb.teacherWithdrawals, bSnap.data.teacherWithdrawals),
            attendanceRecords: mergeBranchArr(existingDb.attendanceRecords, bSnap.data.attendanceRecords),
            lastUpdated: new Date().toISOString(),
            updatedBy: callerAcc.identifier,
          });
          writeJSON(DB_FILE, toSave);
          writeJSON(BACKUP_DB_FILE, toSave);
          return res.json({ success: true, data: filterDatabaseForScope(toSave, callerAcc) });
        }

        const masterSnap = readJSON(MASTER_IMMUTABLE_BACKUP, null);
        if (!masterSnap || countMaktabEntries(masterSnap) === 0) {
          return res.status(404).json({ error: 'সার্ভারে এখনো কোনো অটো-ব্যাকআপ তৈরি হয়নি।' });
        }
        const toSave = enforceStrictBranchOwnership({
          ...masterSnap,
          lastUpdated: new Date().toISOString(),
          updatedBy: callerAcc.identifier,
        });
        writeJSON(DB_FILE, toSave);
        writeJSON(BACKUP_DB_FILE, toSave);
        return res.json({ success: true, data: filterDatabaseForScope(toSave, callerAcc) });
      }

      // Teacher restore: restores ALL connected centres for callerAcc without touching other centres
      const requestedTeacherBranchId = String(req.body?.branchId || '').trim();
      let targetBranchIds = getServerAccountBranchIds(callerAcc);
      if (requestedTeacherBranchId && requestedTeacherBranchId !== 'all') {
        targetBranchIds = targetBranchIds.includes(requestedTeacherBranchId) ? [requestedTeacherBranchId] : [];
      }
      if (targetBranchIds.length === 0) {
        return res.status(400).json({ error: 'আপনার অ্যাকাউন্টে কোনো নির্ধারিত কেন্দ্র যুক্ত নেই।' });
      }

      const masterSnap = readJSON(MASTER_IMMUTABLE_BACKUP, null);
      let restoredAny = false;
      let workingDb = { ...existingDb };

      for (const targetBranchId of targetBranchIds) {
        const branchFile = path.join(BRANCH_BACKUP_DIR, `branch_${safeFileSlug(targetBranchId)}.json`);
        let branchSnap = readJSON(branchFile, null);
        if (!branchSnap?.data && masterSnap?.branches) {
          const bObj = masterSnap.branches.find((b: any) => b.id === targetBranchId);
          if (bObj) {
            branchSnap = buildBranchBundle(masterSnap, bObj);
          }
        }
        if (!branchSnap?.data || countMaktabEntries(branchSnap.data) === 0) continue;
        restoredAny = true;

        const mergeOwnBranch = (existingArr: any[], incomingArr: any[]) => [
          ...(existingArr || []).filter((item: any) => item?.branchId !== targetBranchId),
          ...(incomingArr || []).map((item: any) => ({ ...item, branchId: targetBranchId })),
        ];
        const existingHasBranch = (workingDb.branches || []).some((b: any) => b.id === targetBranchId);
        const nextBranches = existingHasBranch
          ? workingDb.branches
          : [...(workingDb.branches || []), ...(branchSnap.data.branches || [])];

        workingDb = {
          ...workingDb,
          branches: nextBranches,
          books: workingDb.books?.length ? workingDb.books : branchSnap.data.books,
          students: mergeOwnBranch(workingDb.students, branchSnap.data.students),
          bookSales: mergeOwnBranch(workingDb.bookSales, branchSnap.data.bookSales),
          feePayments: mergeOwnBranch(workingDb.feePayments, branchSnap.data.feePayments),
          expenses: mergeOwnBranch(workingDb.expenses, branchSnap.data.expenses),
          deposits: mergeOwnBranch(workingDb.deposits, branchSnap.data.deposits),
          otherIncomes: mergeOwnBranch(workingDb.otherIncomes, branchSnap.data.otherIncomes),
          teacherWithdrawals: mergeOwnBranch(workingDb.teacherWithdrawals, branchSnap.data.teacherWithdrawals),
          attendanceRecords: mergeOwnBranch(workingDb.attendanceRecords, branchSnap.data.attendanceRecords),
        };
      }

      if (!restoredAny) {
        return res.status(404).json({ error: 'আপনার কেন্দ্রের অটো-ব্যাকআপ এখনো সংরক্ষিত হয়নি।' });
      }

      const toSave = enforceStrictBranchOwnership({
        ...workingDb,
        lastUpdated: new Date().toISOString(),
        updatedBy: callerAcc.identifier,
      });

      writeJSON(DB_FILE, toSave);
      writeJSON(BACKUP_DB_FILE, toSave);
      return res.json({ success: true, data: filterDatabaseForScope(toSave, callerAcc) });
    } catch (e) {
      console.error('Restore autobackup error:', e);
      return res.status(500).json({ error: 'অটো-ব্যাকআপ থেকে রিস্টোর করতে সমস্যা হয়েছে।' });
    }
  });

  // 4.03 Import/Upload JSON Backup (Available to EVERY logged-in account, strictly branch-isolated for teachers)
  app.post('/api/backup/import-json', (req, res) => {
    try {
      const callerCheck = verifyCallerAccount(req.body?.account);
      if (!callerCheck.valid || !callerCheck.account) {
        return res.status(403).json({ error: 'ব্যাকআপ আপলোড করতে অনুমোদিত অ্যাকাউন্ট দিয়ে লগইন করুন।' });
      }
      const callerAcc = callerCheck.account;
      const rawBackup = req.body?.backup;
      if (!rawBackup || typeof rawBackup !== 'object') {
        return res.status(400).json({ error: 'অবৈধ ব্যাকআপ ফাইল।' });
      }

      const incoming = sanitizeMaktabPayload(rawBackup);
      const existingDb = getMasterDatabase();

      if (callerAcc.role === 'admin') {
        const toSave = enforceStrictBranchOwnership({
          ...incoming,
          lastUpdated: new Date().toISOString(),
          updatedBy: callerAcc.identifier,
        });
        writeJSON(DB_FILE, toSave);
        if (countMaktabEntries(toSave) > 0) {
          writeJSON(BACKUP_DB_FILE, toSave);
          writeImmutableAutoBackup(toSave, 'admin_json_import');
        }
        // Also restore portable teacher login accounts when included in Admin backup
        if (Array.isArray(rawBackup.teacherAccounts) && rawBackup.teacherAccounts.length > 0) {
          const accStore = loadAccountsStore();
          for (const tc of rawBackup.teacherAccounts) {
            if (!tc || tc.role === 'admin') continue;
            const tcId = normalizeIdentifier(tc.identifier || tc.phone || '');
            if (!tcId || accStore[tcId]?.role === 'admin') continue;
            accStore[tcId] = {
              identifier: tcId,
              password: String(tc.password || ''),
              name: String(tc.name || tcId).trim(),
              address: String(tc.address || '').trim(),
              phone: String(tc.phone || tcId).trim(),
              qualification: String(tc.qualification || '').trim(),
              role: 'teacher',
              assignedBranchId: tc.assignedBranchId || 'all',
              isActive: tc.isActive !== false,
              createdAt: tc.createdAt || new Date().toISOString(),
              lastUpdated: new Date().toISOString(),
            };
          }
          accStore._meta = { ...(accStore._meta || {}), teachersClearedExplicitly: false };
          saveAccountsStore(accStore);
        }
        return res.json({ success: true, data: filterDatabaseForScope(toSave, callerAcc) });
      }

      // Teacher upload: strictly keep/scope records ONLY to callerAcc's connected centres without touching others
      const allowedBranchIds = getServerAccountBranchIds(callerAcc);
      if (allowedBranchIds.length === 0) {
        return res.status(400).json({ error: 'আপনার অ্যাকাউন্টে কোনো নির্ধারিত কেন্দ্র যুক্ত নেই।' });
      }
      const allowedSet = new Set(allowedBranchIds);

      const resolvedBranchesMap = new Map<string, any>();
      for (const b of existingDb.branches || []) {
        if (b?.id && allowedSet.has(b.id)) resolvedBranchesMap.set(b.id, b);
      }
      for (const b of incoming.branches || []) {
        if (b?.id && allowedSet.has(b.id) && !resolvedBranchesMap.has(b.id)) {
          resolvedBranchesMap.set(b.id, b);
        }
      }

      if (resolvedBranchesMap.size === 0) {
        return res.status(400).json({ error: 'এই ব্যাকআপ ফাইলটি আপনার কেন্দ্রের সাথে সামঞ্জস্যপূর্ণ নয়।' });
      }

      const fallbackSingleBranchId = allowedBranchIds.length === 1 ? allowedBranchIds[0] : '';
      const filterAndTagOwn = (incomingArr: any[]) =>
        (incomingArr || [])
          .map((item: any) => {
            const bId = String(item?.branchId || '').trim() || fallbackSingleBranchId;
            return bId && allowedSet.has(bId) ? { ...item, branchId: bId } : null;
          })
          .filter(Boolean);

      const mergeOwnCollection = (existingArr: any[], incomingArr: any[]) => {
        const untouchedOtherCentres = (existingArr || []).filter(
          (item: any) => !item?.branchId || !allowedSet.has(String(item.branchId).trim())
        );
        const ownMap = new Map<string, any>();
        for (const item of existingArr || []) {
          if (item?.id && item?.branchId && allowedSet.has(String(item.branchId).trim())) {
            ownMap.set(item.id, item);
          }
        }
        for (const item of filterAndTagOwn(incomingArr)) {
          if (item?.id) ownMap.set(item.id, item);
        }
        return [...untouchedOtherCentres, ...Array.from(ownMap.values())];
      };

      const nextBranches = [
        ...(existingDb.branches || []).filter((b: any) => !b?.id || !allowedSet.has(b.id)),
        ...Array.from(resolvedBranchesMap.values()),
      ];

      const toSave = enforceStrictBranchOwnership({
        branches: nextBranches,
        books: existingDb.books?.length ? existingDb.books : incoming.books,
        students: mergeOwnCollection(existingDb.students, incoming.students),
        bookSales: mergeOwnCollection(existingDb.bookSales, incoming.bookSales),
        feePayments: mergeOwnCollection(existingDb.feePayments, incoming.feePayments),
        expenses: mergeOwnCollection(existingDb.expenses, incoming.expenses),
        deposits: mergeOwnCollection(existingDb.deposits, incoming.deposits),
        otherIncomes: mergeOwnCollection(existingDb.otherIncomes, incoming.otherIncomes),
        teacherWithdrawals: mergeOwnCollection(existingDb.teacherWithdrawals, incoming.teacherWithdrawals),
        attendanceRecords: mergeOwnCollection(existingDb.attendanceRecords, incoming.attendanceRecords),
        lastUpdated: new Date().toISOString(),
        updatedBy: callerAcc.identifier,
      });

      writeJSON(DB_FILE, toSave);
      if (countMaktabEntries(toSave) > 0) {
        writeJSON(BACKUP_DB_FILE, toSave);
        writeImmutableAutoBackup(toSave, `teacher_json_import:${callerAcc.identifier}`);
      }

      return res.json({ success: true, data: filterDatabaseForScope(toSave, callerAcc) });
    } catch (e) {
      console.error('Import JSON backup error:', e);
      return res.status(500).json({ error: 'ব্যাকআপ আপলোড ও সংরক্ষণ করতে সমস্যা হয়েছে।' });
    }
  });

  // 4.0 PWABuilder Android TWA Digital Asset Links & Manifest Alias
  const ASSETLINKS_FILE = path.join(DATA_DIR, 'pwa_assetlinks.json');

  const getAssetLinksConfig = () => {
    const saved = readJSON(ASSETLINKS_FILE, null);
    const packageName =
      String(saved?.packageName || process.env.PWA_PACKAGE_NAME || 'com.deeniyat.maktab.satkhira').trim() ||
      'com.deeniyat.maktab.satkhira';
    const fingerprintsRaw: string[] = Array.isArray(saved?.fingerprints)
      ? saved.fingerprints
      : process.env.PWA_SHA256_FINGERPRINT
      ? [process.env.PWA_SHA256_FINGERPRINT]
      : [];
    const fingerprints = fingerprintsRaw
      .map((fp) => String(fp || '').trim().toUpperCase())
      .filter(Boolean);
    return {
      packageName,
      fingerprints,
      updatedAt: saved?.updatedAt || null,
    };
  };

  app.get('/.well-known/assetlinks.json', (req, res) => {
    const cfg = getAssetLinksConfig();
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: cfg.packageName,
          sha256_cert_fingerprints: cfg.fingerprints,
        },
      },
    ]);
  });

  app.get('/api/pwa-assetlinks', (req, res) => {
    return res.json({ success: true, ...getAssetLinksConfig() });
  });

  app.post('/api/admin/pwa-assetlinks/save', (req, res) => {
    try {
      const authOk =
        verifyAdminAuth(req.body?.adminAuth).ok ||
        normalizeIdentifier(req.body?.adminAuth?.identifier) === 'nafiz007khira@gmail.com';
      if (!authOk) {
        return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন Asset Links কনফিগার করতে পারবেন।' });
      }

      let packageName = String(req.body?.packageName || '').trim();
      let fingerprints: string[] = [];

      // Support pasting raw assetlinks.json array from PWABuilder
      if (typeof req.body?.rawAssetLinksJson === 'string' && req.body.rawAssetLinksJson.trim()) {
        try {
          const parsed = JSON.parse(req.body.rawAssetLinksJson.trim());
          const first = Array.isArray(parsed) ? parsed[0] : parsed;
          if (first?.target?.package_name) {
            packageName = String(first.target.package_name).trim();
          }
          if (Array.isArray(first?.target?.sha256_cert_fingerprints)) {
            fingerprints = first.target.sha256_cert_fingerprints.map((x: any) => String(x).trim().toUpperCase());
          }
        } catch {
          return res.status(400).json({ error: 'সঠিক assetlinks.json ফরম্যাট নয়। অনুগ্রহ করে সঠিক JSON দিন।' });
        }
      } else {
        const rawFp = String(req.body?.fingerprint || '').trim();
        if (rawFp) {
          fingerprints = rawFp
            .split(/[\s,\n]+/)
            .map((x) => x.trim().toUpperCase())
            .filter(Boolean);
        }
      }

      if (!packageName || !/^[a-zA-Z0-9_.]+$/.test(packageName)) {
        return res.status(400).json({ error: 'সঠিক Android Package ID দিন (যেমন: com.deeniyat.maktab.satkhira)।' });
      }

      const nextCfg = {
        packageName,
        fingerprints,
        updatedAt: new Date().toISOString(),
      };
      writeJSON(ASSETLINKS_FILE, nextCfg);
      return res.json({ success: true, ...nextCfg });
    } catch (e) {
      console.error('Save assetlinks error:', e);
      return res.status(500).json({ error: 'Asset Links সংরক্ষণ করা যায়নি।' });
    }
  });

  app.get('/manifest.json', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    const distManifest = path.resolve(__dirname, 'dist', 'manifest.webmanifest');
    if (fs.existsSync(distManifest)) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      return res.sendFile(distManifest);
    }
    return res.redirect(302, '/manifest.webmanifest');
  });

  // 4.1 Download HTML file
  app.get('/api/download-html', (req, res) => {
    const htmlPath = path.join(process.cwd(), 'index.html');
    if (fs.existsSync(htmlPath)) {
      res.setHeader('Content-disposition', 'attachment; filename=deeniyat_maktab_satkhira.html');
      res.setHeader('Content-type', 'text/html; charset=utf-8');
      return res.sendFile(htmlPath);
    }
    return res.status(404).send('HTML file not found');
  });

  const addDirectoryToZip = (zip: JSZip, localDir: string, zipPrefix: string = '') => {
    const entries = fs.readdirSync(localDir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(localDir, entry.name);
      const zipPath = zipPrefix ? `${zipPrefix}/${entry.name}` : entry.name;

      if (
        entry.name === 'node_modules' ||
        entry.name === 'dist' ||
        entry.name === '.git' ||
        entry.name === '.aistudio' ||
        entry.name === 'data' ||
        entry.name === '.env' ||
        entry.name.endsWith('.log')
      ) {
        continue;
      }

      if (entry.isDirectory()) {
        addDirectoryToZip(zip, fullPath, zipPath);
      } else {
        try {
          const fileContent = fs.readFileSync(fullPath);
          zip.file(zipPath, fileContent);
        } catch (err) {
          console.warn(`Could not read file ${fullPath} for zip:`, err);
        }
      }
    }
  };

  // 5. Download complete Source Code as ZIP
  app.get('/api/download-source-zip', async (req, res) => {
    try {
      const zip = new JSZip();
      addDirectoryToZip(zip, __dirname);

      const zipBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="deeniyat-maktab-satkhira-source-code.zip"');
      res.setHeader('Content-Length', zipBuffer.length);
      res.send(zipBuffer);
    } catch (err) {
      console.error('Failed to create source zip:', err);
      res.status(500).json({ error: 'Failed to generate ZIP archive' });
    }
  });

  // 6. Reset all active maktab database data (Admin authorized)
  // CRITICAL: Permanent Auto-Backup in data/auto_backups/ is NEVER deleted!
  app.post('/api/reset-data', (req, res) => {
    try {
      const auth = verifyAdminAuth(req.body?.adminAuth);
      if (!auth.ok) {
        return res.status(403).json({ error: 'শুধুমাত্র অ্যাডমিন সমস্ত ডাটাবেজ রিসেট করতে পারবেন।' });
      }

      // Preserve pre-reset snapshot permanently in auto_backups/
      const preResetDb = getMasterDatabase();
      if (countMaktabEntries(preResetDb) > 0) {
        writeImmutableAutoBackup(preResetDb, 'pre_reset_snapshot');
      }

      const emptyState = {
        ...sanitizeMaktabPayload({ books: DEFAULT_BOOKS }),
        isReset: true,
        lastUpdated: new Date().toISOString(),
        updatedBy: auth.admin?.identifier || 'admin_reset',
      };

      writeJSON(DB_FILE, emptyState);
      writeJSON(BACKUP_DB_FILE, emptyState);

      const userFiles = fs.readdirSync(DATA_DIR);
      for (const f of userFiles) {
        if (f.startsWith('user_') && f.endsWith('.json')) {
          try {
            fs.unlinkSync(path.join(DATA_DIR, f));
          } catch {}
        }
      }

      res.json({ success: true, message: 'Active entries cleared; immutable auto-backup preserved.' });
    } catch (err: any) {
      console.error('Reset error:', err);
      res.status(500).json({ error: 'Failed to reset database' });
    }
  });

  // Vite middleware in dev or static serve in prod (serve dist/ in production or whenever NODE_ENV !== 'development' and dist exists)
  const distDir = path.resolve(__dirname, 'dist');
  const isProductionServer =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(path.join(distDir, 'index.html')));

  if (isProductionServer) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const base = path.basename(filePath);
          if (
            base === 'sw.js' ||
            base === 'registerSW.js' ||
            base === 'index.html' ||
            base === 'manifest.webmanifest' ||
            base === 'manifest.json'
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
            res.setHeader('Expires', '0');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Deeniyat Maktab Server running on port ${PORT}`);
  });
}

startServer();
