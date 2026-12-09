import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { toBnNum, toTelHref, toWhatsAppHref } from '../utils/storage';
import { Language } from '../utils/translations';

interface PhoneActionTriggerProps {
  phone: string;
  contactName?: string;
  roleLabel?: string;
  displayText?: React.ReactNode;
  className?: string;
  iconClassName?: string;
  showIcon?: boolean;
  language?: Language;
  title?: string;
}

export const PhoneActionTrigger: React.FC<PhoneActionTriggerProps> = ({
  phone,
  contactName,
  roleLabel,
  displayText,
  className = '',
  iconClassName = 'text-[8px]',
  showIcon = true,
  language = 'bn',
  title,
}) => {
  const [open, setOpen] = useState(false);
  const isBn = language === 'bn';

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open]);

  const telHref = toTelHref(phone);
  const waHref = toWhatsAppHref(phone);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className={`cursor-pointer bg-transparent border-0 p-0 inline-flex items-center gap-1 ${className}`}
        title={
          title ||
          (isBn ? 'কল অথবা হোয়াটসঅ্যাপ অপশন দেখুন' : 'Choose Call or WhatsApp')
        }
      >
        {showIcon && <i className={`fa-solid fa-phone ${iconClassName}`}></i>}
        <span>{displayText ?? toBnNum(phone, isBn)}</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[999] flex items-end sm:items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-fadeIn"
            onClick={() => setOpen(false)}
          >
            <div
              className="w-full max-w-sm bg-gradient-to-br from-slate-900 via-slate-950 to-emerald-950/95 border-2 border-cyan-400/45 rounded-3xl p-5 text-white shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
                <div className="min-w-0">
                  {roleLabel && (
                    <span className="inline-block text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-400/20 text-amber-200 border border-amber-300/40 mb-1.5">
                      {roleLabel}
                    </span>
                  )}
                  {contactName && (
                    <h4 className="text-sm sm:text-base font-black text-white truncate">
                      {contactName}
                    </h4>
                  )}
                  <p className="text-sm font-black text-cyan-300 font-mono mt-0.5 tracking-wide">
                    {toBnNum(phone, isBn)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-rose-500/80 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                  aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                >
                  <i className="fa-solid fa-xmark text-sm"></i>
                </button>
              </div>

              <p className="text-xs text-emerald-100/85 text-center font-semibold">
                {isBn
                  ? 'যোগাযোগের মাধ্যম নির্বাচন করুন:'
                  : 'Choose how you want to contact:'}
              </p>

              {/* Call & WhatsApp Action Buttons */}
              <div className="grid grid-cols-2 gap-3">
                <a
                  href={telHref}
                  onClick={() => setOpen(false)}
                  className="py-3.5 px-3 rounded-2xl bg-gradient-to-br from-sky-600 to-blue-700 hover:from-sky-500 hover:to-blue-600 border border-sky-300/50 text-white font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
                >
                  <span className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center text-lg">
                    <i className="fa-solid fa-phone-volume"></i>
                  </span>
                  <span>{isBn ? 'কল করুন' : 'Call'}</span>
                </a>

                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpen(false)}
                  className="py-3.5 px-3 rounded-2xl bg-gradient-to-br from-emerald-600 to-green-700 hover:from-emerald-500 hover:to-green-600 border border-emerald-300/50 text-white font-black text-xs sm:text-sm flex flex-col items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
                >
                  <span className="w-10 h-10 rounded-full bg-white/15 flex items-center justify-center text-xl">
                    <i className="fa-brands fa-whatsapp"></i>
                  </span>
                  <span>{isBn ? 'হোয়াটসঅ্যাপ' : 'WhatsApp'}</span>
                </a>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="w-full py-2.5 rounded-2xl bg-slate-800/90 hover:bg-slate-700 border border-slate-600/60 text-xs font-bold text-gray-200 transition cursor-pointer"
              >
                {isBn ? 'বাতিল করুন' : 'Cancel'}
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
