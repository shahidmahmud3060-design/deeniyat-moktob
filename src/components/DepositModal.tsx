import React, { useState, useEffect } from 'react';
import { Deposit, Branch } from '../types';
import { DIRECTOR_NAME, DIRECTOR_PHONE, BENGALI_MONTHS, toBnCurrency, toBnNum, formatDateDDMMYYYY, matchesMonthYear } from '../utils/storage';
import { translations, Language } from '../utils/translations';
import { exportMaktabReportPng, printMaktabReport } from '../utils/pdfExport';
import { MonthYearPicker } from './MonthYearPicker';
import { PhoneActionTrigger } from './PhoneActionTrigger';

interface DepositModalProps {
  isOpen: boolean;
  onClose: () => void;
  deposits: Deposit[];
  branches: Branch[];
  onSaveDeposit: (deposit: Deposit) => void;
  onDeleteDeposit: (id: string) => void;
  defaultBranchId?: string;
  viewOnly?: boolean;
  isAdmin?: boolean;
  language?: Language;
}

export const DepositModal: React.FC<DepositModalProps> = ({
  isOpen,
  onClose,
  deposits,
  branches,
  onSaveDeposit,
  onDeleteDeposit,
  defaultBranchId,
  viewOnly = false,
  isAdmin = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];

  const safeBranches = Array.isArray(branches) ? branches : [];
  const safeDeposits = Array.isArray(deposits) ? deposits : [];

  // Unique saved teacher names across all branches
  const savedTeachers = Array.from(
    new Set(
      safeBranches
        .map((b) => b.teacherName?.trim())
        .filter((name): name is string => Boolean(name && name.length > 0))
    )
  );

  const recipientOptions = [
    `${isBn ? 'পরিচালক: ' : 'Director: '}${DIRECTOR_NAME}`,
    ...savedTeachers.map((tName) => `${isBn ? 'শিক্ষক: ' : 'Teacher: '}${tName}`),
  ];

  const [selectedBranchId, setSelectedBranchId] = useState<string>(safeBranches[0]?.id || '');
  const [viewFilterBranchId, setViewFilterBranchId] = useState<string>('all');
  const [recipient, setRecipient] = useState<string>(recipientOptions[0] || `${isBn ? 'পরিচালক: ' : 'Director: '}${DIRECTOR_NAME}`);
  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [depositedBy, setDepositedBy] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [pdfMonth, setPdfMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [pdfYear, setPdfYear] = useState<number>(() => new Date().getFullYear());
  const [periodFilter, setPeriodFilter] = useState<'month' | 'all'>('month');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [pdfStatus, setPdfStatus] = useState<{ state: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    state: 'idle',
    message: '',
  });

  // Sync defaultBranchId & centre teacher name on modal open
  useEffect(() => {
    if (!isOpen) return;
    const validDefault =
      defaultBranchId && defaultBranchId !== 'all' && defaultBranchId !== 'none' && safeBranches.some((b) => b.id === defaultBranchId)
        ? defaultBranchId
        : safeBranches[0]?.id || '';
    setSelectedBranchId(validDefault);
    if (!isAdmin && safeBranches.length <= 1) {
      setViewFilterBranchId(safeBranches[0]?.id || 'none');
    } else if (defaultBranchId && defaultBranchId !== 'none') {
      setViewFilterBranchId(defaultBranchId);
    } else {
      setViewFilterBranchId('all');
    }
    setErrorMsg('');
  }, [isOpen, isAdmin, defaultBranchId, safeBranches]);

  useEffect(() => {
    const br = safeBranches.find((b) => b.id === selectedBranchId) || safeBranches[0];
    if (br && br.teacherName) {
      setDepositedBy(br.teacherName);
    }
  }, [selectedBranchId, safeBranches]);

  if (!isOpen) return null;

  const currentBranch = safeBranches.find((b) => b.id === selectedBranchId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    if (!currentBranch) {
      setErrorMsg(
        isBn
          ? 'জমা এন্ট্রি করতে একটি নির্দিষ্ট কেন্দ্র নির্বাচন করুন! কেন্দ্র ছাড়া কোনো তথ্য সংরক্ষণ করা যাবে না।'
          : 'Please select a valid centre before saving deposit.'
      );
      return;
    }

    const parsedAmount = parseFloat(amount);
    if (!parsedAmount || parsedAmount <= 0) {
      setErrorMsg(isBn ? 'সঠিক টাকার পরিমাণ লিখুন' : 'Please enter valid deposit amount');
      return;
    }

    if (!recipient) {
      setErrorMsg(isBn ? 'অনুগ্রহ করে প্রাপক নির্বাচন করুন' : 'Please select recipient');
      return;
    }

    const newDeposit: Deposit = {
      id: `dep_${Date.now()}`,
      date,
      branchId: currentBranch.id,
      recipient,
      amount: parsedAmount,
      depositedBy: depositedBy.trim() || (currentBranch.teacherName || (isBn ? 'কেন্দ্র শিক্ষক' : 'Centre Teacher')),
      note: note.trim(),
    };

    onSaveDeposit(newDeposit);
    setSuccessMsg(isBn ? `টাকা জমা সফলভাবে এন্ট্রি হয়েছে! মোট: ${toBnCurrency(parsedAmount, isBn)}` : `Deposit of ${toBnCurrency(parsedAmount, isBn)} saved!`);
    setAmount('');
    setNote('');
    setTimeout(() => setSuccessMsg(''), 3000);
  };

  const filteredDeposits = safeDeposits.filter(
    (d) =>
      (viewFilterBranchId === 'all' || (viewFilterBranchId !== 'none' && d.branchId === viewFilterBranchId)) &&
      (periodFilter === 'all' || matchesMonthYear(d, pdfMonth, pdfYear))
  );
  const totalDeposited = filteredDeposits.reduce((sum, d) => sum + d.amount, 0);

  const handleDepositExport = async (mode: 'png' | 'print') => {
    if (pdfStatus.state === 'loading') return;
    const m = pdfMonth;
    const y = pdfYear;
    const mPad = m < 10 ? `0${m}` : `${m}`;
    const selectedBr =
      viewFilterBranchId && viewFilterBranchId !== 'all' && viewFilterBranchId !== 'none'
        ? safeBranches.find((b) => b.id === viewFilterBranchId) || null
        : safeBranches.length === 1
        ? safeBranches[0]
        : null;
    const brName = selectedBr
      ? selectedBr.name
      : isBn
      ? 'দ্বীনিয়াত মক্তব (সব কেন্দ্র)'
      : 'Deeniyat Maktab (All Centres)';

    const isPrint = mode === 'print';
    setPdfStatus({
      state: 'loading',
      message: isPrint ? 'জমা হিসাব খতিয়ান প্রিন্ট প্রস্তুত হচ্ছে...' : 'জমা হিসাব খতিয়ান PNG ছবি তৈরি হচ্ছে...',
    });
    try {
      const payload = {
        reportType: 'deposit' as const,
        branchName: brName,
        branchDetails: selectedBr,
        displayMMYYYY: `${mPad}:${y}`,
        dashMMYYYY: `${mPad}-${y}`,
        monthNameBn: BENGALI_MONTHS[m - 1] || 'মার্চ',
        yearNum: y,
        periodLabel: periodFilter === 'all' ? (isBn ? 'সকল সংরক্ষিত জমা' : 'All Recorded Deposits') : undefined,
        branches: safeBranches,
        fees: [],
        bookSales: [],
        otherIncomes: [],
        expenses: [],
        deposits: filteredDeposits,
        totalFeeAmount: 0,
        totalBookSalesAmount: 0,
        totalBookBuyersCount: 0,
        totalBookQtySold: 0,
        totalOtherIncome: 0,
        grossTotalIncome: 0,
        totalExpense: 0,
        totalDeposited,
        netAccountBalance: 0,
        isBn,
      };
      const res = isPrint ? await printMaktabReport(payload) : await exportMaktabReportPng(payload);
      setPdfStatus({
        state: 'success',
        message: isPrint
          ? (res.openedPreview
              ? `প্রিন্ট প্রিভিউ খোলা হয়েছে (${toBnNum(res.pageCount, isBn)} পৃষ্ঠা) — 'প্রিন্ট করুন' বাটনে চাপ দিন`
              : `প্রিন্ট প্রস্তুত (${toBnNum(res.pageCount, isBn)} পৃষ্ঠা) — প্রিন্ট অপশন থেকে প্রিন্ট বা PDF সেভ করা যাবে`)
          : `PNG ডাউনলোড সম্পন্ন (${toBnNum(res.pageCount, isBn)}টি ছবি): ${res.fileName}`,
      });
    } catch {
      setPdfStatus({
        state: 'error',
        message: isPrint
          ? 'প্রিন্ট প্রস্তুত করতে সমস্যা হয়েছে, আবার চেষ্টা করুন।'
          : 'PNG ডাউনলোড করতে সমস্যা হয়েছে, আবার চেষ্টা করুন।',
      });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-white">
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-indigo-950 via-teal-950 to-slate-900 border-b border-emerald-500/20 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-indigo-600/30 border border-indigo-400/40 flex items-center justify-center text-indigo-300">
              <i className="fa-solid fa-wallet text-sm"></i>
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                {viewOnly
                  ? (isBn ? 'কেন্দ্রের জমার হিসাব ও তালিকা' : 'Centre Deposit Records')
                  : (isBn ? 'কেন্দ্রের টাকা জমা ব্যবস্থাপনা' : 'Centre Deposit Management')}
              </h3>
              <p className="text-[10px] text-indigo-300">{isBn ? 'শিক্ষক ও পরিচালক অনুকূলে জমা' : 'Deposits to Teacher & Director'}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-gray-300 hover:text-white transition cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {viewOnly && (
            <div className="bg-indigo-950/60 border border-indigo-400/35 rounded-xl p-2 text-center text-[11px] text-indigo-200 font-bold flex items-center justify-center gap-1.5">
              <i className="fa-solid fa-eye text-amber-300"></i>
              <span>{isBn ? 'শুধুমাত্র দেখার মোড (অ্যাডমিন প্যানেল থেকে নতুন জমা এন্ট্রি বন্ধ)' : 'Read-only Admin Oversight Mode'}</span>
            </div>
          )}

          {(isAdmin || safeBranches.length > 1) && safeBranches.length > 0 && (
            <div className="flex items-center justify-between gap-2 bg-slate-950/70 border border-indigo-500/25 rounded-xl px-3 py-2">
              <span className="text-[11px] font-bold text-indigo-200">{isBn ? 'কেন্দ্র ফিল্টার:' : 'Filter Centre:'}</span>
              <select
                value={viewFilterBranchId}
                onChange={(e) => setViewFilterBranchId(e.target.value)}
                className="bg-slate-900 border border-indigo-500/35 rounded-lg px-2 py-1 text-xs text-white font-bold outline-none"
              >
                <option value="all">{isBn ? 'সব কেন্দ্র' : 'All Centres'}</option>
                {safeBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Policy Info with Clickable Director Phone */}
          <div className="bg-indigo-950/60 border border-indigo-500/30 rounded-2xl p-3 text-xs text-indigo-200">
            <div className="flex items-start gap-2">
              <i className="fa-solid fa-shield-halved text-amber-400 text-sm mt-0.5"></i>
              <div>
                <span className="font-bold text-amber-300">{isBn ? 'নিরাপত্তা ও নীতিমালা:' : 'Security Policy:'}</span>
                <p className="text-[11px] text-gray-300 mt-0.5 leading-relaxed">
                  {isBn ? (
                    <>
                      টাকা শুধুমাত্র সংরক্ষিত শিক্ষকের কাছে অথবা পরিচালক {DIRECTOR_NAME} (
                      <PhoneActionTrigger
                        phone={DIRECTOR_PHONE}
                        contactName={DIRECTOR_NAME}
                        roleLabel="পরিচালক"
                        displayText={toBnNum(DIRECTOR_PHONE, isBn)}
                        showIcon={false}
                        language={language}
                        className="text-amber-300 underline font-mono hover:text-amber-200"
                      />
                      ) এর নামে জমা হবে।
                    </>
                  ) : (
                    <>
                      Deposits can only be assigned to Director {DIRECTOR_NAME} (
                      <PhoneActionTrigger
                        phone={DIRECTOR_PHONE}
                        contactName={DIRECTOR_NAME}
                        roleLabel="Director"
                        displayText={DIRECTOR_PHONE}
                        showIcon={false}
                        language={language}
                        className="text-amber-300 underline font-mono hover:text-amber-200"
                      />
                      ) or saved teachers.
                    </>
                  )}
                </p>
              </div>
            </div>
          </div>

          {/* Month Selector & Deposit PDF Download */}
          <div className="bg-indigo-950/50 border border-indigo-400/30 rounded-2xl p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-[11px] font-bold text-indigo-200">
                {periodFilter === 'month'
                  ? (isBn ? `${BENGALI_MONTHS[pdfMonth - 1]} ${toBnNum(pdfYear, isBn)} — মোট জমা: ${toBnCurrency(totalDeposited, isBn)}` : `${pdfMonth}/${pdfYear} Total: ${toBnCurrency(totalDeposited, isBn)}`)
                  : (isBn ? `সকল জমা মোট: ${toBnCurrency(totalDeposited, isBn)}` : `All Total: ${toBnCurrency(totalDeposited, isBn)}`)}
              </span>
              <button
                type="button"
                onClick={() => setPeriodFilter((prev) => (prev === 'month' ? 'all' : 'month'))}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold border transition cursor-pointer shrink-0 ${
                  periodFilter === 'all'
                    ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                    : 'bg-slate-900/70 border-indigo-400/30 text-indigo-200 hover:text-white'
                }`}
              >
                {periodFilter === 'all' ? (isBn ? 'সকল মাস ✓' : 'All Months ✓') : (isBn ? 'সকল মাস' : 'All')}
              </button>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <MonthYearPicker
                  month={pdfMonth}
                  year={pdfYear}
                  onChange={(m, y) => {
                    setPdfMonth(m);
                    setPdfYear(y);
                    setPeriodFilter('month');
                  }}
                  isBn={isBn}
                  compact
                />
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  disabled={pdfStatus.state === 'loading'}
                  onClick={() => handleDepositExport('png')}
                  className="px-2.5 py-1.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 border border-indigo-300/40 text-white rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-image'} text-[10px]`}></i>
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  disabled={pdfStatus.state === 'loading'}
                  onClick={() => handleDepositExport('print')}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-indigo-400/50 text-indigo-100 rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-print'} text-indigo-300 text-[10px]`}></i>
                  <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
                </button>
              </div>
            </div>
          </div>

          {pdfStatus.state !== 'idle' && (
            <div
              className={`p-2 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 ${
                pdfStatus.state === 'loading'
                  ? 'bg-cyan-950/80 border-cyan-500/40 text-cyan-200'
                  : pdfStatus.state === 'success'
                  ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-200'
                  : 'bg-rose-950/80 border-rose-500/40 text-rose-200'
              }`}
            >
              <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : pdfStatus.state === 'success' ? 'fa-circle-check text-emerald-400' : 'fa-triangle-exclamation text-rose-400'}`}></i>
              <span className="break-all">{pdfStatus.message}</span>
            </div>
          )}

          {/* Deposit Form (Hidden when viewOnly) */}
          {!viewOnly && (
          <form onSubmit={handleSubmit} className="bg-slate-800/80 border border-emerald-500/20 rounded-2xl p-3.5 space-y-3">
            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5 border-b border-slate-700/60 pb-2">
              <i className="fa-solid fa-circle-dollar-to-slot text-xs"></i>
              <span>{isBn ? 'নতুন জমা এন্ট্রি করুন' : 'Add New Deposit'}</span>
            </div>

            {errorMsg && (
              <div className="text-[11px] bg-rose-950/80 border border-rose-500/40 text-rose-200 px-3 py-1.5 rounded-xl">
                {errorMsg}
              </div>
            )}
            {successMsg && (
              <div className="text-[11px] bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 px-3 py-1.5 rounded-xl">
                {successMsg}
              </div>
            )}

            {/* কেন্দ্র নির্বাচন */}
            <div>
              <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                {isBn ? 'জমা প্রদানকারী কেন্দ্র' : 'Depositing Centre'} <span className="text-rose-400">*</span>
              </label>
              {branches.length === 0 ? (
                <div className="text-[11px] text-amber-300 bg-amber-950/40 p-2 rounded-xl">
                  {isBn ? 'কোনো কেন্দ্র যুক্ত নেই' : 'No centres available'}
                </div>
              ) : (
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-emerald-100 font-bold outline-none focus:border-indigo-400"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} ({b.location})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Requirement 9: জমা দানকারী ব্যক্তির নাম কেন্দ্রের শিক্ষকের নামের সাথে অটো সিলেক্ট হবে */}
            <div>
              <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                {isBn ? 'জমা দানকারী ব্যক্তি (কেন্দ্রের শিক্ষক অটো)' : 'Depositor (Centre Teacher Auto)'}
              </label>
              <input
                type="text"
                value={depositedBy}
                onChange={(e) => setDepositedBy(e.target.value)}
                placeholder={isBn ? 'কেন্দ্রের ওস্তাদের নাম' : 'Teacher name'}
                className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none focus:border-indigo-400"
              />
            </div>

            {/* জমা গ্রহণকারী (Strict Dropdown Only) */}
            <div>
              <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                {isBn ? 'জমা গ্রহণকারীর নাম (পরিচালক / শিক্ষক)' : 'Recipient (Director / Teacher)'} <span className="text-rose-400">*</span>
              </label>
              <select
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                className="w-full bg-slate-900 border border-indigo-400/50 rounded-xl px-3 py-2 text-xs text-amber-300 font-extrabold outline-none focus:border-indigo-400"
              >
                {recipientOptions.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            {/* টাকার পরিমাণ ও তারিখ */}
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'জমার পরিমাণ (টাকা)' : 'Amount (৳)'} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="5000"
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-300 font-black outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'জমার তারিখ' : 'Deposit Date'}
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-indigo-400"
                />
              </div>
            </div>

            <div>
              <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                {isBn ? 'মন্তব্য / রেফারেন্স' : 'Note / Reference'}
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isBn ? 'হিসাব নম্বর / চালান' : 'Ref no.'}
                className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-indigo-400"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-gradient-to-r from-indigo-600 to-teal-600 hover:from-indigo-500 hover:to-teal-500 text-white font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
            >
              <i className="fa-solid fa-check"></i>
              <span>{isBn ? 'জমা নিশ্চিত করুন' : 'Confirm Deposit'}</span>
            </button>
          </form>
          )}

          {/* Deposit Ledger & History */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-1">
                <i className="fa-solid fa-list-check text-amber-400"></i>
                {isBn ? `জমা বিবরণী (${toBnNum(filteredDeposits.length, isBn)}টি)` : `Deposits (${filteredDeposits.length})`}
              </span>
              <span className="text-xs font-black text-amber-300 tabular-nums">
                {isBn ? 'মোট: ' : 'Total: '}{toBnCurrency(totalDeposited, isBn)}
              </span>
            </div>

            {filteredDeposits.length === 0 ? (
              <div className="p-4 bg-slate-800/40 rounded-2xl border border-dashed border-indigo-500/20 text-center text-xs text-gray-400">
                {isBn ? 'কোনো জমার হিসাব এখনও এন্ট্রি করা হয়নি।' : 'No deposits recorded yet.'}
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {filteredDeposits.slice().reverse().map((d) => {
                  const br = safeBranches.find((b) => b.id === d.branchId);
                  return (
                    <div
                      key={d.id}
                      className="p-3 bg-slate-800/90 border border-indigo-500/20 rounded-2xl flex items-center justify-between gap-2 shadow"
                    >
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <i className="fa-solid fa-user-check text-emerald-400 text-xs"></i>
                          <span>{d.recipient}</span>
                        </div>
                        <div className="text-[11px] text-gray-300 mt-0.5">
                          {isBn ? 'কেন্দ্র: ' : 'Centre: '}{br ? br.name : 'N/A'}
                        </div>
                        <div className="text-[10px] text-gray-400 mt-0.5 flex items-center gap-2">
                          <span>{isBn ? 'তারিখ: ' : 'Date: '}<span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(d.date, isBn)}</span></span>
                          <span>{isBn ? 'জমাদানকারী: ' : 'By: '}{d.depositedBy}</span>
                        </div>
                      </div>

                      <div className="text-right flex flex-col items-end gap-1 shrink-0 tabular-nums">
                        <span className="text-xs font-black text-amber-300">
                          {toBnCurrency(d.amount, isBn)}
                        </span>
                        {!viewOnly && (
                          <button
                            type="button"
                            onClick={() => onDeleteDeposit(d.id)}
                            className="px-2 py-0.5 bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 rounded text-[10px] cursor-pointer"
                          >
                            {t.delete}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-900 border-t border-emerald-500/20">
          <button
            onClick={onClose}
            className="w-full bg-slate-800 hover:bg-slate-700 text-gray-300 font-bold py-2 rounded-xl text-xs transition"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
