import React, { useEffect, useRef, useState } from 'react';

export interface PrintPreviewPayload {
  title: string;
  documentHtml: string;
  pageCount: number;
  mode: 'a4' | 'receipt';
  onSavePdf?: () => Promise<void>;
}

interface PrintPreviewModalProps {
  payload: PrintPreviewPayload | null;
  onClose: () => void;
  isBn?: boolean;
}

const SHEET_WIDTH_PX = 794; // A4 @ 96 DPI
const RECEIPT_WIDTH_PX = 816; // 8.5 in @ 96 DPI

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  payload,
  onClose,
  isBn = true,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(0.42);
  const [pdfSaving, setPdfSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<string>('');

  const targetWidth = payload?.mode === 'receipt' ? RECEIPT_WIDTH_PX : SHEET_WIDTH_PX;

  useEffect(() => {
    if (!payload) {
      setNotice('');
      setPdfSaving(false);
      return;
    }

    const updateScale = () => {
      const el = viewportRef.current;
      if (!el) return;
      const available = Math.max(240, el.clientWidth - 16);
      setScale(Math.min(1, available / targetWidth));
    };

    updateScale();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && viewportRef.current) {
      observer = new ResizeObserver(updateScale);
      observer.observe(viewportRef.current);
    }
    window.addEventListener('resize', updateScale);
    return () => {
      window.removeEventListener('resize', updateScale);
      if (observer) observer.disconnect();
    };
  }, [payload, targetWidth]);

  if (!payload) return null;

  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  // Synchronous user-gesture window.print() call so strict mobile browsers open native Print Dialog
  const handleTriggerNativePrint = () => {
    let triggered = false;
    const onBeforePrint = () => {
      triggered = true;
    };
    window.addEventListener('beforeprint', onBeforePrint, { once: true });

    const prevTitle = document.title;
    if (payload.title) {
      document.title = payload.title;
    }
    const restoreTitle = () => {
      document.title = prevTitle;
    };
    window.addEventListener('afterprint', restoreTitle, { once: true });

    const t0 = Date.now();
    try {
      window.print();
    } catch {
      // Blocked by sandboxed iframe / WebView
    }
    const elapsed = Date.now() - t0;

    window.setTimeout(() => {
      window.removeEventListener('beforeprint', onBeforePrint);
      document.title = prevTitle;
      if (!triggered && elapsed < 120) {
        setNotice(
          isBn
            ? isInIframe
              ? 'এই প্রিভিউ অ্যাপের ভেতরে সরাসরি প্রিন্টার ডায়ালগ ব্লক করা আছে। সরাসরি প্রিন্ট করতে উপরের মেনু থেকে Chrome ব্রাউজার বা ইনস্টল করা অ্যাপে খুলুন।'
              : 'আপনার ডিভাইস ব্রাউজারে সরাসরি প্রিন্ট অপশন ওপেন হয়নি। অনুগ্রহ করে Chrome / System Browser ব্যবহার করুন।'
            : 'Direct print dialog is restricted inside this preview frame. Open in Chrome or the installed app to print directly.'
        );
      } else {
        setNotice('');
      }
    }, 180);
  };

  const handleSavePdf = async () => {
    if (!payload.onSavePdf || pdfSaving) return;
    setPdfSaving(true);
    try {
      await payload.onSavePdf();
      setNotice(isBn ? 'PDF ডাউনলোড সম্পন্ন হয়েছে।' : 'PDF downloaded.');
    } catch {
      setNotice(isBn ? 'PDF তৈরি করতে সমস্যা হয়েছে।' : 'Failed to generate PDF.');
    } finally {
      setPdfSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-2 sm:p-4 bg-slate-950/90 backdrop-blur-md">
      <div className="bg-slate-900 border border-emerald-500/35 rounded-3xl w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl text-white">
        {/* Top Bar */}
        <div className="px-4 py-3 bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 border-b border-emerald-500/25 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <i className="fa-solid fa-print text-sm"></i>
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-white truncate">
                {isBn ? 'প্রিন্ট প্রিভিউ (সরাসরি প্রিন্ট)' : 'Print Preview'}
              </h3>
              <p className="text-[11px] text-emerald-200/80 truncate">
                {payload.mode === 'receipt'
                  ? isBn
                    ? '৮.৫" × ৩.৫" অফিশিয়াল রশিদ'
                    : '8.5" × 3.5" Official Receipt'
                  : isBn
                  ? `A4 প্রিন্ট শিট (${payload.pageCount} পৃষ্ঠা)`
                  : `A4 Print Sheet (${payload.pageCount} pages)`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
            className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="px-3 py-2.5 bg-slate-900/95 border-b border-slate-800 flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTriggerNativePrint}
            className="flex-1 min-w-[140px] py-2.5 px-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg cursor-pointer active:scale-95 transition"
          >
            <i className="fa-solid fa-print text-sm"></i>
            <span>{isBn ? 'প্রিন্ট করুন (Print)' : 'Print Now'}</span>
          </button>

          {payload.onSavePdf && (
            <button
              type="button"
              onClick={handleSavePdf}
              disabled={pdfSaving}
              className="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600/70 text-slate-100 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
            >
              <i className={`fa-solid ${pdfSaving ? 'fa-spinner fa-spin' : 'fa-file-pdf text-rose-400'}`}></i>
              <span>{isBn ? 'PDF সেভ' : 'Save PDF'}</span>
            </button>
          )}
        </div>

        {notice && (
          <div className="mx-3 mt-2.5 px-3 py-2 rounded-xl bg-amber-950/75 border border-amber-400/50 text-amber-100 text-[11px] font-semibold flex items-start gap-2 shrink-0">
            <i className="fa-solid fa-circle-info text-amber-300 mt-0.5 shrink-0"></i>
            <span>{notice}</span>
          </div>
        )}

        {/* Scrollable Scaled Printable Sheet Preview */}
        <div
          ref={viewportRef}
          className="flex-1 overflow-y-auto overflow-x-hidden p-2 sm:p-3 bg-slate-950/70"
        >
          <div
            style={{
              width: `${Math.round(targetWidth * scale)}px`,
              margin: '0 auto',
            }}
          >
            <div
              style={{
                width: `${targetWidth}px`,
                transform: `scale(${scale})`,
                transformOrigin: 'top left',
              }}
              className="bg-white rounded-lg shadow-2xl overflow-hidden text-slate-950"
              dangerouslySetInnerHTML={{ __html: payload.documentHtml }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
