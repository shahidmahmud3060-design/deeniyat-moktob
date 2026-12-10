import { MaktabDataStore, Book, FeePayment, Student, Gender } from '../types';

export const DIRECTOR_NAME = 'হাফেজ মাওঃ আব্দুর রহমান';
export const DIRECTOR_PHONE = '০১৭২৭-৮২৩৭৮৭';
export const DEVELOPER_NAME = 'মোঃ শাহেদ আল মাহমুদ';
export const DEVELOPER_PHONE = '০১৯৯৮-২২৯৬৩০';

export const toAsciiDigits = (value: string): string => {
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(value || '').replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));
};

export const countMobileDigits = (raw: string): number => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return 0;
  let digits = toAsciiDigits(trimmed).replace(/\D/g, '');
  if (digits.startsWith('008801')) {
    digits = digits.slice(4);
  } else if (digits.startsWith('8801')) {
    digits = digits.slice(2);
  }
  return digits.length;
};

export const isValidMin11Mobile = (raw: string, allowEmpty = false): boolean => {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return allowEmpty;
  return countMobileDigits(trimmed) >= 11;
};

export const toTelHref = (phone: string): string => {
  const cleaned = toAsciiDigits(phone || '').replace(/[^0-9+]/g, '');
  return cleaned ? `tel:${cleaned}` : '#';
};

export const toWhatsAppHref = (phone: string): string => {
  let digits = toAsciiDigits(phone || '').replace(/\D/g, '');
  if (!digits) return '#';
  if (digits.startsWith('01') && digits.length === 11) {
    digits = `88${digits}`;
  } else if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  return `https://wa.me/${digits}`;
};

export const BENGALI_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল',
  'মে', 'জুন', 'জুলাই', 'আগস্ট',
  'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
];

export const BENGALI_DAYS = [
  'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার',
  'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'
];

export const INCOME_CATEGORIES = [
  'হাদিয়া',
  'দান',
  'এককালীন অনুদান',
  'মসজিদ / মাদ্রাসা অনুদান',
  'উন্নয়ন তহবিল',
  'জাকাত ও ফিতরা',
  'সাধারণ সাহায্য',
  'অন্যান্য আয়'
];

// Deeniyat standard curriculum books collected from deeniyatbd.com/books
export const DEFAULT_DEENIYAT_BOOKS: Book[] = [
  {
    id: 'book-1',
    name: 'দ্বীনিয়াত মক্তব কোর্স প্রথম বর্ষ',
    stock: 25,
    buyPrice: 85,
    sellPrice: 100, // Explicitly specified: ১০০ টাকা
    classLevel: 'মক্তব ১ম বর্ষ',
  },
  {
    id: 'book-2',
    name: 'দ্বীনিয়াত মক্তব কোর্স দ্বিতীয় বর্ষ',
    stock: 20,
    buyPrice: 105,
    sellPrice: 125,
    classLevel: 'মক্তব ২য় বর্ষ',
  },
  {
    id: 'book-3',
    name: 'দ্বীনিয়াত মক্তব কোর্স তৃতীয় বর্ষ',
    stock: 15,
    buyPrice: 130,
    sellPrice: 150,
    classLevel: 'মক্তব ৩য় বর্ষ',
  },
  {
    id: 'book-4',
    name: 'দ্বীনিয়াত নূরানী কায়দা',
    stock: 50,
    buyPrice: 40,
    sellPrice: 50,
    classLevel: 'কায়দা বিভাগ',
  },
  {
    id: 'book-5',
    name: 'আমপারা শরীফ (দ্বীনিয়াত সংস্করণ)',
    stock: 30,
    buyPrice: 50,
    sellPrice: 65,
    classLevel: 'আমপারা বিভাগ',
  },
  {
    id: 'book-6',
    name: 'কুরআনুল কারীম (দ্বীনিয়াত নাযেরা)',
    stock: 20,
    buyPrice: 260,
    sellPrice: 300,
    classLevel: 'নাযেরা বিভাগ',
  },
  {
    id: 'book-7',
    name: 'দ্বীনিয়াত দু\'আ ও মাসায়েল শিক্ষা',
    stock: 35,
    buyPrice: 40,
    sellPrice: 55,
    classLevel: 'সকল শ্রেণী',
  },
  {
    id: 'book-8',
    name: 'দ্বীনিয়াত তাজবীদ শিক্ষা',
    stock: 25,
    buyPrice: 45,
    sellPrice: 60,
    classLevel: 'সকল শ্রেণী',
  },
  {
    id: 'book-9',
    name: 'দ্বীনিয়াত আকাঈদ ও মাসায়েল',
    stock: 20,
    buyPrice: 55,
    sellPrice: 70,
    classLevel: 'সকল শ্রেণী',
  },
  {
    id: 'book-10',
    name: 'দ্বীনিয়াত সীরাতুন্নবী (সা.)',
    stock: 18,
    buyPrice: 60,
    sellPrice: 80,
    classLevel: 'সকল শ্রেণী',
  },
];

export const DEENIYAT_CLASSES = [
  'মক্তব ১ম বর্ষ',
  'মক্তব ২য় বর্ষ',
  'মক্তব ৩য় বর্ষ',
  'কায়দা বিভাগ',
  'আমপারা বিভাগ',
  'নাযেরা বিভাগ',
  'হিফজ প্রস্তুতি বিভাগ',
];

export const STORAGE_KEY = 'deeniyat_maktab_satkhira_data_v5';

