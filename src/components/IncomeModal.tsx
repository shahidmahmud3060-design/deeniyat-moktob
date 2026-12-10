import React, { useState, useEffect } from 'react';
import { FeePayment, BookSale, OtherIncome, Branch, Student } from '../types';
import { BENGALI_MONTHS, toBnCurrency, toBnNum, INCOME_CATEGORIES, formatDateDDMMYYYY, matchesMonthYear } from '../utils/storage';
import { translations, Language } from '../utils/translations';
import { exportMaktabReportPng, printMaktabReport } from '../utils/pdfExport';
import { MonthYearPicker } from './MonthYearPicker';

interface IncomeModalProps {
  isOpen: boolean;
  onClose: () => void;
  students?: Student[];
  branches?: Branch[];
  defaultBranchId?: string;
  isAdmin?: boolean;
  feePayments: FeePayment[];
  bookSales: BookSale[];
  otherIncomes: OtherIncome[];
  onAddOtherIncome: (income: OtherIncome) => void;
  onDeleteOtherIncome: (id: string) => void;
  onToggleToExpense?: () => void; // Requirement 5 & 6: Toggle between income & expense
  viewOnly?: boolean; // When true: hide add income form
  language?: Language;
}

export const IncomeModal: React.FC<IncomeModalProps> = ({
  isOpen,
  onClose,
  students = [],
  branches = [],
  defaultBranchId,
  isAdmin = false,
  feePayments,
  bookSales,
  otherIncomes,
  onAddOtherIncome,
  onDeleteOtherIncome,
  onToggleToExpense,
  viewOnly = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];

  const safeStudents = Array.isArray(students) ? students : [];
  const safeBranches = Array.isArray(branches) ? branches : [];

  // Form & Filter states
  const [selectedBranchId, setSelectedBranchId] = useState<string>('');
  const [viewFilterBranchId, setViewFilterBranchId] = useState<string>('all');
  const [category, setCategory] = useState(INCOME_CATEGORIES[0]);
  const [title, setTitle] = useState('');
  const [donorName, setDonorName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [pdfMonth, setPdfMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [pdfYear, setPdfYear] = useState<number>(() => new Date().getFullYear());
  const [periodFilter, setPeriodFilter] = useState<'month' | 'all'>('month');
  const [errorMsg, setErrorMsg] = useState('');
  const [pdfStatus, setPdfStatus] = useState<{ state: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    state: 'idle',
    message: '',
  });

  useEffect(() => {
    if (!isOpen) return;
    const validFormBranch =
      defaultBranchId && defaultBranchId !== 'all' && defaultBranchId !== 'none' && safeBranches.some((b) => b.id === defaultBranchId)
        ? defaultBranchId
        : safeBranches[0]?.id || '';
    setSelectedBranchId(validFormBranch);
    if (!isAdmin && safeBranches.length <= 1) {
      setViewFilterBranchId(safeBranches[0]?.id || 'none');
    } else if (defaultBranchId && defaultBranchId !== 'none') {
      setViewFilterBranchId(defaultBranchId);
    } else {
      setViewFilterBranchId('all');
    }
    setErrorMsg('');
  }, [isOpen, isAdmin, defaultBranchId, safeBranches]);

  if (!isOpen) return null;

  const studentByIdMap = new Map<string, Student>(
    safeStudents.filter((s) => Boolean(s?.id)).map((s) => [String(s.id).trim(), s])
  );
  const safeFeePayments = (Array.isArray(feePayments) ? feePayments : [])
    .filter(
      (f) =>
        (viewFilterBranchId === 'all' || (viewFilterBranchId !== 'none' && f.branchId === viewFilterBranchId)) &&
        (periodFilter === 'all' || matchesMonthYear(f, pdfMonth, pdfYear))
    )
    .map((f) => {
      const st = f.studentId ? studentByIdMap.get(String(f.studentId).trim()) : undefined;
      return st
        ? { ...f, studentName: st.name || f.studentName, studentRoll: st.roll || f.studentRoll }
        : f;
    });
  const safeBookSales = (Array.isArray(bookSales) ? bookSales : [])
    .filter(
      (b) =>
        (viewFilterBranchId === 'all' || (viewFilterBranchId !== 'none' && b.branchId === viewFilterBranchId)) &&
        (periodFilter === 'all' || matchesMonthYear(b, pdfMonth, pdfYear))
    )
    .map((b) => {
      const st =
        b.studentId && b.studentId !== 'general'
          ? studentByIdMap.get(String(b.studentId).trim())
          : undefined;
      return st
        ? { ...b, studentName: st.name || b.studentName, studentRoll: st.roll || b.studentRoll }
        : b;
    });
  const safeOtherIncomes = (Array.isArray(otherIncomes) ? otherIncomes : []).filter(
    (o) =>
      (viewFilterBranchId === 'all' || (viewFilterBranchId !== 'none' && o.branchId === viewFilterBranchId)) &&
      (periodFilter === 'all' || matchesMonthYear(o, pdfMonth, pdfYear))
  );

  const totalFees = safeFeePayments.reduce((sum, f) => sum + f.amount, 0);
  const totalBookSales = safeBookSales.reduce((sum, b) => sum + b.totalAmount, 0);
  const totalOther = safeOtherIncomes.reduce((sum, o) => sum + o.amount, 0);
  const grandTotalIncome = totalFees + totalBookSales + totalOther;

  const handleAddDonation = (e: React.FormEvent) => {
    e.preventDefault();
    const targetBranch = safeBranches.find((b) => b.id === selectedBranchId);
    if (!targetBranch) {
      setErrorMsg(
        isBn
          ? 'আয় এন্ট্রি করতে একটি নির্দিষ্ট কেন্দ্র নির্বাচন করুন (অ্যাডমিন প্যানেলে কেন্দ্র তৈরি না থাকলে প্রথমে কেন্দ্র তৈরি করুন)।'
          : 'Please select a valid centre before saving income.'
      );
      return;
    }

    const val = parseFloat(amount);
    if (!val || val <= 0) {
      setErrorMsg(isBn ? 'সঠিক টাকার পরিমাণ লিখুন' : 'Please enter valid amount');
      return;
    }

    setErrorMsg('');
    onAddOtherIncome({
      id: `other_inc_${Date.now()}`,
      date,
      branchId: targetBranch.id,
      category,
      title: title.trim() || category,
      amount: val,
      donorName: donorName.trim() || (isBn ? 'হিতাকাঙ্ক্ষী দাতা' : 'Well-wisher Donor'),
    });

    setTitle('');
    setDonorName('');
    setAmount('');
  };

  const handleIncomeExport = async (mode: 'png' | 'print') => {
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

    const uniqueBuyers = new Set(
      safeBookSales.map((s) =>
        s.studentId && s.studentId !== 'general'
          ? `id:${s.studentId}`
          : `name:${(s.studentName || '').trim().toLowerCase()}_${(s.studentRoll || '').trim()}`
      )
    ).size;
    const qtySold = safeBookSales.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);

    const isPrint = mode === 'print';
    setPdfStatus({
      state: 'loading',
      message: isPrint ? 'মোট আয় খতিয়ান প্রিন্ট প্রস্তুত হচ্ছে...' : 'মোট আয় খতিয়ান PNG ছবি তৈরি হচ্ছে...',
    });
    try {
      const payload = {
        reportType: 'income' as const,
        branchName: brName,
        branchDetails: selectedBr,
        displayMMYYYY: `${mPad}:${y}`,
        dashMMYYYY: `${mPad}-${y}`,
        monthNameBn: BENGALI_MONTHS[m - 1] || 'মার্চ',
        yearNum: y,
        periodLabel: periodFilter === 'all' ? (isBn ? 'সকল সংরক্ষিত আয়' : 'All Recorded Income') : undefined,
        branches: safeBranches,
        fees: safeFeePayments,
        bookSales: safeBookSales,
        otherIncomes: safeOtherIncomes,
        expenses: [],
        deposits: [],
        totalFeeAmount: totalFees,
        totalBookSalesAmount: totalBookSales,
        totalBookBuyersCount: uniqueBuyers,
        totalBookQtySold: qtySold,
        totalOtherIncome: totalOther,
        grossTotalIncome: grandTotalIncome,
        totalExpense: 0,
        totalDeposited: 0,
        netAccountBalance: totalFees + totalBookSales + totalOther,
        isBn,
      };
      const res = isPrint ? await printMaktabReport(payload) : await exportMaktabReportPng(payload);
      setPdfStatus({
        state: 'success',
        message: isPrint
          ? `প্রিন্ট প্রস্তুত (${toBnNum(res.pageCount, isBn)} পৃষ্ঠা) — প্রিন্ট অপশন থেকে PDF সেভ করা যাবে`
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
        {/* Header with Quick Toggle to Expense */}
        <div className="p-4 bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 border-b border-emerald-500/20 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-teal-600/30 border border-teal-400/40 flex items-center justify-center text-teal-300">
              <i className="fa-solid fa-chart-line text-sm"></i>
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                {viewOnly
                  ? (isBn ? 'মোট আয় বিবরণী ও হিসাব' : 'Total Income Statement & Calculation')
                  : (isBn ? 'মোট আয় বিবরণী ও নতুন এন্ট্রি' : 'Income Statement & Add Entry')}
              </h3>
              <p className="text-[10px] text-teal-300">{t.appTitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onToggleToExpense && (
              <button
                type="button"
                onClick={onToggleToExpense}
                className="px-2.5 py-1 bg-rose-600/30 hover:bg-rose-600/50 border border-rose-400/50 text-rose-300 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                title={isBn ? 'মক্তবের ব্যয় দেখতে চাপ দিন' : 'Toggle to Expenses'}
              >
                <i className="fa-solid fa-arrows-rotate text-[9px]"></i>
                <span>{isBn ? 'ব্যয় দেখুন' : 'View Expenses'}</span>
              </button>
            )}
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-gray-300 hover:text-white transition cursor-pointer"
            >
              <i className="fa-solid fa-xmark text-sm"></i>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {viewOnly && (
            <div className="bg-emerald-950/60 border border-emerald-500/30 rounded-xl p-2 text-center text-[11px] text-emerald-200 font-bold flex items-center justify-center gap-1.5">
              <i className="fa-solid fa-eye text-emerald-400"></i>
              <span>{isBn ? 'শুধুমাত্র হিসাব ও তালিকা প্রদর্শন (নতুন আয় যুক্ত করতে মূল মেনু ব্যবহার করুন)' : 'View Only Mode (Use Main Menu to record new income)'}</span>
            </div>
          )}

          {/* Centre Filter for Admin & Multi-Centre Teachers */}
          {(isAdmin || safeBranches.length > 1) && safeBranches.length > 0 && (
            <div className="flex items-center justify-between gap-2 bg-slate-950/70 border border-emerald-500/20 rounded-xl px-3 py-2">
              <span className="text-[11px] font-bold text-emerald-200">{isBn ? 'কেন্দ্র ফিল্টার:' : 'Filter Centre:'}</span>
              <select
                value={viewFilterBranchId}
                onChange={(e) => setViewFilterBranchId(e.target.value)}
                className="bg-slate-900 border border-emerald-500/30 rounded-lg px-2 py-1 text-xs text-white font-bold outline-none"
              >
                <option value="all">{isBn ? 'সব কেন্দ্র' : 'All Centres'}</option>
                {safeBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Grand Total Income Card + Month Selector & PDF Download */}
          <div className="bg-gradient-to-br from-emerald-900/90 to-teal-950/90 border border-emerald-400/40 rounded-2xl p-3.5 shadow-xl space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] text-emerald-200 font-semibold">
                  {periodFilter === 'month'
                    ? (isBn ? `${BENGALI_MONTHS[pdfMonth - 1]} ${toBnNum(pdfYear, isBn)} — মোট আয়` : `${pdfMonth}/${pdfYear} Income`)
                    : (isBn ? 'সর্বমোট অর্জিত মোট আয়' : 'Total Gross Income')}
                </div>
                <div className="text-xl font-black text-amber-300 mt-0.5">{toBnCurrency(grandTotalIncome, isBn)}</div>
              </div>
              <button
                type="button"
                onClick={() => setPeriodFilter((prev) => (prev === 'month' ? 'all' : 'month'))}
                className={`px-2.5 py-1 rounded-xl text-[10px] font-bold border transition cursor-pointer shrink-0 ${
                  periodFilter === 'all'
                    ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                    : 'bg-slate-900/70 border-emerald-500/30 text-emerald-200 hover:text-white'
                }`}
              >
                {periodFilter === 'all' ? (isBn ? 'সকল মাস ✓' : 'All Months ✓') : (isBn ? 'সকল মাস দেখুন' : 'View All')}
              </button>
            </div>

            {/* Month Selector directly beside PNG Download & Print */}
            <div className="bg-slate-950/75 border border-teal-500/30 rounded-xl p-2 flex items-center gap-2">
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
                  onClick={() => handleIncomeExport('png')}
                  className="px-2.5 py-1.5 bg-gradient-to-r from-emerald-600 to-blue-600 hover:from-emerald-500 hover:to-blue-500 border border-teal-300/50 text-white rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-image'} text-[10px]`}></i>
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  disabled={pdfStatus.state === 'loading'}
                  onClick={() => handleIncomeExport('print')}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-teal-400/50 text-teal-100 rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-print'} text-teal-300 text-[10px]`}></i>
                  <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-emerald-700/50 text-[11px]">
              <div>
                <span className="text-gray-300 block text-[10px]">{isBn ? 'বেতন আদায়' : 'Fee Income'}</span>
                <span className="text-emerald-300 font-bold">{toBnCurrency(totalFees, isBn)}</span>
              </div>
              <div>
                <span className="text-gray-300 block text-[10px]">{isBn ? 'বই বিক্রি' : 'Book Sales'}</span>
                <span className="text-blue-300 font-bold">{toBnCurrency(totalBookSales, isBn)}</span>
              </div>
              <div>
                <span className="text-gray-300 block text-[10px]">{isBn ? 'দান / হাদিয়া' : 'Donations/Hadia'}</span>
                <span className="text-amber-300 font-bold">{toBnCurrency(totalOther, isBn)}</span>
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

          {/* Add Other Income / Donation form - Hidden when viewOnly */}
          {!viewOnly && (
            <form onSubmit={handleAddDonation} className="bg-slate-800/80 border border-emerald-500/20 rounded-2xl p-3.5 space-y-3">
              <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5 border-b border-slate-700/60 pb-2">
                <i className="fa-solid fa-hand-holding-heart text-xs"></i>
                <span>{isBn ? 'নতুন আয় যুক্ত করুন (হাদিয়া, দান ও অনুদান)' : 'Add Income (Hadia, Donation, Grants)'}</span>
              </div>

              {errorMsg && (
                <div className="text-[11px] bg-rose-950 text-rose-200 px-3 py-1.5 rounded-xl border border-rose-500/40">
                  {errorMsg}
                </div>
              )}

              {/* বাধ্যতামূলক কেন্দ্র নির্বাচন */}
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'নির্দিষ্ট কেন্দ্র নির্বাচন করুন' : 'Select Centre'} <span className="text-rose-400">*</span>
                </label>
                {safeBranches.length === 0 ? (
                  <div className="bg-amber-950/40 border border-amber-500/40 text-amber-200 p-2 rounded-xl text-[11px]">
                    {isBn ? 'কোনো কেন্দ্র যুক্ত নেই। প্রথমে কেন্দ্র তৈরি বা যুক্ত করুন।' : 'No centre connected.'}
                  </div>
                ) : (
                  <select
                    value={selectedBranchId}
                    onChange={(e) => setSelectedBranchId(e.target.value)}
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-emerald-200 font-bold outline-none"
                  >
                    {safeBranches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                )}
              </div>

              {/* খাতের নাম নির্বাচন */}
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'আয়ের খাত নির্বাচন করুন' : 'Income Category'} <span className="text-rose-400">*</span>
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none"
                >
                  {INCOME_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'বিবরণ / শিরোনাম' : 'Description / Title'}
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isBn ? 'যেমন: মক্তব উন্নয়ন হাদিয়া / দান' : 'e.g. Maktab development hadia'}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'টাকার পরিমাণ (৳)' : 'Amount (৳)'} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="500"
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'দাতার নাম' : 'Donor Name'}
                  </label>
                  <input
                    type="text"
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    placeholder={isBn ? 'নাম (ঐচ্ছিক)' : 'Name (Optional)'}
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'তারিখ' : 'Date'}
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={safeBranches.length === 0}
                className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 active:scale-95 transition shadow cursor-pointer"
              >
                <i className="fa-solid fa-plus"></i>
                <span>{isBn ? 'আয় এন্ট্রি সংরক্ষণ করুন' : 'Save Income Entry'}</span>
              </button>
            </form>
          )}

          {/* Income streams list */}
          <div>
            <h4 className="text-xs font-bold text-gray-300 mb-2 flex items-center gap-1">
              <i className="fa-solid fa-list-check text-teal-400"></i>
              {isBn ? 'সংরক্ষিত আয়ের তালিকা' : 'Income Ledger List'}
            </h4>

            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {/* Other incomes / Hadia / Donations */}
              {safeOtherIncomes.map((inc) => {
                const br = safeBranches.find((b) => b.id === inc.branchId);
                return (
                  <div key={inc.id} className="p-2.5 bg-slate-800/80 rounded-xl border border-emerald-500/20 text-xs flex justify-between items-center">
                    <div>
                      <div className="font-bold text-white flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded border border-amber-500/30 font-bold">
                          {inc.category || 'দান'}
                        </span>
                        <span>{inc.title}</span>
                      </div>
                      <div className="text-[10px] text-gray-400 mt-0.5">
                        {inc.donorName} • <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(inc.date, isBn)}</span>{br ? ` • ${br.name}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-amber-300">+{toBnCurrency(inc.amount, isBn)}</span>
                      {!viewOnly && (
                        <button
                          onClick={() => onDeleteOtherIncome(inc.id)}
                          className="text-rose-400 hover:text-rose-300 text-[10px] cursor-pointer"
                          title={isBn ? 'ডিলিট করুন' : 'Delete'}
                        >
                          <i className="fa-solid fa-trash-can"></i>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Fee payment entries */}
              {safeFeePayments.slice().reverse().map((fee) => {
                const br = safeBranches.find((b) => b.id === fee.branchId);
                return (
                  <div key={fee.id} className="p-2.5 bg-slate-800/80 rounded-xl border border-emerald-500/20 text-xs flex justify-between items-center">
                    <div>
                      <div className="font-bold text-white">{isBn ? 'বেতন: ' : 'Fee: '}<span className="font-sutonny text-sm">{fee.studentName}</span></div>
                      <div className="text-[10px] text-gray-400">
                        {isBn ? `রোল: ${toBnNum(fee.studentRoll, isBn)}` : `Roll: ${fee.studentRoll}`} ({fee.monthYear || `${fee.month} ${fee.year}`}){br ? ` • 🏢 ${br.name}` : ''}
                      </div>
                    </div>
                    <span className="font-bold text-emerald-400">+{toBnCurrency(fee.amount, isBn)}</span>
                  </div>
                );
              })}

              {/* Book sales */}
              {safeBookSales.slice(-3).reverse().map((bk) => {
                const br = safeBranches.find((b) => b.id === bk.branchId);
                return (
                  <div key={bk.id} className="p-2.5 bg-slate-800/80 rounded-xl border border-blue-500/20 text-xs flex justify-between items-center">
                    <div>
                      <div className="font-bold text-white">{isBn ? 'বই: ' : 'Book: '}{bk.bookName}</div>
                      <div className="text-[10px] text-gray-400">
                        <span className="font-sutonny text-xs text-gray-200">{bk.studentName}</span> • {toBnNum(bk.quantity, isBn)}টি{br ? ` • 🏢 ${br.name}` : ''}
                      </div>
                    </div>
                    <span className="font-bold text-blue-300">+{toBnCurrency(bk.totalAmount, isBn)}</span>
                  </div>
                );
              })}
            </div>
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

