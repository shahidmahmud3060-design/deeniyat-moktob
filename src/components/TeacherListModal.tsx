import React, { useEffect, useMemo, useState } from 'react';
import { Branch, Student, FeePayment, TeacherWithdrawal } from '../types';
import {
  BENGALI_MONTHS,
  DIRECTOR_NAME,
  DIRECTOR_PHONE,
  parseYearMonthFromDate,
  toAsciiDigits,
  toBnCurrency,
  toBnNum,
  toTelHref,
} from '../utils/storage';
import { Language, translations } from '../utils/translations';
import { PhoneActionTrigger } from './PhoneActionTrigger';

interface TeacherListModalProps {
  isOpen: boolean;
  onClose: () => void;
  branches: Branch[];
  students: Student[];
  feePayments: FeePayment[];
  withdrawals?: TeacherWithdrawal[];
  onSaveWithdrawal?: (withdrawal: TeacherWithdrawal) => void;
  onDeleteWithdrawal?: (id: string) => void;
  defaultBranchId?: string;
  isAdmin?: boolean;
  language?: Language;
}

interface MonthlyTeacher50Row {
  key: string; // YYYY-MM
  year: number;
  month: number;
  monthLabel: string;
  count: number;
  teacher50: number;
}

const EN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function extractFeeMonthYear(fee: FeePayment): { year: number; month: number } | null {
  if (fee.monthYear) {
    const norm = toAsciiDigits(String(fee.monthYear)).trim();
    const m = /^(\d{1,2})[-:/](\d{4})$/.exec(norm);
    if (m) {
      const month = parseInt(m[1], 10);
      const year = parseInt(m[2], 10);
      if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
        return { year, month };
      }
    }
  }

  if (fee.month && fee.year !== undefined) {
    const mIdx = BENGALI_MONTHS.findIndex((bm) => bm === String(fee.month).trim());
    const yr = parseInt(toAsciiDigits(String(fee.year)).trim(), 10);
    if (mIdx >= 0 && yr >= 2000 && yr <= 2100) {
      return { year: yr, month: mIdx + 1 };
    }
  }

  return parseYearMonthFromDate(fee.date);
}