// Helper to parse Bengali and English digits to an integer
export const parseRollToNumber = (rollStr: string | number): number | null => {
  if (rollStr === undefined || rollStr === null || rollStr === '') return null;
  const raw = rollStr.toString().trim();
  const normalized = raw.replace(/[০-৯]/g, (d) => {
    const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
    return String(bnDigits.indexOf(d));
  });
  const parsed = parseInt(normalized, 10);
  return isNaN(parsed) || parsed <= 0 ? null : parsed;
};

// Requirement: এক নম্বর রোল আগে থাকবে একের পর থেকে ধারাবাহিক দুই তিন এইভাবে সিরিয়ালে থাকবে (ছেলে ও মেয়েদের আলাদা রোল ক্রম)
export const sortStudentsByRoll = <T extends { roll?: string | number; gender?: string }>(students: T[]): T[] => {
  if (!Array.isArray(students)) return [];
  return [...students].sort((a, b) => {
    const gA = a?.gender === 'girl' ? 1 : 0;
    const gB = b?.gender === 'girl' ? 1 : 0;
    if (gA !== gB) {
      return gA - gB;
    }

    const numA = parseRollToNumber(a?.roll ?? '');
    const numB = parseRollToNumber(b?.roll ?? '');
    if (numA !== null && numB !== null) {
      return numA - numB;
    }
    if (numA !== null) return -1;
    if (numB !== null) return 1;
    return String(a?.roll || '').localeCompare(String(b?.roll || ''));
  });
};

// Requirement: প্রত্যেকটা কেন্দ্রে ছেলে এবং মেয়েদের আলাদা করে ১ থেকে রোল তৈরি হবে
export const getNextAvailableRollNumber = (
  students: any[],
  branchId?: string,
  gender: 'boy' | 'girl' = 'boy',
  isBn = true
): string => {
  const used = new Set<number>();
  (students || []).forEach((s) => {
    const matchBranch = !branchId || branchId === 'all' || s.branchId === branchId;
    const sGender = s.gender === 'girl' ? 'girl' : 'boy';
    if (matchBranch && sGender === gender) {
      const n = parseRollToNumber(s.roll);
      if (n) used.add(n);
    }
  });

  let candidate = 1;
  while (used.has(candidate)) {
    candidate++;
  }

  const padded = candidate < 10 ? `0${candidate}` : `${candidate}`;
  return isBn ? toBnNum(padded, true) : padded;
};

export const PENDING_SYNC_KEY = 'deeniyat_maktab_pending_sync_v1';

export const markPendingSync = (pending: boolean) => {
  try {
    if (pending) {
      localStorage.setItem(PENDING_SYNC_KEY, '1');
    } else {
      localStorage.removeItem(PENDING_SYNC_KEY);
    }
  } catch {}
};

export const hasPendingSync = (): boolean => {
  try {
    return localStorage.getItem(PENDING_SYNC_KEY) === '1';
  } catch {
    return false;
  }
};

export const pruneDeletedIds = (raw: any): Record<string, string> => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const result: Record<string, string> = {};
  for (const [id, ts] of Object.entries(raw)) {
    const cleanId = String(id || '').trim();
    if (!cleanId) continue;
    const ms = Date.parse(String(ts || ''));
    if (!isNaN(ms) && ms >= cutoff) {
      result[cleanId] = new Date(ms).toISOString();
    }
  }
  return result;
};

export const mergeDeletedIds = (
  a?: Record<string, string>,
  b?: Record<string, string>
): Record<string, string> => {
  const cleanA = pruneDeletedIds(a);
  const cleanB = pruneDeletedIds(b);
  const out: Record<string, string> = { ...cleanA };
  for (const [id, tsB] of Object.entries(cleanB)) {
    const msA = Date.parse(out[id] || '') || 0;
    const msB = Date.parse(tsB || '') || 0;
    if (msB >= msA) out[id] = tsB;
  }
  return out;
};

export const sortFeePaymentsChronologically = (payments: any[]): FeePayment[] => {
  if (!Array.isArray(payments)) return [];
  const valid = payments.filter((p) => p && typeof p === 'object');
  return [...valid].sort((a, b) => {
    const dateA = String(a.date || '').trim();
    const dateB = String(b.date || '').trim();
    if (dateA && dateB && dateA !== dateB) {
      return dateA.localeCompare(dateB);
    }
    const tsA = parseInt(String(a.id || '').replace(/\D/g, ''), 10) || 0;
    const tsB = parseInt(String(b.id || '').replace(/\D/g, ''), 10) || 0;
    if (tsA !== tsB) {
      return tsA - tsB;
    }
    return String(a.id || '').localeCompare(String(b.id || ''));
  });
};

