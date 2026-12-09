import React, { useState } from 'react';
import { Expense, Branch } from '../types';
import { BENGALI_MONTHS, toBnCurrency, toBnNum, formatDateDDMMYYYY, matchesMonthYear } from '../utils/storage';
import { translations, Language } from '../utils/translations';
import { exportMaktabReportPng, printMaktabReport } from '../utils/pdfExport';
import { MonthYearPicker } from './MonthYearPicker';

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  expenses: Expense[];
  branches: Branch[];
  onSaveExpense: (expense: Expense) => void;
  onDeleteExpense: (id: string) => void;
  onToggleToIncome?: () => void; // Requirement 5 & 6
  viewOnly?: boolean;
  defaultBranchId?: string;
  isAdmin?: boolean;
  language?: Language;
}

const EXPENSE_CATEGORIES = [
  'মক্তবের সাধারণ ব্যয়',
  'শিক্ষক হাদিয়া / ভাতা',
  'নাস্তা ও আপ্যায়ন',
  'পাঠ্য উপকরণ ও সরঞ্জাম',
  'বিদ্যুৎ ও ইউটিলিটি বিল',
  'ভাড়া ও স্থাপনা সংস্কার',
  'অনুষ্ঠান ও পুরস্কার বিতরণ',
  'অন্যান্য বিবিধ খরচ',
];

