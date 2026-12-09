import React, { useState, useEffect, useRef } from 'react';
import { DailyAttendanceRecord, Branch, TimeSlot, Student } from '../types';
import { toBnNum, getDayNameBn, BENGALI_MONTHS, DIRECTOR_NAME, DEVELOPER_NAME, formatDateDDMMYYYY } from '../utils/storage';
import { translations, Language, ENGLISH_MONTHS } from '../utils/translations';
import { exportMonthlyAttendancePng, printMonthlyAttendance } from '../utils/pdfExport';

interface AttendanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  branches: Branch[];
  records: DailyAttendanceRecord[];
  students?: Student[];
  onSaveRecord: (record: DailyAttendanceRecord) => void;
  defaultBranchId?: string;
  isAdmin?: boolean;
  language?: Language;
}

export const AttendanceModal: React.FC<AttendanceModalProps> = ({
  isOpen,
  onClose,
  branches,
  records,
  students = [],
  onSaveRecord,
  defaultBranchId,
  isAdmin = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];

  const safeBranches = Array.isArray(branches) ? branches : [];
  const safeRecords = Array.isArray(records) ? records : [];

  const [activeTab, setActiveTab] = useState<'daily' | 'monthly'>('daily');

  // Daily Attendance Form states
  const [selectedBranchId, setSelectedBranchId] = useState<string>(() => {
    if (defaultBranchId && defaultBranchId !== 'all' && defaultBranchId !== 'none') return defaultBranchId;
    return safeBranches[0]?.id || '';
  });

  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [boysCount, setBoysCount] = useState<string>('0');
  const [girlsCount, setGirlsCount] = useState<string>('0');
  const [newAdmission, setNewAdmission] = useState<string>('নেই');
  const [generatedPost, setGeneratedPost] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pdfStatus, setPdfStatus] = useState<{ state: 'idle' | 'loading' | 'success' | 'error'; message: string }>({
    state: 'idle',
    message: '',
  });

  // Month navigation for Monthly Report (Requirement 13)
  const now = new Date();
  const [reportYear, setReportYear] = useState<number>(now.getFullYear());
  const [reportMonthIdx, setReportMonthIdx] = useState<number>(now.getMonth()); // 0-11

  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      return;
    }
    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setActiveTab('daily');
      setSaveSuccess(false);
      setErrorMsg('');
      setPdfStatus({ state: 'idle', message: '' });
      if (defaultBranchId && defaultBranchId !== 'all' && defaultBranchId !== 'none' && safeBranches.some((b) => b.id === defaultBranchId)) {
        setSelectedBranchId(defaultBranchId);
      } else if (safeBranches.length > 0) {
        setSelectedBranchId(safeBranches[0].id);
      } else {
        setSelectedBranchId('');
      }
    }
  }, [isOpen, defaultBranchId, safeBranches]);

  if (!isOpen) return null;

  const currentBranch = safeBranches.find((b) => b.id === selectedBranchId) || safeBranches[0];
  const branchName = currentBranch ? currentBranch.name : (isBn ? 'কেন্দ্র নির্বাচন করুন' : 'Select Centre');
  const branchLocation = currentBranch ? currentBranch.location : (isBn ? 'স্থান নির্ধারণ করা হয়নি' : 'Location not set');
  const timeSlot: TimeSlot = currentBranch ? currentBranch.timeSlot : 'সকাল';
  const teacherName = currentBranch ? currentBranch.teacherName : (isBn ? 'নিযুক্ত ওস্তাদ নেই' : 'No teacher');
  const dayName = getDayNameBn(date, isBn);

  const branchStudents = (students || []).filter((s) => s.branchId === currentBranch?.id);
  const registeredBoys = branchStudents.filter((s) => s.gender !== 'girl').length;
  const registeredGirls = branchStudents.filter((s) => s.gender === 'girl').length;

  const isMonthlyAllCentres = selectedBranchId === 'all' && (isAdmin || safeBranches.length > 1);
  const monthlyBranchObj = isMonthlyAllCentres ? null : (safeBranches.find((b) => b.id === selectedBranchId) || safeBranches[0] || null);
  const monthlyDisplayBranchName = isMonthlyAllCentres
    ? (isBn ? 'দ্বীনিয়াত মক্তব (সব কেন্দ্র একত্রে)' : 'Deeniyat Maktab (All Centres)')
    : monthlyBranchObj?.name || branchName;

  // Requirement 13: মাস সিলেক্ট করে আগে ও পরের রিপোর্ট দেখা যাবে
  const handlePrevMonth = () => {
    if (reportMonthIdx === 0) {
      setReportMonthIdx(11);
      setReportYear(reportYear - 1);
    } else {
      setReportMonthIdx(reportMonthIdx - 1);
    }
  };

  const handleNextMonth = () => {
    if (reportMonthIdx === 11) {
      setReportMonthIdx(0);
      setReportYear(reportYear + 1);
    } else {
      setReportMonthIdx(reportMonthIdx + 1);
    }
  };

  const selectedMonthName = isBn ? BENGALI_MONTHS[reportMonthIdx] : ENGLISH_MONTHS[reportMonthIdx];

  // Records for current selected month: sorted by date
  const monthlyRecords = safeRecords
    .filter((r) => {
      const matchBranch = !selectedBranchId || selectedBranchId === 'all' || r.branchId === selectedBranchId;
      const rDate = new Date(r.date);
      return (
        matchBranch &&
        rDate.getMonth() === reportMonthIdx &&
        rDate.getFullYear() === reportYear
      );
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  const handlePostUpdate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBranch) {
      setErrorMsg(isBn ? 'অনুগ্রহ করে প্রথমে একটি কেন্দ্র যুক্ত করুন বা নির্বাচন করুন।' : 'Please add or select a centre first.');
      return;
    }
    setErrorMsg('');

    const boys = parseInt(boysCount, 10) || 0;
    const girls = parseInt(girlsCount, 10) || 0;
    const total = boys + girls;

    const newRecord: DailyAttendanceRecord = {
      id: `att_${Date.now()}`,
      branchId: currentBranch.id,
      branchName: currentBranch.name,
      branchLocation: currentBranch.location,
      date,
      dayName,
      timeSlot,
      boysCount: boys,
      girlsCount: girls,
      totalCount: total,
      newAdmission: newAdmission.trim() || (isBn ? 'নেই' : 'None'),
      teacherName: currentBranch.teacherName || (isBn ? 'অনির্ধারিত' : 'Unassigned'),
      createdAt: new Date().toISOString(),
    };

    onSaveRecord(newRecord);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3500);

    const postText = `📚 কেন্দ্রের নাম: ${currentBranch.name}
📍 কেন্দ্রের স্থান: ${currentBranch.location}
📅 তারিখ: ${formatDateDDMMYYYY(date, isBn)}
🗓️ বার ও সময়: ${dayName}, ${timeSlot}
👦 ছাত্র সংখ্যা: ${toBnNum(boys, isBn)} জন
👧 ছাত্রী সংখ্যা: ${toBnNum(girls, isBn)} জন
👥 মোট উপস্থিতি: ${toBnNum(total, isBn)} জন
🆕 এ মাসে নতুন ভর্তি: ${newAdmission.trim() || 'নেই'}
👨‍🏫 শিক্ষক: ${currentBranch.teacherName || 'অনির্ধারিত'}`;

    setGeneratedPost(postText);
  };

  const handleCopyText = async () => {
    if (!generatedPost) return;
    try {
      await navigator.clipboard.writeText(generatedPost);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2500);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = generatedPost;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2500);
    }
  };

  const WHATSAPP_GROUP_URL = 'https://chat.whatsapp.com/Jtj0v0e8LYWExexeRj0VLC?s=cl&p=a&iam=2';

  const copyPostSyncFallback = (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        void navigator.clipboard.writeText(text).catch(() => {});
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
    } catch {
      // ignore clipboard errors silently
    }
  };

  const handleSendWhatsApp = () => {
    if (!generatedPost) return;
    copyPostSyncFallback(generatedPost);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 3500);

    const groupUrlWithText = `${WHATSAPP_GROUP_URL}&text=${encodeURIComponent(generatedPost)}`;
    const link = document.createElement('a');
    link.href = groupUrlWithText;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintMonthlyAttendance = async () => {
    if (pdfStatus.state === 'loading') return;
    setPdfStatus({
      state: 'loading',
      message: isBn ? 'দৈনিক উপস্থিতি বিবরণী প্রিন্ট প্রস্তুত হচ্ছে...' : 'Preparing daily attendance print...',
    });
    try {
      const result = await printMonthlyAttendance({
        branchName: monthlyDisplayBranchName,
        branchDetails: monthlyBranchObj,
        branches: safeBranches,
        monthName: selectedMonthName,
        monthNum: reportMonthIdx + 1,
        yearNum: reportYear,
        records: monthlyRecords,
        isBn,
      });
      setPdfStatus({
        state: 'success',
        message: result.openedPreview
          ? (isBn
              ? `প্রিন্ট প্রিভিউ খোলা হয়েছে (${toBnNum(result.pageCount, isBn)} পৃষ্ঠা) — 'প্রিন্ট করুন' বাটনে চাপ দিন`
              : `Print preview opened (${result.pageCount} page) — tap Print`)
          : (isBn
              ? `প্রিন্ট প্রস্তুত (${toBnNum(result.pageCount, isBn)} পৃষ্ঠা) — প্রিন্ট অপশন থেকে প্রিন্ট বা PDF সেভ করা যাবে`
              : `Print ready (${result.pageCount} page) — you can print or save as PDF`),
      });
    } catch {
      setPdfStatus({
        state: 'error',
        message: isBn ? 'প্রিন্ট প্রস্তুত করতে সমস্যা হয়েছে, আবার চেষ্টা করুন।' : 'Failed to prepare print.',
      });
    }
  };

  const handleDownloadMonthlyAttendancePng = async () => {
    if (pdfStatus.state === 'loading') return;
    setPdfStatus({
      state: 'loading',
      message: isBn ? 'দৈনিক উপস্থিতি বিবরণী PNG ছবি তৈরি হচ্ছে...' : 'Generating daily attendance PNG...',
    });
    try {
      const result = await exportMonthlyAttendancePng({
        branchName: monthlyDisplayBranchName,
        branchDetails: monthlyBranchObj,
        branches: safeBranches,
        monthName: selectedMonthName,
        monthNum: reportMonthIdx + 1,
        yearNum: reportYear,
        records: monthlyRecords,
        isBn,
      });
      setPdfStatus({
        state: 'success',
        message: isBn
          ? `দৈনিক উপস্থিতি বিবরণী PNG ডাউনলোড সম্পন্ন (${toBnNum(result.pageCount, isBn)}টি ছবি): ${result.fileName}`
          : `Daily Attendance PNG downloaded (${result.pageCount} image): ${result.fileName}`,
      });
    } catch {
      setPdfStatus({
        state: 'error',
        message: isBn ? 'PNG ছবি তৈরি করতে সমস্যা হয়েছে, আবার চেষ্টা করুন।' : 'Failed to generate PNG.',
      });
    }
  };

  const monthlyTotalAttendanceCount = monthlyRecords.reduce((sum, r) => sum + (Number(r.totalCount) || 0), 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl w-full max-w-md max-h-[92vh] overflow-y-auto shadow-2xl flex flex-col text-white">
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-emerald-950 to-teal-950 border-b border-emerald-500/20 flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-600/30 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
              <i className="fa-solid fa-clipboard-user text-sm"></i>
            </div>
            <div>
              <h3 className="font-bold text-sm text-emerald-100">{t.btnDailyAttendance}</h3>
              <p className="text-[10px] text-emerald-300">{t.appTitle}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-gray-300 hover:text-white transition"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Tab Selection: Always show Daily Attendance Entry & Monthly Daily Attendance Summary */}
        <div className="flex border-b border-emerald-500/20 bg-slate-950/60 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('daily');
              if ((selectedBranchId === 'all' || !selectedBranchId) && safeBranches.length > 0) {
                setSelectedBranchId(safeBranches[0].id);
              }
            }}
            className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'daily'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <i className="fa-solid fa-calendar-day text-xs"></i>
            <span>{isBn ? 'দৈনিক উপস্থিতি এন্ট্রি' : 'Daily Entry'}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('monthly');
              if ((isAdmin || safeBranches.length > 1) && defaultBranchId === 'all') {
                setSelectedBranchId('all');
              }
            }}
            className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'monthly'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <i className="fa-solid fa-calendar-week text-xs"></i>
            <span>{isBn ? 'দৈনিক উপস্থিতি বিবরণী' : 'Monthly Report'}</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 space-y-4">
          {activeTab === 'daily' ? (
            <div className="space-y-4">
              {/* Daily Attendance Form */}
              <form onSubmit={handlePostUpdate} className="bg-slate-800/80 border border-emerald-500/20 rounded-2xl p-3.5 space-y-3">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5 border-b border-slate-700/60 pb-2">
                  <i className="fa-solid fa-pen-fancy text-xs"></i>
                  <span>{isBn ? 'দৈনিক উপস্থিতি এন্ট্রি ফরম' : 'Daily Attendance Form'}</span>
                </div>

                {saveSuccess && (
                  <div className="bg-emerald-950/90 border border-emerald-400 text-emerald-200 text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 shadow">
                    <i className="fa-solid fa-circle-check text-emerald-400"></i>
                    <span>{isBn ? 'দৈনিক উপস্থিতি সফলভাবে সংরক্ষিত হয়েছে!' : 'Daily attendance saved successfully!'}</span>
                  </div>
                )}

                {errorMsg && (
                  <div className="bg-rose-950/90 border border-rose-500 text-rose-200 text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 shadow">
                    <i className="fa-solid fa-triangle-exclamation text-rose-400"></i>
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* কেন্দ্র নির্বাচন */}
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'কেন্দ্র নির্বাচন করুন' : 'Select Centre'} <span className="text-rose-400">*</span>
                  </label>
                  {branches.length === 0 ? (
                    <div className="text-[11px] text-amber-300 bg-amber-950/50 p-2 rounded-xl border border-amber-500/30">
                      {isBn ? 'কোনো কেন্দ্র যুক্ত নেই' : 'No centre added'}
                    </div>
                  ) : (
                    <select
                      value={selectedBranchId}
                      onChange={(e) => setSelectedBranchId(e.target.value)}
                      className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none focus:border-emerald-400"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* কেন্দ্রের স্থান (অটোমেটিক সিলেক্ট) */}
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'কেন্দ্রের স্থান (অটো পূরণ)' : 'Location (Auto)'}
                  </label>
                  <div className="w-full bg-slate-950/70 border border-emerald-500/20 rounded-xl px-3 py-2 text-xs text-gray-200 flex items-center gap-1.5">
                    <i className="fa-solid fa-location-dot text-amber-400 text-xs"></i>
                    <span>{branchLocation}</span>
                  </div>
                </div>

                {/* তারিখ ও সময় (অটো সিলেট: সকাল নাকি বিকাল) */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                      {isBn ? 'তারিখ' : 'Date'} <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                      {isBn ? 'পড়ার সময় (অটো)' : 'Time (Auto)'}
                    </label>
                    <div className="w-full bg-slate-950/70 border border-emerald-500/20 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold flex items-center gap-1.5">
                      <i className="fa-regular fa-clock text-emerald-400 text-xs"></i>
                      <span>{dayName}, {timeSlot}</span>
                    </div>
                  </div>
                </div>

                {/* ছাত্র সংখ্যা ও ছাত্রী সংখ্যা */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[11px] font-semibold text-emerald-200">
                        👦 {isBn ? 'ছাত্র সংখ্যা' : 'Boys'}
                      </label>
                      <span className="text-[10px] text-blue-300 font-mono">
                        {isBn ? `মোট: ${toBnNum(registeredBoys, isBn)} জন` : `Total: ${registeredBoys}`}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      value={boysCount}
                      onChange={(e) => setBoysCount(e.target.value)}
                      className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-[11px] font-semibold text-emerald-200">
                        👧 {isBn ? 'ছাত্রী সংখ্যা' : 'Girls'}
                      </label>
                      <span className="text-[10px] text-pink-300 font-mono">
                        {isBn ? `মোট: ${toBnNum(registeredGirls, isBn)} জন` : `Total: ${registeredGirls}`}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      value={girlsCount}
                      onChange={(e) => setGirlsCount(e.target.value)}
                      className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                {/* এ মাসে নতুন ভর্তি */}
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    🆕 {isBn ? 'এ মাসে নতুন ভর্তি' : 'New Admissions this month'}
                  </label>
                  <input
                    type="text"
                    value={newAdmission}
                    onChange={(e) => setNewAdmission(e.target.value)}
                    placeholder={isBn ? 'যেমন: ১ জন / নেই' : 'e.g. 1 / None'}
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400"
                  />
                </div>

                {/* ওস্তাদের নাম (অটোমেটিক পূরণ) */}
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    👨‍🏫 {isBn ? 'ওস্তাদের নাম (অটোমেটিক পূরণ)' : 'Teacher Name (Auto)'}
                  </label>
                  <div className="w-full bg-slate-950/70 border border-emerald-500/20 rounded-xl px-3 py-2 text-xs text-emerald-200 font-medium flex items-center gap-1.5">
                    <i className="fa-solid fa-chalkboard-user text-teal-400 text-xs"></i>
                    <span>{teacherName}</span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={branches.length === 0}
                  className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
                >
                  <i className="fa-solid fa-arrows-rotate text-xs"></i>
                  <span>{isBn ? 'পোস্ট আপডেট করুন' : 'Generate & Update Post'}</span>
                </button>
              </form>

              {/* Generated Post Box */}
              {generatedPost && (
                <div className="bg-slate-950 border-2 border-emerald-400/60 rounded-2xl p-4 space-y-3 shadow-2xl animate-in fade-in zoom-in-95">
                  <div className="flex items-center justify-between border-b border-emerald-500/30 pb-2">
                    <span className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                      <i className="fa-solid fa-bullhorn text-xs"></i>
                      {isBn ? 'জেনারেটকৃত পোস্ট কপি / শেয়ার' : 'Generated Post'}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-bold bg-emerald-950 px-2 py-0.5 rounded-full border border-emerald-500/30">
                      {isBn ? 'প্রস্তুত' : 'Ready'}
                    </span>
                  </div>

                  <pre className="font-sans whitespace-pre-wrap text-xs text-emerald-100 bg-slate-900/90 p-3 rounded-xl border border-emerald-500/20 leading-relaxed shadow-inner">
                    {generatedPost}
                  </pre>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="bg-slate-800 hover:bg-slate-700 border border-emerald-400/50 text-emerald-200 font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 active:scale-95 transition shadow cursor-pointer"
                    >
                      <i className={`fa-solid ${copySuccess ? 'fa-check text-emerald-400' : 'fa-copy'}`}></i>
                      <span>{copySuccess ? (isBn ? 'কপি হয়েছে!' : 'Copied!') : (isBn ? 'লেখা কপি করুন' : 'Copy Text')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSendWhatsApp}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 active:scale-95 transition shadow cursor-pointer"
                    >
                      <i className="fa-brands fa-whatsapp text-sm"></i>
                      <span>{isBn ? 'হোয়াটসঅ্যাপ গ্রুপে পাঠান' : 'Send to Group'}</span>
                    </button>
                  </div>

                  {copySuccess && (
                    <div className="text-[10.5px] bg-emerald-950/80 border border-emerald-400/40 text-emerald-200 px-2.5 py-1.5 rounded-xl text-center font-semibold">
                      {isBn
                        ? '✓ পোস্ট কপি হয়ে গেছে! গ্রুপ খুললে মেসেজ বক্সে Paste করে পাঠিয়ে দিন।'
                        : '✓ Post copied! Paste in the opened WhatsApp group and send.'}
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            /* Requirement 13: Monthly Attendance View from Day 1 to entered date with Month Navigation & A4 Print */
            <div className="space-y-3">
              {/* Month Navigation (< & >) and Branch filter */}
              <div className="bg-slate-800/80 border border-emerald-500/20 rounded-2xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <button
                    onClick={handlePrevMonth}
                    className="p-1.5 bg-slate-900 hover:bg-slate-700 border border-emerald-500/30 rounded-lg text-emerald-300 text-xs font-bold"
                    title={isBn ? 'আগের মাস' : 'Previous Month'}
                  >
                    <i className="fa-solid fa-chevron-left mr-1"></i>
                    <span>{isBn ? 'আগের মাস' : 'Prev'}</span>
                  </button>

                  <span className="text-xs font-bold text-amber-300 font-mono">
                    {selectedMonthName} {toBnNum(reportYear, isBn)}
                  </span>

                  <button
                    onClick={handleNextMonth}
                    className="p-1.5 bg-slate-900 hover:bg-slate-700 border border-emerald-500/30 rounded-lg text-emerald-300 text-xs font-bold"
                    title={isBn ? 'পরের মাস' : 'Next Month'}
                  >
                    <span>{isBn ? 'পরের মাস' : 'Next'}</span>
                    <i className="fa-solid fa-chevron-right ml-1"></i>
                  </button>
                </div>

                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-2.5 py-1.5 text-xs text-emerald-200 font-bold outline-none"
                >
                  {(isAdmin || branches.length > 1) && <option value="all">{isBn ? 'সব শাখা (একত্রে)' : 'All Centres'}</option>}
                  {branches.length === 0 ? (
                    <option value="">{isBn ? 'কোনো কেন্দ্র যুক্ত নেই' : 'No centre connected'}</option>
                  ) : (
                    branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))
                  )}
                </select>
              </div>

              {/* Monthly Attendance Preview Card + Full A4 PDF Download */}
              <div className="bg-slate-950 border border-emerald-500/30 rounded-2xl p-3 shadow-xl space-y-3">
                <div className="text-center border-b border-emerald-500/20 pb-2">
                  <h3 className="text-sm font-black text-emerald-300">{t.appTitle}</h3>
                  <p className="text-xs font-bold text-white mt-0.5">{monthlyDisplayBranchName}</p>
                  <p className="text-[10px] text-amber-300 mt-0.5 font-bold">
                    {isBn ? `দৈনিক উপস্থিতি বিবরণী: ১ তারিখ হতে অদ্যবধি (${selectedMonthName} ${toBnNum(reportYear, isBn)})` : `Daily Attendance Report: Day 1 onwards (${selectedMonthName} ${reportYear})`}
                  </p>
                </div>

                {/* Summary Pill Row */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="bg-slate-900/90 border border-amber-500/25 rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-gray-300">{isBn ? 'হাজিরা দিন:' : 'Entries:'}</span>
                    <span className="font-black text-amber-300">{toBnNum(monthlyRecords.length, isBn)} দিন</span>
                  </div>
                  <div className="bg-slate-900/90 border border-emerald-500/25 rounded-xl px-2.5 py-1.5 flex items-center justify-between">
                    <span className="text-gray-300">{isBn ? 'সর্বমোট উপস্থিতি:' : 'Total Attended:'}</span>
                    <span className="font-black text-emerald-300">{toBnNum(monthlyTotalAttendanceCount, isBn)} জন</span>
                  </div>
                </div>

                {monthlyRecords.length === 0 ? (
                  <div className="text-center py-5 text-gray-400 text-xs border border-dashed border-emerald-500/20 rounded-xl">
                    <p>{isBn ? 'এই মাসে কোনো দৈনিক উপস্থিতি এন্ট্রি পাওয়া যায়নি।' : 'No attendance entries for this month.'}</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[10px] text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-900 text-emerald-300 border-b border-slate-700">
                          <th className="p-1.5">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="p-1.5">{isBn ? 'কেন্দ্র / সময়' : 'Centre / Time'}</th>
                          <th className="p-1.5 text-center">{isBn ? 'ছাত্র' : 'Boys'}</th>
                          <th className="p-1.5 text-center">{isBn ? 'ছাত্রী' : 'Girls'}</th>
                          <th className="p-1.5 text-center">{isBn ? 'মোট' : 'Total'}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthlyRecords.map((r, idx) => {
                          const recBranch = safeBranches.find((b) => b.id === r.branchId)?.name || r.branchName;
                          return (
                            <tr key={r.id} className={idx % 2 === 0 ? 'bg-slate-900/50' : 'bg-slate-950'}>
                              <td className="p-1.5 border-b border-slate-800 font-sutonny font-bold text-white whitespace-nowrap">
                                {formatDateDDMMYYYY(r.date, isBn)}
                              </td>
                              <td className="p-1.5 border-b border-slate-800 text-gray-300">
                                <div className="text-teal-300 font-bold truncate max-w-[125px]">{recBranch}</div>
                                <div className="text-[9px] text-gray-400">{r.dayName}, {r.timeSlot}</div>
                              </td>
                              <td className="p-1.5 border-b border-slate-800 text-center text-blue-300 font-bold">
                                {toBnNum(r.boysCount, isBn)}
                              </td>
                              <td className="p-1.5 border-b border-slate-800 text-center text-pink-300 font-bold">
                                {toBnNum(r.girlsCount, isBn)}
                              </td>
                              <td className="p-1.5 border-b border-slate-800 text-center text-emerald-300 font-black">
                                {toBnNum(r.totalCount, isBn)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Director & Developer Signatures */}
                <div className="pt-1.5 border-t border-slate-800 text-[8.5px] text-gray-400 flex justify-between gap-2">
                  <span className="truncate">{t.directorLabel} {DIRECTOR_NAME}</span>
                  <span className="truncate text-right">{t.developerLabel} {DEVELOPER_NAME}</span>
                </div>
              </div>

              {pdfStatus.state !== 'idle' && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] font-bold flex items-center gap-2 ${
                    pdfStatus.state === 'loading'
                      ? 'bg-cyan-950/80 border-cyan-500/40 text-cyan-200'
                      : pdfStatus.state === 'success'
                      ? 'bg-emerald-950/80 border-emerald-500/40 text-emerald-200'
                      : 'bg-rose-950/80 border-rose-500/40 text-rose-200'
                  }`}
                >
                  <i
                    className={`fa-solid ${
                      pdfStatus.state === 'loading'
                        ? 'fa-spinner fa-spin'
                        : pdfStatus.state === 'success'
                        ? 'fa-circle-check text-emerald-400'
                        : 'fa-triangle-exclamation text-rose-400'
                    }`}
                  ></i>
                  <span className="break-all">{pdfStatus.message}</span>
                </div>
              )}

              {/* Daily Attendance Report Only: Download PNG & Print */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pdfStatus.state === 'loading'}
                  onClick={handleDownloadMonthlyAttendancePng}
                  className="bg-gradient-to-r from-teal-600 to-blue-600 hover:from-teal-500 hover:to-blue-500 disabled:opacity-60 text-white font-black py-2.5 px-2 rounded-xl text-xs flex items-center justify-center gap-1.5 active:scale-95 transition shadow-lg cursor-pointer whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-image'} text-[11px]`}></i>
                  <span>{isBn ? 'PNG ডাউনলোড' : 'Download PNG'}</span>
                </button>

                <button
                  type="button"
                  disabled={pdfStatus.state === 'loading'}
                  onClick={handlePrintMonthlyAttendance}
                  className="bg-slate-800 hover:bg-slate-700 border border-emerald-400/50 disabled:opacity-60 text-white font-black py-2.5 px-2 rounded-xl text-xs flex items-center justify-center gap-1.5 active:scale-95 transition shadow-lg cursor-pointer whitespace-nowrap"
                >
                  <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-print'} text-emerald-300 text-[11px]`}></i>
                  <span>{isBn ? 'প্রিন্ট' : 'Print'}</span>
                </button>
              </div>
            </div>
          )}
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
