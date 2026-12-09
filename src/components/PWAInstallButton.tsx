import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Language } from '../utils/translations';

interface PWAInstallButtonProps {
  language?: Language;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ language = 'bn' }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const isBn = language === 'bn';

  // Already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  // Chromium / Android / Desktop native install prompt
  if (isInstallable) {
    return (
      <div className="flex justify-center mt-2 relative z-10">
        <button
          type="button"
          onClick={install}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-emerald-500 hover:from-amber-400 hover:to-emerald-400 px-3 py-1.5 text-[11px] font-black text-slate-950 shadow-md active:scale-95 transition cursor-pointer"
        >
          <i className="fa-solid fa-download text-[10px]"></i>
          <span>{isBn ? 'অ্যাপ ইনস্টল করুন' : 'Install App'}</span>
        </button>
      </div>
    );
  }

  // iOS Safari guided Add to Home Screen flow
  if (isIOS) {
    return (
      <div className="flex justify-center mt-2 relative z-10">
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600/90 to-amber-500/90 border border-yellow-300/60 hover:from-rose-500 hover:to-amber-400 px-3 py-1.5 text-[11px] font-bold text-white shadow-md active:scale-95 transition cursor-pointer"
        >
          <i className="fa-solid fa-mobile-screen-button text-[10px]"></i>
          <span>{isBn ? 'হোমস্ক্রিনে যুক্ত করুন' : 'Install on iOS'}</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-emerald-500/40 p-5 shadow-2xl text-left">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <i className="fa-solid fa-mobile-screen-button text-emerald-400"></i>
                <span>{isBn ? 'আইফোন / আইপ্যাডে ইনস্টল করুন' : 'Install on iPhone / iPad'}</span>
              </h3>
              <p className="mt-2.5 text-xs text-gray-300 leading-relaxed space-y-1">
                {isBn ? (
                  <>
                    ১. Safari ব্রাউজারের নিচে বা উপরে থাকা <strong>Share (শেয়ার)</strong> বাটনে চাপ দিন।
                    <br />
                    ২. নিচে স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করুন।
                    <br />
                    ৩. ডান কোণায় <strong>Add</strong> চাপলেই অ্যাপটি হোমস্ক্রিনে চলে আসবে।
                  </>
                ) : (
                  <>
                    1. Tap the <strong>Share</strong> button in Safari toolbar.
                    <br />
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-xl bg-emerald-600 hover:bg-emerald-500 py-2.5 text-xs font-black text-white cursor-pointer transition"
              >
                {isBn ? 'বুঝেছি / বন্ধ করুন' : 'Close'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  return null;
};
