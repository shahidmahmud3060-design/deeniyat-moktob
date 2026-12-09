import React, { useEffect, useState } from 'react';
import {
  DeviceSecurityConfig,
  getPinLockoutStatus,
  normalizePinDigits,
  verifyDeviceBiometric,
  verifyPin,
} from '../utils/appSecurity';
import { toBnNum } from '../utils/storage';
import { Language } from '../utils/translations';
import { WaterRippleLogo } from './WaterRippleLogo';

interface AppLockScreenProps {
  config: DeviceSecurityConfig;
  accountName?: string;
  onUnlock: () => void;
  onForgotPinReset: () => Promise<void> | void;
  language?: Language;
}

export const AppLockScreen: React.FC<AppLockScreenProps> = ({
  config,
  onUnlock,
  onForgotPinReset,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [verifyingBio, setVerifyingBio] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState(0);
  const [confirmForgotOpen, setConfirmForgotOpen] = useState(false);
  const [resetting, setResetting] = useState(false);

  const targetPinLength = Math.max(4, Math.min(6, config.pinLength || 4));

  useEffect(() => {
    const syncLockout = () => {
      const status = getPinLockoutStatus();
      if (status.lockedUntilMs > Date.now()) {
        setLockoutSeconds(Math.ceil((status.lockedUntilMs - Date.now()) / 1000));
      } else {
        setLockoutSeconds(0);
      }
    };
    syncLockout();
    const timer = setInterval(syncLockout, 1000);
    return () => clearInterval(timer);
  }, []);

  const submitPin = async (candidate: string) => {
    if (verifyingPin || lockoutSeconds > 0) return;
    const clean = normalizePinDigits(candidate);
    if (clean.length < 4) return;
    setVerifyingPin(true);
    setError(null);
    try {
      const res = await verifyPin(clean);
      if (res.ok) {
        setPinInput('');
        onUnlock();
      } else if (res.lockedUntilMs) {
        const secs = Math.max(1, Math.ceil((res.lockedUntilMs - Date.now()) / 1000));
        setLockoutSeconds(secs);
        setPinInput('');
        setError(
          isBn
            ? `অনেকবার ভুল পিন দেওয়া হয়েছে। ${toBnNum(secs, true)} সেকেন্ড পরে আবার চেষ্টা করুন।`
            : `Too many wrong PIN attempts. Try again in ${secs}s.`
        );
      } else {
        setPinInput('');
        setError(
          isBn
            ? `ভুল পিন! আরও ${toBnNum(res.remainingAttempts ?? 0, true)} বার চেষ্টা বাকি আছে।`
            : `Wrong PIN! ${res.remainingAttempts ?? 0} attempts left.`
        );
      }
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleDigitTap = (digit: string) => {
    if (lockoutSeconds > 0 || verifyingPin || verifyingBio) return;
    if (pinInput.length >= 6) return;
    const next = pinInput + digit;
    setPinInput(next);
    setError(null);
    if (next.length === targetPinLength) {
      void submitPin(next);
    }
  };

  const handleBackspace = () => {
    if (verifyingPin || verifyingBio) return;
    setPinInput((prev) => prev.slice(0, -1));
    setError(null);
  };

  // Keyboard support on desktop/external keyboards
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (confirmForgotOpen) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        handleDigitTap(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter' && pinInput.length >= 4) {
        e.preventDefault();
        void submitPin(pinInput);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleBiometricUnlock = async () => {
    if (!config.biometricEnabled || !config.biometricCredentialId || verifyingBio) return;
    setVerifyingBio(true);
    setError(null);
    try {
      const res = await verifyDeviceBiometric(config.biometricCredentialId);
      if (res.ok) {
        onUnlock();
      } else {
        setError(res.error || (isBn ? 'ফিঙ্গারপ্রিন্ট মিলেনি। পিন দিয়ে প্রবেশ করুন।' : 'Biometric failed.'));
      }
    } finally {
      setVerifyingBio(false);
    }
  };

  const handleConfirmReset = async () => {
    setResetting(true);
    try {
      await onForgotPinReset();
    } finally {
      setResetting(false);
      setConfirmForgotOpen(false);
    }
  };

  const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  // Distinct jewel colors for each pattern/PIN indicator dot
  const patternDotPalettes = [
    {
      ring: 'border-emerald-400/80',
      emptyBg: 'bg-emerald-500/20',
      filledBg: 'bg-emerald-400',
      glow: 'shadow-[0_0_16px_rgba(52,211,153,0.95)]',
    },
    {
      ring: 'border-cyan-400/80',
      emptyBg: 'bg-cyan-500/20',
      filledBg: 'bg-cyan-400',
      glow: 'shadow-[0_0_16px_rgba(34,211,238,0.95)]',
    },
    {
      ring: 'border-amber-400/85',
      emptyBg: 'bg-amber-500/20',
      filledBg: 'bg-amber-400',
      glow: 'shadow-[0_0_16px_rgba(251,191,36,0.95)]',
    },
    {
      ring: 'border-rose-400/80',
      emptyBg: 'bg-rose-500/20',
      filledBg: 'bg-rose-400',
      glow: 'shadow-[0_0_16px_rgba(251,113,133,0.95)]',
    },
    {
      ring: 'border-violet-400/80',
      emptyBg: 'bg-violet-500/20',
      filledBg: 'bg-violet-400',
      glow: 'shadow-[0_0_16px_rgba(167,139,250,0.95)]',
    },
    {
      ring: 'border-sky-400/80',
      emptyBg: 'bg-sky-500/20',
      filledBg: 'bg-sky-400',
      glow: 'shadow-[0_0_16px_rgba(56,189,248,0.95)]',
    },
  ];

  return (
    <div
      className="min-h-screen text-white flex items-center justify-center p-4 select-none relative overflow-hidden"
      style={{
        background:
          'radial-gradient(circle at 18% 12%, rgba(16, 185, 129, 0.24), transparent 44%), radial-gradient(circle at 84% 18%, rgba(37, 99, 235, 0.28), transparent 46%), radial-gradient(circle at 50% 88%, rgba(217, 119, 6, 0.2), transparent 52%), linear-gradient(155deg, #030b17 0%, #05232b 42%, #0a183b 76%, #07051a 100%)',
      }}
    >
      {/* Ambient Luxury Bokeh Glows */}
      <div className="absolute -top-24 -left-24 w-72 h-72 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-1/3 -right-24 w-72 h-72 bg-blue-500/20 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -bottom-24 left-1/4 w-72 h-72 bg-amber-500/15 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md bg-slate-950/65 backdrop-blur-2xl border-2 border-amber-300/35 rounded-[32px] p-6 sm:p-7 shadow-[0_24px_65px_-12px_rgba(0,0,0,0.85)] space-y-5 relative z-10 overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-emerald-400 via-amber-300 to-blue-500 opacity-90" />

        {/* Header & Previous Circular Emblem with Water Ripple */}
        <div className="text-center space-y-2.5 relative z-10">
          <div className="flex justify-center">
            <WaterRippleLogo
              sizeClass="w-24 h-24"
              imgPaddingClass="p-0"
              borderClass="border-2 border-amber-300/90"
              isLiveGlow={true}
              isAdmin={false}
              alt="দ্বীনিয়াত মক্তব লোগো"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-center gap-1.5">
              <span className="text-xs text-amber-300 drop-shadow" aria-hidden="true">✦</span>
              <h1 className="brand-title-ornate brand-title-user text-[25px] sm:text-[29px] tracking-normal">
                {isBn ? 'দ্বীনিয়াত মক্তব সাতক্ষীরা' : 'Deeniyat Maktab Satkhira'}
              </h1>
              <span className="text-xs text-amber-300 drop-shadow" aria-hidden="true">✦</span>
            </div>
            <div className="h-[2px] w-48 mx-auto rounded-full bg-gradient-to-r from-transparent via-amber-300/80 to-transparent" aria-hidden="true" />
            <p className="text-sm sm:text-base font-extrabold bg-gradient-to-r from-amber-200 via-yellow-300 to-emerald-200 bg-clip-text text-transparent pt-0.5">
              {isBn ? 'স্বাগতম দ্বীনিয়াত মক্তব অ্যাপসের মধ্যে' : 'Welcome to Deeniyat Maktab App'}
            </p>
          </div>
        </div>

        {/* Biometric / Fingerprint Action */}
        {config.biometricEnabled && config.biometricCredentialId && (
          <div className="relative z-10">
            <button
              type="button"
              onClick={handleBiometricUnlock}
              disabled={verifyingBio}
              className="w-full py-3.5 px-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-blue-600 hover:from-emerald-500 hover:via-teal-500 hover:to-blue-500 border border-cyan-300/50 text-white font-black text-base rounded-2xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.35),0_10px_22px_-6px_rgba(6,78,59,0.75)] flex items-center justify-center gap-2.5 active:scale-95 transition cursor-pointer disabled:opacity-60"
            >
              <i className={`fa-solid ${verifyingBio ? 'fa-spinner fa-spin' : 'fa-fingerprint'} text-2xl text-amber-300`}></i>
              <span>
                {verifyingBio
                  ? isBn
                    ? 'ফিঙ্গারপ্রিন্ট যাচাই হচ্ছে...'
                    : 'Verifying fingerprint...'
                  : isBn
                  ? 'ফোনের ফিঙ্গারপ্রিন্ট দিয়ে প্রবেশ করুন'
                  : 'Unlock with Phone Fingerprint'}
              </span>
            </button>
          </div>
        )}

        {/* Multi-Colored Pattern / PIN Dots Indicator */}
        <div className="space-y-4 relative z-10">
          <div className="text-center space-y-3">
            <p className="text-sm sm:text-[15px] font-bold text-cyan-100/95 tracking-wide">
              {isBn ? 'প্রবেশ করতে আপনার গোপন পিনটি এখানে দেবেন' : 'Enter your secret PIN here to unlock'}
            </p>
            <div className="flex items-center justify-center gap-4 py-1">
              {Array.from({ length: Math.max(targetPinLength, pinInput.length) }).map((_, idx) => {
                const filled = idx < pinInput.length;
                const palette = patternDotPalettes[idx % patternDotPalettes.length];
                return (
                  <div
                    key={idx}
                    className={`w-6 h-6 sm:w-7 sm:h-7 rounded-full border-[2.5px] transition-all duration-200 flex items-center justify-center ${
                      palette.ring
                    } ${filled ? `${palette.filledBg} ${palette.glow} scale-125` : `${palette.emptyBg} scale-100`}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full transition-all duration-200 ${
                        filled ? 'bg-white scale-100' : `${palette.filledBg} opacity-75 scale-75`
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {error && (
            <div className="p-3 bg-rose-950/90 border border-rose-400/70 rounded-2xl text-xs sm:text-sm font-bold text-rose-100 text-center leading-relaxed shadow">
              {error}
            </div>
          )}

          {lockoutSeconds > 0 && !error && (
            <div className="p-3 bg-amber-950/90 border border-amber-400/70 rounded-2xl text-xs sm:text-sm font-bold text-amber-100 text-center shadow">
              {isBn
                ? `অনুগ্রহ করে ${toBnNum(lockoutSeconds, true)} সেকেন্ড অপেক্ষা করুন...`
                : `Please wait ${lockoutSeconds}s...`}
            </div>
          )}

          {/* Full-Color Luxury Glass Touch Keypad */}
          <div className="grid grid-cols-3 gap-3.5 max-w-[320px] mx-auto pt-1">
            {digits.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigitTap(d)}
                disabled={lockoutSeconds > 0 || verifyingPin}
                className="h-[70px] sm:h-[74px] rounded-2xl bg-gradient-to-br from-emerald-600/90 via-teal-700/95 to-blue-800/95 hover:from-emerald-500 hover:via-teal-600 hover:to-blue-700 border border-cyan-300/50 hover:border-amber-200/80 text-[32px] sm:text-[36px] leading-none font-black text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.38),0_10px_22px_-6px_rgba(6,78,59,0.75)] active:scale-95 transition-all duration-150 cursor-pointer disabled:opacity-40 flex items-center justify-center drop-shadow-sm"
                style={{ fontFamily: "'Noto Serif Bengali', 'Hind Siliguri', sans-serif" }}
              >
                <span>{toBnNum(d, isBn)}</span>
              </button>
            ))}

            <button
              type="button"
              onClick={handleBackspace}
              disabled={pinInput.length === 0 || verifyingPin}
              className="h-[70px] sm:h-[74px] rounded-2xl bg-gradient-to-br from-rose-700/90 via-rose-800/95 to-red-950/95 hover:from-rose-600 hover:to-red-900 border border-rose-300/45 text-2xl font-black text-rose-50 flex items-center justify-center active:scale-95 transition-all duration-150 cursor-pointer disabled:opacity-40 shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),0_10px_20px_-6px_rgba(136,19,55,0.75)]"
              title={isBn ? 'মুছুন' : 'Backspace'}
            >
              <i className="fa-solid fa-delete-left text-2xl"></i>
            </button>

            <button
              type="button"
              onClick={() => handleDigitTap('0')}
              disabled={lockoutSeconds > 0 || verifyingPin}
              className="h-[70px] sm:h-[74px] rounded-2xl bg-gradient-to-br from-emerald-600/90 via-teal-700/95 to-blue-800/95 hover:from-emerald-500 hover:via-teal-600 hover:to-blue-700 border border-cyan-300/50 hover:border-amber-200/80 text-[32px] sm:text-[36px] leading-none font-black text-white shadow-[inset_0_1px_1px_rgba(255,255,255,0.38),0_10px_22px_-6px_rgba(6,78,59,0.75)] active:scale-95 transition-all duration-150 cursor-pointer disabled:opacity-40 flex items-center justify-center drop-shadow-sm"
              style={{ fontFamily: "'Noto Serif Bengali', 'Hind Siliguri', sans-serif" }}
            >
              <span>{toBnNum('0', isBn)}</span>
            </button>

            <button
              type="button"
              onClick={() => submitPin(pinInput)}
              disabled={pinInput.length < 4 || lockoutSeconds > 0 || verifyingPin}
              className="h-[70px] sm:h-[74px] rounded-2xl bg-gradient-to-br from-amber-300 via-yellow-400 to-emerald-400 hover:brightness-110 text-slate-950 text-2xl font-black flex items-center justify-center shadow-[inset_0_1px_1px_rgba(255,255,255,0.6),0_10px_22px_-6px_rgba(245,158,11,0.65)] active:scale-95 transition-all duration-150 cursor-pointer disabled:opacity-40 border border-amber-100/75"
              title={isBn ? 'প্রবেশ করুন' : 'Unlock'}
            >
              <i className={`fa-solid ${verifyingPin ? 'fa-spinner fa-spin' : 'fa-arrow-right'} text-2xl`}></i>
            </button>
          </div>
        </div>

        {/* Forgot PIN Safe Reset */}
        <div className="pt-3 border-t border-white/10 text-center relative z-10">
          {!confirmForgotOpen ? (
            <button
              type="button"
              onClick={() => setConfirmForgotOpen(true)}
              className="text-sm font-bold text-cyan-200/85 hover:text-amber-300 underline cursor-pointer"
            >
              {isBn ? 'পিন ভুলে গেছেন? লগআউট ও পিন রিসেট' : 'Forgot PIN? Log out & reset lock'}
            </button>
          ) : (
            <div className="p-3 rounded-2xl bg-rose-950/75 border border-rose-400/50 space-y-2 text-left">
              <p className="text-xs text-rose-100 leading-relaxed font-bold">
                {isBn
                  ? 'নিরাপত্তার স্বার্থে পিন রিসেট করলে বর্তমান সেশন লগআউট হবে এবং পুনরায় আইডি, পাসওয়ার্ড ও Google ইমেইল দিয়ে প্রবেশ করতে হবে।'
                  : 'For security, resetting the PIN logs out your current session so you must sign in again.'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmForgotOpen(false)}
                  className="flex-1 py-1.5 rounded-xl bg-slate-800 text-gray-200 text-xs font-bold cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReset}
                  disabled={resetting}
                  className="flex-1 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
                >
                  {resetting ? (isBn ? 'রিসেট...' : 'Resetting...') : isBn ? 'হ্যাঁ, রিসেট করুন' : 'Confirm Reset'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