export const normalizeMaktabData = (data: any): MaktabDataStore => {
  if (!data || typeof data !== 'object') {
    return {
      branches: [],
      students: [],
      books: DEFAULT_DEENIYAT_BOOKS,
      bookSales: [],
      feePayments: [],
      expenses: [],
      deposits: [],
      otherIncomes: [],
      teacherWithdrawals: [],
      attendanceRecords: [],
      account: { identifier: '', isLoggedIn: false },
      lastUpdated: undefined,
      deletedIds: {},
    };
  }

  const normalizedStudents: Student[] = Array.isArray(data.students)
    ? sortStudentsByRoll(
        data.students.map((s: any) => ({
          ...s,
          gender: s.gender === 'girl' ? 'girl' : 'boy',
        }))
      )
    : [];

  const studentByIdMap = new Map<string, Student>();
  for (const st of normalizedStudents) {
    if (st?.id) {
      studentByIdMap.set(String(st.id).trim(), st);
    }
  }

  const rawFees = Array.isArray(data.feePayments) ? data.feePayments : [];
  const sortedFees = sortFeePaymentsChronologically(rawFees);
  let maxReceiptNum = 0;
  for (const p of sortedFees) {
    if (p && p.receiptNo) {
      const ascii = toAsciiDigits(String(p.receiptNo).trim());
      const n = parseInt(ascii, 10);
      if (!Number.isNaN(n) && n > maxReceiptNum) {
        maxReceiptNum = n;
      }
    }
  }

  const normalizedFees = sortedFees.map((p) => {
    if (!p || typeof p !== 'object') return p;
    const matchedStudent = p.studentId ? studentByIdMap.get(String(p.studentId).trim()) : undefined;
    const syncedName = matchedStudent?.name || p.studentName;
    const syncedRoll = matchedStudent?.roll || p.studentRoll;
    const syncedGender: Gender | undefined = matchedStudent
      ? matchedStudent.gender === 'girl'
        ? 'girl'
        : 'boy'
      : p.studentGender;

    const existing = p.receiptNo ? toAsciiDigits(String(p.receiptNo).trim()) : '';
    if (existing && /^\d{1,5}$/.test(existing)) {
      return {
        ...p,
        studentName: syncedName,
        studentRoll: syncedRoll,
        studentGender: syncedGender,
        receiptNo: existing.padStart(2, '0'),
      };
    }
    maxReceiptNum += 1;
    return {
      ...p,
      studentName: syncedName,
      studentRoll: syncedRoll,
      studentGender: syncedGender,
      receiptNo: String(maxReceiptNum).padStart(2, '0'),
    };
  });

  const rawBookSales = Array.isArray(data.bookSales) ? data.bookSales : [];
  const normalizedBookSales = rawBookSales.map((bs: any) => {
    if (!bs || typeof bs !== 'object') return bs;
    const matchedStudent =
      bs.studentId && bs.studentId !== 'general'
        ? studentByIdMap.get(String(bs.studentId).trim())
        : undefined;
    if (!matchedStudent) return bs;
    return {
      ...bs,
      studentName: matchedStudent.name || bs.studentName,
      studentRoll: matchedStudent.roll || bs.studentRoll,
    };
  });

  return {
    branches: Array.isArray(data.branches) ? data.branches : [],
    students: normalizedStudents,
    books: Array.isArray(data.books) && data.books.length > 0 ? data.books : DEFAULT_DEENIYAT_BOOKS,
    bookSales: normalizedBookSales,
    feePayments: normalizedFees,
    expenses: Array.isArray(data.expenses) ? data.expenses : [],
    deposits: Array.isArray(data.deposits) ? data.deposits : [],
    otherIncomes: Array.isArray(data.otherIncomes) ? data.otherIncomes : [],
    teacherWithdrawals: Array.isArray(data.teacherWithdrawals) ? data.teacherWithdrawals : [],
    attendanceRecords: Array.isArray(data.attendanceRecords) ? data.attendanceRecords : [],
    account: data.account || { identifier: '', isLoggedIn: false },
    lastUpdated: typeof data.lastUpdated === 'string' ? data.lastUpdated : undefined,
    deletedIds: pruneDeletedIds(data.deletedIds),
  };
};

export const getAccountBranchIds = (acc?: { assignedBranchId?: string; assignedBranchIds?: string[] } | null): string[] => {
  if (!acc) return [];
  const rawList: string[] = [];
  if (Array.isArray(acc.assignedBranchIds)) {
    rawList.push(...acc.assignedBranchIds);
  }
  if (acc.assignedBranchId) {
    rawList.push(acc.assignedBranchId);
  }
  return Array.from(
    new Set(
      rawList
        .map((id) => String(id || '').trim())
        .filter((id) => Boolean(id) && id !== 'all' && id !== 'none' && id !== 'general' && id !== 'no_branch')
    )
  );
};

export const SAVED_CENTRES_VAULT_KEY = 'deeniyat_saved_centres_vault_v1';