export const ExpenseModal: React.FC<ExpenseModalProps> = ({
  isOpen,
  onClose,
  expenses,
  branches,
  onSaveExpense,
  onDeleteExpense,
  onToggleToIncome,
  viewOnly = false,
  defaultBranchId,
  isAdmin = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];
  const safeBranches = Array.isArray(branches) ? branches : [];

  const [branchId, setBranchId] = useState<string>('');
  const [viewFilterBranchId, setViewFilterBranchId] = useState<string>('all');
  const [category, setCategory] = useState<string>(EXPENSE_CATEGORIES[0]);
  const [amount, setAmount] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [pdfMonth, setPdfMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [pdfYear, setPdfYear] = useState<number>(() => new Date().getFullYear());
  const [periodFilter, setPeriodFilter] = useState<'month' | 'all'>('month');
  const [errorMsg, setErrorMsg] = useState('');
  const [pdfStatus, setPdfStatus] = useState<{ state: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    state: 'idle',
    message: '',
  });

  React.useEffect(() => {
    if (!isOpen) return;
    const validDefault =
      defaultBranchId && defaultBranchId !== 'all' && defaultBranchId !== 'none' && safeBranches.some((b) => b.id === defaultBranchId)
        ? defaultBranchId
        : safeBranches[0]?.id || '';
    setBranchId(validDefault);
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetBranch = safeBranches.find((b) => b.id === branchId);
    if (!targetBranch) {
      setErrorMsg(
        isBn
          ? 'নির্দিষ্ট কেন্দ্র নির্বাচন করুন! কেন্দ্র ছাড়া ব্যয় এন্ট্রি সংরক্ষণ করা যাবে না।'
          : 'Please select a valid centre before saving expense.'
      );
      return;
    }

    const val = parseFloat(amount);
    if (!val || val <= 0) {
      setErrorMsg(isBn ? 'সঠিক ব্যয়ের পরিমাণ লিখুন' : 'Please enter valid expense amount');
      return;
    }

    const newExpense: Expense = {
      id: `exp_${Date.now()}`,
      date,
      branchId: targetBranch.id,
      category,
      amount: val,
      description: description.trim() || category,
    };

    onSaveExpense(newExpense);
    setAmount('');
    setDescription('');
    setErrorMsg('');
  };

  const safeExpenses = (Array.isArray(expenses) ? expenses : []).filter(
    (e) =>
      (viewFilterBranchId === 'all' || (viewFilterBranchId !== 'none' && e.branchId === viewFilterBranchId)) &&
      (periodFilter === 'all' || matchesMonthYear(e, pdfMonth, pdfYear))
  );
  const totalExpenseAmount = safeExpenses.reduce((sum, e) => sum + e.amount, 0);

  const handleExpenseExport = async (mode: 'png' | 'print') => {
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
      message: isPrint ? 'ব্যয় খতিয়ান প্রিন্ট প্রস্তুত হচ্ছে...' : 'ব্যয় খতিয়ান PNG ছবি তৈরি হচ্ছে...',
    });
    try {
      const payload = {
        reportType: 'expense' as const,
        branchName: brName,
        branchDetails: selectedBr,
        displayMMYYYY: `${mPad}:${y}`,
        dashMMYYYY: `${mPad}-${y}`,
        monthNameBn: BENGALI_MONTHS[m - 1] || 'মার্চ',
        yearNum: y,
        periodLabel: periodFilter === 'all' ? (isBn ? 'সকল সংরক্ষিত ব্যয়' : 'All Recorded Expenses') : undefined,
        branches: safeBranches,
        fees: [],
        bookSales: [],
        otherIncomes: [],
        expenses: safeExpenses,
        deposits: [],
        totalFeeAmount: 0,
        totalBookSalesAmount: 0,
        totalBookBuyersCount: 0,
        totalBookQtySold: 0,
        totalOtherIncome: 0,
        grossTotalIncome: 0,
        totalExpense: totalExpenseAmount,
        totalDeposited: 0,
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
        {/* Header with Toggle to Income (Requirement 5 & 6) */}
        <div className="p-4 bg-gradient-to-r from-rose-950 via-slate-900 to-slate-900 border-b border-rose-500/20 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-rose-600/30 border border-rose-400/40 flex items-center justify-center text-rose-300">
              <i className="fa-solid fa-receipt text-sm"></i>
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                {viewOnly
                  ? (isBn ? 'মক্তব ব্যয় বিবরণী ও হিসাব' : 'Maktab Expense Statement & Calculation')
                  : (isBn ? 'মক্তবের ব্যয় বিবরণী ও নতুন এন্ট্রি' : 'Maktab Expense Statement & Add Entry')}
              </h3>
              <p className="text-[10px] text-rose-300">{t.appTitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {onToggleToIncome && (
              <button
                type="button"
                onClick={onToggleToIncome}
                className="px-2.5 py-1 bg-teal-600/30 hover:bg-teal-600/50 border border-teal-400/50 text-teal-300 rounded-lg text-[10px] font-bold flex items-center gap-1 transition cursor-pointer"
                title={isBn ? 'মক্তবের আয় দেখতে চাপ দিন' : 'Toggle to Income'}
              >
                <i className="fa-solid fa-arrows-rotate text-[9px]"></i>
                <span>{isBn ? 'আয় দেখুন' : 'View Income'}</span>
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
            <div className="bg-rose-950/60 border border-rose-500/30 rounded-xl p-2 text-center text-[11px] text-rose-200 font-bold flex items-center justify-center gap-1.5">
              <i className="fa-solid fa-eye text-rose-400"></i>
              <span>{isBn ? 'শুধুমাত্র ব্যয় হিসাব প্রদর্শন (নতুন ব্যয় যুক্ত করতে মূল মেনু ব্যবহার করুন)' : 'View Only Mode (Use Main Menu to record new expenses)'}</span>
            </div>
          )}

          {/* Centre Filter for Admin & Multi-Centre */}
          {(isAdmin || safeBranches.length > 1) && safeBranches.length > 0 && (
            <div className="flex items-center justify-between gap-2 bg-slate-950/70 border border-rose-500/25 rounded-xl px-3 py-2">
              <span className="text-[11px] font-bold text-rose-200">{isBn ? 'কেন্দ্র ফিল্টার:' : 'Filter Centre:'}</span>
              <select
                value={viewFilterBranchId}
                onChange={(e) => setViewFilterBranchId(e.target.value)}
                className="bg-slate-900 border border-rose-500/35 rounded-lg px-2 py-1 text-xs text-white font-bold outline-none"
              >
                <option value="all">{isBn ? 'সব কেন্দ্র' : 'All Centres'}</option>
                {safeBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          {/* Quick Stats banner + Month Selector & Expense PDF Download */}
          <div className="bg-rose-950/50 border border-rose-500/30 rounded-2xl p-3 space-y-2.5 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] text-gray-300 font-semibold block">
                  {periodFilter === 'month'
                    ? (isBn ? `${BENGALI_MONTHS[pdfMonth - 1]} ${toBnNum(pdfYear, isBn)} — মোট ব্যয়` : `${pdfMonth}/${pdfYear} Expenses`)
                    : (isBn ? 'সর্বমোট মক্তব ব্যয়' : 'Total Expenses')}
                </span>
                <span className="text-base font-black text-rose-400">{toBnCurrency(totalExpenseAmount, isBn)}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-gray-400">
                  {isBn ? `${toBnNum(safeExpenses.length, isBn)}টি` : `${safeExpenses.length}`}
                </span>
                <button
                  type="button"
                  onClick={() => setPeriodFilter((prev) => (prev === 'month' ? 'all' : 'month'))}
                  className={`px-2 py-1 rounded-xl text-[10px] font-bold border transition cursor-pointer ${
                    periodFilter === 'all'
                      ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                      : 'bg-slate-900/70 border-rose-500/30 text-rose-200 hover:text-white'
                  }`}
                >
                  {periodFilter === 'all' ? (isBn ? 'সকল মাস ✓' : 'All Months ✓') : (isBn ? 'সকল মাস' : 'All')}
                </button>
              </div>
            </div>

            <div className="bg-slate-950/75 border border-rose-500/30 rounded-xl p-2 flex items-center gap-2">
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
                  onClick={() => handleExpenseExport('png')}
                  className="px-2.5 py-1.5 bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 border border-rose-300/40 text-white rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-image'} text-[10px]`}></i>
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  disabled={pdfStatus.state === 'loading'}
                  onClick={() => handleExpenseExport('print')}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 border border-rose-400/50 text-rose-100 rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-print'} text-rose-300 text-[10px]`}></i>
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

          {/* Add Expense Form - Hidden when viewOnly */}
          {!viewOnly && (
            <form onSubmit={handleSubmit} className="bg-slate-800/80 border border-rose-500/20 rounded-2xl p-3.5 space-y-3">
              <div className="text-xs font-bold text-rose-300 flex items-center gap-1.5 border-b border-slate-700/60 pb-2">
                <i className="fa-solid fa-file-circle-minus text-xs"></i>
                <span>{isBn ? 'নতুন ব্যয় এন্ট্রি করুন' : 'Add New Expense'}</span>
              </div>

              {errorMsg && (
                <div className="text-[11px] bg-rose-950 text-rose-200 px-3 py-1.5 rounded-xl border border-rose-500/40">
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'শাখা / কেন্দ্র' : 'Centre / Branch'}
                  </label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-2.5 py-2 text-xs text-emerald-100 outline-none"
                  >
                    {safeBranches.length === 0 ? (
                      <option value="">{isBn ? 'কোনো কেন্দ্র যুক্ত নেই' : 'No centre connected'}</option>
                    ) : (
                      safeBranches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'ব্যয়ের খাত' : 'Expense Category'}
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-2 py-2 text-xs text-white outline-none"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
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
                    className="w-full bg-slate-900 border border-rose-400/40 rounded-xl px-3 py-2 text-xs text-rose-300 font-black outline-none focus:border-rose-400"
                  />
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
              </div>

              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'ব্যয়ের বিবরণ' : 'Description'}
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={isBn ? 'যেমন: মাসিক চক, ডাস্টার ও নাস্তা খরচ' : 'Expense description'}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 outline-none"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
              >
                <i className="fa-solid fa-plus"></i>
                <span>{isBn ? 'ব্যয় এন্ট্রি সংরক্ষণ করুন' : 'Save Expense Entry'}</span>
              </button>
            </form>
          )}

          {/* Expense History List */}
          <div>
            <h4 className="text-xs font-bold text-gray-300 mb-2 flex items-center gap-1">
              <i className="fa-solid fa-clock-rotate-left text-rose-400"></i>
              {isBn ? 'ব্যয় তালিকা' : 'Expense History List'}
            </h4>

            {safeExpenses.length === 0 ? (
              <div className="p-4 bg-slate-800/40 rounded-2xl border border-dashed border-rose-500/20 text-center text-xs text-gray-400">
                {isBn ? 'কোনো ব্যয়ের হিসাব এন্ট্রি করা হয়নি।' : 'No expenses recorded yet.'}
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {safeExpenses.slice().reverse().map((exp) => {
                  const br = safeBranches.find((b) => b.id === exp.branchId);
                  return (
                    <div
                      key={exp.id}
                      className="p-3 bg-slate-800/90 border border-rose-500/20 rounded-2xl flex items-center justify-between gap-2 shadow"
                    >
                      <div>
                        <div className="text-xs font-bold text-white flex items-center gap-1.5">
                          <span className="text-rose-400">●</span>
                          <span>{exp.category}</span>
                        </div>
                        {exp.description && exp.description !== exp.category && (
                          <p className="text-[11px] text-gray-300 mt-0.5">{exp.description}</p>
                        )}
                        <div className="text-[10px] text-gray-400 mt-0.5 flex items-center gap-2">
                          <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(exp.date, isBn)}</span>
                          <span>{br ? br.name : (isBn ? 'সকল কেন্দ্র' : 'All Centres')}</span>
                        </div>
                      </div>

                      <div className="text-right flex flex-col items-end gap-1 shrink-0">
                        <span className="text-xs font-black text-rose-400">
                          -{toBnCurrency(exp.amount, isBn)}
                        </span>
                        {!viewOnly && (
                          <button
                            type="button"
                            onClick={() => onDeleteExpense(exp.id)}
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
