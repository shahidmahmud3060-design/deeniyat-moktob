import React, { useState, useEffect, useMemo } from 'react';
import {
  Branch,
  CentreCredentialRecord,
  MaktabDataStore,
  TeacherAccountRecord,
  TeacherQualification,
  TimeSlot,
  UserAccount,
} from '../types';

const TEACHER_QUALIFICATIONS: TeacherQualification[] = [
  'হাফেজ',
  'হাফেজ মাওলানা',
  'মাওলানা',
  'মুফতি',
  'হাফেজ মুফতি',
];
import {
  getAccountBranchIds,
  getApiUrl,
  normalizeIdentifierClient,
  normalizeMaktabData,
  toBnCurrency,
  toBnNum,
  toTelHref,
  isValidMin11Mobile,
} from '../utils/storage';
import { ADMIN_EMAIL } from '../firebase';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  claimCentreViaFirestore,
  deleteTeacherFromFirestore,
  fetchCentreCredentialsMapFromFirestore,
  fetchTeachersFromFirestore,
  forceRefreshStoreFromFirestore,
  saveCentreCredentialsToFirestore,
  saveTeacherToFirestore,
  teacherDocIdFromIdentifier,
  upsertCentreToFirestore,
} from '../services/firestoreSync';
import { translations, Language } from '../utils/translations';

interface BranchModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: MaktabDataStore;
  onSaveBranch: (branch: Branch) => void;
  onDeleteBranch: (branchId: string) => void;
  account: UserAccount;
  onLoginSuccess?: (acc: UserAccount, serverData: MaktabDataStore | null) => void;
  initialTab?: 'centres' | 'teacher_accounts';
  language?: Language;
}

