import React, { useEffect, useState } from 'react';
import {
  attachBiometricToSecurity,
  checkBiometricSupport,
  DeviceSecurityConfig,
  disableSecurity,
  getSecurityConfig,
  normalizePinDigits,
  registerDeviceBiometric,
  removeBiometricFromSecurity,
  setupPinSecurity,
  updateSecurityPreferences,
  verifyDeviceBiometric,
  verifyPin,
} from '../utils/appSecurity';
import { Language } from '../utils/translations';

interface SecuritySettingsPanelProps {
  accountName?: string;
  accountIdentifier?: string;
  onSecurityChanged?: (config: DeviceSecurityConfig | null) => void;
  onLockNow?: () => void;
  isAdmin?: boolean;
  language?: Language;
}

export const SecuritySettingsPanel: React.FC<SecuritySettingsPanelProps> = ({
  accountName,
  accountIdentifier,
  onSecurityChanged,
  onLockNow,
  isAdmin = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const [config, setConfig] = useState<DeviceSecurityConfig | null>(() => getSecurityConfig());
  const [bioSupport, setBioSupport] = useState<{
    supported: boolean;
    platformAvailable: boolean;
    isFramed: boolean;
  }>({ supported: false, platformAvailable: false, isFramed: false });

  const [mode, setMode] = useState<'view' | 'setup_pin' | 'disable_confirm'>('view');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [alsoEnrollBio, setAlsoEnrollBio] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setConfig(getSecurityConfig());
    checkBiometricSupport().then(setBioSupport).catch(() => {});
  }, []);

  const notifyChange = (next: DeviceSecurityConfig | null) => {
    setConfig(next);
    if (onSecurityChanged) onSecurityChanged(next);
  };

  const resetForms = () => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setMode('view');
  };

  const handleSavePinAndOptionalBio = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    if (config?.enabled) {
      const curCheck = await verifyPin(currentPin);
      if (!curCheck.ok) {
        setNotice({
          type: 'error',
          text: isBn ? 'বর্তমান পিন সঠিক নয়।' : 'Current PIN is incorrect.',
        });
        return;
      }
    }

    const cleanNew = normalizePinDigits(newPin);
    const cleanConfirm = normalizePinDigits(confirmPin);
    if (cleanNew.length < 4 || cleanNew.length > 6) {
      setNotice({
        type: 'error',
        text: isBn ? 'নতুন পিন ৪ থেকে ৬ সংখ্যার হতে হবে।' : 'PIN must be 4 to 6 digits.',
      });
      return;
    }
    if (cleanNew !== cleanConfirm) {
      setNotice({
        type: 'error',
        text: isBn ? 'দুইবার দেওয়া পিন মিলছে না।' : 'PINs do not match.',
      });
      return;
    }

    setBusy(true);
    try {
      let credId = config?.biometricCredentialId;
      let bioWarning: string | null = null;

      if (!credId && alsoEnrollBio && bioSupport.supported) {
        try {
          const bio = await registerDeviceBiometric(accountName || accountIdentifier || 'মক্তব ব্যবহারকারী');
          credId = bio.credentialId;
        } catch (bioErr: any) {
          bioWarning = bioErr?.message || null;
        }
      }

      const next = await setupPinSecurity(cleanNew, {
        credentialId: credId,
        autoLockOnBackground: config?.autoLockOnBackground ?? true,
        accountIdentifier,
      });
      notifyChange(next);
      resetForms();

      if (credId && !bioWarning) {
        setNotice({
          type: 'success',
          text: isBn
            ? '✓ পিন এবং ফোনের ফিঙ্গারপ্রিন্ট সিকিউরিটি সফলভাবে চালু হয়েছে!'
            : '✓ PIN & Phone Fingerprint security enabled!',
        });
      } else if (bioWarning) {
        setNotice({
          type: 'success',
          text: isBn
            ? `✓ গোপন পিন লক চালু হয়েছে! (ফিঙ্গারপ্রিন্ট নোট: ${bioWarning})`
            : `✓ PIN lock enabled! (Biometric note: ${bioWarning})`,
        });
      } else {
        setNotice({
          type: 'success',
          text: isBn ? '✓ ৪-৬ সংখ্যার গোপন পিন লক সফলভাবে চালু হয়েছে!' : '✓ PIN lock enabled!',
        });
      }
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || (isBn ? 'পিন সেভ করা যায়নি।' : 'Failed to save PIN.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleEnrollFingerprintNow = async () => {
    if (!config?.enabled) return;
    setBusy(true);
    setNotice(null);
    try {
      const { credentialId } = await registerDeviceBiometric(
        accountName || accountIdentifier || 'মক্তব ব্যবহারকারী'
      );
      const next = attachBiometricToSecurity(credentialId);
      notifyChange(next);
      setNotice({
        type: 'success',
        text: isBn
          ? '✓ ফোনের ফিঙ্গারপ্রিন্ট সফলভাবে যুক্ত হয়েছে! এখন থেকে শুরুতে ফিঙ্গারপ্রিন্ট বা পিন দিয়ে ঢুকতে পারবেন।'
          : '✓ Phone fingerprint enrolled!',
      });
    } catch (err: any) {
      setNotice({
        type: 'error',
        text: err?.message || (isBn ? 'ফিঙ্গারপ্রিন্ট যুক্ত করা যায়নি।' : 'Biometric enrollment failed.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFingerprint = () => {
    const next = removeBiometricFromSecurity();
    notifyChange(next);
    setNotice({
      type: 'success',
      text: isBn ? 'ফিঙ্গারপ্রিন্ট লক সরানো হয়েছে (পিন লক চালু আছে)।' : 'Biometric removed (PIN still active).',
    });
  };

  const handleDisableAllSecurity = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setNotice(null);
    const check = await verifyPin(currentPin);
    if (!check.ok) {
      setNotice({
        type: 'error',
        text: isBn ? 'সিকিউরিটি বন্ধ করতে সঠিক বর্তমান পিন দিন।' : 'Enter current PIN to disable.',
      });
      return;
    }
    disableSecurity();
    notifyChange(null);
    resetForms();
    setNotice({
      type: 'success',
      text: isBn ? 'ফিঙ্গারপ্রিন্ট ও পিন লক বন্ধ করা হয়েছে।' : 'Security lock disabled.',
    });
  };

  const handleDisableViaBiometric = async () => {
    if (!config?.biometricCredentialId) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await verifyDeviceBiometric(config.biometricCredentialId);
      if (res.ok) {
        disableSecurity();
        notifyChange(null);
        resetForms();
        setNotice({
          type: 'success',
          text: isBn ? 'ফিঙ্গারপ্রিন্ট যাচাইয়ের পর সিকিউরিটি লক বন্ধ করা হয়েছে।' : 'Security lock disabled.',
        });
      } else {
        setNotice({ type: 'error', text: res.error || 'ফিঙ্গারপ্রিন্ট মিলেনি।' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAutoLock = () => {
    if (!config) return;
    const next = updateSecurityPreferences({
      autoLockOnBackground: !config.autoLockOnBackground,
    });
    notifyChange(next);
  };

  const cardCls = isAdmin
    ? 'bg-gradient-to-br from-amber-900/90 via-amber-950/90 to-yellow-950/90 border border-yellow-400/45'
    : 'bg-gradient-to-br from-rose-900/90 via-pink-950/90 to-amber-950/85 border border-pink-400/45';
  const rowCls = isAdmin
    ? 'bg-amber-950/75 border border-yellow-400/35'
    : 'bg-rose-950/70 border border-pink-400/35';
  const primaryBtnCls = isAdmin
    ? 'bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 border border-yellow-200/70'
    : 'bg-gradient-to-r from-pink-600 via-rose-600 to-amber-500 hover:from-pink-500 hover:to-amber-400 text-white border border-yellow-200/60';
  const inputCls = isAdmin
    ? 'bg-amber-950/90 border-yellow-400/45 focus:border-yellow-300'
    : 'bg-rose-950/90 border-pink-400/45 focus:border-yellow-300';

  return (
    <div className={`${cardCls} rounded-3xl p-4 sm:p-5 space-y-3.5 shadow-xl text-white`}>
      <div className={`flex items-center justify-between gap-2 border-b ${isAdmin ? 'border-yellow-400/25' : 'border-pink-400/25'} pb-2.5`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className={`w-9 h-9 rounded-2xl flex items-center justify-center text-yellow-200 shrink-0 border ${
            isAdmin ? 'bg-amber-500/25 border-yellow-300/50' : 'bg-pink-500/25 border-yellow-300/50'
          }`}>
            <i className="fa-solid fa-fingerprint text-base"></i>
          </div>
          <div className="min-w-0">
            <h4 className="text-xs sm:text-sm font-black text-white truncate">
              {isBn ? 'ফিঙ্গারপ্রিন্ট ও পিন সিকিউরিটি লক' : 'Fingerprint & PIN Security Lock'}
            </h4>
            <p className={`text-[11px] truncate ${isAdmin ? 'text-yellow-200' : 'text-pink-200'}`}>
              {config?.enabled
                ? config.biometricEnabled
                  ? isBn
                    ? 'ফিঙ্গারপ্রিন্ট ও পিন উভয়ই সক্রিয়'
                    : 'Fingerprint + PIN Active'
                  : isBn
                  ? 'গোপন পিন লক সক্রিয়'
                  : 'PIN Lock Active'
                : isBn
                ? 'শুরুতে প্রবেশের জন্য পিন/ফিঙ্গারপ্রিন্ট সেট করুন'
                : 'Set up PIN or Fingerprint lock on startup'}
            </p>
          </div>
        </div>
        <span
          className={`text-[10px] px-2.5 py-0.5 rounded-full font-black border shrink-0 ${
            config?.enabled
              ? 'bg-emerald-500/25 text-emerald-200 border-emerald-300/50'
              : 'bg-amber-500/25 text-yellow-200 border-yellow-300/45'
          }`}
        >
          {config?.enabled ? (isBn ? '✓ চালু' : 'Active') : isBn ? 'বন্ধ' : 'Off'}
        </span>
      </div>

      {notice && (
        <div
          className={`p-3 rounded-2xl text-xs font-bold border leading-relaxed ${
            notice.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-400/60 text-emerald-200'
              : 'bg-rose-950/90 border-rose-500/60 text-rose-200'
          }`}
        >
          {notice.text}
        </div>
      )}

      {mode === 'view' && (
        <div className="space-y-3">
          {!config?.enabled ? (
            <>
              <p className="text-xs text-pink-100/90 leading-relaxed">
                {isBn
                  ? 'এই সুরক্ষা চালু করলে অ্যাপ ওপেন করার শুরুতেই আপনার ফোনের ফিঙ্গারপ্রিন্ট অথবা ৪-৬ সংখ্যার গোপন পিন চাইবে (অফলাইনেও কাজ করবে)।'
                  : 'Require phone fingerprint or 4-6 digit PIN whenever opening the app (works offline too).'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setMode('setup_pin');
                }}
                className={`w-full py-3 ${primaryBtnCls} font-black text-xs sm:text-sm rounded-2xl shadow-lg flex items-center justify-center gap-2 active:scale-95 transition cursor-pointer`}
              >
                <i className="fa-solid fa-shield-halved"></i>
                <span>{isBn ? 'ফিঙ্গারপ্রিন্ট ও পিন লক চালু করুন' : 'Enable Fingerprint & PIN Lock'}</span>
              </button>
            </>
          ) : (
            <div className="space-y-2.5">
              {/* Biometric Enrollment Row */}
              <div className={`p-3 ${rowCls} rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-2.5`}>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white flex items-center gap-1.5">
                    <i className="fa-solid fa-fingerprint text-yellow-300"></i>
                    <span>{isBn ? 'ফোনের ফিঙ্গারপ্রিন্ট আনলক' : 'Phone Fingerprint Unlock'}</span>
                  </p>
                  <p className="text-[11px] text-pink-100/80 mt-0.5">
                    {config.biometricEnabled
                      ? isBn
                        ? 'এই ডিভাইসের ফিঙ্গারপ্রিন্ট যুক্ত করা আছে।'
                        : 'Biometric enrolled on this device.'
                      : bioSupport.supported
                      ? isBn
                        ? 'ফিঙ্গারপ্রিন্ট দিয়ে দ্রুত প্রবেশ করতে যুক্ত করুন।'
                        : 'Enroll fingerprint for fast unlock.'
                      : isBn
                      ? 'এই ব্রাউজারে পিন লক ব্যবহার করুন।'
                      : 'Use PIN lock on this browser.'}
                  </p>
                </div>
                {config.biometricEnabled ? (
                  <button
                    type="button"
                    onClick={handleRemoveFingerprint}
                    className="px-3 py-1.5 bg-rose-600/35 hover:bg-rose-500/50 border border-rose-300/50 text-rose-100 font-bold text-[11px] rounded-xl cursor-pointer shrink-0"
                  >
                    {isBn ? 'ফিঙ্গারপ্রিন্ট সরান' : 'Remove'}
                  </button>
                ) : (
                  bioSupport.supported && (
                    <button
                      type="button"
                      onClick={handleEnrollFingerprintNow}
                      disabled={busy}
                      className={`px-3 py-1.5 ${primaryBtnCls} font-black text-[11px] rounded-xl cursor-pointer shrink-0 disabled:opacity-50`}
                    >
                      {busy
                        ? isBn
                          ? 'যুক্ত হচ্ছে...'
                          : 'Adding...'
                        : isBn
                        ? '+ ফিঙ্গারপ্রিন্ট যুক্ত করুন'
                        : '+ Add Fingerprint'}
                    </button>
                  )
                )}
              </div>

              {/* Auto Lock on Background Toggle */}
              <div className={`p-3 ${rowCls} rounded-2xl flex items-center justify-between gap-2`}>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white">
                    {isBn ? 'অ্যাপ মিনিমাইজ করলে অটো-লক' : 'Auto-lock after leaving app'}
                  </p>
                  <p className="text-[10px] text-pink-100/80">
                    {isBn ? 'অন্য কাজে ১ মিনিট বাইরে থাকলে অটো লক হবে' : 'Locks automatically after 60s in background'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleAutoLock}
                  className={`px-3 py-1 rounded-xl text-[11px] font-black border cursor-pointer transition ${
                    config.autoLockOnBackground
                      ? 'bg-emerald-600 border-emerald-300 text-white'
                      : 'bg-rose-800/70 border-pink-300/45 text-pink-100'
                  }`}
                >
                  {config.autoLockOnBackground ? (isBn ? 'চালু' : 'ON') : isBn ? 'বন্ধ' : 'OFF'}
                </button>
              </div>

              {/* Action Buttons */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setMode('setup_pin');
                  }}
                  className={`py-2 px-3 ${isAdmin ? 'bg-amber-700/75 hover:bg-amber-600/85 border-yellow-300/50 text-yellow-100' : 'bg-pink-700/75 hover:bg-pink-600/85 border-pink-300/50 text-pink-50'} border font-bold text-xs rounded-xl cursor-pointer`}
                >
                  <i className="fa-solid fa-key mr-1.5 text-yellow-200"></i>
                  {isBn ? 'পিন পরিবর্তন' : 'Change PIN'}
                </button>

                {onLockNow && (
                  <button
                    type="button"
                    onClick={onLockNow}
                    className="py-2 px-3 bg-amber-500/85 hover:bg-amber-400 border border-yellow-200/70 text-slate-950 font-black text-xs rounded-xl cursor-pointer"
                  >
                    <i className="fa-solid fa-lock mr-1.5"></i>
                    {isBn ? 'এখনই লক করুন' : 'Lock Now'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setMode('disable_confirm');
                  }}
                  className="py-2 px-3 bg-rose-600/80 hover:bg-rose-500 border border-rose-300/55 text-white font-bold text-xs rounded-xl cursor-pointer col-span-2 sm:col-span-1"
                >
                  <i className="fa-solid fa-shield-xmark mr-1.5"></i>
                  {isBn ? 'লক বন্ধ করুন' : 'Turn Off'}
                </button>
              </div>
            </div>
          )}

          {bioSupport.isFramed && (
            <p className="text-[10px] text-yellow-200/85 leading-relaxed">
              {isBn
                ? 'নোট: প্রিভিউ ফ্রেমে ব্রাউজার ফিঙ্গারপ্রিন্ট সীমাবদ্ধ থাকতে পারে; সরাসরি লিংক বা ইনস্টল করা অ্যাপে ফোনের ফিঙ্গারপ্রিন্ট কাজ করবে।'
                : 'Note: In-app preview frames may restrict biometric prompts; PIN works everywhere and Fingerprint works in standalone browser/PWA.'}
            </p>
          )}
        </div>
      )}

      {mode === 'setup_pin' && (
        <form onSubmit={handleSavePinAndOptionalBio} className="space-y-3">
          {config?.enabled && (
            <div>
              <label className="text-[11px] font-bold text-yellow-100 block mb-1">
                {isBn ? 'বর্তমান পিন দিন' : 'Current PIN'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={currentPin}
                onChange={(e) => setCurrentPin(normalizePinDigits(e.target.value))}
                placeholder="••••"
                className={`w-full ${inputCls} border rounded-xl px-3 py-2 text-sm text-white font-mono tracking-widest outline-none`}
                required
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-yellow-100 block mb-1">
                {isBn ? 'নতুন পিন (৪-৬ সংখ্যা)' : 'New PIN (4-6 digits)'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={newPin}
                onChange={(e) => setNewPin(normalizePinDigits(e.target.value))}
                placeholder="৪ থেকে ৬ সংখ্যা"
                className={`w-full ${inputCls} border rounded-xl px-3 py-2 text-sm text-white font-mono tracking-widest outline-none`}
                required
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-yellow-100 block mb-1">
                {isBn ? 'পুনরায় পিন লিখুন' : 'Confirm PIN'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={confirmPin}
                onChange={(e) => setConfirmPin(normalizePinDigits(e.target.value))}
                placeholder="আবার পিন দিন"
                className={`w-full ${inputCls} border rounded-xl px-3 py-2 text-sm text-white font-mono tracking-widest outline-none`}
                required
              />
            </div>
          </div>

          {!config?.biometricCredentialId && bioSupport.supported && (
            <label className={`flex items-center gap-2 p-2.5 rounded-xl ${rowCls} text-xs text-yellow-100 cursor-pointer`}>
              <input
                type="checkbox"
                checked={alsoEnrollBio}
                onChange={(e) => setAlsoEnrollBio(e.target.checked)}
                className="accent-amber-400 w-4 h-4"
              />
              <span>
                {isBn
                  ? 'সাথে ফোনের ফিঙ্গারপ্রিন্ট / বায়োমেট্রিকও যুক্ত করুন'
                  : 'Also enroll Phone Fingerprint / Biometric'}
              </span>
            </label>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={resetForms}
              className="flex-1 py-2.5 bg-rose-800/80 hover:bg-rose-700 text-pink-100 font-bold text-xs rounded-xl cursor-pointer"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`flex-2 py-2.5 px-4 ${primaryBtnCls} font-black text-xs rounded-xl shadow cursor-pointer disabled:opacity-50`}
            >
              {busy
                ? isBn
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : isBn
                ? 'সিকিউরিটি সেভ করুন'
                : 'Save Security'}
            </button>
          </div>
        </form>
      )}

      {mode === 'disable_confirm' && (
        <form onSubmit={handleDisableAllSecurity} className="space-y-3">
          <p className="text-xs text-rose-200 font-bold">
            {isBn
              ? 'সিকিউরিটি লক বন্ধ করতে বর্তমান পিন দিন অথবা ফিঙ্গারপ্রিন্ট যাচাই করুন:'
              : 'Enter your current PIN or verify fingerprint to turn off security lock:'}
          </p>
          <input
            type="password"
            inputMode="numeric"
            maxLength={6}
            value={currentPin}
            onChange={(e) => setCurrentPin(normalizePinDigits(e.target.value))}
            placeholder="বর্তমান পিন দিন"
            className={`w-full ${inputCls} border rounded-xl px-3 py-2 text-sm text-white font-mono tracking-widest outline-none`}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={resetForms}
              className="px-3 py-2 bg-rose-800/80 hover:bg-rose-700 text-pink-100 font-bold text-xs rounded-xl cursor-pointer"
            >
              {isBn ? 'বাতিল' : 'Cancel'}
            </button>
            {config?.biometricEnabled && config.biometricCredentialId && (
              <button
                type="button"
                onClick={handleDisableViaBiometric}
                disabled={busy}
                className="px-3 py-2 bg-amber-500/85 hover:bg-amber-400 text-slate-950 font-black text-xs rounded-xl cursor-pointer"
              >
                <i className="fa-solid fa-fingerprint mr-1"></i>
                {isBn ? 'ফিঙ্গারপ্রিন্ট দিয়ে বন্ধ' : 'Verify Fingerprint'}
              </button>
            )}
            <button
              type="submit"
              disabled={!currentPin}
              className="flex-1 py-2 px-3 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-black text-xs rounded-xl cursor-pointer"
            >
              {isBn ? 'বন্ধ করুন' : 'Disable Lock'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