export const TeacherListModal: React.FC<TeacherListModalProps> = ({
  isOpen,
  onClose,
  branches,
  students,
  feePayments,
  defaultBranchId,
  isAdmin = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];

  const safeBranches = Array.isArray(branches) ? branches : [];

  const [selectedBranchFilter, setSelectedBranchFilter] = useState<string>('all');
  const [selectedLedgerBranchId, setSelectedLedgerBranchId] = useState<string>('');
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>('all');

  useEffect(() => {
    if (!isOpen) return;
    setSelectedMonthKey('all');
    if (safeBranches.length === 0) {
      setSelectedBranchFilter('none');
      setSelectedLedgerBranchId('');
      return;
    }
    if (defaultBranchId && defaultBranchId !== 'none' && defaultBranchId !== 'all') {
      const exists = safeBranches.some((b) => b.id === defaultBranchId);
      if (exists) {
        setSelectedBranchFilter(defaultBranchId);
        setSelectedLedgerBranchId(defaultBranchId);
        return;
      }
    }
    if (safeBranches.length === 1) {
      setSelectedBranchFilter(safeBranches[0].id);
      setSelectedLedgerBranchId(safeBranches[0].id);
    } else {
      setSelectedBranchFilter('all');
      setSelectedLedgerBranchId((prev) =>
        prev === 'all' || safeBranches.some((b) => b.id === prev) ? prev : safeBranches[0].id
      );
    }
  }, [isOpen, defaultBranchId, safeBranches]);

  const safeFeePayments = useMemo(
    () => (Array.isArray(feePayments) ? feePayments : []),
    [feePayments]
  );

  const visibleBranches =
    selectedBranchFilter === 'all' || selectedBranchFilter === 'none'
      ? safeBranches
      : safeBranches.filter((b) => b.id === selectedBranchFilter);

  const teachersList = useMemo(
    () =>
      safeBranches
        .map((b) => ({
          name: b.teacherName || (isBn ? 'নামহীন শিক্ষক' : 'Unnamed Teacher'),
          phone: b.teacherPhone,
          branchId: b.id,
          branchName: b.name,
          timeSlot: b.timeSlot,
        }))
        .filter((item) => Boolean(item.name)),
    [safeBranches, isBn]
  );

  const targetBranchId =
    selectedBranchFilter !== 'all' && selectedBranchFilter !== 'none'
      ? selectedBranchFilter
      : selectedLedgerBranchId || (teachersList[0]?.branchId ?? 'all');

  const isCombinedAllCentres = targetBranchId === 'all';
  const activeTeacher = !isCombinedAllCentres
    ? teachersList.find((item) => item.branchId === targetBranchId) || teachersList[0]
    : undefined;

  const scopedFees = useMemo(() => {
    if (isCombinedAllCentres) {
      const allowedIds = new Set(safeBranches.map((b) => b.id));
      return safeFeePayments.filter((f) => allowedIds.has(f.branchId));
    }
    if (!activeTeacher) return [];
    return safeFeePayments.filter((f) => f.branchId === activeTeacher.branchId);
  }, [isCombinedAllCentres, safeBranches, safeFeePayments, activeTeacher]);

  // All selectable months from fee payments + current month
  const allMonthOptions = useMemo(() => {
    const map = new Map<string, { key: string; monthLabel: string }>();
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth() + 1;
    const curKey = `${curY}-${String(curM).padStart(2, '0')}`;
    const curName = isBn ? BENGALI_MONTHS[curM - 1] : EN_MONTHS[curM - 1];
    map.set(curKey, { key: curKey, monthLabel: `${curName} ${toBnNum(curY, isBn)}` });

    safeFeePayments.forEach((fee) => {
      const ym = extractFeeMonthYear(fee);
      if (!ym) return;
      const key = `${ym.year}-${String(ym.month).padStart(2, '0')}`;
      if (!map.has(key)) {
        const mName = isBn ? BENGALI_MONTHS[ym.month - 1] : EN_MONTHS[ym.month - 1];
        map.set(key, { key, monthLabel: `${mName} ${toBnNum(ym.year, isBn)}` });
      }
    });

    return Array.from(map.values()).sort((a, b) => b.key.localeCompare(a.key));
  }, [safeFeePayments, isBn]);

  const monthlyBreakdown = useMemo<MonthlyTeacher50Row[]>(() => {
    const map = new Map<string, MonthlyTeacher50Row>();

    scopedFees.forEach((fee) => {
      const amt50 = (Number(fee.amount) || 0) * 0.5;
      const ym = extractFeeMonthYear(fee);
      const key = ym ? `${ym.year}-${String(ym.month).padStart(2, '0')}` : 'unknown';
      const existing = map.get(key);

      if (existing) {
        existing.count += 1;
        existing.teacher50 += amt50;
      } else {
        const monthName = ym
          ? isBn
            ? BENGALI_MONTHS[ym.month - 1]
            : EN_MONTHS[ym.month - 1]
          : isBn
          ? 'অনির্ধারিত মাস'
          : 'Other';
        const monthLabel = ym
          ? `${monthName} ${toBnNum(ym.year, isBn)}`
          : monthName;
        map.set(key, {
          key,
          year: ym?.year ?? 0,
          month: ym?.month ?? 0,
          monthLabel,
          count: 1,
          teacher50: amt50,
        });
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      if (a.key === 'unknown') return 1;
      if (b.key === 'unknown') return -1;
      return b.key.localeCompare(a.key);
    });
  }, [scopedFees, isBn]);

  const displayedMonths = useMemo(() => {
    if (selectedMonthKey === 'all') return monthlyBreakdown;
    const found = monthlyBreakdown.filter((m) => m.key === selectedMonthKey);
    if (found.length > 0) return found;
    const opt = allMonthOptions.find((o) => o.key === selectedMonthKey);
    if (opt) {
      return [
        {
          key: opt.key,
          year: parseInt(opt.key.split('-')[0], 10) || 0,
          month: parseInt(opt.key.split('-')[1], 10) || 0,
          monthLabel: opt.monthLabel,
          count: 0,
          teacher50: 0,
        },
      ];
    }
    return [];
  }, [monthlyBreakdown, selectedMonthKey, allMonthOptions]);

  const summaryTotals = useMemo(() => {
    const teacher50 = displayedMonths.reduce((sum, m) => sum + m.teacher50, 0);
    const count = displayedMonths.reduce((sum, m) => sum + m.count, 0);
    return { teacher50, count };
  }, [displayedMonths]);

  if (!isOpen) return null;

  const handleCentreFilterChange = (nextVal: string) => {
    setSelectedBranchFilter(nextVal);
    if (nextVal !== 'all' && nextVal !== 'none') {
      setSelectedLedgerBranchId(nextVal);
    }
  };

  const handleLedgerSelectChange = (nextBranchId: string) => {
    setSelectedLedgerBranchId(nextBranchId);
    if (selectedBranchFilter !== 'all' && nextBranchId !== 'all') {
      setSelectedBranchFilter(nextBranchId);
    }
  };

  const selectedMonthTitle =
    selectedMonthKey === 'all'
      ? isBn
        ? 'সকল মাসের মোট (শিক্ষকের ৫০%)'
        : 'All Months Total (Teacher 50%)'
      : `${allMonthOptions.find((o) => o.key === selectedMonthKey)?.monthLabel || ''} — ${
          isBn ? 'শিক্ষকের ৫০%' : 'Teacher 50%'
        }`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-white">
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-emerald-950 via-teal-950 to-slate-900 border-b border-emerald-500/20 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/30 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
              <i className="fa-solid fa-chalkboard-user text-sm"></i>
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                {isBn ? 'শিক্ষক তালিকা ও ৫০% বেতন' : 'Teacher List & 50% Salary'}
              </h3>
              <p className="text-[10px] text-emerald-300">{t.appTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-gray-300 hover:text-white transition cursor-pointer"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          {/* Centre Switcher Bar */}
          {safeBranches.length > 0 && (
            <div className="bg-slate-950/90 border border-emerald-500/30 rounded-2xl p-3 space-y-1.5">
              <label className="text-[11px] font-bold text-emerald-200 flex items-center gap-1.5">
                <i className="fa-solid fa-mosque text-amber-400 text-[10px]"></i>
                <span>{isBn ? 'কেন্দ্র নির্বাচন / পরিবর্তন করুন' : 'Select / Change Centre'}</span>
              </label>
              <div className="relative">
                <select
                  value={selectedBranchFilter}
                  onChange={(e) => handleCentreFilterChange(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/40 focus:border-emerald-400 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none appearance-none pr-7 cursor-pointer"
                >
                  {(isAdmin || safeBranches.length > 1) && (
                    <option value="all">
                      {isBn
                        ? `সকল কেন্দ্র (${toBnNum(safeBranches.length, isBn)}টি)`
                        : `All Centres (${safeBranches.length})`}
                    </option>
                  )}
                  {safeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} — {b.teacherName || (isBn ? 'শিক্ষক' : 'Teacher')}
                    </option>
                  ))}
                </select>
                <i className="fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-400 text-[10px] pointer-events-none"></i>
              </div>
            </div>
          )}

          {/* Director Card — Admin Only */}
          {isAdmin && (
            <div className="bg-gradient-to-r from-indigo-950/90 to-slate-900 border border-amber-400/50 rounded-2xl p-3 shadow-lg">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-[9px] bg-amber-500 text-slate-950 px-2 py-0.5 rounded-full font-black uppercase">
                    {isBn ? 'প্রধান পরিচালক' : 'Chief Director'}
                  </span>
                  <h4 className="text-xs font-extrabold text-white mt-1">{DIRECTOR_NAME}</h4>
                  <PhoneActionTrigger
                    phone={DIRECTOR_PHONE}
                    contactName={DIRECTOR_NAME}
                    roleLabel={isBn ? 'প্রধান পরিচালক' : 'Chief Director'}
                    displayText={`${isBn ? 'মোবাইল: ' : 'Mobile: '}${toBnNum(DIRECTOR_PHONE, isBn)}`}
                    language={language}
                    iconClassName="text-[9px]"
                    className="text-[11px] text-amber-300 hover:text-amber-200 font-semibold mt-0.5 underline decoration-amber-400/40"
                    title={isBn ? 'কল অথবা হোয়াটসঅ্যাপ করুন' : 'Call or WhatsApp'}
                  />
                </div>
                <div className="w-9 h-9 rounded-full bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 text-base">
                  <i className="fa-solid fa-user-tie"></i>
                </div>
              </div>
            </div>
          )}

          {/* শুধুমাত্র শিক্ষকের ৫০% বেতন (মাস সিলেক্ট ও মাসভিত্তিক হিসাব) */}
          {teachersList.length > 0 && (
            <div className="bg-slate-800/90 border border-teal-500/30 rounded-2xl p-3.5 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-700/60 pb-2">
                <span className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <i className="fa-solid fa-hand-holding-dollar text-xs"></i>
                  <span>
                    {isBn ? 'শিক্ষকের ৫০% বেতন হিসাব' : 'Teacher 50% Salary'}
                  </span>
                </span>
                <span className="text-[10px] bg-emerald-950 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/40 font-bold">
                  {isBn ? 'শুধুমাত্র ৫০%' : '50% Only'}
                </span>
              </div>

              {/* Teacher & Centre + Month Selector */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'শিক্ষক ও কেন্দ্র' : 'Teacher & Centre'}
                  </label>
                  <select
                    value={targetBranchId}
                    onChange={(e) => handleLedgerSelectChange(e.target.value)}
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-2.5 py-2 text-xs text-amber-300 font-bold outline-none cursor-pointer"
                  >
                    {safeBranches.length > 1 && selectedBranchFilter === 'all' && (
                      <option value="all">
                        {isBn ? 'সকল কেন্দ্র (একত্রে)' : 'All Centres (Combined)'}
                      </option>
                    )}
                    {teachersList.map((tc) => (
                      <option key={tc.branchId} value={tc.branchId}>
                        {tc.name} ({tc.branchName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'মাস সিলেক্ট করুন' : 'Select Month'}
                  </label>
                  <select
                    value={selectedMonthKey}
                    onChange={(e) => setSelectedMonthKey(e.target.value)}
                    className="w-full bg-slate-900 border border-amber-400/40 rounded-xl px-2.5 py-2 text-xs text-white font-bold outline-none cursor-pointer"
                  >
                    <option value="all">
                      {isBn
                        ? `সকল মাস (${toBnNum(monthlyBreakdown.length, isBn)} মাস)`
                        : `All Months (${monthlyBreakdown.length})`}
                    </option>
                    {allMonthOptions.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.monthLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* শুধুমাত্র শিক্ষকের ৫০% টাকার প্রধান কার্ড */}
              <div className="bg-gradient-to-r from-emerald-950/90 via-teal-950/80 to-slate-950 border border-emerald-400/40 rounded-2xl p-3 flex items-center justify-between gap-2 shadow-inner">
                <div>
                  <span className="text-[10.5px] text-emerald-200 font-bold block">
                    {selectedMonthTitle}
                  </span>
                  <span className="text-[10px] text-gray-300">
                    {isBn
                      ? `${toBnNum(summaryTotals.count, isBn)}টি বেতন আদায়`
                      : `${summaryTotals.count} fee entries`}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-lg font-black text-amber-300">
                    {toBnCurrency(summaryTotals.teacher50, isBn)}
                  </span>
                </div>
              </div>

              {/* প্রতি মাসের আলাদা ৫০% তালিকা (সিলেক্ট বা সকল মাস) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-emerald-200 flex items-center gap-1.5">
                    <i className="fa-solid fa-calendar-days text-amber-400 text-[10px]"></i>
                    <span>
                      {isBn ? 'মাসভিত্তিক শিক্ষকের ৫০% টাকা' : 'Monthly Teacher 50%'}
                    </span>
                  </span>
                  {selectedMonthKey !== 'all' && (
                    <button
                      type="button"
                      onClick={() => setSelectedMonthKey('all')}
                      className="text-[10px] text-amber-300 hover:text-amber-200 font-bold underline cursor-pointer"
                    >
                      {isBn ? 'সব মাস দেখুন' : 'Show All'}
                    </button>
                  )}
                </div>

                {displayedMonths.length === 0 ? (
                  <div className="p-4 bg-slate-950/70 border border-dashed border-slate-700 rounded-xl text-center text-[11px] text-gray-400">
                    {isBn
                      ? 'এখনো কোনো বেতন আদায়ের রেকর্ড পাওয়া যায়নি।'
                      : 'No fee collection records found yet.'}
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {displayedMonths.map((row) => {
                      const isRowSelected = selectedMonthKey === row.key;
                      return (
                        <button
                          type="button"
                          key={row.key}
                          onClick={() =>
                            setSelectedMonthKey((prev) => (prev === row.key ? 'all' : row.key))
                          }
                          className={`w-full text-left rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer border ${
                            isRowSelected
                              ? 'bg-emerald-950/80 border-amber-400/60'
                              : 'bg-slate-950/85 hover:bg-slate-950 border-teal-500/25'
                          }`}
                        >
                          <div>
                            <div className="text-xs font-extrabold text-white flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                              <span>{row.monthLabel}</span>
                            </div>
                            <span className="text-[10px] text-gray-400 pl-3.5 block">
                              {isBn
                                ? `${toBnNum(row.count, isBn)} জন/টি আদায়`
                                : `${row.count} entries`}
                            </span>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="text-[9px] text-emerald-300 block font-bold">
                              {isBn ? 'শিক্ষকের ৫০%' : 'Teacher 50%'}
                            </span>
                            <span className="text-sm font-black text-amber-300">
                              {toBnCurrency(row.teacher50, isBn)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Teacher and Centre Overview Cards */}
          <div>
            <h4 className="text-xs font-bold text-emerald-300 mb-2 flex items-center gap-1">
              <i className="fa-solid fa-users text-amber-400"></i>
              {isAdmin
                ? isBn
                  ? `শাখাভিত্তিক ওস্তাদগণ (${toBnNum(visibleBranches.length, isBn)}টি কেন্দ্র)`
                  : `All Teachers (${visibleBranches.length} Centres)`
                : isBn
                ? `যুক্তকৃত কেন্দ্রের শিক্ষক (${toBnNum(visibleBranches.length, isBn)}টি)`
                : 'Connected Centre Teacher'}
            </h4>

            {visibleBranches.length === 0 ? (
              <div className="p-4 bg-slate-800/40 rounded-2xl border border-dashed border-emerald-500/20 text-center text-xs text-gray-400">
                {isBn
                  ? 'এখনো কোনো কেন্দ্র যুক্ত করা হয়নি। "কেন্দ্র যুক্ত করুন" থেকে কেন্দ্র যুক্ত করুন।'
                  : 'No centre connected yet.'}
              </div>
            ) : (
              <div className="space-y-2">
                {visibleBranches.map((b) => {
                  const studentCount = students.filter((s) => s.branchId === b.id).length;
                  const branchFees = safeFeePayments.filter((f) => f.branchId === b.id);
                  const filteredBranchFees =
                    selectedMonthKey === 'all'
                      ? branchFees
                      : branchFees.filter((f) => {
                          const ym = extractFeeMonthYear(f);
                          const key = ym
                            ? `${ym.year}-${String(ym.month).padStart(2, '0')}`
                            : 'unknown';
                          return key === selectedMonthKey;
                        });
                  const b50 =
                    filteredBranchFees.reduce((sum, f) => sum + (Number(f.amount) || 0), 0) * 0.5;
                  const isActiveCard = !isCombinedAllCentres && activeTeacher?.branchId === b.id;

                  return (
                    <div
                      role="button"
                      tabIndex={0}
                      key={b.id}
                      onClick={() => handleLedgerSelectChange(b.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleLedgerSelectChange(b.id);
                        }
                      }}
                      className={`w-full text-left p-3 rounded-2xl flex items-center justify-between gap-2 shadow transition cursor-pointer border ${
                        isActiveCard
                          ? 'bg-emerald-950/70 border-emerald-400/70 ring-1 ring-emerald-400/40'
                          : 'bg-slate-800/80 hover:bg-slate-800 border-emerald-500/20'
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white">
                            {b.teacherName || (isBn ? 'ওস্তাদের নাম নেই' : 'No teacher')}
                          </span>
                          {isActiveCard && (
                            <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 font-bold">
                              নির্বাচিত
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-emerald-200 mt-0.5 flex items-center gap-1">
                          <i className="fa-solid fa-mosque text-[10px] text-teal-400"></i>
                          <span>{b.name}</span>
                        </div>
                        {b.teacherPhone && (
                          <a
                            href={toTelHref(b.teacherPhone)}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-[10px] text-amber-300 hover:text-amber-200 mt-0.5 underline decoration-amber-400/40 font-mono"
                            title={isBn ? 'সরাসরি কল করুন' : 'Call directly'}
                          >
                            <i className="fa-solid fa-phone text-[9px]"></i>
                            <span>{toBnNum(b.teacherPhone, isBn)}</span>
                          </a>
                        )}
                        {(b.jimmadarName || b.jimmadarPhone) && (
                          <div className="text-[10px] text-amber-200/90 mt-0.5 flex items-center gap-1 flex-wrap">
                            <span>জিম্মাদার: {b.jimmadarName || '-'}</span>
                            {b.jimmadarPhone && (
                              <a
                                href={toTelHref(b.jimmadarPhone)}
                                onClick={(e) => e.stopPropagation()}
                                className="text-yellow-300 hover:underline font-mono"
                                title={isBn ? 'জিম্মাদারকে কল করুন' : 'Call Jimmadar'}
                              >
                                ({toBnNum(b.jimmadarPhone, isBn)})
                              </a>
                            )}
                          </div>
                        )}
                        <div className="text-[10.5px] text-amber-300 mt-1 font-extrabold">
                          {selectedMonthKey === 'all'
                            ? isBn
                              ? 'শিক্ষকের ৫০%: '
                              : 'Teacher 50%: '
                            : isBn
                            ? 'নির্বাচিত মাসের ৫০%: '
                            : 'Selected Month 50%: '}
                          {toBnCurrency(b50, isBn)}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-xs font-bold text-cyan-300 bg-cyan-950/80 border border-cyan-500/30 px-2 py-1 rounded-xl">
                          {isBn ? `${toBnNum(studentCount, isBn)} জন ছাত্র` : `${studentCount} Students`}
                        </span>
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
            type="button"
            onClick={onClose}
            className="w-full bg-slate-800 hover:bg-slate-700 text-gray-300 font-bold py-2 rounded-xl text-xs transition cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
};