export const BranchModal: React.FC<BranchModalProps> = ({
  isOpen,
  onClose,
  data,
  onSaveBranch,
  onDeleteBranch,
  account,
  onLoginSuccess,
  initialTab = 'centres',
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];

  const safeBranches = Array.isArray(data.branches) ? data.branches : [];
  const isLoggedIn = Boolean(account?.isLoggedIn && account?.identifier);
  const isAdmin = isLoggedIn && account?.role === 'admin';

  // 'teacher_accounts' = শিক্ষক যুক্ত করুন (Admin adds teachers first — Name, Address, Phone, Qualification; NO ID/Password here)
  // 'centres' = কেন্দ্র তৈরি ও পরিচালনা (Admin creates centres, selects an added teacher & creates ID/Password)
  const [adminTab, setAdminTab] = useState<'centres' | 'teacher_accounts'>(initialTab);

  // Centre Creation / Edit States (7 Mandatory Fields)
  const [editingBranchId, setEditingBranchId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [location, setLocation] = useState('');
  const [timeSlot, setTimeSlot] = useState<TimeSlot>('সকাল');
  const [jimmadarName, setJimmadarName] = useState('');
  const [jimmadarPhone, setJimmadarPhone] = useState('');
  const [selectedTeacherId, setSelectedTeacherId] = useState('');
  const [centrePassword, setCentrePassword] = useState('');
  const [showCentrePass, setShowCentrePass] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [branchToDelete, setBranchToDelete] = useState<{ id: string; name: string } | null>(null);
  const [showCentreCreateForm, setShowCentreCreateForm] = useState(false);

  // Login Form States (Non-Admin / Teacher view ONLY)
  const [loginId, setLoginId] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginMsg, setLoginMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Teacher Entry States (Admin ONLY: Name, Address, Phone, Qualification mandatory — NO ID/Password)
  const [accountsList, setAccountsList] = useState<TeacherAccountRecord[]>([]);
  const [loadingTeachers, setLoadingTeachers] = useState(false);
  const [teacherMsg, setTeacherMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [editingOriginalId, setEditingOriginalId] = useState('');
  const [tName, setTName] = useState('');
  const [tAddress, setTAddress] = useState('');
  const [tId, setTId] = useState('');
  const [tQualification, setTQualification] = useState<string>('');
  const [tActive, setTActive] = useState(true);

  const [visiblePasswords, setVisiblePasswords] = useState<Record<string, boolean>>({});
  const [centreCredsMap, setCentreCredsMap] = useState<Record<string, CentreCredentialRecord>>({});
  const [submittingCentre, setSubmittingCentre] = useState(false);
  const [confirmDeleteTeacherId, setConfirmDeleteTeacherId] = useState<string | null>(null);
  const { firebaseUser, isCloudConnected, isCloudAdmin, signInGoogle, cloudAuthError, clearCloudAuthError } = useFirebase();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showCloudVerifyFallback, setShowCloudVerifyFallback] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAdminTab(initialTab);
      setLoginMsg(null);
      setShowCloudVerifyFallback(false);
      setTeacherMsg(null);
      setErrorMsg('');
      if (isAdmin && isCloudConnected) {
        loadTeacherAccounts();
      }
    }
  }, [isOpen, initialTab, isAdmin, isCloudConnected, account.identifier, firebaseUser?.uid, safeBranches.length]);

  const teacherAccounts = useMemo(
    () => accountsList.filter((a) => a.role === 'teacher'),
    [accountsList]
  );

  // Oversight Statistics
  const oversight = useMemo(() => {
    const totalStudents = (data.students || []).length;
    const totalFees = (data.feePayments || []).reduce((s, f) => s + (f.amount || 0), 0);
    const totalBooks = (data.bookSales || []).reduce((s, b) => s + (b.totalAmount || 0), 0);
    const totalExpenses = (data.expenses || []).reduce((s, e) => s + (e.amount || 0), 0);

    const byBranch: Record<
      string,
      { students: number; fees: number; books: number; expenses: number }
    > = {};

    safeBranches.forEach((b) => {
      byBranch[b.id] = { students: 0, fees: 0, books: 0, expenses: 0 };
    });

    (data.students || []).forEach((s) => {
      if (s.branchId && byBranch[s.branchId]) byBranch[s.branchId].students += 1;
    });
    (data.feePayments || []).forEach((f) => {
      if (f.branchId && byBranch[f.branchId]) byBranch[f.branchId].fees += f.amount || 0;
    });
    (data.bookSales || []).forEach((b) => {
      if (b.branchId && byBranch[b.branchId]) byBranch[b.branchId].books += b.totalAmount || 0;
    });
    (data.expenses || []).forEach((e) => {
      if (e.branchId && byBranch[e.branchId]) byBranch[e.branchId].expenses += e.amount || 0;
    });

    return { totalStudents, totalFees, totalBooks, totalExpenses, byBranch };
  }, [data, safeBranches]);

  if (!isOpen) return null;

  const handleGoogleCloudConnect = async () => {
    setGoogleLoading(true);
    setLoginMsg(null);
    try {
      const user = await signInGoogle();
      if (user.email && user.email.trim().toLowerCase() === ADMIN_EMAIL) {
        setShowCloudVerifyFallback(false);
        setLoginMsg({
          type: 'success',
          text: 'Google দিয়ে প্রধান অ্যাডমিন হিসেবে ফায়ারবেস ক্লাউডে যুক্ত হয়েছেন! অ্যাডমিন প্যানেল স্বয়ংক্রিয়ভাবে চালু হয়েছে।',
        });
      } else {
        setLoginMsg({
          type: 'success',
          text: `Google (${user.email}) দিয়ে ক্লাউডে যুক্ত হয়েছেন! নির্ধারিত কেন্দ্র যুক্ত করতে নিচে আপনার ইউজার আইডি ও পাসওয়ার্ড দিন।`,
        });
      }
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (errMsg.includes('popup-closed-by-user') || errMsg.includes('cancelled-popup-request')) {
        setLoginMsg({ type: 'error', text: 'Google সাইন-ইন বাতিল করা হয়েছে।' });
      } else {
        setLoginMsg({ type: 'error', text: 'Google সাইন-ইন সম্পন্ন করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।' });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  // Used when teacher entered ID+Pass on another phone/link where Express has no record yet
  const handleGoogleVerifyWithTypedCreds = async () => {
    const cleanId = normalizeIdentifierClient(loginId);
    const cleanPass = loginPass.trim();
    if (!cleanId || !cleanPass) {
      setLoginMsg({ type: 'error', text: 'অনুগ্রহ করে আগে ইউজার আইডি ও পাসওয়ার্ড লিখুন।' });
      return;
    }
    setGoogleLoading(true);
    setLoginMsg(null);
    clearCloudAuthError();
    try {
      const user = await signInGoogle();
      if (user.email && user.email.trim().toLowerCase() === ADMIN_EMAIL) {
        setShowCloudVerifyFallback(false);
        setLoginMsg({
          type: 'success',
          text: 'Google দিয়ে প্রধান অ্যাডমিন হিসেবে ফায়ারবেস ক্লাউডে যুক্ত হয়েছেন!',
        });
        return;
      }
      const claimed = await claimCentreViaFirestore(user, cleanId, cleanPass);
      const freshCloud = await forceRefreshStoreFromFirestore(user);
      const existingIds = account?.role === 'teacher' && account?.isLoggedIn ? getAccountBranchIds(account) : [];
      const unionedIds = Array.from(new Set([...existingIds, claimed.branchId]));
      const loggedInAccount: UserAccount = {
        identifier: cleanId,
        password: cleanPass,
        name: claimed.teacherName,
        role: 'teacher',
        assignedBranchId: claimed.branchId,
        assignedBranchIds: unionedIds,
        teacherEmail: user.email || undefined,
        isActive: true,
        isLoggedIn: true,
        lastSyncedAt: new Date().toISOString(),
      };
      const cloudStore = freshCloud ? normalizeMaktabData(freshCloud) : null;
      if (onLoginSuccess) {
        onLoginSuccess(loggedInAccount, cloudStore);
      }
      setLoginId('');
      setLoginPass('');
      setShowCloudVerifyFallback(false);
      setLoginMsg({
        type: 'success',
        text: `ইমেইল (${user.email}) ও ক্লাউড যাচাইয়ের মাধ্যমে "${claimed.branchName}" কেন্দ্রে সফলভাবে যুক্ত হয়েছেন!`,
      });
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (errMsg.includes('popup-closed-by-user') || errMsg.includes('cancelled-popup-request')) {
        setLoginMsg({ type: 'error', text: 'Google সাইন-ইন বাতিল করা হয়েছে।' });
      } else {
        setLoginMsg({
          type: 'error',
          text: err?.message || 'ক্লাউড যাচাই সম্পন্ন করা যায়নি। সঠিক আইডি ও পাসওয়ার্ড দিয়ে আবার চেষ্টা করুন।',
        });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  const loadTeacherAccounts = async () => {
    setLoadingTeachers(true);
    try {
      if (firebaseUser && isCloudAdmin) {
        const [fsTeachers, credsMap] = await Promise.all([
          fetchTeachersFromFirestore(),
          fetchCentreCredentialsMapFromFirestore(safeBranches.map((b) => b.id)),
        ]);
        setCentreCredsMap(credsMap);
        if (fsTeachers.length > 0 || !account?.password) {
          setAccountsList(fsTeachers);
          setLoadingTeachers(false);
          return;
        }
      }
      if (!account?.identifier || !account?.password) {
        setLoadingTeachers(false);
        return;
      }
      const res = await fetch(getApiUrl('/api/admin/teachers/list'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminAuth: { identifier: account.identifier, password: account.password },
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setAccountsList(json.accounts || []);
      }
    } catch {} finally {
      setLoadingTeachers(false);
    }
  };

  const resetCentreForm = () => {
    setName('');
    setLocation('');
    setTimeSlot('সকাল');
    setJimmadarName('');
    setJimmadarPhone('');
    setSelectedTeacherId('');
    setCentrePassword('');
    setErrorMsg('');
  };

  const handleSelectCentreTeacher = (teacherId: string) => {
    setSelectedTeacherId(teacherId);
  };

  const handleStartEditCentre = (branch: Branch) => {
    if (!isAdmin) return;
    setEditingBranchId(branch.id);
    setName(branch.name);
    setLocation(branch.location);
    const validSlot: TimeSlot =
      branch.timeSlot === 'দুপুর' || branch.timeSlot === 'বিকাল' || branch.timeSlot === 'রাত'
        ? branch.timeSlot
        : 'সকাল';
    setTimeSlot(validSlot);
    setJimmadarName(branch.jimmadarName || '');
    setJimmadarPhone(branch.jimmadarPhone || '');
    const centreCred = centreCredsMap[branch.id];
    const matchedTeacher = teacherAccounts.find(
      (tc) =>
        tc.identifier === normalizeIdentifierClient(centreCred?.identifier || branch.teacherPhone || '') ||
        tc.assignedBranchId === branch.id ||
        tc.name === branch.teacherName
    );
    setSelectedTeacherId(matchedTeacher?.identifier || '');
    setCentrePassword(
      centreCred?.password || matchedTeacher?.centreLogins?.[branch.id]?.password || ''
    );
    setShowCentreCreateForm(true);
    setErrorMsg('');
  };

  const handleCancelEditCentre = () => {
    setEditingBranchId(null);
    setShowCentreCreateForm(false);
    resetCentreForm();
  };

  const handleSubmitCentre = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      setErrorMsg('শুধুমাত্র অ্যাডমিন কেন্দ্র তৈরি করতে পারবেন।');
      return;
    }
    if (teacherAccounts.length === 0) {
      setErrorMsg('কেন্দ্র তৈরি করার আগে অনুগ্রহ করে "শিক্ষক যুক্ত করুন" অপশন থেকে শিক্ষকের নাম, ঠিকানা, ফোন নাম্বার ও যোগ্যতা যুক্ত করুন।');
      return;
    }
    if (!name.trim()) {
      setErrorMsg('১. অনুগ্রহ করে কেন্দ্রের নাম লিখুন।');
      return;
    }
    if (!location.trim()) {
      setErrorMsg('২. অনুগ্রহ করে কেন্দ্রের ঠিকানা লিখুন।');
      return;
    }
    if (!timeSlot) {
      setErrorMsg('৩. অনুগ্রহ করে পড়ার সময় নির্বাচন করুন।');
      return;
    }
    if (!jimmadarName.trim()) {
      setErrorMsg('৪. অনুগ্রহ করে জিম্মাদারের নাম লিখুন।');
      return;
    }
    const chosenTeacher =
      teacherAccounts.find((tc) => tc.identifier === selectedTeacherId) || null;
    if (!chosenTeacher) {
      setErrorMsg('৫. অনুগ্রহ করে যুক্তকৃত শিক্ষকদের মধ্য থেকে শিক্ষকের নাম নির্বাচন করুন।');
      return;
    }
    const autoUserId = chosenTeacher.phone || chosenTeacher.identifier;
    if (!autoUserId) {
      setErrorMsg('৬. নির্বাচিত শিক্ষকের ফোন নাম্বার / ইউজার আইডি পাওয়া যায়নি।');
      return;
    }
    if (!autoUserId.includes('@') && !isValidMin11Mobile(autoUserId, false)) {
      setErrorMsg('নির্বাচিত শিক্ষকের মোবাইল নাম্বার ১১ ডিজিটের নিচে হওয়ায় কেন্দ্র সংরক্ষণ করা যাবে না! আগে শিক্ষকের নাম্বার ১১ ডিজিটে আপডেট করুন।');
      return;
    }
    if (!centrePassword.trim()) {
      setErrorMsg('৭. অনুগ্রহ করে এই কেন্দ্রের লগইন পাসওয়ার্ড তৈরি করে দিন।');
      return;
    }

    if (!isValidMin11Mobile(jimmadarPhone, true)) {
      setErrorMsg('জিম্মাদারের মোবাইল নাম্বার ১১ ডিজিটের নিচে সেভ করা যাবে না! কমপক্ষে ১১ ডিজিটের নাম্বার দিন অথবা ফাঁকা রাখুন।');
      return;
    }

    const findBranchByPhone = (rawPhone: string, excludeId?: string | null): Branch | undefined => {
      const target = normalizeIdentifierClient(rawPhone);
      if (!target) return undefined;
      return safeBranches.find((b) => {
        if (excludeId && b.id === excludeId) return false;
        const credId = normalizeIdentifierClient(centreCredsMap[b.id]?.identifier || '');
        const tPhone = normalizeIdentifierClient(b.teacherPhone || '');
        const jPhone = normalizeIdentifierClient(b.jimmadarPhone || '');
        return target === credId || target === tPhone || target === jPhone;
      });
    };

    const dupTeacherBranch = findBranchByPhone(autoUserId, editingBranchId);
    if (dupTeacherBranch) {
      setErrorMsg(
        `এই নাম্বারটি (${autoUserId}) দিয়ে ইতোমধ্যেই "${dupTeacherBranch.name}" কেন্দ্র তৈরি করা আছে! এক নাম্বার দিয়ে একটার বেশি কেন্দ্র তৈরি করা যাবে না।`
      );
      return;
    }

    if (jimmadarPhone.trim()) {
      const dupJimmadarBranch = findBranchByPhone(jimmadarPhone, editingBranchId);
      if (dupJimmadarBranch) {
        setErrorMsg(
          `এই জিম্মাদার নাম্বারটি (${jimmadarPhone.trim()}) ইতোমধ্যেই "${dupJimmadarBranch.name}" কেন্দ্রে ব্যবহৃত হয়েছে! এক নাম্বার দিয়ে একটার বেশি কেন্দ্র তৈরি করা যাবে না।`
        );
        return;
      }
    }

    const branchId = editingBranchId || `branch_${Date.now()}`;
    const branchData: Branch = {
      id: branchId,
      name: name.trim(),
      location: location.trim(),
      timeSlot,
      jimmadarName: jimmadarName.trim(),
      jimmadarPhone: jimmadarPhone.trim(),
      teacherName: chosenTeacher.name,
      teacherPhone: autoUserId,
      teacherQualification: chosenTeacher.qualification || '',
      createdAt: editingBranchId
        ? safeBranches.find((b) => b.id === editingBranchId)?.createdAt || new Date().toISOString()
        : new Date().toISOString(),
    };

    // Link centre & assign isolated credentials for THIS centre BEFORE calling onSaveBranch
    setSubmittingCentre(true);
    setErrorMsg('');
    let accountSavedOk = false;
    let accountSaveErr = '';

    try {
      if (firebaseUser && isCloudAdmin) {
        try {
          // CRITICAL Firestore rule order: centre doc MUST exist before private/credentials write
          await upsertCentreToFirestore(firebaseUser.uid, branchData, chosenTeacher.teacherEmail);
          await saveCentreCredentialsToFirestore(firebaseUser.uid, {
            branchId,
            branchName: branchData.name,
            teacherId: teacherDocIdFromIdentifier(chosenTeacher.identifier),
            teacherName: chosenTeacher.name,
            identifier: chosenTeacher.identifier,
            password: centrePassword.trim(),
            isActive: chosenTeacher.isActive !== false,
          });
          // Update teacher metadata with profileOnly: true so other centres' credentials stay intact
          await saveTeacherToFirestore(firebaseUser.uid, {
            originalIdentifier: chosenTeacher.identifier,
            identifier: chosenTeacher.identifier,
            phone: chosenTeacher.phone || chosenTeacher.identifier,
            name: chosenTeacher.name,
            address: chosenTeacher.address || '',
            qualification: chosenTeacher.qualification || '',
            assignedBranchId:
              !chosenTeacher.assignedBranchId ||
              chosenTeacher.assignedBranchId === 'all' ||
              editingBranchId === chosenTeacher.assignedBranchId
                ? branchId
                : chosenTeacher.assignedBranchId,
            branchName: branchData.name,
            teacherEmail: chosenTeacher.teacherEmail,
            isActive: chosenTeacher.isActive !== false,
            profileOnly: true,
          });
          const [fsTeachers, freshCreds] = await Promise.all([
            fetchTeachersFromFirestore(),
            fetchCentreCredentialsMapFromFirestore(
              Array.from(new Set([...safeBranches.map((b) => b.id), branchId]))
            ),
          ]);
          setAccountsList(fsTeachers);
          setCentreCredsMap(freshCreds);
          accountSavedOk = true;
        } catch (err: any) {
          accountSaveErr = err?.message || 'ফায়ারবেস ক্লাউডে কেন্দ্র ও পাসওয়ার্ড সংরক্ষণ করা যায়নি।';
          setErrorMsg(accountSaveErr);
          return;
        }
      }

      if (account?.password || !isCloudConnected) {
        try {
          const res = await fetch(getApiUrl('/api/admin/teachers/save'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              adminAuth: { identifier: account.identifier, password: account.password },
              teacher: {
                originalIdentifier: chosenTeacher.identifier,
                identifier: chosenTeacher.identifier,
                phone: chosenTeacher.phone || chosenTeacher.identifier,
                address: chosenTeacher.address || '',
                qualification: chosenTeacher.qualification || '',
                password: centrePassword.trim(),
                name: chosenTeacher.name,
                assignedBranchId: branchId,
                isActive: chosenTeacher.isActive !== false,
              },
            }),
          });
          const json = await res.json();
          if (res.ok && json.success) {
            if (!(firebaseUser && isCloudAdmin)) {
              setAccountsList(json.accounts || []);
            }
            accountSavedOk = true;
          } else if (!accountSavedOk) {
            accountSaveErr = json.error || 'সার্ভারে শিক্ষকের আইডি ও পাসওয়ার্ড সংরক্ষণ করা যায়নি।';
          }
        } catch {
          if (!accountSavedOk) {
            accountSaveErr = 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে, তাই শিক্ষকের পাসওয়ার্ড সার্ভারে সেভ হয়নি।';
          }
        }
      }

      if (!accountSavedOk) {
        setErrorMsg(
          `${accountSaveErr} (অ্যাডমিন সেশন যাচাই করে পুনরায় সেভ করুন, নতুবা শিক্ষক অন্য ফোন থেকে লগইন করতে পারবেন না।)`
        );
        return;
      }

      onSaveBranch(branchData);
      setEditingBranchId(null);
      setShowCentreCreateForm(false);
      resetCentreForm();
      setTeacherMsg({
        type: 'success',
        text: editingBranchId
          ? `"${branchData.name}" কেন্দ্র, শিক্ষক (${chosenTeacher.name}) ও আইডি/পাসওয়ার্ড আপডেট করা হয়েছে।`
          : `"${branchData.name}" নতুন কেন্দ্র তৈরি হয়েছে! ইউজার আইডি: ${autoUserId} • শিক্ষক: ${chosenTeacher.name}`,
      });
    } finally {
      setSubmittingCentre(false);
    }
  };

  const handleInlineLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = normalizeIdentifierClient(loginId);
    const cleanPass = loginPass.trim();

    if (!cleanId || !cleanPass) {
      setLoginMsg({ type: 'error', text: 'অনুগ্রহ করে ইউজার আইডি ও পাসওয়ার্ড দিন।' });
      return;
    }

    setLoginLoading(true);
    setLoginMsg(null);
    setShowCloudVerifyFallback(false);
    try {
      const existingIds = account?.role === 'teacher' && account?.isLoggedIn ? getAccountBranchIds(account) : [];

      // Primary Cloud Path when teacher already signed in via Google Firebase
      if (firebaseUser && !isCloudAdmin) {
        const claimed = await claimCentreViaFirestore(firebaseUser, cleanId, cleanPass);
        const freshCloud = await forceRefreshStoreFromFirestore(firebaseUser);
        const unionedIds = Array.from(new Set([...existingIds, claimed.branchId]));
        const loggedInAccount: UserAccount = {
          identifier: cleanId,
          password: cleanPass,
          name: claimed.teacherName,
          role: 'teacher',
          assignedBranchId: claimed.branchId,
          assignedBranchIds: unionedIds,
          teacherEmail: firebaseUser.email || undefined,
          isActive: true,
          isLoggedIn: true,
          lastSyncedAt: new Date().toISOString(),
        };
        const cloudStore = freshCloud ? normalizeMaktabData(freshCloud) : null;
        if (onLoginSuccess) {
          onLoginSuccess(loggedInAccount, cloudStore);
        }
        setLoginId('');
        setLoginPass('');
        setLoginMsg({
          type: 'success',
          text: `"${claimed.branchName}" কেন্দ্রে সফলভাবে যুক্ত হয়েছেন! পুরাতন সব কেন্দ্রসহ (${toBnNum(unionedIds.length, isBn)}টি কেন্দ্র) তথ্য সিঙ্ক হচ্ছে।`,
        });
        return;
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
        const unionedIds =
          result.account.role === 'teacher'
            ? Array.from(new Set([...existingIds, ...incomingIds]))
            : [];
        const loggedInAccount: UserAccount = {
          identifier: result.account.identifier,
          password: cleanPass,
          name: result.account.name || cleanId,
          role: result.account.role === 'teacher' ? 'teacher' : 'admin',
          assignedBranchId: result.account.assignedBranchId || unionedIds[0] || 'all',
          assignedBranchIds: unionedIds,
          isActive: true,
          isLoggedIn: true,
          lastSyncedAt: new Date().toISOString(),
        };
        const serverStore = result.backup ? normalizeMaktabData(result.backup) : null;
        if (onLoginSuccess) {
          onLoginSuccess(loggedInAccount, serverStore);
        }
        setLoginId('');
        setLoginPass('');
        setLoginMsg({
          type: 'success',
          text:
            loggedInAccount.role === 'admin'
              ? 'অ্যাডমিন একাউন্টে সফলভাবে লগইন হয়েছে!'
              : `"${loggedInAccount.name}" একাউন্টে সফলভাবে যুক্ত হয়েছে!`,
        });
      } else {
        if (!firebaseUser) {
          setShowCloudVerifyFallback(true);
        }
        setLoginMsg({
          type: 'error',
          text: result.error || 'ভুল ইউজার আইডি বা পাসওয়ার্ড!',
        });
      }
    } catch (err: any) {
      if (!firebaseUser) {
        setShowCloudVerifyFallback(true);
      }
      setLoginMsg({
        type: 'error',
        text: err?.message || 'সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট পরীক্ষা করুন।',
      });
    } finally {
      setLoginLoading(false);
    }
  };

  // Teacher Profile Management Handlers (Admin ONLY — NO ID/Password creation here)
  const resetTeacherForm = () => {
    setEditingOriginalId('');
    setTName('');
    setTAddress('');
    setTId('');
    setTQualification('');
    setTActive(true);
  };

  const startEditTeacher = (rec: TeacherAccountRecord) => {
    setEditingOriginalId(rec.identifier);
    setTName(rec.name);
    setTAddress(rec.address || '');
    setTId(rec.phone || rec.identifier);
    setTQualification(rec.qualification || '');
    setTActive(rec.isActive);
    setAdminTab('teacher_accounts');
  };

  const handleSaveTeacherAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;

    const cleanName = tName.trim();
    const cleanAddress = tAddress.trim();
    const normPhone = normalizeIdentifierClient(tId);
    const cleanQualification = tQualification.trim();

    if (!cleanName || !cleanAddress || !normPhone || !cleanQualification) {
      setTeacherMsg({
        type: 'error',
        text: 'বাধ্যতামূলক ৪টি ঘর পূরণ করুন: ১. শিক্ষকের নাম, ২. শিক্ষকের ঠিকানা, ৩. শিক্ষকের ফোন নাম্বার এবং ৪. যোগ্যতা।',
      });
      return;
    }

    if (!isValidMin11Mobile(tId, false)) {
      setTeacherMsg({
        type: 'error',
        text: 'শিক্ষকের মোবাইল নাম্বার ১১ ডিজিটের নিচে সেভ করা যাবে না! অনুগ্রহ করে কমপক্ষে ১১ ডিজিটের সঠিক মোবাইল নাম্বার দিন।',
      });
      return;
    }

    const duplicateTeacher = teacherAccounts.find(
      (tc) => tc.identifier === normPhone && tc.identifier !== editingOriginalId
    );
    if (duplicateTeacher) {
      setTeacherMsg({
        type: 'error',
        text: `এই নাম্বারটি (${tId.trim()}) দিয়ে ইতোমধ্যেই "${duplicateTeacher.name}" যুক্ত আছেন! এক নাম্বারে একাধিক কেন্দ্র বা শিক্ষক যুক্ত করা যাবে না।`,
      });
      return;
    }

    if (!editingOriginalId) {
      const usedInBranch = safeBranches.find(
        (b) =>
          normalizeIdentifierClient(centreCredsMap[b.id]?.identifier || '') === normPhone ||
          normalizeIdentifierClient(b.teacherPhone || '') === normPhone ||
          normalizeIdentifierClient(b.jimmadarPhone || '') === normPhone
      );
      if (usedInBranch) {
        setTeacherMsg({
          type: 'error',
          text: `এই নাম্বারটি (${tId.trim()}) ইতোমধ্যেই "${usedInBranch.name}" কেন্দ্রে ব্যবহৃত হয়েছে! এক নাম্বার দিয়ে একটার বেশি কেন্দ্র তৈরি করা যাবে না।`,
        });
        return;
      }
    }

    const existingTeacher = editingOriginalId
      ? teacherAccounts.find((t) => t.identifier === editingOriginalId)
      : teacherAccounts.find((t) => t.identifier === normPhone);

    setLoadingTeachers(true);
    setTeacherMsg(null);
    let savedOk = false;
    let errText = '';

    if (firebaseUser && isCloudAdmin) {
      try {
        await saveTeacherToFirestore(firebaseUser.uid, {
          originalIdentifier: editingOriginalId || undefined,
          identifier: normPhone,
          phone: normPhone,
          name: cleanName,
          address: cleanAddress,
          qualification: cleanQualification,
          password: '',
          assignedBranchId: existingTeacher?.assignedBranchId || 'all',
          branchName: safeBranches.find((b) => b.id === existingTeacher?.assignedBranchId)?.name,
          teacherEmail: existingTeacher?.teacherEmail,
          isActive: tActive,
          profileOnly: true,
        });
        const fsTeachers = await fetchTeachersFromFirestore();
        setAccountsList(fsTeachers);
        savedOk = true;
      } catch (err: any) {
        errText = err?.message || 'ফায়ারবেস ক্লাউডে শিক্ষক সংরক্ষণ করা যায়নি।';
      }
    }

    if (account?.password || !isCloudConnected) {
      try {
        const res = await fetch(getApiUrl('/api/admin/teachers/save'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            adminAuth: { identifier: account.identifier, password: account.password },
            teacher: {
              originalIdentifier: editingOriginalId || undefined,
              identifier: normPhone,
              phone: normPhone,
              address: cleanAddress,
              qualification: cleanQualification,
              // Teacher account has NO ID/password
              password: '',
              name: cleanName,
              assignedBranchId: existingTeacher?.assignedBranchId || 'all',
              isActive: tActive,
            },
          }),
        });
        const json = await res.json();
        if (res.ok && json.success) {
          if (!(firebaseUser && isCloudAdmin)) {
            setAccountsList(json.accounts || []);
          }
          savedOk = true;
        } else if (!savedOk) {
          errText = json.error || 'শিক্ষকের তথ্য সংরক্ষণ করা যায়নি।';
        }
      } catch {
        if (!savedOk) {
          errText = 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।';
        }
      }
    }

    if (savedOk) {
      resetTeacherForm();
      setTeacherMsg({
        type: 'success',
        text: editingOriginalId
          ? `শিক্ষক "${cleanName}" (${cleanQualification})-এর তথ্য আপডেট হয়েছে।`
          : `শিক্ষক "${cleanName}" (${cleanQualification}) সফলভাবে যুক্ত হয়েছেন! (শিক্ষকের একাউন্টে কোনো আইডি-পাসওয়ার্ড নেই; প্রয়োজনে "কেন্দ্র তৈরি করুন" থেকে কেন্দ্রের সাথে নিযুক্ত করতে পারবেন)`,
      });
    } else {
      setTeacherMsg({ type: 'error', text: errText || 'শিক্ষকের তথ্য সংরক্ষণ করা যায়নি।' });
    }
    setLoadingTeachers(false);
  };

  const handleToggleTeacherStatus = async (teacher: TeacherAccountRecord) => {
    setLoadingTeachers(true);
    const nextActive = !teacher.isActive;
    if (firebaseUser && isCloudAdmin) {
      try {
        await saveTeacherToFirestore(firebaseUser.uid, {
          originalIdentifier: teacher.identifier,
          identifier: teacher.identifier,
          phone: teacher.phone || teacher.identifier,
          name: teacher.name,
          address: teacher.address || '',
          qualification: teacher.qualification || '',
          password: '',
          assignedBranchId: teacher.assignedBranchId || 'all',
          branchName: safeBranches.find((b) => b.id === teacher.assignedBranchId)?.name,
          teacherEmail: teacher.teacherEmail,
          isActive: nextActive,
          profileOnly: true,
        });
        const fsTeachers = await fetchTeachersFromFirestore();
        setAccountsList(fsTeachers);
      } catch {}
    }
    try {
      const res = await fetch(getApiUrl('/api/admin/teachers/save'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminAuth: { identifier: account.identifier, password: account.password },
          teacher: {
            originalIdentifier: teacher.identifier,
            identifier: teacher.identifier,
            phone: teacher.phone || teacher.identifier,
            address: teacher.address || '',
            qualification: teacher.qualification || '',
            password: '',
            name: teacher.name,
            assignedBranchId: teacher.assignedBranchId || 'all',
            isActive: nextActive,
          },
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && !(firebaseUser && isCloudAdmin)) {
        setAccountsList(json.accounts || []);
      }
    } catch {} finally {
      setLoadingTeachers(false);
    }
  };

  const handleDeleteTeacherAccount = async (targetId: string) => {
    setLoadingTeachers(true);
    setTeacherMsg(null);
    let deletedOk = false;
    if (firebaseUser && isCloudAdmin) {
      try {
        await deleteTeacherFromFirestore(targetId);
        const fsTeachers = await fetchTeachersFromFirestore();
        setAccountsList(fsTeachers);
        deletedOk = true;
      } catch {}
    }
    try {
      const res = await fetch(getApiUrl('/api/admin/teachers/delete'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminAuth: { identifier: account.identifier, password: account.password },
          targetIdentifier: targetId,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        if (!(firebaseUser && isCloudAdmin)) {
          setAccountsList(json.accounts || []);
        }
        deletedOk = true;
      }
    } catch {}
    if (deletedOk) {
      setConfirmDeleteTeacherId(null);
      setTeacherMsg({ type: 'success', text: 'শিক্ষক অ্যাকাউন্টটি সফলভাবে মুছে ফেলা হয়েছে।' });
    } else {
      setTeacherMsg({ type: 'error', text: 'অ্যাকাউন্ট মুছা সম্ভব হয়নি।' });
    }
    setLoadingTeachers(false);
  };

  const getBranchName = (branchId?: string) => {
    if (!branchId || branchId === 'all') return 'কোনো কেন্দ্রে নির্ধারিত নয়';
    return safeBranches.find((b) => b.id === branchId)?.name || 'নির্ধারিত কেন্দ্র';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-sm">
      <div className={`${isAdmin ? 'bg-amber-950/95 border-yellow-400/50' : 'bg-rose-950/95 border-pink-400/50'} border rounded-3xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col text-white`}>
        {/* Header */}
        <div className={`p-4 bg-gradient-to-r ${
          isAdmin
            ? 'from-amber-800 via-yellow-700 to-amber-900 border-b border-yellow-300/40'
            : 'from-pink-700 via-rose-700 to-amber-700 border-b border-yellow-300/35'
        } flex items-center justify-between sticky top-0 z-10`}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-yellow-300/20 border border-yellow-300/50 flex items-center justify-center text-yellow-200">
              <i className={`fa-solid ${isAdmin ? 'fa-mosque' : 'fa-link'} text-sm`}></i>
            </div>
            <div>
              <h3 className="font-bold text-sm sm:text-base text-white">
                {isAdmin
                  ? (isBn ? 'কেন্দ্র তৈরি করুন' : 'Create Centre')
                  : (isBn ? 'কেন্দ্র যুক্ত করুন' : 'Connect Centre')}
              </h3>
              <p className="text-[10px] text-yellow-100/90">
                {isAdmin
                  ? 'সকল কেন্দ্র তৈরি, পরিচালনা ও ডিলিট করার সম্পূর্ণ নিয়ন্ত্রণ এখানেই থাকবে'
                  : 'দ্বিতীয় কেন্দ্র যুক্ত না করা পর্যন্ত প্রথম কেন্দ্র একা থাকবে • লগআউট করলে পুনরায় যুক্ত করতে হবে'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-rose-600/80 hover:bg-rose-500 border border-white/25 flex items-center justify-center text-white transition cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Admin Only Tabs (Only Create Centre & Add Teacher — strictly hidden unless Cloud connected) */}
        {isCloudConnected && isAdmin && (
          <div className="px-4 pt-3">
            <div className="grid grid-cols-2 gap-2 bg-slate-950 p-1.5 rounded-2xl border border-slate-800">
              <button
                type="button"
                onClick={() => setAdminTab('teacher_accounts')}
                className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  adminTab === 'teacher_accounts'
                    ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow'
                    : 'text-gray-300 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                <i className="fa-solid fa-user-plus text-xs"></i>
                <span>শিক্ষক যুক্ত করুন ({toBnNum(teacherAccounts.length, isBn)})</span>
              </button>

              <button
                type="button"
                onClick={() => setAdminTab('centres')}
                className={`py-2 px-3 rounded-xl font-black text-xs transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  adminTab === 'centres'
                    ? 'bg-gradient-to-r from-amber-600 to-orange-600 text-white shadow'
                    : 'text-gray-300 hover:text-white hover:bg-slate-800/80'
                }`}
              >
                <i className="fa-solid fa-mosque text-xs"></i>
                <span>কেন্দ্র তৈরি করুন ({toBnNum(safeBranches.length, isBn)})</span>
              </button>
            </div>
          </div>
        )}

        {/* Content Body */}
        <div className="p-4 space-y-4">
          {!isCloudConnected ? (
            <div className="bg-gradient-to-br from-emerald-950/90 via-slate-900 to-teal-950/80 border border-emerald-400/50 rounded-2xl p-5 text-center space-y-3 shadow-xl">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 text-xl">
                <i className="fa-solid fa-cloud-arrow-up"></i>
              </div>
              <h4 className="text-sm font-black text-white">
                আগে Google ইমেইল দিয়ে স্থায়ী ক্লাউড চালু করুন
              </h4>
              <p className="text-xs text-gray-300 leading-relaxed">
                স্থায়ী ক্লাউড অপশন চালু না করা পর্যন্ত অ্যাডমিন প্যানেল বা কোনো ইউজার আইডি / কেন্দ্রের তথ্য দেখা যাবে না।
              </p>
              {(cloudAuthError || loginMsg?.type === 'error') && (
                <div className="p-2.5 rounded-xl bg-rose-950 border border-rose-500 text-rose-200 text-xs font-bold text-left">
                  {cloudAuthError || loginMsg?.text}
                </div>
              )}
              <button
                type="button"
                onClick={handleGoogleCloudConnect}
                disabled={googleLoading}
                className="w-full py-2.5 px-4 bg-white hover:bg-gray-100 text-slate-900 font-black text-xs rounded-xl shadow flex items-center justify-center gap-2 transition cursor-pointer"
              >
                <i className={`fa-brands fa-google text-emerald-600 ${googleLoading ? 'fa-spin' : ''}`}></i>
                <span>{googleLoading ? 'ক্লাউড চালু হচ্ছে...' : 'Google ইমেইল দিয়ে ক্লাউড চালু করুন'}</span>
              </button>
            </div>
          ) : !isAdmin ? (
            /* ========================================================
               TEACHER / NON-ADMIN VIEW: ONLY "কেন্দ্র যুক্ত করুন" (Multi-Centre Connect)
               ======================================================== */
            <div className="space-y-4">
              {isLoggedIn && account.role === 'teacher' && (
                <div className="bg-emerald-950/70 border border-emerald-400/50 rounded-2xl p-3.5 space-y-2.5 shadow">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                      <i className="fa-solid fa-circle-check text-emerald-400"></i>
                      <span>বর্তমানে যুক্তকৃত কেন্দ্রসমূহ ({toBnNum(safeBranches.length, isBn)}টি)</span>
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 font-bold border border-emerald-400/30">
                      সংযুক্ত
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-white">
                      শিক্ষক: {account.name || 'সংযুক্ত শিক্ষক'}
                    </p>
                    {safeBranches.length > 0 ? (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                        {safeBranches.map((br, idx) => (
                          <div
                            key={br.id}
                            className="px-2.5 py-2 rounded-xl bg-slate-950/75 border border-emerald-500/30 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-emerald-200 truncate">
                                {toBnNum(idx + 1, isBn)}. {br.name}
                              </p>
                              <p className="text-[10px] text-gray-300 truncate">
                                {br.location} • {br.timeSlot}
                              </p>
                              {(br.jimmadarName || br.jimmadarPhone) && (
                                <p className="text-[10px] text-amber-200 truncate">
                                  জিম্মাদার: {br.jimmadarName || '-'}
                                  {br.jimmadarPhone ? ` (${toBnNum(br.jimmadarPhone, isBn)})` : ''}
                                </p>
                              )}
                            </div>
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 shrink-0 font-bold">
                              সংযুক্ত
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-teal-200">
                        যুক্ত কেন্দ্র: <b>{getBranchName(account.assignedBranchId)}</b>
                      </p>
                    )}
                    <p className="text-[10px] text-amber-100/95 leading-relaxed">
                      এই সেশনে আপনি শুধুমাত্র লগইন করা কেন্দ্রই দেখছেন। দ্বিতীয় কেন্দ্রের আইডি ও পাসওয়ার্ড দিয়ে এখানে যুক্ত না করা পর্যন্ত সেটি প্রথম কেন্দ্রের সাথে যুক্ত হবে না। লগআউট করলে এই তালিকা রিসেট হবে।
                    </p>
                  </div>

                  <div className="px-3 py-2 bg-rose-900/60 border border-pink-400/45 rounded-xl flex items-center justify-between gap-2 text-[11px] text-pink-100 font-bold">
                    <span className="flex items-center gap-1.5">
                      <i className="fa-solid fa-circle-check text-yellow-300"></i>
                      <span>স্থায়ী ক্লাউড ইমেইল</span>
                    </span>
                    <span className="text-yellow-200 truncate font-mono">{firebaseUser?.email}</span>
                  </div>
                </div>
              )}

              <div className="bg-gradient-to-br from-amber-950/50 via-slate-900 to-slate-950 border border-amber-500/40 rounded-2xl p-4 space-y-3 shadow-xl">
                <div className="flex items-start gap-2.5 border-b border-amber-500/20 pb-3">
                  <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
                    <i className="fa-solid fa-link"></i>
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-amber-200">
                      {isLoggedIn
                        ? 'অন্য কেন্দ্রের আইডি ও পাসওয়ার্ড দিয়ে যুক্ত করুন'
                        : 'আইডি ও পাসওয়ার্ড দিয়ে কেন্দ্র যুক্ত করুন'}
                    </h4>
                    <p className="text-[11px] text-gray-300 mt-0.5 leading-relaxed">
                      প্রথমে অ্যাডমিনের দেওয়া ইউজার আইডি ও পাসওয়ার্ড দিয়ে কেন্দ্র যুক্ত করুন। লগইন করার পরে আপনার ইমেইল দিয়ে স্থায়ী ক্লাউড সেটআপ করতে পারবেন।
                    </p>
                  </div>
                </div>

                {isCloudConnected && !isLoggedIn && (
                  <div className="px-3 py-2 bg-emerald-950/70 border border-emerald-500/40 rounded-xl flex items-center justify-between gap-2 text-[11px] text-emerald-200 font-bold">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      <span>Google ক্লাউড যুক্ত:</span>
                    </span>
                    <span className="text-amber-200 truncate font-mono">{firebaseUser?.email}</span>
                  </div>
                )}

                {loginMsg && (
                  <div
                    className={`p-2.5 rounded-xl text-xs font-bold border ${
                      loginMsg.type === 'success'
                        ? 'bg-emerald-950 border-emerald-400 text-emerald-200'
                        : 'bg-rose-950 border-rose-500 text-rose-200'
                    }`}
                  >
                    {loginMsg.text}
                  </div>
                )}

                <form onSubmit={handleInlineLogin} className="space-y-3">
                  <div>
                    <label className="text-[11px] font-bold text-emerald-200 block mb-1">
                      ইউজার আইডি / মোবাইল নম্বর <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={loginId}
                      onChange={(e) => {
                        setLoginId(e.target.value);
                        setShowCloudVerifyFallback(false);
                      }}
                      placeholder="অ্যাডমিনের দেওয়া আইডি বা মোবাইল নম্বর দিন"
                      className="w-full bg-slate-950 border border-emerald-500/40 focus:border-emerald-400 rounded-xl px-3 py-2.5 text-xs sm:text-sm text-white font-mono outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-emerald-200 block mb-1">
                      পাসওয়ার্ড বা পিন <span className="text-rose-400">*</span>
                    </label>
                    <div className="relative">
                      <input
                        type={showLoginPass ? 'text' : 'password'}
                        value={loginPass}
                        onChange={(e) => {
                          setLoginPass(e.target.value);
                          setShowCloudVerifyFallback(false);
                        }}
                        placeholder="পাসওয়ার্ড দিন"
                        className="w-full bg-slate-950 border border-emerald-500/40 focus:border-emerald-400 rounded-xl px-3 py-2.5 pr-10 text-xs sm:text-sm text-white font-mono outline-none"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPass(!showLoginPass)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-amber-300 cursor-pointer"
                      >
                        <i className={`fa-solid ${showLoginPass ? 'fa-eye-slash text-amber-400' : 'fa-eye'}`}></i>
                      </button>
                    </div>
                  </div>

                  {showCloudVerifyFallback && !isCloudConnected && (
                    <div className="p-3 bg-amber-950/70 border border-amber-400/50 rounded-xl space-y-2">
                      <p className="text-[11px] text-amber-100 leading-relaxed font-bold">
                        অন্য ফোন বা শেয়ার করা লিংক থেকে প্রথমবার আপনার কেন্দ্র যুক্ত করতে টাইপ করা আইডি ও পাসওয়ার্ডসহ ইমেইল (Google) যাচাই করুন:
                      </p>
                      <button
                        type="button"
                        onClick={handleGoogleVerifyWithTypedCreds}
                        disabled={googleLoading}
                        className="w-full py-2.5 bg-white hover:bg-gray-100 text-slate-900 font-black text-xs rounded-xl shadow flex items-center justify-center gap-2 transition active:scale-98 cursor-pointer"
                      >
                        <i className={`fa-brands fa-google text-emerald-600 ${googleLoading ? 'fa-spin' : ''}`}></i>
                        <span>
                          {googleLoading
                            ? 'যাচাই ও যুক্ত হচ্ছে...'
                            : 'ইমেইল (Google) দিয়ে ক্লাউড যাচাই ও কেন্দ্র যুক্ত করুন'}
                        </span>
                      </button>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="w-full py-2.5 bg-gradient-to-r from-pink-600 via-rose-600 to-amber-500 hover:from-pink-500 hover:via-rose-500 hover:to-amber-400 text-white font-black text-xs sm:text-sm rounded-xl shadow-lg flex items-center justify-center gap-2 active:scale-98 transition cursor-pointer"
                  >
                    <i className={`fa-solid ${loginLoading ? 'fa-spinner fa-spin' : 'fa-link'}`}></i>
                    <span>{loginLoading ? 'যুক্ত হচ্ছে...' : 'কেন্দ্র যুক্ত করুন (লগইন)'}</span>
                  </button>
                </form>

                {!isCloudConnected && !isLoggedIn && (
                  <div className="pt-2 border-t border-pink-500/30 space-y-1.5">
                    <p className="text-[11px] text-center text-pink-100">
                      আগেই ইমেইল সেটআপ করা থাকলে সরাসরি Google দিয়ে কেন্দ্র আনুন:
                    </p>
                    <button
                      type="button"
                      onClick={handleGoogleCloudConnect}
                      disabled={googleLoading}
                      className="w-full py-2 bg-gradient-to-r from-rose-700 to-amber-600 hover:from-rose-600 hover:to-amber-500 border border-yellow-300/50 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition active:scale-98 cursor-pointer shadow"
                    >
                      <i className={`fa-brands fa-google text-yellow-200 ${googleLoading ? 'fa-spin' : ''}`}></i>
                      <span>{googleLoading ? 'যুক্ত হচ্ছে...' : 'Google ইমেইল দিয়ে সরাসরি কেন্দ্র যুক্ত করুন'}</span>
                    </button>
                  </div>
                )}
              </div>

              {!isLoggedIn && (
                <div className="p-3.5 bg-slate-950/70 rounded-2xl border border-dashed border-emerald-500/30 text-center space-y-1">
                  <p className="text-xs font-bold text-amber-200 flex items-center justify-center gap-1.5">
                    <i className="fa-solid fa-lock text-amber-400"></i>
                    <span>নিরাপত্তা ও তথ্য সুরক্ষা</span>
                  </p>
                  <p className="text-[11px] text-gray-300 leading-relaxed">
                    কেন্দ্র যুক্ত না করা পর্যন্ত কোনো কেন্দ্রের তথ্য, শিক্ষার্থী বা হিসাব দেখা যাবে না। অ্যাডমিনের দেওয়া আইডি ও পাসওয়ার্ড দিয়ে আপনার কেন্দ্র যুক্ত করুন।
                  </p>
                </div>
              )}
            </div>
          ) : adminTab === 'teacher_accounts' ? (
            /* ========================================================
               ADMIN TAB 1: "শিক্ষক যুক্ত করুন" (4 Mandatory Fields: Name, Address, Phone, Qualification — NO ID/Password)
               ======================================================== */
            <div className="space-y-4">
              {teacherMsg && (
                <div
                  className={`p-3 rounded-2xl text-xs font-bold border ${
                    teacherMsg.type === 'success'
                      ? 'bg-emerald-950 border-emerald-400 text-emerald-200'
                      : 'bg-rose-950 border-rose-500 text-rose-200'
                  }`}
                >
                  {teacherMsg.text}
                </div>
              )}

              {/* Add / Edit Teacher Form (Admin ONLY — strictly NO ID/Password creation here) */}
              <form
                onSubmit={handleSaveTeacherAccount}
                className="bg-slate-800/80 border border-emerald-500/30 rounded-2xl p-4 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between border-b border-slate-700/80 pb-2.5">
                  <div>
                    <h4 className="text-xs sm:text-sm font-black text-emerald-300 flex items-center gap-1.5">
                      <i className="fa-solid fa-user-plus text-amber-300"></i>
                      <span>
                        {editingOriginalId
                          ? 'শিক্ষকের তথ্য পরিবর্তন (অ্যাডমিন)'
                          : 'ধাপ ১: নতুন শিক্ষক যুক্ত করুন'}
                      </span>
                    </h4>
                    <p className="text-[11px] text-gray-300 mt-0.5">
                      বাধ্যতামূলক: ১. শিক্ষকের নাম, ২. ঠিকানা, ৩. ফোন নাম্বার ও ৪. যোগ্যতা (শিক্ষকের একাউন্টে কোনো আইডি বা পাসওয়ার্ড থাকবে না)
                    </p>
                  </div>
                  {editingOriginalId && (
                    <button
                      type="button"
                      onClick={resetTeacherForm}
                      className="text-[11px] text-rose-300 hover:underline cursor-pointer"
                    >
                      বাতিল
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-gray-200 block mb-1">
                      ১. শিক্ষকের নাম <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={tName}
                      onChange={(e) => setTName(e.target.value)}
                      placeholder="যেমন: মাওঃ আব্দুল্লাহ"
                      className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-200 block mb-1">
                      ২. শিক্ষকের ঠিকানা <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={tAddress}
                      onChange={(e) => setTAddress(e.target.value)}
                      placeholder="যেমন: গ্রাম/মহল্লা, ডাকঘর, সাতক্ষীরা"
                      className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-white outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-200 block mb-1">
                      ৩. শিক্ষকের ফোন নাম্বার <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="tel"
                      value={tId}
                      onChange={(e) => setTId(e.target.value)}
                      placeholder="যেমন: 01711000000"
                      className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                      required
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-200 block mb-1">
                      ৪. যোগ্যতা <span className="text-rose-400">*</span>
                    </label>
                    <select
                      value={tQualification}
                      onChange={(e) => setTQualification(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none"
                      required
                    >
                      <option value="">-- যোগ্যতা নির্বাচন করুন --</option>
                      {TEACHER_QUALIFICATIONS.map((qual) => (
                        <option key={qual} value={qual}>
                          {qual}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <label className="flex items-center gap-2 text-xs font-bold text-gray-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tActive}
                      onChange={(e) => setTActive(e.target.checked)}
                      className="accent-emerald-500 w-4 h-4"
                    />
                    <span>শিক্ষক সক্রিয় থাকবেন</span>
                  </label>

                  <button
                    type="submit"
                    disabled={loadingTeachers}
                    className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-black shadow cursor-pointer"
                  >
                    {loadingTeachers
                      ? 'সংরক্ষণ হচ্ছে...'
                      : editingOriginalId
                      ? 'আপডেট করুন'
                      : '+ শিক্ষক যুক্ত করুন'}
                  </button>
                </div>
              </form>

              {/* List of Added Teachers (NO ID/Password created here — ID/Password created only when linking/creating a centre) */}
              <div className="bg-slate-800/60 border border-amber-500/30 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between border-b border-slate-700 pb-2">
                  <h4 className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                    <i className="fa-solid fa-users-gear"></i>
                    <span>যুক্তকৃত শিক্ষক তালিকা ({toBnNum(teacherAccounts.length, isBn)} জন)</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setAdminTab('centres')}
                    className="text-[11px] text-emerald-300 font-bold hover:underline cursor-pointer"
                  >
                    কেন্দ্র তৈরি করুন →
                  </button>
                </div>

                {loadingTeachers && teacherAccounts.length === 0 ? (
                  <p className="text-center text-xs text-gray-400 py-3">তালিকা লোড হচ্ছে...</p>
                ) : teacherAccounts.length === 0 ? (
                  <div className="p-3 bg-slate-950/70 rounded-xl border border-slate-800 text-center text-xs text-gray-400">
                    এখনো কোনো শিক্ষক যুক্ত করা হয়নি। উপরে নাম, ঠিকানা, ফোন নাম্বার ও যোগ্যতা দিয়ে প্রথম শিক্ষক যুক্ত করুন।
                  </div>
                ) : (
                  <div className="space-y-2">
                    {teacherAccounts.map((teacher) => {
                      const linkedCentres = safeBranches.filter((b) => {
                        const cCred = centreCredsMap[b.id];
                        return (
                          b.id === teacher.assignedBranchId ||
                          normalizeIdentifierClient(cCred?.identifier || b.teacherPhone || '') === teacher.identifier
                        );
                      });
                      return (
                        <div
                          key={teacher.identifier}
                          className={`p-3 rounded-2xl border space-y-2 ${
                            teacher.isActive
                              ? 'bg-slate-950/90 border-slate-700/80'
                              : 'bg-rose-950/30 border-rose-500/40 opacity-80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-xs sm:text-sm text-white">{teacher.name}</span>
                                {teacher.qualification && (
                                  <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40">
                                    {teacher.qualification}
                                  </span>
                                )}
                                <span
                                  className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                                    teacher.isActive
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-rose-500/20 text-rose-300'
                                  }`}
                                >
                                  {teacher.isActive ? 'সক্রিয়' : 'বন্ধ'}
                                </span>
                              </div>
                              {teacher.address && (
                                <p className="text-[11px] text-gray-300">
                                  <i className="fa-solid fa-location-dot text-amber-400 mr-1 text-[10px]"></i>
                                  ঠিকানা: {teacher.address}
                                </p>
                              )}
                              <div className="text-[11px] text-gray-300">
                                ফোন নাম্বার:{' '}
                                <a
                                  href={toTelHref(teacher.phone || teacher.identifier)}
                                  className="inline-flex items-center gap-1 font-mono font-bold text-amber-300 hover:text-amber-200 underline decoration-amber-400/40"
                                  title="সরাসরি কল করুন"
                                >
                                  <i className="fa-solid fa-phone text-[9px]"></i>
                                  <span>{teacher.phone || teacher.identifier}</span>
                                </a>
                              </div>
                              <div className="text-[10px] text-emerald-300">
                                নিযুক্ত কেন্দ্র: {linkedCentres.length > 0 ? linkedCentres.map((c) => c.name).join(', ') : getBranchName(teacher.assignedBranchId)}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => startEditTeacher(teacher)}
                                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-[11px] cursor-pointer"
                                title="শিক্ষকের তথ্য পরিবর্তন"
                              >
                                <i className="fa-solid fa-pen-to-square"></i>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleTeacherStatus(teacher)}
                                className={`px-2 py-1 rounded-lg text-[11px] cursor-pointer ${
                                  teacher.isActive
                                    ? 'bg-slate-800 hover:bg-amber-600/30 text-gray-300'
                                    : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                                }`}
                                title={teacher.isActive ? 'বন্ধ করুন' : 'চালু করুন'}
                              >
                                <i className={`fa-solid ${teacher.isActive ? 'fa-ban' : 'fa-check'}`}></i>
                              </button>

                              {confirmDeleteTeacherId === teacher.identifier ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteTeacherAccount(teacher.identifier)}
                                    className="px-2 py-1 bg-rose-600 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                                  >
                                    মুছুন
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteTeacherId(null)}
                                    className="px-1.5 py-1 bg-slate-700 text-gray-200 rounded-lg text-[10px] cursor-pointer"
                                  >
                                    না
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTeacherId(teacher.identifier)}
                                  className="px-2 py-1 bg-rose-950/60 hover:bg-rose-600 text-rose-300 hover:text-white rounded-lg text-[11px] cursor-pointer"
                                  title="মুছুন"
                                >
                                  <i className="fa-solid fa-trash-can"></i>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ========================================================
               ADMIN TAB 2: "কেন্দ্র পরিচালনা" — কেন্দ্র তৈরি (শিক্ষক সিলেক্ট বাধ্যতামূলক) ও তদারকি
               ======================================================== */
            <div className="space-y-4">
              {teacherMsg && (
                <div
                  className={`p-3 rounded-2xl text-xs font-bold border ${
                    teacherMsg.type === 'success'
                      ? 'bg-emerald-950 border-emerald-400 text-emerald-200'
                      : 'bg-rose-950 border-rose-500 text-rose-200'
                  }`}
                >
                  {teacherMsg.text}
                </div>
              )}

              {/* Oversight Stats & Add Centre Trigger */}
              <div className="bg-gradient-to-r from-emerald-950/90 to-teal-950/90 border border-emerald-400/40 rounded-2xl p-3.5 space-y-2.5 shadow-lg">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                    <i className="fa-solid fa-mosque"></i>
                    <span>কেন্দ্র তৈরি ও পরিচালনা</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (showCentreCreateForm && !editingBranchId) {
                        setShowCentreCreateForm(false);
                      } else {
                        setEditingBranchId(null);
                        resetCentreForm();
                        setShowCentreCreateForm(true);
                      }
                    }}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] rounded-xl flex items-center gap-1 shadow cursor-pointer"
                  >
                    <i className={`fa-solid ${showCentreCreateForm ? 'fa-xmark' : 'fa-plus'}`}></i>
                    <span>{showCentreCreateForm ? 'ফরম বন্ধ করুন' : 'নতুন কেন্দ্র তৈরি করুন'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="bg-slate-950/80 p-2 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-gray-400 block">মোট কেন্দ্র</span>
                    <span className="text-sm font-black text-emerald-400">{toBnNum(safeBranches.length, isBn)}</span>
                  </div>
                  <div className="bg-slate-950/80 p-2 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-gray-400 block">শিক্ষক</span>
                    <span className="text-sm font-black text-amber-300">{toBnNum(teacherAccounts.length, isBn)}</span>
                  </div>
                  <div className="bg-slate-950/80 p-2 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-gray-400 block">শিক্ষার্থী</span>
                    <span className="text-sm font-black text-teal-400">{toBnNum(oversight.totalStudents, isBn)}</span>
                  </div>
                  <div className="bg-slate-950/80 p-2 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-gray-400 block">মোট বেতন</span>
                    <span className="text-xs font-black text-white">{toBnCurrency(oversight.totalFees, isBn)}</span>
                  </div>
                </div>
              </div>

              {/* Warning if Admin hasn't added any teacher yet */}
              {teacherAccounts.length === 0 && (
                <div className="bg-amber-950/70 border border-amber-400/50 rounded-2xl p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
                  <div className="text-xs text-amber-200 leading-relaxed">
                    <b className="block text-amber-300">⚠️ কেন্দ্র তৈরি করার আগে শিক্ষকের নাম যুক্ত করুন</b>
                    প্রথমে শিক্ষক যুক্ত করলে কেন্দ্র তৈরির সময় শিক্ষক সিলেক্ট করে দিতে পারবেন।
                  </div>
                  <button
                    type="button"
                    onClick={() => setAdminTab('teacher_accounts')}
                    className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shrink-0 cursor-pointer"
                  >
                    + শিক্ষক যুক্ত করুন
                  </button>
                </div>
              )}

              {/* Centre Creation / Edit Form (All 7 Mandatory Fields) */}
              {showCentreCreateForm && (
                <form
                  onSubmit={handleSubmitCentre}
                  className="bg-slate-800/90 border border-emerald-400/50 rounded-2xl p-3.5 space-y-3 shadow-xl"
                >
                  <div className="flex items-center justify-between border-b border-slate-700/80 pb-2">
                    <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                      <i className={`fa-solid ${editingBranchId ? 'fa-pen-to-square' : 'fa-circle-plus'}`}></i>
                      {editingBranchId ? 'কেন্দ্রের তথ্য ও পাসওয়ার্ড আপডেট করুন' : 'নতুন কেন্দ্র তৈরি করুন (সব ঘর বাধ্যতামূলক)'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCancelEditCentre}
                      className="text-[10px] text-rose-300 hover:underline cursor-pointer"
                    >
                      বাতিল
                    </button>
                  </div>

                  {errorMsg && (
                    <div className="text-[11px] bg-rose-950/70 border border-rose-500/40 text-rose-200 px-2.5 py-1.5 rounded-xl">
                      {errorMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                        ১. কেন্দ্রের নাম <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="যেমন: পুরাতন সাতক্ষীরা মক্তব"
                        className="w-full bg-slate-950 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-400"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                        ২. কেন্দ্রের ঠিকানা <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="জামে মসজিদ প্রাঙ্গণ, সাতক্ষীরা"
                        className="w-full bg-slate-950 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-400"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                        ৩. পড়ার সময় <span className="text-rose-400">*</span>
                      </label>
                      <select
                        value={timeSlot}
                        onChange={(e) => setTimeSlot(e.target.value as TimeSlot)}
                        className="w-full bg-slate-950 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none"
                        required
                      >
                        <option value="সকাল">সকাল</option>
                        <option value="দুপুর">দুপুর</option>
                        <option value="বিকাল">বিকাল</option>
                        <option value="রাত">রাত</option>
                      </select>
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                          ৪. জিম্মাদারের নাম <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={jimmadarName}
                          onChange={(e) => setJimmadarName(e.target.value)}
                          placeholder="কেন্দ্রের জিম্মাদারের নাম লিখুন"
                          className="w-full bg-slate-950 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-400"
                          required
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-semibold text-amber-200 block mb-1">
                          জিম্মাদারের নাম্বার
                        </label>
                        <input
                          type="tel"
                          value={jimmadarPhone}
                          onChange={(e) => setJimmadarPhone(e.target.value)}
                          placeholder="জিম্মাদারের মোবাইল নাম্বার লিখুন (যেমন: 017...)"
                          className="w-full bg-slate-950 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-200 font-mono outline-none focus:border-amber-400"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                        ৫. শিক্ষকের নাম (সিলেক্ট করুন) <span className="text-rose-400">*</span>
                      </label>
                      <select
                        value={selectedTeacherId}
                        onChange={(e) => handleSelectCentreTeacher(e.target.value)}
                        className="w-full bg-slate-950 border border-amber-400/50 rounded-xl px-3 py-2 text-xs text-amber-200 font-bold outline-none"
                        disabled={teacherAccounts.length === 0}
                        required
                      >
                        {teacherAccounts.length === 0 ? (
                          <option value="">প্রথমে শিক্ষক যুক্ত করুন</option>
                        ) : (
                          <>
                            <option value="">-- যুক্ত শিক্ষক সিলেক্ট করুন --</option>
                            {teacherAccounts.map((tc) => {
                              const tcNorm = normalizeIdentifierClient(tc.phone || tc.identifier);
                              const alreadyAssignedBranch = safeBranches.find(
                                (b) =>
                                  b.id !== editingBranchId &&
                                  (normalizeIdentifierClient(centreCredsMap[b.id]?.identifier || '') === tcNorm ||
                                    normalizeIdentifierClient(b.teacherPhone || '') === tcNorm)
                              );
                              return (
                                <option
                                  key={tc.identifier}
                                  value={tc.identifier}
                                  disabled={Boolean(alreadyAssignedBranch)}
                                >
                                  {tc.name}{tc.qualification ? ` (${tc.qualification})` : ''} — {tc.phone || tc.identifier}
                                  {alreadyAssignedBranch ? ` [যুক্ত: ${alreadyAssignedBranch.name}]` : ''}
                                </option>
                              );
                            })}
                          </>
                        )}
                      </select>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                        ৬. কেন্দ্রের ইউজার আইডি (অটোমেটিক) <span className="text-rose-400">*</span>
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={
                          teacherAccounts.find((tc) => tc.identifier === selectedTeacherId)?.phone ||
                          teacherAccounts.find((tc) => tc.identifier === selectedTeacherId)?.identifier ||
                          ''
                        }
                        placeholder="শিক্ষক সিলেক্ট করলে অটো আসবে"
                        className="w-full bg-slate-900/90 border border-teal-500/40 rounded-xl px-3 py-2 text-xs text-teal-300 font-mono font-bold outline-none cursor-not-allowed"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="text-[11px] font-semibold text-amber-300 block mb-1">
                        ৭. কেন্দ্রের পাসওয়ার্ড তৈরি করে দিন <span className="text-rose-400">*</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showCentrePass ? 'text' : 'password'}
                          value={centrePassword}
                          onChange={(e) => setCentrePassword(e.target.value)}
                          placeholder="এই কেন্দ্রের লগইন পাসওয়ার্ড তৈরি করুন (যেমন: 123456)"
                          className="w-full bg-slate-950 border border-amber-400/50 focus:border-amber-300 rounded-xl px-3 py-2 pr-9 text-xs text-white font-mono outline-none"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowCentrePass(!showCentrePass)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-amber-300 cursor-pointer"
                        >
                          <i className={`fa-solid ${showCentrePass ? 'fa-eye-slash text-amber-400' : 'fa-eye'}`}></i>
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={teacherAccounts.length === 0 || submittingCentre}
                    className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-black py-2.5 rounded-xl text-xs shadow-lg cursor-pointer flex items-center justify-center gap-1.5"
                  >
                    <i className={`fa-solid ${submittingCentre ? 'fa-spinner fa-spin' : 'fa-check-double'}`}></i>
                    <span>
                      {submittingCentre
                        ? 'সংরক্ষণ হচ্ছে...'
                        : editingBranchId
                        ? 'সাবমিট ও পরিবর্তন সংরক্ষণ করুন'
                        : 'সাবমিট ও কেন্দ্র তৈরি করুন'}
                    </span>
                  </button>
                </form>
              )}

              {/* Centres List & Oversight */}
              <div>
                <h4 className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                  <i className="fa-solid fa-list-check text-amber-400"></i>
                  <span>কেন্দ্র তালিকা ও হিসাব ({toBnNum(safeBranches.length, isBn)}টি)</span>
                </h4>

                {safeBranches.length === 0 ? (
                  <div className="p-4 bg-slate-800/50 rounded-2xl border border-dashed border-emerald-500/30 text-center text-xs text-gray-400">
                    কোনো কেন্দ্র তৈরি করা হয়নি। উপরে <b>"নতুন কেন্দ্র তৈরি করুন"</b> বাটনে চাপ দিন।
                  </div>
                ) : (
                  <div className="space-y-2">
                    {safeBranches.map((b) => {
                      const bStats = oversight.byBranch[b.id] || {
                        students: 0,
                        fees: 0,
                        books: 0,
                        expenses: 0,
                      };
                      const centreCred = centreCredsMap[b.id];
                      const linkedTeacher = teacherAccounts.find(
                        (tc) =>
                          tc.identifier === normalizeIdentifierClient(centreCred?.identifier || b.teacherPhone || '') ||
                          tc.assignedBranchId === b.id
                      );
                      const displayUserId = centreCred?.identifier || b.teacherPhone || linkedTeacher?.identifier || '';
                      const displayPassword = centreCred?.password || linkedTeacher?.centreLogins?.[b.id]?.password || '';
                      const isBranchPwdVisible = Boolean(visiblePasswords[b.id]);
                      return (
                        <div
                          key={b.id}
                          className="p-3 bg-slate-800/90 hover:bg-slate-800 border border-emerald-500/20 rounded-2xl space-y-2 shadow"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <img
                                  src="/doc-logo.png"
                                  alt=""
                                  className="w-4 h-4 rounded-full object-contain bg-white border border-emerald-400/70 shrink-0"
                                />
                                <span className="text-xs font-bold text-white">{b.name}</span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                                  {b.timeSlot}
                                </span>
                              </div>
                              <p className="text-[11px] text-gray-300 mt-1 flex items-center gap-1">
                                <i className="fa-solid fa-location-dot text-amber-400 text-[10px]"></i>
                                <span>{b.location}</span>
                              </p>
                              {(b.jimmadarName || b.jimmadarPhone) && (
                                <p className="text-[11px] text-amber-200 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                  <i className="fa-solid fa-user-tie text-amber-400 text-[10px]"></i>
                                  <span>জিম্মাদার: {b.jimmadarName || '-'}</span>
                                  {b.jimmadarPhone && (
                                    <a
                                      href={toTelHref(b.jimmadarPhone)}
                                      className="inline-flex items-center gap-1 text-yellow-300 hover:underline font-mono"
                                      title={isBn ? 'সরাসরি কল করুন' : 'Call directly'}
                                    >
                                      <span>({toBnNum(b.jimmadarPhone, isBn)})</span>
                                    </a>
                                  )}
                                </p>
                              )}
                              {b.teacherName && (
                                <p className="text-[11px] text-emerald-200 mt-0.5 flex items-center gap-1.5 flex-wrap">
                                  <i className="fa-solid fa-chalkboard-user text-teal-400 text-[10px]"></i>
                                  <span>
                                    শিক্ষক: {b.teacherName}
                                    {(b.teacherQualification || linkedTeacher?.qualification)
                                      ? ` (${b.teacherQualification || linkedTeacher?.qualification})`
                                      : ''}
                                  </span>
                                  {b.teacherPhone && (
                                    <a
                                      href={toTelHref(b.teacherPhone)}
                                      className="inline-flex items-center gap-1 text-teal-300 hover:underline font-mono"
                                      title={isBn ? 'সরাসরি কল করুন' : 'Call directly'}
                                    >
                                      <span>({toBnNum(b.teacherPhone, isBn)})</span>
                                    </a>
                                  )}
                                </p>
                              )}
                              {(displayUserId || displayPassword) && (
                                <p className="text-[11px] text-teal-200 mt-0.5 flex items-center gap-2 flex-wrap">
                                  <span>
                                    ইউজার আইডি: <b className="font-mono text-amber-300">{displayUserId}</b>
                                  </span>
                                  {displayPassword && (
                                    <span className="flex items-center gap-1">
                                      পাসওয়ার্ড:{' '}
                                      <b className="font-mono text-teal-300">
                                        {isBranchPwdVisible ? displayPassword : '••••••'}
                                      </b>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setVisiblePasswords((prev) => ({
                                            ...prev,
                                            [b.id]: !prev[b.id],
                                          }))
                                        }
                                        className="text-gray-400 hover:text-amber-300 cursor-pointer"
                                      >
                                        <i className={`fa-solid ${isBranchPwdVisible ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                                      </button>
                                    </span>
                                  )}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditCentre(b)}
                                className="px-2 py-1 bg-amber-600/20 hover:bg-amber-600/40 border border-amber-500/40 text-amber-300 rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                <i className="fa-solid fa-pen-to-square"></i>
                              </button>
                              <button
                                type="button"
                                onClick={() => setBranchToDelete({ id: b.id, name: b.name })}
                                className="px-2 py-1 bg-rose-600/20 hover:bg-rose-600/40 border border-rose-500/40 text-rose-300 rounded-lg text-[11px] font-bold cursor-pointer"
                              >
                                <i className="fa-solid fa-trash-can"></i>
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-slate-700/60 text-center text-[10px]">
                            <div className="bg-slate-950/70 py-1 rounded-lg">
                              শিক্ষার্থী: <b className="text-emerald-300">{toBnNum(bStats.students, isBn)} জন</b>
                            </div>
                            <div className="bg-slate-950/70 py-1 rounded-lg">
                              বেতন: <b className="text-amber-300">{toBnCurrency(bStats.fees, isBn)}</b>
                            </div>
                            <div className="bg-slate-950/70 py-1 rounded-lg">
                              ব্যয়: <b className="text-rose-300">{toBnCurrency(bStats.expenses, isBn)}</b>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-900 border-t border-emerald-500/20 text-center">
          <button
            type="button"
            onClick={onClose}
            className="w-full bg-slate-800 hover:bg-slate-700 text-gray-300 font-bold py-2.5 rounded-xl text-xs transition cursor-pointer"
          >
            {t.close}
          </button>
        </div>

        {branchToDelete && isAdmin && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <div className="bg-slate-900 border border-rose-500/50 rounded-2xl p-4 max-w-xs w-full text-center space-y-3 shadow-2xl">
              <i className="fa-solid fa-triangle-exclamation text-rose-400 text-2xl"></i>
              <h4 className="text-sm font-bold text-white">"{branchToDelete.name}" কেন্দ্রটি মুছবেন?</h4>
              <p className="text-xs text-rose-200">এই কেন্দ্রের সকল তথ্য মুছে যাবে।</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setBranchToDelete(null)}
                  className="flex-1 py-2 bg-slate-800 text-gray-200 font-bold rounded-xl text-xs cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const deletedId = branchToDelete.id;
                    onDeleteBranch(deletedId);
                    // Unassign any teacher linked to this deleted centre
                    const remainingBranches = safeBranches.filter((b) => b.id !== deletedId);
                    const affected = teacherAccounts.filter((tc) => tc.assignedBranchId === deletedId);
                    for (const tc of affected) {
                      const nextBranchForTeacher =
                        remainingBranches.find(
                          (b) => normalizeIdentifierClient(b.teacherPhone || '') === tc.identifier
                        )?.id || 'all';
                      if (firebaseUser && isCloudAdmin) {
                        try {
                          await saveTeacherToFirestore(firebaseUser.uid, {
                            originalIdentifier: tc.identifier,
                            identifier: tc.identifier,
                            phone: tc.phone || tc.identifier,
                            name: tc.name,
                            address: tc.address || '',
                            qualification: tc.qualification || '',
                            password: '',
                            assignedBranchId: nextBranchForTeacher,
                            teacherEmail: tc.teacherEmail,
                            isActive: tc.isActive !== false,
                            profileOnly: true,
                          });
                        } catch {}
                      }
                      try {
                        const res = await fetch(getApiUrl('/api/admin/teachers/save'), {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            adminAuth: { identifier: account.identifier, password: account.password },
                            teacher: {
                              originalIdentifier: tc.identifier,
                              identifier: tc.identifier,
                              phone: tc.phone || tc.identifier,
                              address: tc.address || '',
                              qualification: tc.qualification || '',
                              password: '',
                              name: tc.name,
                              assignedBranchId: nextBranchForTeacher,
                              isActive: tc.isActive !== false,
                            },
                          }),
                        });
                        const json = await res.json();
                        if (res.ok && json.success && !(firebaseUser && isCloudAdmin)) {
                          setAccountsList(json.accounts || []);
                        }
                      } catch {}
                    }
                    if (firebaseUser && isCloudAdmin) {
                      try {
                        const [fsTeachers, freshCreds] = await Promise.all([
                          fetchTeachersFromFirestore(),
                          fetchCentreCredentialsMapFromFirestore(remainingBranches.map((b) => b.id)),
                        ]);
                        setAccountsList(fsTeachers);
                        setCentreCredsMap(freshCreds);
                      } catch {}
                    }
                    if (editingBranchId === deletedId) {
                      handleCancelEditCentre();
                    }
                    setBranchToDelete(null);
                  }}
                  className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs cursor-pointer"
                >
                  মুছে ফেলুন
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
