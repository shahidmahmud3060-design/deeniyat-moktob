import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Branch, FeePayment, Student } from '../types';
import { Language } from '../utils/translations';
import {
  buildFeeReceiptDocumentHtml,
  exportFeeReceiptPng,
  printFeeReceipt,
  resolveReceiptNo,
} from '../utils/feeReceipt';

interface FeeReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  payment: FeePayment | null;
  student?: Student | null;
  branch?: Branch | null;
  allPayments?: FeePayment[];
  language?: Language;
}

const SLIP_WIDTH_PX = 816; // 8.5 inches at 96 DPI
const SLIP_HEIGHT_PX = 336; // 3.5 inches at 96 DPI

export const FeeReceiptModal: React.FC<FeeReceiptModalProps> = ({
  isOpen,
  onClose,
  payment,
  student,
  branch,
  allPayments = [],
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const previewContainerRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState<number>(0.42);
  const [exportStatus, setExportStatus] = useState<{
    state: 'idle' | 'loading' | 'success' | 'error';
    message: string;
  }>({ state: 'idle', message: '' });

  useEffect(() => {
    if (!isOpen) {
      setExportStatus({ state: 'idle', message: '' });
      return;
    }
    if (document.fonts) {
      document.fonts
        .load("400 24px 'Bengali Handwritten Signature'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়')
        .catch(() => {});
    }
    const updateScale = () => {
      const el = previewContainerRef.current;
      if (!el) return;
      const w = el.clientWidth;
      if (w > 0) {
        setPreviewScale(Math.min(1, w / SLIP_WIDTH_PX));
      }
    };
    updateScale();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && previewContainerRef.current) {
      observer = new ResizeObserver(updateScale);
      observer.observe(previewContainerRef.current);
    }
    window.addEventListener('resize', updateScale);
    return () => {
      window.removeEventListener('resize', updateScale);
      if (observer) observer.disconnect();
    };
  }, [isOpen]);

  const resolvedPayment = useMemo(() => {
    if (!payment) return null;
    return {
      ...payment,
      studentName: student?.name || payment.studentName,
      studentRoll: student?.roll || payment.studentRoll,
      receiptNo: payment.receiptNo || resolveReceiptNo(payment, allPayments),
    };
  }, [payment, student, allPayments]);

  const receiptHtml = useMemo(() => {
    if (!resolvedPayment) return '';
    return buildFeeReceiptDocumentHtml({
      payment: resolvedPayment,
      student,
      branch,
      allPayments,
      isBn,
      templateSrc: '/receipt-template.png',
    });
  }, [resolvedPayment, student, branch, allPayments, isBn]);

  if (!isOpen || !resolvedPayment) return null;

  const handleDownloadPng = async () => {
    if (exportStatus.state === 'loading') return;
    setExportStatus({
      state: 'loading',
      message: isBn ? '৮.৫" × ৩.৫" রসিদ PNG তৈরি হচ্ছে...' : 'Generating 8.5" × 3.5" Receipt PNG...',
    });
    try {
      const res = await exportFeeReceiptPng({
        payment: resolvedPayment,
        student,
        branch,
        allPayments,
        isBn,
      });
      setExportStatus({
        state: 'success',
        message: isBn
          ? `রসিদ PNG ডাউনলোড সম্পন্ন: ${res.fileName}`
          : `Receipt PNG downloaded: ${res.fileName}`,
      });
    } catch {
      setExportStatus({
        state: 'error',
        message: isBn
          ? 'রসিদ PNG তৈরি করতে সমস্যা হয়েছে।'
          : 'Failed to generate receipt PNG.',
      });
    }
  };

  const handlePrint = async () => {
    if (exportStatus.state === 'loading') return;
    setExportStatus({
      state: 'loading',
      message: isBn ? '৮.৫" × ৩.৫" প্রিন্ট প্রস্তুত হচ্ছে...' : 'Preparing 8.5" × 3.5" print...',
    });
    try {
      const res = await printFeeReceipt({
        payment: resolvedPayment,
        student,
        branch,
        allPayments,
        isBn,
      });
      setExportStatus({
        state: 'success',
        message: res.openedPreview
          ? (isBn ? "প্রিন্ট প্রিভিউ খোলা হয়েছে — 'প্রিন্ট করুন' বাটনে চাপ দিন" : 'Print preview opened — tap Print')
          : (isBn ? 'প্রিন্ট / PDF (৮.৫" × ৩.৫") প্রস্তুত হয়েছে।' : 'Print / PDF (8.5" × 3.5") ready.'),
      });
    } catch {
      setExportStatus({
        state: 'error',
        message: isBn
          ? 'প্রিন্ট প্রস্তুত করতে সমস্যা হয়েছে।'
          : 'Failed to prepare print.',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-2.5 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="bg-slate-900 border border-emerald-400/40 rounded-3xl w-full max-w-3xl max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-white">
        {/* Modal Header */}
        <div className="p-3.5 sm:p-4 bg-gradient-to-r from-emerald-950 via-teal-950 to-sky-950 border-b border-emerald-400/25 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-300/50 flex items-center justify-center text-amber-300">
              <i className="fa-solid fa-receipt text-base"></i>
            </div>
            <div>
              <h3 className="font-black text-sm sm:text-base text-white flex items-center gap-2">
                <span>{isBn ? 'ছাত্র-ছাত্রী বেতন রসিদ স্লিপ' : 'Student Fee Receipt Slip'}</span>
                <span className="text-[10px] font-bold bg-amber-400/20 text-amber-200 border border-amber-300/40 px-2 py-0.5 rounded-md">
                  {isBn ? '৮.৫" × ৩.৫"' : '8.5" × 3.5"'}
                </span>
              </h3>
              <p className="text-[11px] text-cyan-200 font-semibold">
                {isBn
                  ? `ক্রঃ নং: ${resolvedPayment.receiptNo} • ${resolvedPayment.studentName}`
                  : `Serial No: ${resolvedPayment.receiptNo} • ${resolvedPayment.studentName}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-gray-200 hover:text-white transition cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Receipt Live Proportional Preview (Exact 8.5" x 3.5" ratio) */}
        <div className="p-3 sm:p-5 space-y-3.5">
          <div className="bg-slate-950/90 border border-emerald-500/30 rounded-2xl p-2.5 sm:p-4 shadow-inner">
            <div
              ref={previewContainerRef}
              className="w-full overflow-hidden rounded-xl shadow-xl bg-white"
              style={{ height: `${Math.round(SLIP_HEIGHT_PX * previewScale)}px` }}
            >
              <div
                style={{
                  width: `${SLIP_WIDTH_PX}px`,
                  height: `${SLIP_HEIGHT_PX}px`,
                  transform: `scale(${previewScale})`,
                  transformOrigin: 'top left',
                }}
                dangerouslySetInnerHTML={{ __html: receiptHtml }}
              />
            </div>
            <p className="text-[10px] text-center text-emerald-200/80 font-semibold mt-2">
              {isBn
                ? 'প্রকৃত রসিদ স্লিপ সাইজ: ৮.৫ ইঞ্চি × ৩.৫ ইঞ্চি (উচ্চ-রেজুলেশন প্রিন্ট ও PNG উপযোগী)'
                : 'Actual Slip Size: 8.5" × 3.5" (High-resolution Print & PNG ready)'}
            </p>
          </div>

          {exportStatus.state !== 'idle' && (
            <div
              className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                exportStatus.state === 'loading'
                  ? 'bg-cyan-950/80 border-cyan-400/40 text-cyan-200'
                  : exportStatus.state === 'success'
                  ? 'bg-emerald-950/80 border-emerald-400/40 text-emerald-200'
                  : 'bg-rose-950/80 border-rose-400/40 text-rose-200'
              }`}
            >
              <i
                className={`fa-solid ${
                  exportStatus.state === 'loading'
                    ? 'fa-spinner fa-spin'
                    : exportStatus.state === 'success'
                    ? 'fa-circle-check text-emerald-400'
                    : 'fa-triangle-exclamation text-rose-400'
                }`}
              ></i>
              <span className="break-all">{exportStatus.message}</span>
            </div>
          )}

          {/* Export Actions */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={exportStatus.state === 'loading'}
              onClick={handleDownloadPng}
              className="py-3 px-3 bg-gradient-to-r from-emerald-600 via-teal-600 to-blue-600 hover:from-emerald-500 hover:via-teal-500 hover:to-blue-500 disabled:opacity-60 border border-cyan-300/40 rounded-2xl text-xs sm:text-sm font-black text-white flex items-center justify-center gap-2 shadow-lg active:scale-95 transition cursor-pointer"
            >
              <i className={`fa-solid ${exportStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-image'}`}></i>
              <span>{isBn ? 'PNG ডাউনলোড' : 'Download PNG'}</span>
            </button>

            <button
              type="button"
              disabled={exportStatus.state === 'loading'}
              onClick={handlePrint}
              className="py-3 px-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-amber-300/50 rounded-2xl text-xs sm:text-sm font-black text-amber-100 flex items-center justify-center gap-2 shadow-lg active:scale-95 transition cursor-pointer"
            >
              <i className={`fa-solid ${exportStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-print'} text-amber-300`}></i>
              <span>{isBn ? 'প্রিন্ট / PDF' : 'Print / PDF'}</span>
            </button>
          </div>
        </div>

        {/* Close Footer */}
        <div className="p-3 bg-slate-950 border-t border-emerald-500/20">
          <button
            type="button"
            onClick={onClose}
            className="w-full bg-slate-800 hover:bg-slate-700 text-gray-200 font-bold py-2.5 rounded-xl text-xs transition cursor-pointer"
          >
            {isBn ? 'বন্ধ করুন' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