export const scopeStoreByAccount = (store: MaktabDataStore): MaktabDataStore => {
  const normalized = normalizeMaktabData(store);
  const acc = normalized.account;

  if (!acc?.isLoggedIn || !acc?.identifier) {
    return {
      branches: [],
      students: [],
      books: normalized.books,
      bookSales: [],
      feePayments: [],
      expenses: [],
      deposits: [],
      otherIncomes: [],
      teacherWithdrawals: [],
      attendanceRecords: [],
      account: acc || { identifier: '', isLoggedIn: false },
      lastUpdated: normalized.lastUpdated,
      deletedIds: normalized.deletedIds,
    };
  }

  // Strictly reject any record that does not belong to an explicitly valid existing centre ID
  const activeBranches = (normalized.branches || []).filter((b) => {
    const id = String(b?.id || '').trim();
    return Boolean(id) && id !== 'all' && id !== 'general' && id !== 'no_branch' && !normalized.deletedIds?.[id];
  });

  if (acc.role === 'admin') {
    const validBranchIds = new Set(activeBranches.map((b) => String(b.id).trim()));
    const belongsToValidBranch = (item: any) => {
      const bId = String(item?.branchId || '').trim();
      return Boolean(bId) && bId !== 'all' && bId !== 'general' && bId !== 'no_branch' && validBranchIds.has(bId);
    };
    return {
      branches: activeBranches,
      students: normalized.students.filter(belongsToValidBranch),
      books: normalized.books,
      bookSales: normalized.bookSales.filter(belongsToValidBranch),
      feePayments: normalized.feePayments.filter(belongsToValidBranch),
      expenses: normalized.expenses.filter(belongsToValidBranch),
      deposits: normalized.deposits.filter(belongsToValidBranch),
      otherIncomes: normalized.otherIncomes.filter(belongsToValidBranch),
      teacherWithdrawals: normalized.teacherWithdrawals.filter(belongsToValidBranch),
      attendanceRecords: normalized.attendanceRecords.filter(belongsToValidBranch),
      account: acc,
      lastUpdated: normalized.lastUpdated,
      deletedIds: normalized.deletedIds,
    };
  }

  // Teacher / Centre account: supports ONE OR MULTIPLE assigned centres connected by ID+Password (never drops old centres)
  const validStoreBranches = new Set(activeBranches.map((b) => String(b.id).trim()));
  const candidateBranchIds = getAccountBranchIds(acc).filter((id) => validStoreBranches.has(id));
  const allowedSet = new Set(candidateBranchIds);

  if (allowedSet.size === 0) {
    return {
      branches: [],
      students: [],
      books: normalized.books,
      bookSales: [],
      feePayments: [],
      expenses: [],
      deposits: [],
      otherIncomes: [],
      teacherWithdrawals: [],
      attendanceRecords: [],
      account: acc,
      lastUpdated: normalized.lastUpdated,
      deletedIds: normalized.deletedIds,
    };
  }

  const belongsToTeacherBranches = (item: any) => {
    const bId = String(item?.branchId || '').trim();
    return Boolean(bId) && allowedSet.has(bId);
  };

  return {
    branches: activeBranches.filter((b) => allowedSet.has(String(b.id).trim())),
    students: normalized.students.filter(belongsToTeacherBranches),
    books: normalized.books,
    bookSales: normalized.bookSales.filter(belongsToTeacherBranches),
    feePayments: normalized.feePayments.filter(belongsToTeacherBranches),
    expenses: normalized.expenses.filter(belongsToTeacherBranches),
    deposits: normalized.deposits.filter(belongsToTeacherBranches),
    otherIncomes: normalized.otherIncomes.filter(belongsToTeacherBranches),
    teacherWithdrawals: normalized.teacherWithdrawals.filter(belongsToTeacherBranches),
    attendanceRecords: normalized.attendanceRecords.filter(belongsToTeacherBranches),
    account: acc,
    lastUpdated: normalized.lastUpdated,
    deletedIds: normalized.deletedIds,
  };
};

export const clearLocalSessionData = () => {
  try {
    const keysToRemove = [
      STORAGE_KEY,
      PENDING_SYNC_KEY,
      'deeniyat_maktab_last_known_good_backup',
      'deeniyat_maktab_satkhira_data_v4',
      'deeniyat_maktab_satkhira_data_v3',
      'deeniyat_maktab_satkhira_data_v2',
      'deeniyat_maktab_satkhira_data',
    ];
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SAVED_CENTRES_VAULT_KEY)) {
        localStorage.removeItem(k);
      }
    }
  } catch (e) {
    console.error('Failed to clear session storage:', e);
  }
};

export const getInitialData = (): MaktabDataStore => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object' && parsed.account?.isLoggedIn && parsed.account?.identifier) {
        const scoped = scopeStoreByAccount(parsed);
        // Recover saved centres/entries from immutable user vault if an app update/reload wiped primary STORAGE_KEY
        if (scoped.branches.length === 0) {
          const normId = parsed.account.identifier.trim().toLowerCase();
          const vaultRaw = localStorage.getItem(SAVED_CENTRES_VAULT_KEY + '_' + normId);
          if (vaultRaw) {
            const vaultParsed = JSON.parse(vaultRaw);
            if (vaultParsed?.data?.branches?.length > 0) {
              const delMap = pruneDeletedIds(parsed.deletedIds);
              const mergedVault = scopeStoreByAccount({
                ...vaultParsed.data,
                branches: (vaultParsed.data.branches || []).filter((b: any) => !delMap[b.id]),
                deletedIds: delMap,
                account: parsed.account,
              });
              if (mergedVault.branches.length > 0) {
                return mergedVault;
              }
            }
          }
        }
        return scoped;
      }
    }
  } catch (e) {
    console.error('Failed to read from localStorage:', e);
  }

  return scopeStoreByAccount(normalizeMaktabData(null));
};

const countScopedEntries = (s: MaktabDataStore): number =>
  (s.branches?.length || 0) +
  (s.students?.length || 0) +
  (s.feePayments?.length || 0) +
  (s.expenses?.length || 0) +
  (s.deposits?.length || 0) +
  (s.otherIncomes?.length || 0) +
  (s.bookSales?.length || 0) +
  (s.teacherWithdrawals?.length || 0) +
  (s.attendanceRecords?.length || 0);

