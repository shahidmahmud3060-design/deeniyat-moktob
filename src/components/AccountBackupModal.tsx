import React, { useState, useEffect } from 'react';
import { MaktabDataStore, UserAccount } from '../types';
import {
  syncWithCloudServer,
  fetchFromServer,
  toBnNum,
  toBnCurrency,
  DIRECTOR_NAME,
  DIRECTOR_PHONE,
  DEVELOPER_NAME,
  DEVELOPER_PHONE,
  normalizeMaktabData,
  saveToStorage,
  getApiUrl,
  normalizeIdentifierClient,
  clearLocalSessionData,
  scopeStoreByAccount,
  getAccountBranchIds,
} from '../utils/storage';
import { PhoneActionTrigger } from './PhoneActionTrigger';
import { ADMIN_EMAIL } from '../firebase';
import { useFirebase } from '../contexts/FirebaseContext';
import {
  claimCentreViaFirestore,
  clearUserSessionMembershipsFromFirestore,
  forceRefreshStoreFromFirestore,
} from '../services/firestoreSync';
import { translations, Language } from '../utils/translations';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { SecuritySettingsPanel } from './SecuritySettingsPanel';
import { DeviceSecurityConfig, getSecurityConfig } from '../utils/appSecurity';
import {
  flushOfflineSyncQueue,
  getSyncStatusSnapshot,
  subscribeSyncStatus,
  SyncStatusSnapshot,
} from '../services/offlineSyncQueue';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface AccountBackupModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: MaktabDataStore;
  account: UserAccount;
  onUpdateAccount: (acc: UserAccount) => void;
  onRestoreData: (restoredData: MaktabDataStore) => void;
  onLoginSuccess?: (acc: UserAccount, serverData: MaktabDataStore | null) => void;
  onOpenBranchAccounts?: () => void;
  onReturnToAdmin?: () => void;
  onSecurityConfigChanged?: (cfg: DeviceSecurityConfig | null) => void;
  onLockAppNow?: () => void;
  language?: Language;
}

export const AccountBackupModal: React.FC<AccountBackupModalProps> = ({
  isOpen,
  onClose,
  data,
  account,
  onUpdateAccount,
  onRestoreData,
  onLoginSuccess,
  onReturnToAdmin,
  onSecurityConfigChanged,
  onLockAppNow,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];
  const isOnline = useOnlineStatus();
  const [syncStatus, setSyncStatus] = useState<SyncStatusSnapshot>(() => getSyncStatusSnapshot());
  const [flushingBackup, setFlushingBackup] = useState(false);

  useEffect(() => {
    return subscribeSyncStatus(setSyncStatus);
  }, []);

  // Clean unified tabs — Admin gets Account & App/APK tabs; Teacher sees unified Account view
  const [activeTab, setActiveTab] = useState<'account' | 'source_apk'>('account');

  // Login form state (only used when logged out)
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Admin Panel: Own Admin credentials update
  const [loadingAdminCreds, setLoadingAdminCreds] = useState(false);
  const [showAdminCredForm, setShowAdminCredForm] = useState(false);
  const [adminNewName, setAdminNewName] = useState(account.name || '');
  const [adminNewId, setAdminNewId] = useState(account.identifier || '');
  const [adminNewPass, setAdminNewPass] = useState(account.password || '');

  // ZIP / HTML / PWA / PWABuilder state
  const [isDownloadingZip, setIsDownloadingZip] = useState(false);
  const [zipSuccess, setZipSuccess] = useState(false);
  const { isInstallable: pwaCanInstall, isInstalled: pwaInstalled, isIOS, install: triggerPwaInstall } = usePWAInstall();
  const [pwaPackageId, setPwaPackageId] = useState('com.deeniyat.maktab.satkhira');
  const [pwaFingerprint, setPwaFingerprint] = useState('');
  const [pwaRawAssetLinks, setPwaRawAssetLinks] = useState('');
  const [savingAssetLinks, setSavingAssetLinks] = useState(false);

  // In-app confirmations & Security Lock drawer toggle
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState(false);
  const [showSecurityPanel, setShowSecurityPanel] = useState(false);
  const [securityConfig, setSecurityConfig] = useState<DeviceSecurityConfig | null>(() => getSecurityConfig());

  useEffect(() => {
    if (isOpen) {
      setSecurityConfig(getSecurityConfig());
    }
  }, [isOpen]);

  const { firebaseUser, isCloudConnected, isCloudAdmin, signInGoogle, signOutGoogle, cloudAuthError, clearCloudAuthError } = useFirebase();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showCloudVerifyFallback, setShowCloudVerifyFallback] = useState(false);

  const hasLocalAuth = Boolean(account?.isLoggedIn && account?.identifier);
  const isLoggedIn = Boolean(isCloudConnected && hasLocalAuth);
  const isAdmin = isLoggedIn && account?.role === 'admin';
  const isImpersonating = Boolean(account?.impersonatedFromAdmin);

  const handleGoogleCloudLogin = async () => {
    setGoogleLoading(true);
    setMsg(null);
    clearCloudAuthError();
    try {
      const user = await signInGoogle();
      if (user.email && user.email.trim().toLowerCase() === ADMIN_EMAIL) {
        setShowCloudVerifyFallback(false);
        setMsg({
          type: 'success',
          text: 'Google দিয়ে প্রধান অ্যাডমিন হিসেবে ফায়ারবেস ক্লাউডে যুক্ত হয়েছেন! সকল কেন্দ্র ও হিসাব লাইভ সিঙ্ক হচ্ছে।',
        });
      } else {
        setMsg({
          type: 'success',
          text: `Google (${user.email}) দিয়ে ক্লাউডে যুক্ত হয়েছেন! নির্ধারিত কেন্দ্র যুক্ত করতে আপনার আইডি ও পাসওয়ার্ড দিন।`,
        });
      }
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (errMsg.includes('popup-closed-by-user') || errMsg.includes('cancelled-popup-request')) {
        setMsg({ type: 'error', text: 'Google লগইন বাতিল করা হয়েছে।' });
      } else {
        setMsg({ type: 'error', text: errMsg || 'Google সাইন-ইন সম্পন্ন করা যায়নি। পপ-আপ ব্লক করা থাকলে অনুমোদন দিন।' });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  // Used when a teacher on another phone/link types ID+Password and local backend doesn't have them yet
  const handleGoogleVerifyWithTypedCreds = async () => {
    const cleanId = normalizeIdentifierClient(identifier);
    const cleanPass = password.trim();
    if (!cleanId || !cleanPass) {
      setMsg({ type: 'error', text: 'অনুগ্রহ করে আগে আপনার ইউজার আইডি ও পাসওয়ার্ড লিখুন।' });
      return;
    }
    setGoogleLoading(true);
    setMsg(null);
    clearCloudAuthError();
    try {
      const user = await signInGoogle();
      if (user.email && user.email.trim().toLowerCase() === ADMIN_EMAIL) {
        setShowCloudVerifyFallback(false);
        setMsg({
          type: 'success',
          text: 'Google দিয়ে প্রধান অ্যাডমিন হিসেবে ফায়ারবেস ক্লাউডে লগইন হয়েছে!',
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
      } else {
        onUpdateAccount(loggedInAccount);
        if (cloudStore) {
          const scoped = scopeStoreByAccount({ ...cloudStore, account: loggedInAccount });
          onRestoreData(scoped);
          saveToStorage(scoped);
        }
      }
      setIdentifier('');
      setPassword('');
      setShowCloudVerifyFallback(false);
      setMsg({
        type: 'success',
        text: `ইমেইল (${user.email}) ও ক্লাউড যাচাইয়ের মাধ্যমে "${claimed.branchName}" কেন্দ্রে সফলভাবে লগইন হয়েছে!`,
      });
    } catch (err: any) {
      const errMsg = String(err?.message || '');
      if (errMsg.includes('popup-closed-by-user') || errMsg.includes('cancelled-popup-request')) {
        setMsg({ type: 'error', text: 'Google সাইন-ইন বাতিল করা হয়েছে।' });
      } else {
        setMsg({
          type: 'error',
          text: err?.message || 'ক্লাউড যাচাই সম্পন্ন করা যায়নি। সঠিক আইডি ও পাসওয়ার্ড দিয়ে আবার চেষ্টা করুন।',
        });
      }
    } finally {
      setGoogleLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      setMsg(null);
      setShowCloudVerifyFallback(false);
      setConfirmLogoutOpen(false);
      return;
    }
    if (!isAdmin && activeTab === 'source_apk') {
      setActiveTab('account');
    }
    if (isAdmin) {
      setAdminNewName(account.name || 'প্রধান অ্যাডমিন');
      setAdminNewId(account.identifier || '');
      setAdminNewPass(account.password || '');
      fetch(getApiUrl('/api/pwa-assetlinks'))
        .then((r) => r.json())
        .then((res) => {
          if (res?.success) {
            if (res.packageName) setPwaPackageId(res.packageName);
            if (Array.isArray(res.fingerprints) && res.fingerprints.length > 0) {
              setPwaFingerprint(res.fingerprints.join(', '));
            }
          }
        })
        .catch(() => {});
    }
  }, [isOpen, isAdmin, isLoggedIn, isCloudConnected, account.identifier, firebaseUser?.uid]);

  if (!isOpen) return null;

  const appUrl = window.location.origin;

  const copyAppUrl = () => {
    try {
      navigator.clipboard.writeText(appUrl);
    } catch {}
    setMsg({ type: 'success', text: isBn ? 'অ্যাপ লিংক সফলভাবে কপি করা হয়েছে!' : 'App link copied!' });
  };

  const copyTextValue = (val: string, label: string) => {
    try {
      navigator.clipboard.writeText(val);
    } catch {}
    setMsg({ type: 'success', text: `${label} কপি করা হয়েছে!` });
  };

  const handleDownloadManifestJson = async () => {
    try {
      const res = await fetch(getApiUrl('/manifest.webmanifest'));
      const text = await res.text();
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'manifest.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setMsg({ type: 'success', text: 'manifest.json ফাইল সফলভাবে ডাউনলোড হয়েছে!' });
    } catch {
      setMsg({ type: 'error', text: 'manifest.json ডাউনলোড করা যায়নি।' });
    }
  };

  const handleSaveAssetLinks = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingAssetLinks(true);
    setMsg(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/pwa-assetlinks/save'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminAuth: { identifier: account.identifier, password: account.password },
          packageName: pwaPackageId.trim(),
          fingerprint: pwaFingerprint.trim(),
          rawAssetLinksJson: pwaRawAssetLinks.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        if (json.packageName) setPwaPackageId(json.packageName);
        if (Array.isArray(json.fingerprints)) setPwaFingerprint(json.fingerprints.join(', '));
        setPwaRawAssetLinks('');
        setMsg({
          type: 'success',
          text: 'PWABuilder Asset Links সফলভাবে সংরক্ষিত হয়েছে! এখন আপনার তৈরি করা Android APK ফুল-স্ক্রিনে চলবে।',
        });
      } else {
        setMsg({ type: 'error', text: json.error || 'Asset Links সংরক্ষণ করা যায়নি।' });
      }
    } catch {
      setMsg({ type: 'error', text: 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।' });
    } finally {
      setSavingAssetLinks(false);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = normalizeIdentifierClient(identifier);
    const cleanPass = password.trim();

    if (!cleanId) {
      setMsg({ type: 'error', text: 'অনুগ্রহ করে ইউজার আইডি বা মোবাইল নম্বর দিন।' });
      return;
    }
    if (!cleanPass) {
      setMsg({ type: 'error', text: 'অনুগ্রহ করে পাসওয়ার্ড অথবা পিন (PIN) দিন।' });
      return;
    }

    setLoading(true);
    setMsg(null);
    setShowCloudVerifyFallback(false);

    try {
      const existingIds = account?.role === 'teacher' && account?.isLoggedIn ? getAccountBranchIds(account) : [];

      // Primary Cloud Auth Path for Teachers already signed in with Google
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
        } else {
          onUpdateAccount(loggedInAccount);
          if (cloudStore) {
            const scoped = scopeStoreByAccount({ ...cloudStore, account: loggedInAccount });
            onRestoreData(scoped);
            saveToStorage(scoped);
          }
        }
        setIdentifier('');
        setPassword('');
        setMsg({
          type: 'success',
          text: `"${claimed.branchName}" কেন্দ্রে সফলভাবে লগইন ও যুক্ত হয়েছে! (মোট যুক্ত কেন্দ্র: ${toBnNum(unionedIds.length, isBn)}টি)`,
        });
        return;
      }

      const res = await fetch(getApiUrl('/api/account/login'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: cleanId,
          password: cleanPass,
        }),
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
        } else {
          onUpdateAccount(loggedInAccount);
          if (serverStore) {
            const nextStore = { ...serverStore, account: loggedInAccount };
            onRestoreData(nextStore);
            saveToStorage(nextStore);
          }
        }

        setIdentifier('');
        setPassword('');
        setMsg({
          type: 'success',
          text:
            loggedInAccount.role === 'teacher'
              ? `"${loggedInAccount.name}" অ্যাকাউন্টে সফলভাবে লগইন ও কেন্দ্র যুক্ত হয়েছে!`
              : 'সফলভাবে অ্যাডমিন প্যানেলে লগইন হয়েছে!',
        });
      } else {
        if (!firebaseUser && result?.code === 'ACCOUNT_NOT_FOUND') {
          setShowCloudVerifyFallback(true);
        }
        setMsg({
          type: 'error',
          text: result.error || 'ভুল ইউজার আইডি বা পাসওয়ার্ড! সঠিক তথ্য দিন।',
        });
      }
    } catch (err: any) {
      if (!firebaseUser) {
        setShowCloudVerifyFallback(true);
      }
      setMsg({
        type: 'error',
        text: err?.message || 'সার্ভারের সাথে সংযোগ করা যায়নি। ইন্টারনেট সংযোগ চালু রেখে পুনরায় চেষ্টা করুন।',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleFlushOfflineBackup = async () => {
    if (!isOnline) {
      setMsg({
        type: 'error',
        text: 'আপনার ফোনে এখন ইন্টারনেট সংযোগ নেই। ইন্টারনেট চালু হওয়ার সাথে সাথেই স্বয়ংক্রিয়ভাবে ব্যাকআপ সম্পন্ন হবে।',
      });
      return;
    }
    setFlushingBackup(true);
    setMsg(null);
    try {
      const res = await flushOfflineSyncQueue({
        firebaseUser,
        isAdmin,
        isCloudAdmin,
        currentStore: data,
        force: true,
      });
      if (res.ok) {
        setMsg({
          type: 'success',
          text:
            res.syncedCount > 0
              ? `✓ অফলাইনে থাকা ${toBnNum(res.syncedCount, isBn)}টি তথ্য ও ব্যাকআপ ক্লাউডে সফলভাবে সংরক্ষিত হয়েছে!`
              : '✓ আপনার সকল হিসাব ও ডাটা ক্লাউডে সম্পূর্ণ হালনাগাদ আছে!',
        });
      } else {
        setMsg({
          type: 'error',
          text: 'কিছু তথ্য এখনো সিঙ্ক হতে বাকি আছে। অনুগ্রহ করে ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।',
        });
      }
    } finally {
      setFlushingBackup(false);
    }
  };

  const handleManualSyncNow = async () => {
    if (!isOnline) {
      setMsg({
        type: 'error',
        text: 'এখন ইন্টারনেট সংযোগ নেই। অফলাইন মোডে সকল কাজ ডিভাইসে সেভ আছে — ইন্টারনেট চালু হলেই অটো ব্যাকআপ হয়ে যাবে।',
      });
      return;
    }
    setLoading(true);
    setMsg(null);
    try {
      if (firebaseUser) {
        await flushOfflineSyncQueue({
          firebaseUser,
          isAdmin,
          isCloudAdmin,
          currentStore: data,
        });
        const freshCloud = await forceRefreshStoreFromFirestore(firebaseUser);
        const updatedAcc: UserAccount = {
          ...account,
          lastSyncedAt: new Date().toISOString(),
        };
        const nextStore = scopeStoreByAccount({
          ...normalizeMaktabData(freshCloud),
          account: updatedAcc,
        });
        onRestoreData(nextStore);
        saveToStorage(nextStore);
        setMsg({
          type: 'success',
          text: 'ফায়ারবেস ক্লাউড থেকে সর্বশেষ লাইভ তথ্য সফলভাবে রিফ্রেশ ও সিঙ্ক হয়েছে (কোনো মুছে ফেলা তথ্য আর ফিরবে না)!',
        });
        return;
      }

      // Express fallback when Google Firebase is not connected
      const serverData = await fetchFromServer(account);
      let latestStore = data;
      if (serverData) {
        latestStore = normalizeMaktabData(serverData);
      }

      const updatedAcc: UserAccount = {
        ...account,
        lastSyncedAt: new Date().toISOString(),
      };
      latestStore = { ...latestStore, account: updatedAcc };

      const syncResult = await syncWithCloudServer(latestStore);
      if (syncResult.success) {
        onRestoreData(latestStore);
        saveToStorage(latestStore);
        setMsg({
          type: 'success',
          text: 'ক্লাউড সার্ভারের সাথে সকল তথ্য সফলভাবে সিঙ্ক ও আপডেট সম্পন্ন হয়েছে!',
        });
      } else {
        setMsg({
          type: 'error',
          text: 'ক্লাউডে সিঙ্ক করা সম্ভব হয়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।',
        });
      }
    } catch {
      setMsg({ type: 'error', text: 'সার্ভার সংযোগে সমস্যা হয়েছে।' });
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateAdminCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    const newId = normalizeIdentifierClient(adminNewId);
    const newPass = adminNewPass.trim();
    const newName = adminNewName.trim();

    if (!newId || !newPass || !newName) {
      setMsg({ type: 'error', text: 'অ্যাডমিনের নাম, আইডি এবং পাসওয়ার্ড খালি রাখা যাবে না।' });
      return;
    }

    setLoadingAdminCreds(true);
    setMsg(null);
    try {
      const res = await fetch(getApiUrl('/api/admin/update-credentials'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminAuth: { identifier: account.identifier, password: account.password },
          newIdentifier: newId,
          newPassword: newPass,
          newName,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.account) {
        onUpdateAccount(json.account);
        setShowAdminCredForm(false);
        setMsg({
          type: 'success',
          text: `অ্যাডমিন লগইন তথ্য সফলভাবে আপডেট হয়েছে! নতুন আইডি: ${json.account.identifier}`,
        });
      } else {
        setMsg({ type: 'error', text: json.error || 'অ্যাডমিন তথ্য আপডেট করা যায়নি।' });
      }
    } catch {
      setMsg({ type: 'error', text: 'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে।' });
    } finally {
      setLoadingAdminCreds(false);
    }
  };

  const handleDownloadSourceZip = async () => {
    setIsDownloadingZip(true);
    setZipSuccess(false);
    try {
      const response = await fetch(getApiUrl('/api/download-source-zip'));
      if (!response.ok) throw new Error('Download failed');

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'deeniyat-maktab-satkhira-source-code.zip';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setZipSuccess(true);
      setTimeout(() => setZipSuccess(false), 6000);
    } catch {
      window.location.href = getApiUrl('/api/download-source-zip');
    } finally {
      setIsDownloadingZip(false);
    }
  };

  const handleInstallPWA = async () => {
    if (pwaCanInstall) {
      const ok = await triggerPwaInstall();
      if (ok) {
        setMsg({
          type: 'success',
          text: isBn ? 'অ্যাপটি সফলভাবে ফোনে ইনস্টল সম্পন্ন হয়েছে!' : 'App installed successfully!',
        });
      }
    } else if (pwaInstalled) {
      setMsg({
        type: 'success',
        text: isBn ? 'অ্যাপটি ইতোমধ্যেই আপনার ডিভাইসে ইনস্টল করা আছে।' : 'App is already installed.',
      });
    } else if (isIOS) {
      setMsg({
        type: 'success',
        text: isBn
          ? 'আইফোনে Safari ব্রাউজারের Share বাটনে চাপ দিয়ে "Add to Home Screen" নির্বাচন করুন।'
          : 'Tap Share in Safari and select "Add to Home Screen".',
      });
    } else {
      setMsg({
        type: 'success',
        text: isBn
          ? 'সরাসরি Google Chrome ব্রাউজারে Shared/পাবলিক অ্যাপ লিংকটি খুলে ৩-ডট (⋮) মেনু থেকে "Install app" বা "Add to Home screen" চাপুন।'
          : 'Open the app directly in Google Chrome (not an in-app tab) and tap "Install app" from the ⋮ menu.',
      });
    }
  };

  const executeLogout = async () => {
    if (firebaseUser) {
      if (!isCloudAdmin) {
        await clearUserSessionMembershipsFromFirestore(firebaseUser).catch(() => {});
      }
      await signOutGoogle().catch(() => {});
    }
    clearLocalSessionData();
    const emptyAcc: UserAccount = {
      identifier: '',
      password: '',
      name: '',
      role: undefined,
      assignedBranchId: undefined,
      isLoggedIn: false,
    };
    const emptyStore = { ...normalizeMaktabData(null), account: emptyAcc };
    onRestoreData(emptyStore);
    onUpdateAccount(emptyAcc);
    setIdentifier('');
    setPassword('');
    setConfirmLogoutOpen(false);
    setActiveTab('account');
    setMsg({ type: 'success', text: 'সফলভাবে লগআউট সম্পন্ন হয়েছে।' });
  };

  const branchCount = data.branches?.length || 0;
  const studentCount = data.students?.length || 0;
  const totalFees = (data.feePayments || []).reduce((s, f) => s + (f.amount || 0), 0);
  const totalExpenses = (data.expenses || []).reduce((s, e) => s + (e.amount || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-md">
      <div className={`${isAdmin ? 'bg-amber-950/95 border-amber-400/60' : 'bg-rose-950/95 border-pink-400/50'} border-2 rounded-3xl w-full max-w-xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-white`}>

        {/* HEADER */}
        <div className={`p-4 sm:p-5 bg-gradient-to-r ${
          isAdmin
            ? 'from-amber-800 via-yellow-700 to-amber-900 border-b border-yellow-300/45'
            : 'from-pink-700 via-rose-700 to-amber-700 border-b border-yellow-300/40'
        } flex items-center justify-between sticky top-0 z-20`}>
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-lg shadow border ${
              isAdmin
                ? 'bg-yellow-300/20 border-yellow-300/60 text-yellow-200'
                : 'bg-pink-400/20 border-yellow-300/50 text-yellow-200'
            }`}>
              <i className={`fa-solid ${isAdmin ? 'fa-shield-halved' : 'fa-user-check'}`}></i>
            </div>
            <div>
              <h3 className="font-black text-base sm:text-lg text-white tracking-wide">
                {isAdmin ? 'প্রশাসনিক অ্যাডমিন প্যানেল' : 'লগইন / অ্যাকাউন্ট'}
              </h3>
              <p className={`text-xs font-medium mt-0.5 ${isAdmin ? 'text-yellow-100' : 'text-pink-100'}`}>
                {isLoggedIn
                  ? `${account.name || (isAdmin ? account.identifier : 'শিক্ষক অ্যাকাউন্ট')}`
                  : 'আইডি ও পাসওয়ার্ড দিয়ে লগইন করুন'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-2xl bg-rose-600/80 hover:bg-rose-500 border border-white/25 flex items-center justify-center text-white transition cursor-pointer shadow"
            title="বন্ধ করুন"
          >
            <i className="fa-solid fa-xmark text-base"></i>
          </button>
        </div>

        {/* NAVIGATION TABS — Admin only (Account Panel & App/APK) */}
        {isCloudConnected && isLoggedIn && isAdmin && (
          <div className="px-4 sm:px-5 pt-3.5">
            <div className="grid grid-cols-2 gap-2 bg-amber-900/60 p-1.5 rounded-2xl border border-yellow-400/35">
              <button
                type="button"
                onClick={() => setActiveTab('account')}
                className={`py-2.5 px-2 rounded-xl font-black text-xs sm:text-sm transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'account'
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 shadow border border-yellow-200'
                    : 'bg-amber-800/70 text-yellow-100 hover:bg-amber-700/80 border border-amber-500/30'
                }`}
              >
                <i className={`fa-solid fa-user-shield text-xs sm:text-sm ${activeTab === 'account' ? 'text-amber-950' : 'text-yellow-300'}`}></i>
                <span>অ্যাডমিন প্যানেল</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('source_apk')}
                className={`py-2.5 px-2 rounded-xl font-black text-xs sm:text-sm transition flex items-center justify-center gap-1.5 cursor-pointer ${
                  activeTab === 'source_apk'
                    ? 'bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 shadow border border-yellow-200'
                    : 'bg-amber-800/70 text-yellow-100 hover:bg-amber-700/80 border border-amber-500/30'
                }`}
              >
                <i className={`fa-solid fa-mobile-screen-button text-xs sm:text-sm ${activeTab === 'source_apk' ? 'text-amber-950' : 'text-yellow-300'}`}></i>
                <span>অ্যাপ ও APK</span>
              </button>
            </div>
          </div>
        )}

        {/* BODY CONTENT */}
        <div className="p-4 sm:p-5 space-y-4">
          {msg && (
            <div
              className={`p-3.5 rounded-2xl text-xs sm:text-sm font-bold flex items-start gap-2.5 border shadow ${
                msg.type === 'success'
                  ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                  : 'bg-rose-950/90 border-rose-500 text-rose-200'
              }`}
            >
              <i
                className={`fa-solid mt-0.5 text-base shrink-0 ${
                  msg.type === 'success' ? 'fa-circle-check text-emerald-400' : 'fa-circle-exclamation text-rose-400'
                }`}
              ></i>
              <span className="leading-relaxed">{msg.text}</span>
            </div>
          )}

          {hasLocalAuth && !isCloudConnected ? (
            <div className="bg-gradient-to-br from-emerald-950/90 via-slate-900 to-teal-950/80 border-2 border-emerald-400/50 rounded-3xl p-6 text-center space-y-4 shadow-xl">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 text-2xl shadow">
                <i className="fa-brands fa-google"></i>
              </div>
              <div className="space-y-1.5">
                <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/40">
                  ধাপ ২ / ২ — জিমেইল যাচাই
                </span>
                <h4 className="text-base font-black text-white">
                  এখন আপনার জিমেইল (Gmail) দিয়ে ক্লাউড চালু করুন
                </h4>
                <p className="text-xs text-gray-300 leading-relaxed">
                  ইউজার আইডি ও পাসওয়ার্ড যাচাই সম্পন্ন হয়েছে। এবার নির্ধারিত জিমেইল (Google ইমেইল) দিয়ে সাইন-ইন করলেই সকল হিসাব চালু হবে।
                </p>
              </div>
              {cloudAuthError && (
                <div className="p-3 rounded-xl bg-rose-950 border border-rose-500 text-rose-200 text-xs font-bold text-left">
                  {cloudAuthError}
                </div>
              )}
              <button
                type="button"
                onClick={handleGoogleCloudLogin}
                disabled={googleLoading}
                className="w-full py-3.5 px-4 bg-white hover:bg-gray-100 text-slate-900 font-black text-sm rounded-2xl shadow-lg flex items-center justify-center gap-2 transition active:scale-98 cursor-pointer"
              >
                <i className={`fa-brands fa-google text-emerald-600 text-base ${googleLoading ? 'fa-spin' : ''}`}></i>
                <span>{googleLoading ? 'জিমেইল যাচাই হচ্ছে...' : 'জিমেইল (Google) দিয়ে লগইন সম্পন্ন করুন'}</span>
              </button>
            </div>
          ) : (
          <>
          {/* ========================================================
              TAB 1: SINGLE UNIFIED ACCOUNT & ADMIN PANEL
              ======================================================== */}
          {(!isLoggedIn || activeTab === 'account') && (
            <div className="space-y-4">
              {!isLoggedIn ? (
                /* UNIFIED PREMIUM LOGIN CARD */
                <div className="bg-slate-800/70 border border-emerald-500/30 rounded-3xl p-5 space-y-4 shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-700/80 pb-3">
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white text-lg shadow-lg">
                        <i className="fa-solid fa-right-to-bracket"></i>
                      </div>
                      <div>
                        <h4 className="text-base font-black text-white">অ্যাকাউন্ট লগইন</h4>
                        <p className="text-xs text-emerald-300">প্রথমে আপনার ইউজার আইডি ও পাসওয়ার্ড দিয়ে লগইন করুন</p>
                      </div>
                    </div>
                  </div>

                  {isCloudConnected && (
                    <div className="px-3 py-2 bg-emerald-950/70 border border-emerald-400/40 rounded-xl flex items-center justify-between gap-2 text-xs text-emerald-200 font-bold">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                        <span>Google ক্লাউড যুক্ত:</span>
                      </span>
                      <span className="text-amber-200 truncate font-mono">{firebaseUser?.email}</span>
                    </div>
                  )}

                  <form onSubmit={handleLoginSubmit} className="space-y-4">
                    <div>
                      <label className="text-xs sm:text-sm font-bold text-emerald-200 flex items-center gap-1.5 mb-1.5">
                        <i className="fa-solid fa-user text-amber-400"></i>
                        <span>ইউজার আইডি বা মোবাইল নম্বর</span>
                      </label>
                      <input
                        type="text"
                        value={identifier}
                        onChange={(e) => {
                          setIdentifier(e.target.value);
                          setShowCloudVerifyFallback(false);
                        }}
                        placeholder="ইউজার আইডি বা মোবাইল নম্বর দিন"
                        className="w-full bg-slate-950 border border-emerald-500/50 focus:border-emerald-400 rounded-2xl px-4 py-3 text-sm sm:text-base text-white font-bold placeholder-gray-500 outline-none transition font-mono"
                        required
                      />
                    </div>

                    <div>
                      <label className="text-xs sm:text-sm font-bold text-emerald-200 flex items-center gap-1.5 mb-1.5">
                        <i className="fa-solid fa-lock text-amber-400"></i>
                        <span>পাসওয়ার্ড বা পিন</span>
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            setShowCloudVerifyFallback(false);
                          }}
                          placeholder="আপনার গোপন পাসওয়ার্ড দিন"
                          className="w-full bg-slate-950 border border-emerald-500/50 focus:border-emerald-400 rounded-2xl px-4 py-3 pr-12 text-sm sm:text-base text-white font-bold placeholder-gray-500 outline-none transition font-mono"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 px-2 py-1 text-gray-300 hover:text-amber-300 cursor-pointer"
                          title={showPassword ? 'লুকান' : 'দেখুন'}
                        >
                          <i className={`fa-solid ${showPassword ? 'fa-eye-slash text-amber-400' : 'fa-eye'}`}></i>
                        </button>
                      </div>
                    </div>

                    {showCloudVerifyFallback && !isCloudConnected && (
                      <div className="p-3.5 bg-amber-950/70 border border-amber-400/50 rounded-2xl space-y-2">
                        <p className="text-[11px] text-amber-100 leading-relaxed font-bold">
                          অন্য ফোন বা শেয়ার করা লিংক থেকে প্রথমবার ক্লাউড ডাটা আনতে আপনার টাইপ করা আইডি ও পাসওয়ার্ডসহ ইমেইল (Google) যাচাই করুন:
                        </p>
                        <button
                          type="button"
                          onClick={handleGoogleVerifyWithTypedCreds}
                          disabled={googleLoading}
                          className="w-full py-2.5 px-3 bg-white hover:bg-gray-100 text-slate-900 font-black text-xs rounded-xl shadow flex items-center justify-center gap-2 transition active:scale-98 cursor-pointer"
                        >
                          <i className={`fa-brands fa-google text-emerald-600 ${googleLoading ? 'fa-spin' : ''}`}></i>
                          <span>
                            {googleLoading
                              ? 'যাচাই ও সেটআপ হচ্ছে...'
                              : 'ইমেইল (Google) দিয়ে ক্লাউড যাচাই ও লগইন করুন'}
                          </span>
                        </button>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full py-3.5 bg-gradient-to-r from-pink-600 via-rose-600 to-amber-500 hover:from-pink-500 hover:via-rose-500 hover:to-amber-400 text-white font-black text-sm sm:text-base rounded-2xl shadow-xl flex items-center justify-center gap-2 active:scale-98 transition cursor-pointer"
                    >
                      <i className={`fa-solid ${loading ? 'fa-spinner fa-spin' : 'fa-right-to-bracket'}`}></i>
                      <span>{loading ? 'যাচাই হচ্ছে...' : 'লগইন করুন (পরবর্তী ধাপে জিমেইল)'}</span>
                    </button>
                  </form>
                </div>
              ) : (
                /* SINGLE UNIFIED LOGGED-IN ACCOUNT VIEW */
                <>
                  <div className={`bg-gradient-to-br ${
                    isAdmin
                      ? 'from-amber-900/95 via-amber-950 to-yellow-950/90 border border-yellow-400/50'
                      : 'from-pink-900/90 via-rose-950 to-amber-950/85 border border-pink-400/50'
                  } rounded-3xl p-5 space-y-4 shadow-xl`}>
                    {/* Profile Header */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3.5">
                        <div className={`w-14 h-14 rounded-2xl flex items-center justify-center text-2xl shadow-lg border ${
                          isAdmin
                            ? 'bg-yellow-400/20 border-yellow-300/60 text-yellow-300'
                            : 'bg-pink-400/20 border-yellow-300/60 text-yellow-200'
                        }`}>
                          <i className={`fa-solid ${isAdmin ? 'fa-user-shield' : 'fa-chalkboard-user'}`}></i>
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-[11px] px-2.5 py-0.5 rounded-full font-black border ${
                              isAdmin
                                ? 'bg-yellow-400/20 text-yellow-200 border-yellow-400/50'
                                : 'bg-pink-500/25 text-pink-100 border-pink-300/50'
                            }`}>
                              {isAdmin ? '🛡️ প্রধান অ্যাডমিন' : '👨‍🏫 শিক্ষক অ্যাকাউন্ট'}
                            </span>
                            <span className={`text-[11px] font-bold flex items-center gap-1.5 ${isAdmin ? 'text-yellow-200' : 'text-amber-200'}`}>
                              <span className={`w-2 h-2 rounded-full ${isCloudConnected ? 'bg-emerald-400' : 'bg-amber-400'}`}></span>
                              {isCloudConnected ? 'ফায়ারবেস ক্লাউড লাইভ' : 'লোকাল সেশন'}
                            </span>
                          </div>
                          <h4 className="text-base sm:text-lg font-black text-white mt-1">
                            {account.name || (isAdmin ? account.identifier : 'শিক্ষক')}
                          </h4>
                          {isAdmin && (
                            <p className="text-xs text-yellow-100/85 font-mono">
                              আইডি: <span className="text-yellow-300 font-bold">{account.identifier}</span>
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Permanent Cloud Status */}
                    <div className={`${
                      isAdmin
                        ? 'bg-amber-800/55 border border-yellow-400/45'
                        : 'bg-rose-800/55 border border-pink-400/45'
                    } rounded-2xl p-3 flex items-center justify-between gap-2.5`}>
                      <div className="flex items-center gap-2.5 min-w-0">
                        <i className={`fa-solid fa-circle-check text-base shrink-0 ${isAdmin ? 'text-yellow-300' : 'text-yellow-300'}`}></i>
                        <div className="min-w-0">
                          <p className={`text-xs font-black ${isAdmin ? 'text-yellow-100' : 'text-pink-100'}`}>
                            ইমেইল সেটআপ সম্পন্ন (স্থায়ী ক্লাউড ও অ্যাকাউন্ট সেভ চালু)
                          </p>
                          <p className="text-[11px] text-amber-200 font-mono truncate">
                            {firebaseUser?.email}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Unified Compact Cloud Stats — Admin Only */}
                    {isAdmin && (
                      <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
                        <div className="bg-amber-900/75 p-2.5 rounded-2xl border border-yellow-400/40">
                          <span className="text-[10px] text-yellow-100/90 block">কেন্দ্র</span>
                          <span className="text-sm font-black text-yellow-300">{toBnNum(branchCount, isBn)}</span>
                        </div>
                        <div className="bg-amber-900/75 p-2.5 rounded-2xl border border-yellow-400/40">
                          <span className="text-[10px] text-yellow-100/90 block">শিক্ষার্থী</span>
                          <span className="text-sm font-black text-amber-200">{toBnNum(studentCount, isBn)}</span>
                        </div>
                        <div className="bg-amber-900/75 p-2.5 rounded-2xl border border-yellow-400/40">
                          <span className="text-[10px] text-yellow-100/90 block">মোট ফি</span>
                          <span className="text-xs font-black text-emerald-300">{toBnCurrency(totalFees, isBn)}</span>
                        </div>
                        <div className="bg-amber-900/75 p-2.5 rounded-2xl border border-yellow-400/40">
                          <span className="text-[10px] text-yellow-100/90 block">মোট ব্যয়</span>
                          <span className="text-xs font-black text-rose-300">{toBnCurrency(totalExpenses, isBn)}</span>
                        </div>
                      </div>
                    )}

                    {/* Organized Primary Action Controls */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-1">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={handleManualSyncNow}
                          disabled={loading}
                          className="flex-1 py-2.5 px-4 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 border border-yellow-200/70 text-slate-950 font-black text-xs sm:text-sm rounded-xl flex items-center justify-center gap-2 shadow active:scale-95 transition cursor-pointer"
                        >
                          <i className={`fa-solid ${loading ? 'fa-spinner fa-spin' : 'fa-arrows-rotate'} text-amber-950`}></i>
                          <span>এখনই ক্লাউড সিঙ্ক করুন</span>
                        </button>
                      )}

                      {!confirmLogoutOpen ? (
                        <button
                          type="button"
                          onClick={() => setConfirmLogoutOpen(true)}
                          className={`${isAdmin ? '' : 'w-full '}py-2.5 px-4 bg-rose-600/85 hover:bg-rose-500 border border-rose-300/60 text-white font-black text-xs sm:text-sm rounded-xl flex items-center justify-center gap-1.5 shadow transition cursor-pointer`}
                        >
                          <i className="fa-solid fa-power-off"></i>
                          <span>লগআউট</span>
                        </button>
                      ) : (
                        <div className={`${isAdmin ? '' : 'w-full justify-center '}flex items-center gap-2 bg-rose-950/80 border border-rose-500/60 px-3 py-1.5 rounded-xl`}>
                          <span className="text-xs text-rose-200 font-bold">লগআউট করবেন?</span>
                          <button
                            type="button"
                            onClick={executeLogout}
                            className="px-2.5 py-1 bg-rose-600 text-white rounded-lg text-xs font-black cursor-pointer"
                          >
                            হ্যাঁ
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmLogoutOpen(false)}
                            className="px-2.5 py-1 bg-rose-800/80 hover:bg-rose-700 text-pink-100 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            না
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Organized Account Tools & Security Section Header */}
                  <div className="flex items-center gap-2 px-1 pt-0.5">
                    <span className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                      isAdmin ? 'text-yellow-300' : 'text-pink-200'
                    }`}>
                      <i className="fa-solid fa-sliders"></i>
                      <span>{isAdmin ? 'ক্লাউড, লক ও প্রশাসনিক সেটিংস' : 'অ্যাকাউন্ট সেবা ও লক সিস্টেম'}</span>
                    </span>
                    <div className={`h-px flex-1 ${isAdmin ? 'bg-yellow-400/30' : 'bg-pink-400/30'}`}></div>
                  </div>

                  {/* Organized Button System 1: Auto-Save & Offline Queue Card */}
                  <div className={`${
                    isAdmin
                      ? 'bg-gradient-to-br from-amber-900/80 to-amber-950/90 border border-yellow-400/40'
                      : 'bg-gradient-to-br from-pink-900/75 via-rose-950/85 to-amber-950/75 border border-pink-400/45'
                  } rounded-3xl p-4 space-y-2.5 shadow-lg`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className={`font-black text-xs sm:text-sm flex items-center gap-2 ${isAdmin ? 'text-yellow-200' : 'text-pink-100'}`}>
                        <i className={`fa-solid ${isOnline ? 'fa-cloud-check text-emerald-300' : 'fa-wifi text-amber-300'}`}></i>
                        <span>অটো-সেভ ও ক্লাউড সুরক্ষা চালু</span>
                      </div>
                      <span
                        className={`text-[10px] px-2.5 py-0.5 rounded-full font-black border ${
                          isOnline
                            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                            : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                        }`}
                      >
                        {isOnline ? '● অনলাইন সচল' : '● অফলাইন মোড'}
                      </span>
                    </div>
                    <p className={`text-[11px] leading-relaxed ${isAdmin ? 'text-amber-100/85' : 'text-pink-100/85'}`}>
                      সকল হিসাব, শিক্ষার্থী ও তথ্য স্বয়ংক্রিয়ভাবে সংরক্ষিত ও ক্লাউডে সিঙ্ক থাকে — ডিলিট না করা পর্যন্ত কোনো তথ্য হারাবে না।
                    </p>
                    {syncStatus.pendingCount > 0 && (
                      <div className="pt-1 flex items-center justify-between gap-2 bg-amber-950/60 border border-amber-500/40 rounded-2xl px-3 py-2">
                        <span className="text-[11px] font-bold text-amber-200 tabular-nums">
                          অফলাইন অপেক্ষমাণ: {toBnNum(syncStatus.pendingCount, isBn)} টি
                        </span>
                        <button
                          type="button"
                          disabled={flushingBackup || syncStatus.phase === 'syncing'}
                          onClick={handleFlushOfflineBackup}
                          className="px-3 py-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-[11px] rounded-xl cursor-pointer"
                        >
                          {(flushingBackup || syncStatus.phase === 'syncing') ? 'সিঙ্ক হচ্ছে...' : 'এখনই সিঙ্ক করুন'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Organized Button System 2: App Lock Option (Fingerprint & PIN Button Bar + Expandable Panel) */}
                  <div className={`${
                    isAdmin
                      ? 'bg-gradient-to-br from-amber-900/85 to-yellow-950/90 border border-yellow-400/45'
                      : 'bg-gradient-to-br from-rose-900/80 via-pink-950/85 to-amber-950/80 border border-yellow-300/45'
                  } rounded-3xl p-4 space-y-3 shadow-lg`}>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-2xl flex items-center justify-center text-base shadow border shrink-0 ${
                          isAdmin
                            ? 'bg-yellow-400/20 border-yellow-300/60 text-yellow-200'
                            : 'bg-pink-500/25 border-yellow-300/60 text-yellow-200'
                        }`}>
                          <i className="fa-solid fa-fingerprint"></i>
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h5 className="text-xs sm:text-sm font-black text-white">
                              ফিঙ্গারপ্রিন্ট ও পিন লক
                            </h5>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full font-black border ${
                              securityConfig?.enabled
                                ? 'bg-emerald-500/25 text-emerald-200 border-emerald-300/50'
                                : 'bg-amber-500/20 text-yellow-200 border-yellow-300/45'
                            }`}>
                              {securityConfig?.enabled ? '✓ চালু আছে' : 'বন্ধ'}
                            </span>
                          </div>
                          <p className={`text-[11px] mt-0.5 truncate ${isAdmin ? 'text-yellow-100/80' : 'text-pink-100/85'}`}>
                            {securityConfig?.enabled
                              ? securityConfig.biometricEnabled
                                ? 'ফিঙ্গারপ্রিন্ট ও গোপন পিন উভয়ই সক্রিয়'
                                : 'গোপন পিন লক সক্রিয় আছে'
                              : 'অ্যাপ ওপেন করতে পিন বা ফিঙ্গারপ্রিন্ট সেট করুন'}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {securityConfig?.enabled && onLockAppNow && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onLockAppNow();
                            }}
                            className="px-3 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl shadow flex items-center gap-1.5 cursor-pointer transition active:scale-95"
                          >
                            <i className="fa-solid fa-lock"></i>
                            <span>লক করুন</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowSecurityPanel((prev) => !prev)}
                          className={`px-3.5 py-2 font-black text-xs rounded-xl shadow flex items-center gap-1.5 cursor-pointer transition active:scale-95 border ${
                            isAdmin
                              ? 'bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 border-yellow-200/70'
                              : 'bg-gradient-to-r from-pink-600 via-rose-600 to-amber-500 hover:from-pink-500 hover:to-amber-400 text-white border-yellow-200/60'
                          }`}
                        >
                          <i className={`fa-solid ${showSecurityPanel ? 'fa-chevron-up' : 'fa-shield-halved'}`}></i>
                          <span>{showSecurityPanel ? 'বন্ধ করুন' : 'লক অপশন খুলুন'}</span>
                        </button>
                      </div>
                    </div>

                    {showSecurityPanel && (
                      <div className="pt-1">
                        <SecuritySettingsPanel
                          accountName={account.name}
                          accountIdentifier={account.identifier}
                          isAdmin={isAdmin}
                          onSecurityChanged={(cfg) => {
                            setSecurityConfig(cfg);
                            onSecurityConfigChanged?.(cfg);
                          }}
                          onLockNow={() => {
                            onClose();
                            onLockAppNow?.();
                          }}
                          language={language}
                        />
                      </div>
                    )}
                  </div>

                  {/* Return to Admin Banner when Admin is currently inside a Teacher Account */}
                  {isImpersonating && onReturnToAdmin && (
                    <div className="bg-amber-950/80 border-2 border-amber-400/70 rounded-3xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-lg">
                      <div className="flex items-center gap-2.5">
                        <div className="w-10 h-10 rounded-2xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
                          <i className="fa-solid fa-eye"></i>
                        </div>
                        <div>
                          <p className="text-xs sm:text-sm font-black text-amber-200">
                            আপনি এখন তদারকি মোডে শিক্ষকের অ্যাকাউন্টে আছেন
                          </p>
                          <p className="text-[11px] text-amber-100/80">
                            মূল অ্যাডমিন ({account.impersonatedFromAdmin?.name || account.impersonatedFromAdmin?.identifier}) হিসেবে ফিরে যেতে নিচের বাটনে চাপ দিন
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onReturnToAdmin();
                          onClose();
                        }}
                        className="w-full sm:w-auto px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow cursor-pointer shrink-0"
                      >
                        <i className="fa-solid fa-shield-halved"></i>
                        <span>অ্যাডমিন প্যানেলে ফিরুন</span>
                      </button>
                    </div>
                  )}

                  {/* ========================================================
                      ADMIN SETTINGS: ADMIN OWN LOGIN CREDENTIALS ONLY
                      (Centres live strictly in "কেন্দ্র তৈরি / পরিচালনা";
                       Teacher accounts have no ID/password and are not shown in Admin Panel)
                      ======================================================== */}
                  {isAdmin && (
                    <div className="space-y-4">
                      {/* Admin Own Credentials Settings */}
                      <div className="bg-amber-900/75 border border-yellow-400/40 rounded-3xl p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <i className="fa-solid fa-key text-yellow-300"></i>
                            <span className="text-xs sm:text-sm font-black text-white">
                              অ্যাডমিনের নিজস্ব ইউজার আইডি ও পাসওয়ার্ড পরিবর্তন
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowAdminCredForm(!showAdminCredForm)}
                            className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 border border-yellow-300/40 text-xs font-bold text-yellow-200 cursor-pointer shrink-0"
                          >
                            {showAdminCredForm ? 'লুকান' : 'পরিবর্তন করুন'}
                          </button>
                        </div>

                        {showAdminCredForm && (
                          <form onSubmit={handleUpdateAdminCreds} className="space-y-3 pt-2 border-t border-yellow-400/25">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="text-[11px] text-yellow-100 block mb-1">অ্যাডমিনের নাম</label>
                                <input
                                  type="text"
                                  value={adminNewName}
                                  onChange={(e) => setAdminNewName(e.target.value)}
                                  className="w-full bg-amber-950/80 border border-yellow-400/40 rounded-xl px-3 py-2 text-xs text-white outline-none"
                                  required
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-yellow-100 block mb-1">নতুন অ্যাডমিন আইডি</label>
                                <input
                                  type="text"
                                  value={adminNewId}
                                  onChange={(e) => setAdminNewId(e.target.value)}
                                  className="w-full bg-amber-950/80 border border-yellow-400/40 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                                  required
                                />
                              </div>
                              <div>
                                <label className="text-[11px] text-yellow-100 block mb-1">নতুন পাসওয়ার্ড</label>
                                <input
                                  type="text"
                                  value={adminNewPass}
                                  onChange={(e) => setAdminNewPass(e.target.value)}
                                  className="w-full bg-amber-950/80 border border-yellow-400/40 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                                  required
                                />
                              </div>
                            </div>
                            <button
                              type="submit"
                              disabled={loadingAdminCreds}
                              className="w-full py-2.5 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs rounded-xl cursor-pointer shadow"
                            >
                              {loadingAdminCreds ? 'আপডেট হচ্ছে...' : 'অ্যাডমিন আইডি ও পাসওয়ার্ড সংরক্ষণ করুন'}
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ========================================================
              TAB 2: অ্যাপ ইনস্টল, HTML ও APK
              ======================================================== */}
          {isAdmin && activeTab === 'source_apk' && (
            <div className="space-y-4">
              <div className="bg-gradient-to-r from-teal-950/80 to-slate-900 border border-teal-500/40 rounded-3xl p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xl">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-teal-600/30 border border-teal-400/50 flex items-center justify-center text-teal-300 text-xl shrink-0">
                    <i className="fa-solid fa-mobile-screen-button"></i>
                  </div>
                  <div>
                    <h5 className="font-bold text-sm text-white">প্লে-স্টোর ছাড়াই সরাসরি ফোনে ইনস্টল</h5>
                    <p className="text-xs text-teal-200">
                      {pwaInstalled ? 'অ্যাপটি ইনস্টল সম্পন্ন হয়েছে!' : 'হোমস্ক্রিনে আসল মোবাইল অ্যাপের মতো এক ক্লিকে ইনস্টল করুন'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleInstallPWA}
                  className="w-full sm:w-auto px-4 py-2.5 bg-teal-600 hover:bg-teal-500 text-white font-black text-xs sm:text-sm rounded-xl shadow active:scale-95 transition cursor-pointer shrink-0"
                >
                  📲 ফোনে ইনস্টল করুন
                </button>
              </div>

              <div className="bg-slate-800/80 border border-emerald-500/30 rounded-3xl p-4 sm:p-5 text-center space-y-3.5 shadow-xl">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-600 flex items-center justify-center text-white text-2xl shadow-lg">
                  <i className="fa-solid fa-file-zipper"></i>
                </div>
                <div>
                  <h4 className="text-base font-black text-white">সম্পূর্ণ সোর্স কোড জিপ (ZIP) প্যাকেজ</h4>
                  <p className="text-xs text-gray-300 mt-1 leading-relaxed max-w-md mx-auto">
                    অ্যাপের সমস্ত কোড একটি জিপ ফাইলে ডাউনলোড করে সংরক্ষণ করতে পারবেন।
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadSourceZip}
                  disabled={isDownloadingZip}
                  className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 shadow-xl active:scale-98 transition cursor-pointer"
                >
                  <i className={`fa-solid ${isDownloadingZip ? 'fa-spinner fa-spin' : 'fa-cloud-arrow-down'} text-lg`}></i>
                  <span>
                    {isDownloadingZip
                      ? 'জিপ ফাইল প্রস্তুত হচ্ছে...'
                      : '১-ক্লিকে সম্পূর্ণ সোর্স কোড ডাউনলোড করুন (.zip)'}
                  </span>
                </button>

                {zipSuccess && (
                  <div className="p-2.5 rounded-xl bg-emerald-950 border border-emerald-400 text-emerald-200 text-xs font-bold">
                    ✓ সোর্স কোড সফলভাবে ডাউনলোড শুরু হয়েছে!
                  </div>
                )}

                <a
                  href={getApiUrl('/api/download-html')}
                  download="deeniyat_maktab_satkhira.html"
                  className="w-full py-3 bg-slate-950 hover:bg-slate-900 border border-emerald-400/60 text-emerald-300 font-bold rounded-2xl text-xs sm:text-sm flex items-center justify-center gap-2 transition shadow cursor-pointer"
                >
                  <i className="fa-brands fa-html5 text-amber-400 text-base"></i>
                  <span>সরাসরি HTML ফাইল ডাউনলোড করুন (.html)</span>
                </a>
              </div>

              <div className="bg-slate-800/80 border border-cyan-500/30 rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-xl">
                <div className="flex items-center justify-between border-b border-slate-700 pb-2.5">
                  <h4 className="font-black text-sm text-cyan-300 flex items-center gap-2">
                    <i className="fa-brands fa-android text-emerald-400 text-base"></i>
                    <span>PWABuilder.com দিয়ে Android APK তৈরি</span>
                  </h4>
                  <button
                    type="button"
                    onClick={copyAppUrl}
                    className="text-xs bg-cyan-600/30 hover:bg-cyan-600/60 border border-cyan-400/50 text-cyan-200 px-3 py-1 rounded-xl font-bold cursor-pointer"
                  >
                    🔗 অ্যাপ লিংক কপি
                  </button>
                </div>

                {/* Ready-to-copy settings for pwabuilder.com */}
                <div className="p-3 bg-slate-950 rounded-2xl border border-slate-800 text-xs text-gray-300 space-y-2">
                  <p className="font-bold text-emerald-300">১. PWABuilder-এ বসানোর জন্য প্রস্তুত তথ্য:</p>
                  <div className="space-y-1.5 text-[11px]">
                    <div className="flex items-center justify-between gap-2 bg-slate-900/90 px-2.5 py-1.5 rounded-xl border border-slate-800">
                      <span className="text-gray-400">Package ID:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-amber-300 font-bold">com.deeniyat.maktab.satkhira</span>
                        <button
                          type="button"
                          onClick={() => copyTextValue('com.deeniyat.maktab.satkhira', 'Package ID')}
                          className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded text-[10px] font-bold cursor-pointer"
                        >
                          কপি
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 bg-slate-900/90 px-2.5 py-1.5 rounded-xl border border-slate-800">
                      <span className="text-gray-400">App Name:</span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-white font-bold">দ্বীনিয়াত মক্তব সাতক্ষীরা</span>
                        <button
                          type="button"
                          onClick={() => copyTextValue('দ্বীনিয়াত মক্তব সাতক্ষীরা', 'App Name')}
                          className="px-2 py-0.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded text-[10px] font-bold cursor-pointer"
                        >
                          কপি
                        </button>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2 bg-slate-900/90 px-2.5 py-1.5 rounded-xl border border-slate-800">
                      <span className="text-gray-400">Theme / Splash:</span>
                      <span className="font-mono text-teal-300 font-bold">#064e3b / #020617</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadManifestJson}
                    className="w-full py-2 bg-cyan-950/70 hover:bg-cyan-900/70 border border-cyan-500/40 text-cyan-200 font-bold rounded-xl text-[11px] flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <i className="fa-solid fa-file-code"></i>
                    <span>manifest.json ফাইল ডাউনলোড করুন</span>
                  </button>
                </div>

                {/* Digital Asset Links setup for Full-Screen TWA APK */}
                <form
                  onSubmit={handleSaveAssetLinks}
                  className="p-3 bg-slate-950 rounded-2xl border border-emerald-500/30 text-xs text-gray-300 space-y-2.5"
                >
                  <div>
                    <p className="font-bold text-emerald-300">২. APK ফুল-স্ক্রিন করার Asset Links (SHA-256) সেটআপ:</p>
                    <p className="text-[11px] text-gray-400 mt-0.5 leading-relaxed">
                      PWABuilder থেকে ডাউনলোড করা ZIP-এর ভেতর থাকা <b>assetlinks.json</b> ফাইলটি এখানে পেস্ট করে সেভ করলে APK ওপেন করার সময় উপরের ব্রাউজার বার থাকবে না।
                    </p>
                  </div>

                  <div className="space-y-2">
                    <input
                      type="text"
                      value={pwaPackageId}
                      onChange={(e) => setPwaPackageId(e.target.value)}
                      placeholder="Package ID (যেমন: com.deeniyat.maktab.satkhira)"
                      className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-[11px] text-white font-mono outline-none"
                    />
                    <input
                      type="text"
                      value={pwaFingerprint}
                      onChange={(e) => setPwaFingerprint(e.target.value)}
                      placeholder="SHA-256 Fingerprint (যেমন: AA:BB:CC:...)"
                      className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-[11px] text-white font-mono outline-none"
                    />
                    <textarea
                      rows={2}
                      value={pwaRawAssetLinks}
                      onChange={(e) => setPwaRawAssetLinks(e.target.value)}
                      placeholder="অথবা PWABuilder-এর সম্পূর্ণ assetlinks.json কোড এখানে পেস্ট করুন (ঐচ্ছিক)"
                      className="w-full bg-slate-900 border border-slate-700 focus:border-emerald-400 rounded-xl px-3 py-2 text-[11px] text-white font-mono outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={savingAssetLinks}
                    className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow cursor-pointer"
                  >
                    <i className={`fa-solid ${savingAssetLinks ? 'fa-spinner fa-spin' : 'fa-shield-halved'}`}></i>
                    <span>{savingAssetLinks ? 'সেভ হচ্ছে...' : 'Asset Links সেভ ও অ্যাক্টিভ করুন'}</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* Footer Contacts — Admin Panel Only (Compact) */}
          {isAdmin && (
            <div className="px-3 py-2 rounded-2xl bg-slate-950 border border-indigo-500/25 text-[9px] text-gray-300 flex flex-col sm:flex-row justify-between items-center gap-1.5">
              <div>
                <p className="font-bold text-gray-200">{t.directorLabel} {DIRECTOR_NAME}</p>
                <PhoneActionTrigger
                  phone={DIRECTOR_PHONE}
                  contactName={DIRECTOR_NAME}
                  roleLabel={isBn ? 'পরিচালক' : 'Director'}
                  displayText={`${t.mobileLabel} ${toBnNum(DIRECTOR_PHONE, isBn)}`}
                  language={language}
                  className="text-[8.5px] text-amber-300 hover:text-amber-200 font-mono underline decoration-amber-400/40"
                />
              </div>
              <div className="text-left sm:text-right">
                <p className="font-bold text-indigo-200">{t.developerLabel} {DEVELOPER_NAME}</p>
                <PhoneActionTrigger
                  phone={DEVELOPER_PHONE}
                  contactName={DEVELOPER_NAME}
                  roleLabel={isBn ? 'অ্যাপস প্রস্তুতকারক' : 'App Developer'}
                  displayText={`${t.mobileLabel} ${toBnNum(DEVELOPER_PHONE, isBn)}`}
                  language={language}
                  className="text-[8.5px] text-sky-300 hover:text-sky-200 font-mono underline decoration-sky-400/40"
                />
              </div>
            </div>
          )}
          </>
          )}
        </div>

        {/* Modal Close Button */}
        <div className={`p-4 border-t ${isAdmin ? 'bg-amber-900/60 border-yellow-400/30' : 'bg-rose-900/60 border-pink-400/30'}`}>
          <button
            type="button"
            onClick={onClose}
            className={`w-full font-black py-3 rounded-2xl text-xs sm:text-sm transition cursor-pointer shadow ${
              isAdmin
                ? 'bg-gradient-to-r from-amber-600 to-yellow-600 hover:from-amber-500 hover:to-yellow-500 text-slate-950'
                : 'bg-gradient-to-r from-pink-600 to-rose-600 hover:from-pink-500 hover:to-rose-500 text-white'
            }`}
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