export const saveToStorage = (data: MaktabDataStore) => {
  try {
    const scoped = scopeStoreByAccount(data);
    const str = JSON.stringify(scoped);
    localStorage.setItem(STORAGE_KEY, str);

    const entryCount = countScopedEntries(scoped);
    if (scoped.account?.isLoggedIn && scoped.account?.role === 'admin' && entryCount > 0) {
      localStorage.setItem('deeniyat_maktab_last_known_good_backup', str);
      localStorage.setItem(
        'deeniyat_immutable_autobackup_master',
        JSON.stringify({ savedAt: new Date().toISOString(), entryCount, data: scoped })
      );
    }

    if (scoped.account?.isLoggedIn && scoped.account?.identifier) {
      const normId = scoped.account.identifier.trim().toLowerCase();
      localStorage.setItem('deeniyat_user_backup_' + normId, str);
      // Permanent per-user immutable local auto-backup & saved-centres vault:
      // Saved centres persist until explicitly deleted by Admin (in deletedIds).
      if (entryCount > 0) {
        localStorage.setItem(
          'deeniyat_immutable_autobackup_' + normId,
          JSON.stringify({ savedAt: new Date().toISOString(), entryCount, data: scoped })
        );
      }
      const vaultKey = SAVED_CENTRES_VAULT_KEY + '_' + normId;
      const deletedMap = scoped.deletedIds || {};
      let existingVaultData: MaktabDataStore | null = null;
      try {
        const rawVault = localStorage.getItem(vaultKey);
        if (rawVault) existingVaultData = JSON.parse(rawVault)?.data || null;
      } catch {}
      const preservedBranches = existingVaultData?.branches
        ? existingVaultData.branches.filter(
            (vb) => !deletedMap[vb.id] && !scoped.branches.some((sb) => sb.id === vb.id)
          )
        : [];
      if (scoped.branches.length > 0 || preservedBranches.length > 0 || Object.keys(deletedMap).length > 0) {
        const nextVaultStore = scopeStoreByAccount({
          ...scoped,
          branches: [...scoped.branches, ...preservedBranches],
        });
        localStorage.setItem(
          vaultKey,
          JSON.stringify({ savedAt: new Date().toISOString(), data: nextVaultStore })
        );
      }
    }
  } catch (e) {
    console.error('Failed to save to localStorage:', e);
  }
};

export const getLocalImmutableAutoBackup = (identifier?: string): { savedAt: string; entryCount: number; data: MaktabDataStore } | null => {
  try {
    if (!identifier) return null;
    const normId = identifier.trim().toLowerCase();
    const raw =
      localStorage.getItem('deeniyat_immutable_autobackup_' + normId) ||
      localStorage.getItem('deeniyat_immutable_autobackup_master');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.data) return parsed;
  } catch {}
  return null;
};

export const CLOUD_FALLBACK_ORIGIN = 'https://ais-pre-owmm3tkt7emwa2tgspvxyk-700700747002.asia-east1.run.app';

export const getApiUrl = (apiPath: string): string => {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  try {
    if (typeof window !== 'undefined' && window.location) {
      const { protocol, origin } = window.location;
      if (protocol === 'http:' || protocol === 'https:') {
        return cleanPath;
      }
      if (origin && origin !== 'null' && origin.startsWith('http')) {
        return `${origin}${cleanPath}`;
      }
    }
  } catch {}
  return `${CLOUD_FALLBACK_ORIGIN}${cleanPath}`;
};

export const normalizeIdentifierClient = (raw: string): string => {
  if (!raw) return '';
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  let str = String(raw).trim().toLowerCase();
  str = str.replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));
  if (!str.includes('@')) {
    str = str.replace(/[\s-]+/g, '');
    if (str.startsWith('+8801') && str.length === 14) {
      str = str.slice(3);
    } else if (str.startsWith('8801') && str.length === 13) {
      str = str.slice(2);
    }
  }
  return str;
};

// Intelligent Store Merge: Deletion-aware & timestamp-aware (NEVER resurrects deleted items or overwrites newer edits)
export const mergeMaktabStores = (local: MaktabDataStore, remote: MaktabDataStore): MaktabDataStore => {
  const countEntries = (s: MaktabDataStore) =>
    (s?.branches?.length || 0) +
    (s?.students?.length || 0) +
    (s?.feePayments?.length || 0) +
    (s?.expenses?.length || 0) +
    (s?.deposits?.length || 0) +
    (s?.otherIncomes?.length || 0) +
    (s?.teacherWithdrawals?.length || 0) +
    (s?.attendanceRecords?.length || 0) +
    (s?.bookSales?.length || 0);

  const localNorm = normalizeMaktabData(local);
  const remoteNorm = normalizeMaktabData(remote);
  const mergedDeletedIds = mergeDeletedIds(localNorm.deletedIds, remoteNorm.deletedIds);
  const hasDeletions = Object.keys(mergedDeletedIds).length > 0;

  const localTime = Date.parse(localNorm.lastUpdated || '') || 0;
  const remoteTime = Date.parse(remoteNorm.lastUpdated || '') || 0;
  const latestTimestamp = new Date(Math.max(localTime, remoteTime, Date.now())).toISOString();

  const localCount = countEntries(localNorm);
  const remoteCount = countEntries(remoteNorm);
  const preservedAccount = localNorm.account?.isLoggedIn ? localNorm.account : (remoteNorm.account || localNorm.account);

  const isDeletedItem = (id?: string) => Boolean(id && mergedDeletedIds[id]);

  // If remote is empty and local has user data (and remote didn't explicitly delete everything newer than local)
  if (remoteCount === 0 && localCount > 0 && !(hasDeletions && remoteTime > localTime)) {
    return normalizeMaktabData({
      ...localNorm,
      branches: localNorm.branches.filter((x) => !isDeletedItem(x.id)),
      students: localNorm.students.filter((x) => !isDeletedItem(x.id)),
      feePayments: localNorm.feePayments.filter((x) => !isDeletedItem(x.id)),
      expenses: localNorm.expenses.filter((x) => !isDeletedItem(x.id)),
      deposits: localNorm.deposits.filter((x) => !isDeletedItem(x.id)),
      otherIncomes: localNorm.otherIncomes.filter((x) => !isDeletedItem(x.id)),
      teacherWithdrawals: localNorm.teacherWithdrawals.filter((x) => !isDeletedItem(x.id)),
      attendanceRecords: localNorm.attendanceRecords.filter((x) => !isDeletedItem(x.id)),
      bookSales: localNorm.bookSales.filter((x) => !isDeletedItem(x.id)),
      account: preservedAccount,
      lastUpdated: localNorm.lastUpdated || latestTimestamp,
      deletedIds: mergedDeletedIds,
    });
  }
  // If local is empty and remote has user data (and local didn't explicitly delete everything newer than remote)
  if (localCount === 0 && remoteCount > 0 && !(hasDeletions && localTime > remoteTime)) {
    return normalizeMaktabData({
      ...remoteNorm,
      branches: remoteNorm.branches.filter((x) => !isDeletedItem(x.id)),
      students: remoteNorm.students.filter((x) => !isDeletedItem(x.id)),
      feePayments: remoteNorm.feePayments.filter((x) => !isDeletedItem(x.id)),
      expenses: remoteNorm.expenses.filter((x) => !isDeletedItem(x.id)),
      deposits: remoteNorm.deposits.filter((x) => !isDeletedItem(x.id)),
      otherIncomes: remoteNorm.otherIncomes.filter((x) => !isDeletedItem(x.id)),
      teacherWithdrawals: remoteNorm.teacherWithdrawals.filter((x) => !isDeletedItem(x.id)),
      attendanceRecords: remoteNorm.attendanceRecords.filter((x) => !isDeletedItem(x.id)),
      bookSales: remoteNorm.bookSales.filter((x) => !isDeletedItem(x.id)),
      account: preservedAccount,
      lastUpdated: remoteNorm.lastUpdated || latestTimestamp,
      deletedIds: mergedDeletedIds,
    });
  }
  if (localCount === 0 && remoteCount === 0) {
    return normalizeMaktabData({
      ...localNorm,
      account: preservedAccount,
      lastUpdated: latestTimestamp,
      deletedIds: mergedDeletedIds,
    });
  }

  // Merge each collection by id, letting newer snapshot (or pending local) win per item & filtering deletedIds
  const localPrefer = hasPendingSync() || localTime >= remoteTime;
  const mergeList = <T extends { id: string }>(localArr: T[] = [], remoteArr: T[] = []): T[] => {
    const map = new Map<string, T>();
    const first = localPrefer ? remoteArr : localArr;
    const second = localPrefer ? localArr : remoteArr;
    for (const item of first) {
      if (item?.id && !isDeletedItem(item.id)) map.set(item.id, item);
    }
    for (const item of second) {
      if (item?.id && !isDeletedItem(item.id)) map.set(item.id, item);
    }
    return Array.from(map.values());
  };

  return normalizeMaktabData({
    branches: mergeList(localNorm.branches, remoteNorm.branches),
    students: sortStudentsByRoll(mergeList(localNorm.students, remoteNorm.students)),
    feePayments: mergeList(localNorm.feePayments, remoteNorm.feePayments),
    expenses: mergeList(localNorm.expenses, remoteNorm.expenses),
    deposits: mergeList(localNorm.deposits, remoteNorm.deposits),
    otherIncomes: mergeList(localNorm.otherIncomes, remoteNorm.otherIncomes),
    teacherWithdrawals: mergeList(localNorm.teacherWithdrawals, remoteNorm.teacherWithdrawals),
    attendanceRecords: mergeList(localNorm.attendanceRecords, remoteNorm.attendanceRecords),
    bookSales: mergeList(localNorm.bookSales, remoteNorm.bookSales),
    books: (localPrefer ? localNorm.books : remoteNorm.books)?.length
      ? (localPrefer ? localNorm.books : remoteNorm.books)
      : (remoteNorm.books?.length ? remoteNorm.books : localNorm.books),
    account: preservedAccount,
    lastUpdated: latestTimestamp,
    deletedIds: mergedDeletedIds,
  });
};

export const clearAllDataStore = async (adminAuth?: { identifier: string; password?: string }): Promise<MaktabDataStore> => {
  try {
    const keysToRemove = [
      STORAGE_KEY,
      PENDING_SYNC_KEY,
      'deeniyat_maktab_last_known_good_backup',
      'deeniyat_maktab_satkhira_data_v4',
      'deeniyat_maktab_satkhira_data_v3',
      'deeniyat_maktab_satkhira_data_v2',
      'deeniyat_maktab_satkhira_data',
    ];
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch (e) {
    console.error('Failed to clear local storage:', e);
  }

  try {
    await fetch(getApiUrl('/api/reset-data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ adminAuth }),
    });
  } catch (e) {
    console.warn('Could not contact server to reset data:', e);
  }

  return normalizeMaktabData(null);
};

export const syncWithCloudServer = async (data: MaktabDataStore, allowEmpty = false) => {
  try {
    const { account, ...cleanPayload } = data;
    const res = await fetch(getApiUrl('/api/sync'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payload: {
          ...cleanPayload,
          lastUpdated: data.lastUpdated || new Date().toISOString(),
          deletedIds: pruneDeletedIds(data.deletedIds),
        },
        account,
        allowEmpty,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json && json.success) {
        markPendingSync(false);
        return {
          success: true,
          preservedExisting: Boolean(json.preservedExisting),
          data: json.data as MaktabDataStore | undefined,
        };
      }
    }
  } catch (e) {
    console.warn('Server sync skipped (running local):', e);
  }
  markPendingSync(true);
  return { success: false };
};

export const fetchFromServer = async (account?: {
  identifier?: string;
  password?: string;
  isLoggedIn?: boolean;
}): Promise<MaktabDataStore | null> => {
  if (!account?.isLoggedIn || !account?.identifier || !account?.password) {
    return null;
  }
  try {
    const res = await fetch(getApiUrl('/api/data'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        account: {
          identifier: account.identifier,
          password: account.password,
        },
      }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json.data && typeof json.data === 'object') {
        return json.data as MaktabDataStore;
      }
    }
  } catch (e) {
    console.warn('Could not fetch initial data from server:', e);
  }
  return null;
};

export interface AutoBackupStatusInfo {
  available: boolean;
  lastSavedAt: string | null;
  entryCount: number;
  branchName?: string;
  branchCount?: number;
  branchSnapshots?: Array<{ branchId: string; branchName: string; backupSavedAt: string; entryCount: number }>;
}

export const fetchAutoBackupStatus = async (account?: {
  identifier?: string;
  password?: string;
  isLoggedIn?: boolean;
}): Promise<AutoBackupStatusInfo | null> => {
  if (!account?.isLoggedIn || !account?.identifier || !account?.password) return null;
  try {
    const res = await fetch(getApiUrl('/api/backup/autobackup-status'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      body: JSON.stringify({
        account: { identifier: account.identifier, password: account.password },
      }),
    });
    if (res.ok) {
      return (await res.json()) as AutoBackupStatusInfo;
    }
  } catch {}
  return null;
};

export const restoreAutoBackupFromServer = async (
  account?: { identifier?: string; password?: string; isLoggedIn?: boolean },
  branchId?: string
): Promise<{ success: boolean; data?: MaktabDataStore; error?: string }> => {
  if (!account?.isLoggedIn || !account?.identifier || !account?.password) {
    return { success: false, error: 'লগইন করা প্রয়োজন।' };
  }
  try {
    const res = await fetch(getApiUrl('/api/backup/restore-autobackup'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: { identifier: account.identifier, password: account.password },
        branchId,
      }),
    });
    const json = await res.json();
    if (res.ok && json.success && json.data) {
      return { success: true, data: json.data as MaktabDataStore };
    }
    return { success: false, error: json.error || 'অটো-ব্যাকআপ থেকে ডাটা ফেরানো যায়নি।' };
  } catch {
    return { success: false, error: 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।' };
  }
};

export const importJsonBackupToServer = async (
  account: { identifier?: string; password?: string; isLoggedIn?: boolean },
  backup: any
): Promise<{ success: boolean; data?: MaktabDataStore; error?: string }> => {
  try {
    const res = await fetch(getApiUrl('/api/backup/import-json'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        account: { identifier: account.identifier, password: account.password },
        backup,
      }),
    });
    const json = await res.json();
    if (res.ok && json.success && json.data) {
      return { success: true, data: json.data as MaktabDataStore };
    }
    return { success: false, error: json.error || 'ব্যাকআপ আপলোড করা যায়নি।' };
  } catch {
    return { success: false, error: 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।' };
  }
};

// Bengali Number conversion
export const toBnNum = (n: number | string, isBangla = true): string => {
  if (!isBangla) return String(n);
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(n).replace(/[0-9]/g, (w) => bnDigits[+w]);
};

export const toBnCurrency = (n: number | string, isBangla = true): string => {
  const num = typeof n === 'string' ? parseFloat(n) || 0 : n;
  const formatted = Math.round(num).toLocaleString('en-US');
  const currencySymbol = '৳';
  return `${currencySymbol} ${toBnNum(formatted, isBangla)}`;
};

export const numberToBengaliWords = (amount: number): string => {
  const num = Math.round(Math.abs(Number(amount) || 0));
  if (num === 0) return 'শূন্য';

  const belowHundred = [
    '', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
    'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
    'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ',
    'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
    'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
    'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
    'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
    'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি',
    'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
    'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
  ];

  const convertBelowThousand = (n: number): string => {
    const parts: string[] = [];
    const hundreds = Math.floor(n / 100);
    const rem = n % 100;
    if (hundreds > 0) parts.push(`${belowHundred[hundreds]} শত`);
    if (rem > 0) parts.push(belowHundred[rem]);
    return parts.join(' ');
  };

  const parts: string[] = [];
  let n = num;

  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  if (crore > 0) {
    parts.push(`${crore >= 100 ? convertBelowThousand(crore) : belowHundred[crore]} কোটি`);
  }

  const lakh = Math.floor(n / 100000);
  n %= 100000;
  if (lakh > 0) {
    parts.push(`${belowHundred[lakh]} লক্ষ`);
  }

  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (thousand > 0) {
    parts.push(`${belowHundred[thousand]} হাজার`);
  }

  if (n > 0) {
    parts.push(convertBelowThousand(n));
  }

  return parts.join(' ').trim() || 'শূন্য';
};

export const formatDateDDMMYYYY = (dateInput?: string | Date | null, isBangla = true): string => {
  if (!dateInput) return '-';

  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const pad2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);

  if (dateInput instanceof Date) {
    if (isNaN(dateInput.getTime())) return '-';
    const raw = `${pad2(dateInput.getDate())}-${pad2(dateInput.getMonth() + 1)}-${dateInput.getFullYear()}`;
    return toBnNum(raw, isBangla);
  }

  const normalized = String(dateInput)
    .trim()
    .replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));
  if (!normalized) return '-';

  // Match YYYY-MM-DD or YYYY/MM/DD (including ISO timestamps)
  const ymd = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/.exec(normalized);
  if (ymd) {
    const year = parseInt(ymd[1], 10);
    const month = parseInt(ymd[2], 10);
    const day = parseInt(ymd[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return toBnNum(`${pad2(day)}-${pad2(month)}-${year}`, isBangla);
    }
  }

  // Match DD-MM-YYYY or DD/MM/YYYY or DD - MM - YYYY
  const dmy = /^(\d{1,2})\s*[-/]\s*(\d{1,2})\s*[-/]\s*(\d{4})$/.exec(normalized);
  if (dmy) {
    const day = parseInt(dmy[1], 10);
    const month = parseInt(dmy[2], 10);
    const year = parseInt(dmy[3], 10);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return toBnNum(`${pad2(day)}-${pad2(month)}-${year}`, isBangla);
    }
  }

  const parsed = new Date(normalized);
  if (!isNaN(parsed.getTime())) {
    const raw = `${pad2(parsed.getDate())}-${pad2(parsed.getMonth() + 1)}-${parsed.getFullYear()}`;
    return toBnNum(raw, isBangla);
  }

  return toBnNum(normalized, isBangla);
};

export const getDayNameBn = (dateStr: string, isBangla = true): string => {
  try {
    const d = new Date(dateStr);
    const dayIndex = d.getDay();
    if (!isBangla) {
      const enDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
      return enDays[dayIndex] || 'Saturday';
    }
    return BENGALI_DAYS[dayIndex] || 'শনিবার';
  } catch {
    return isBangla ? 'শনিবার' : 'Saturday';
  }
};

// Helper: Format MM-YYYY
export const formatMonthYearString = (monthNum: number, yearNum: number): string => {
  const m = monthNum < 10 ? `0${monthNum}` : `${monthNum}`;
  return `${m}-${yearNum}`;
};

// Safe date -> { year, month } parser without timezone shift
export const parseYearMonthFromDate = (dateStr?: string): { year: number; month: number } | null => {
  if (!dateStr) return null;
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  const normalized = String(dateStr)
    .trim()
    .replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));

  // Match YYYY-MM-DD or YYYY-MM (at start of string or ISO date)
  const ymdMatch = /^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?/.exec(normalized);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10);
    if (year >= 2000 && month >= 1 && month <= 12) {
      return { year, month };
    }
  }

  // Fallback to Date parser
  const parsed = new Date(normalized);
  if (!isNaN(parsed.getTime())) {
    return { year: parsed.getFullYear(), month: parsed.getMonth() + 1 };
  }
  return null;
};

// Check if a record belongs to the target Month (1-12) and Year (YYYY)
export const matchesMonthYear = (
  item: { date?: string; monthYear?: string; month?: string; year?: number | string },
  targetMonth: number,
  targetYear: number
): boolean => {
  if (!item) return false;
  const targetMMYYYY = formatMonthYearString(targetMonth, targetYear);
  const targetBnMonth = BENGALI_MONTHS[targetMonth - 1];
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

  if (item.monthYear) {
    const normMY = String(item.monthYear)
      .trim()
      .replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d)));
    if (normMY === targetMMYYYY) return true;
    const myMatch = /^(\d{1,2})[-/](\d{4})$/.exec(normMY);
    if (myMatch) {
      return parseInt(myMatch[1], 10) === targetMonth && parseInt(myMatch[2], 10) === targetYear;
    }
  }

  if (item.month && item.year !== undefined) {
    const yr = parseInt(
      String(item.year).replace(/[০-৯]/g, (d) => String(bnDigits.indexOf(d))),
      10
    );
    if (item.month.trim() === targetBnMonth && yr === targetYear) return true;
  }

  const ym = parseYearMonthFromDate(item.date);
  return Boolean(ym && ym.month === targetMonth && ym.year === targetYear);
};

export interface MonthYearOption {
  key: string; // "MM:YYYY"
  dashKey: string; // "MM-YYYY"
  month: number;
  year: number;
  label: string;
}

// Single-box MM:YYYY dropdown options with Current Month ALWAYS first
export const generateMonthYearOptions = (
  items: Array<{ date?: string; monthYear?: string; month?: string; year?: number | string }> = [],
  isBn = true
): MonthYearOption[] => {
  const now = new Date();
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();

  const enMonths = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  const ymSet = new Set<string>();
  const addYM = (m: number, y: number) => {
    if (m >= 1 && m <= 12 && y >= 2020 && y <= 2100) {
      ymSet.add(`${y}-${m < 10 ? `0${m}` : m}`);
    }
  };

  // Current month + past 24 months
  for (let i = 0; i < 24; i++) {
    const d = new Date(curYear, curMonth - 1 - i, 1);
    addYM(d.getMonth() + 1, d.getFullYear());
  }

  // Also include any months found in records
  items.forEach((it) => {
    if (it.monthYear) {
      const m = /^(\d{1,2})[-:/](\d{4})$/.exec(String(it.monthYear).trim());
      if (m) addYM(parseInt(m[1], 10), parseInt(m[2], 10));
    }
    const parsed = parseYearMonthFromDate(it.date);
    if (parsed) addYM(parsed.month, parsed.year);
  });

  const curKey = `${curYear}-${curMonth < 10 ? `0${curMonth}` : curMonth}`;
  const sorted = Array.from(ymSet).sort((a, b) => {
    if (a === curKey) return -1;
    if (b === curKey) return 1;
    return b.localeCompare(a); // newest descending
  });

  return sorted.map((ym) => {
    const [yStr, mStr] = ym.split('-');
    const year = parseInt(yStr, 10);
    const month = parseInt(mStr, 10);
    const colonKey = `${mStr}:${year}`;
    const dashKey = `${mStr}-${year}`;
    const mLabel = isBn ? BENGALI_MONTHS[month - 1] : enMonths[month - 1];
    const isCurrent = ym === curKey;
    const label = isBn
      ? `${colonKey} (${mLabel} ${toBnNum(year, true)})${isCurrent ? ' • চলতি মাস' : ''}`
      : `${colonKey} (${mLabel} ${year})${isCurrent ? ' • Current' : ''}`;
    return { key: colonKey, dashKey, month, year, label };
  });
};


