import React, { useState, useEffect } from 'react';
import {
  MaktabDataStore,
  Branch,
  Student,
  FeePayment,
  Expense,
  Deposit,
  OtherIncome,
  BookSale,
} from '../types';
import {
  BENGALI_MONTHS,
  toBnCurrency,
  toBnNum,
  DIRECTOR_NAME,
  DIRECTOR_PHONE,
  DEVELOPER_NAME,
  DEVELOPER_PHONE,
  sortStudentsByRoll,
  matchesMonthYear,
  formatDateDDMMYYYY,
  toTelHref,
  isValidMin11Mobile,
} from '../utils/storage';
import { translations, Language } from '../utils/translations';
import { MonthYearPicker } from './MonthYearPicker';
import { exportMaktabReportPng, printMaktabReport, PdfReportType } from '../utils/pdfExport';
import { FeeReceiptModal } from './FeeReceiptModal';
import { resolveReceiptNo } from '../utils/feeReceipt';
import { PhoneActionTrigger } from './PhoneActionTrigger';

interface MonthlyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: MaktabDataStore;
  branches: Branch[];
  defaultMonthYear?: string;
  defaultBranchId?: string;
  allFeePayments?: FeePayment[];
  onSaveFeePayment?: (payment: FeePayment) => void;
  onDeleteFeePayment?: (paymentId: string) => void;
  onSaveExpense?: (expense: Expense) => void;
  onDeleteExpense?: (expenseId: string) => void;
  onSaveDeposit?: (deposit: Deposit) => void;
  onDeleteDeposit?: (depositId: string) => void;
  onAddOtherIncome?: (income: OtherIncome) => void;
  onDeleteOtherIncome?: (incomeId: string) => void;
  onSaveBookSale?: (sale: BookSale) => void;
  onDeleteBookSale?: (saleId: string) => void;
  onSaveStudent?: (student: Student) => void;
  onDeleteStudent?: (studentId: string) => void;
  isAdmin?: boolean;
  language?: Language;
}

export const MonthlyReportModal: React.FC<MonthlyReportModalProps> = ({
  isOpen,
  onClose,
  data,
  branches,
  defaultMonthYear,
  defaultBranchId,
  allFeePayments,
  onSaveFeePayment,
  onDeleteFeePayment,
  onSaveExpense,
  onDeleteExpense,
  onSaveDeposit,
  onDeleteDeposit,
  onAddOtherIncome,
  onDeleteOtherIncome,
  onSaveBookSale,
  onDeleteBookSale,
  onSaveStudent,
  isAdmin = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];

  const now = new Date();
  const currentMonthNum = now.getMonth() + 1;
  const currentYearNum = now.getFullYear();
  const initialMonthYearStr = `${currentMonthNum < 10 ? '0' + currentMonthNum : currentMonthNum}:${currentYearNum}`;

  // Single-box Month-Year combined selector (MM:YYYY, current month first)
  const [monthYearInput, setMonthYearInput] = useState<string>(initialMonthYearStr);
  const [selectedBranchId, setSelectedBranchId] = useState(() => (isAdmin || branches.length > 1 ? 'all' : branches[0]?.id || 'none'));

  useEffect(() => {
    if (!isOpen) return;
    if (defaultMonthYear && /^\d{1,2}[-:]\d{4}$/.test(defaultMonthYear)) {
      const [m, y] = defaultMonthYear.split(/[-:]/);
      const mPadded = m.length === 1 ? `0${m}` : m;
      setMonthYearInput(`${mPadded}:${y}`);
    }
    if (!isAdmin && branches.length <= 1) {
      setSelectedBranchId(branches[0]?.id || 'none');
    } else if (defaultBranchId && defaultBranchId !== 'none') {
      setSelectedBranchId(defaultBranchId);
    } else {
      setSelectedBranchId('all');
    }
  }, [isOpen, defaultMonthYear, defaultBranchId, isAdmin, branches]);

  // 6 Separate Tabs: 'students' | 'fees' | 'income' | 'expense' | 'deposit' | 'summary'
  const [activeTab, setActiveTab] = useState<'students' | 'fees' | 'income' | 'expense' | 'deposit' | 'summary'>('students');

  // Search & Filter for students
  const [studentSearch, setStudentSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  const [genderFilter, setGenderFilter] = useState<'all' | 'boy' | 'girl'>('all');

  // Edit Modals / States
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [editingDeposit, setEditingDeposit] = useState<Deposit | null>(null);
  const [editingFeePayment, setEditingFeePayment] = useState<FeePayment | null>(null);
  const [editingOtherIncome, setEditingOtherIncome] = useState<OtherIncome | null>(null);
  const [editingBookSale, setEditingBookSale] = useState<BookSale | null>(null);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [editStudentError, setEditStudentError] = useState('');
  const [activeReceiptPayment, setActiveReceiptPayment] = useState<FeePayment | null>(null);

  // A4 PDF generation & download status banner state
  const [pdfStatus, setPdfStatus] = useState<{
    state: 'idle' | 'loading' | 'success' | 'error';
    message: string;
    reportType?: PdfReportType;
  }>({ state: 'idle', message: '' });

  // Custom date for report / print header (DD-MM-YYYY)
  const [printDateInput, setPrintDateInput] = useState<string>(() => {
    const d = new Date();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    return `${d.getFullYear()}-${m < 10 ? '0' + m : m}-${day < 10 ? '0' + day : day}`;
  });

  // New quick entry modal state for selected month
  const [isQuickAddModalOpen, setIsQuickAddModalOpen] = useState<'fee' | 'expense' | 'deposit' | 'income' | null>(null);

  if (!isOpen) return null;

  const [moStr, yrStr] = monthYearInput.split(':');
  const selYear = parseInt(yrStr, 10) || currentYearNum;
  const selMonthNum = parseInt(moStr, 10) || currentMonthNum;
  const selMonthNameBn = BENGALI_MONTHS[selMonthNum - 1] || 'মার্চ';
  const displayMMYYYY = `${moStr || (currentMonthNum < 10 ? '0' + currentMonthNum : currentMonthNum)}:${selYear}`;
  const dashMMYYYY = `${moStr || (currentMonthNum < 10 ? '0' + currentMonthNum : currentMonthNum)}-${selYear}`;

  // Safe Arrays with fallbacks
  const safeStudents: Student[] = Array.isArray(data?.students) ? data.students : [];
  const safeBranches: Branch[] = Array.isArray(branches) ? branches : [];
  const studentByIdMap = new Map<string, Student>(
    safeStudents.filter((s) => Boolean(s?.id)).map((s) => [String(s.id).trim(), s])
  );
  const feePayments: FeePayment[] = (Array.isArray(data?.feePayments) ? data.feePayments : []).map((f) => {
    const st = f.studentId ? studentByIdMap.get(String(f.studentId).trim()) : undefined;
    const syncedGender: FeePayment['studentGender'] = st
      ? st.gender === 'girl'
        ? 'girl'
        : 'boy'
      : f.studentGender;
    return st
      ? {
          ...f,
          studentName: st.name || f.studentName,
          studentRoll: st.roll || f.studentRoll,
          studentGender: syncedGender,
        }
      : f;
  });
  const globalFeePayments: FeePayment[] = (
    Array.isArray(allFeePayments) && allFeePayments.length > 0 ? allFeePayments : feePayments
  ).map((f) => {
    const st = f.studentId ? studentByIdMap.get(String(f.studentId).trim()) : undefined;
    const syncedGender: FeePayment['studentGender'] = st
      ? st.gender === 'girl'
        ? 'girl'
        : 'boy'
      : f.studentGender;
    return st
      ? {
          ...f,
          studentName: st.name || f.studentName,
          studentRoll: st.roll || f.studentRoll,
          studentGender: syncedGender,
        }
      : f;
  });
  const bookSales: BookSale[] = (Array.isArray(data?.bookSales) ? data.bookSales : []).map((s) => {
    const st =
      s.studentId && s.studentId !== 'general'
        ? studentByIdMap.get(String(s.studentId).trim())
        : undefined;
    return st
      ? {
          ...s,
          studentName: st.name || s.studentName,
          studentRoll: st.roll || s.studentRoll,
        }
      : s;
  });
  const otherIncomes: OtherIncome[] = Array.isArray(data?.otherIncomes) ? data.otherIncomes : [];
  const expenses: Expense[] = Array.isArray(data?.expenses) ? data.expenses : [];
  const deposits: Deposit[] = Array.isArray(data?.deposits) ? data.deposits : [];

  // Filter items for the selected month, year and branch (timezone-safe matching)
  const filteredFees = feePayments.filter((f) => {
    const matchBranch = selectedBranchId === 'all' || f.branchId === selectedBranchId;
    return matchBranch && matchesMonthYear(f, selMonthNum, selYear);
  });

  const filteredSales = bookSales.filter((s) => {
    const matchBranch = selectedBranchId === 'all' || s.branchId === selectedBranchId;
    return matchBranch && matchesMonthYear(s, selMonthNum, selYear);
  });

  const filteredOtherIncomes = otherIncomes.filter((o) => {
    const matchBranch = selectedBranchId === 'all' || o.branchId === selectedBranchId;
    return matchBranch && matchesMonthYear(o, selMonthNum, selYear);
  });

  const filteredExpenses = expenses.filter((e) => {
    const matchBranch = selectedBranchId === 'all' || e.branchId === selectedBranchId;
    return matchBranch && matchesMonthYear(e, selMonthNum, selYear);
  });

  const filteredDeposits = deposits.filter((d) => {
    const matchBranch = selectedBranchId === 'all' || d.branchId === selectedBranchId;
    return matchBranch && matchesMonthYear(d, selMonthNum, selYear);
  });

  // Filter students by branch and sort by roll serial: 1, 2, 3, ...
  const branchStudents = sortStudentsByRoll(
    safeStudents.filter((s) => {
      return selectedBranchId === 'all' || s.branchId === selectedBranchId;
    })
  );

  // Calculate each student's payment for this specific selected month and due months
  const studentLedger = branchStudents.map((student) => {
    const thisMonthPayment = feePayments.find(
      (f) =>
        f.studentId === student.id &&
        matchesMonthYear(f, selMonthNum, selYear)
    );

    const paidAmount = thisMonthPayment ? thisMonthPayment.amount : 0;
    const isPaid = paidAmount > 0;

    let dueMonthsCount = 0;
    let admissionMonthYearStr = 'N/A';
    let totalElapsedMonths = 1;

    if (student.admissionDate) {
      const admDate = new Date(student.admissionDate);
      const admYear = admDate.getFullYear();
      const admMonth = admDate.getMonth() + 1;
      admissionMonthYearStr = `${admMonth < 10 ? '0' + admMonth : admMonth}-${admYear}`;

      totalElapsedMonths = (selYear - admYear) * 12 + (selMonthNum - admMonth) + 1;
      if (totalElapsedMonths < 1) totalElapsedMonths = 1;

      const allPaidRecords = feePayments.filter((f) => f.studentId === student.id);
      const paidCount = allPaidRecords.length;

      dueMonthsCount = Math.max(0, totalElapsedMonths - paidCount);
    }

    const branchObj = safeBranches.find((b) => b.id === student.branchId);

    return {
      student,
      branchName: branchObj ? branchObj.name : student.branchLocation || (isBn ? 'শাখা নেই' : 'No centre'),
      admissionMonthYearStr,
      paidAmount,
      isPaid,
      paymentRecord: thisMonthPayment,
      dueMonthsCount,
      totalElapsedMonths,
    };
  });

  // Filter students based on search and status
  const filteredStudentLedger = studentLedger.filter((item) => {
    const term = studentSearch.toLowerCase();
    const matchSearch =
      item.student.name.toLowerCase().includes(term) ||
      item.student.roll.toLowerCase().includes(term) ||
      (item.student.guardianPhone && item.student.guardianPhone.includes(term));

    const matchStatus =
      statusFilter === 'all' ||
      (statusFilter === 'paid' && item.isPaid) ||
      (statusFilter === 'unpaid' && !item.isPaid);

    const matchGender =
      genderFilter === 'all' ||
      (genderFilter === 'boy' && item.student.gender !== 'girl') ||
      (genderFilter === 'girl' && item.student.gender === 'girl');

    return matchSearch && matchStatus && matchGender;
  });

  // Financial calculations (no 50% label in Monthly Report)
  const totalFeeAmount = filteredFees.reduce((sum, f) => sum + f.amount, 0);
  const totalBookSalesAmount = filteredSales.reduce((sum, s) => sum + s.totalAmount, 0);
  const totalOtherIncome = filteredOtherIncomes.reduce((sum, o) => sum + o.amount, 0);

  const totalExpense = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
  const totalDeposited = filteredDeposits.reduce((sum, d) => sum + d.amount, 0);

  const netAccountBalance = (totalFeeAmount * 0.5 + totalBookSalesAmount + totalOtherIncome) - totalExpense - totalDeposited;
  const grossTotalIncome = totalFeeAmount + totalBookSalesAmount + totalOtherIncome;

  const totalBookBuyersCount = new Set(
    filteredSales.map((s) =>
      s.studentId && s.studentId !== 'general'
        ? `id:${s.studentId}`
        : `name:${(s.studentName || '').trim().toLowerCase()}_${(s.studentRoll || '').trim()}`
    )
  ).size;
  const totalBookQtySold = filteredSales.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);

  const selectedBranchObj =
    selectedBranchId === 'all' ? null : safeBranches.find((b) => b.id === selectedBranchId) || null;

  const currentBranchName =
    selectedBranchId === 'all'
      ? (isBn ? 'দ্বীনিয়াত মক্তব (সব শাখা একত্রে)' : 'Deeniyat Maktab (All Centres)')
      : selectedBranchObj?.name || (isBn ? 'নির্বাচিত শাখা' : 'Selected Centre');

  const activeReportType: PdfReportType =
    activeTab === 'fees' ? 'fee' : activeTab === 'summary' ? 'all' : activeTab;

  const baseReportOptions = {
    branchName: currentBranchName,
    branchDetails: selectedBranchObj,
    displayMMYYYY,
    dashMMYYYY,
    monthNameBn: selMonthNameBn,
    yearNum: selYear,
    customPrintDate: printDateInput,
    students: filteredStudentLedger.map((item) => item.student),
    allStudents: safeStudents,
    branches: safeBranches,
    studentsLedger: filteredStudentLedger,
    fees: filteredFees,
    bookSales: filteredSales,
    otherIncomes: filteredOtherIncomes,
    expenses: filteredExpenses,
    deposits: filteredDeposits,
    totalFeeAmount,
    totalBookSalesAmount,
    totalBookBuyersCount,
    totalBookQtySold,
    totalOtherIncome,
    grossTotalIncome,
    totalExpense,
    totalDeposited,
    netAccountBalance,
    isBn,
  };

  const handlePrintReport = async (reportType: PdfReportType = activeReportType) => {
    if (pdfStatus.state === 'loading') return;

    const labels: Record<PdfReportType, string> = {
      all: 'সকল হিসাব একসাথে',
      students: 'শিক্ষার্থীর তথ্য ও বকেয়া',
      fee: 'বেতন হিসাব',
      income: 'আয় হিসাব',
      expense: 'ব্যয় হিসাব',
      deposit: 'জমা হিসাব',
    };

    setPdfStatus({
      state: 'loading',
      reportType,
      message: `${labels[reportType]} প্রিন্ট প্রস্তুত হচ্ছে...`,
    });

    try {
      const result = await printMaktabReport({
        ...baseReportOptions,
        reportType,
      });

      setPdfStatus({
        state: 'success',
        reportType,
        message: result.openedPreview
          ? `প্রিন্ট প্রিভিউ খোলা হয়েছে (${toBnNum(result.pageCount, isBn)} পৃষ্ঠা) — 'প্রিন্ট করুন' বাটনে চাপ দিন`
          : `প্রিন্ট প্রস্তুত (${toBnNum(result.pageCount, isBn)} পৃষ্ঠা) — প্রিন্ট অপশন থেকে প্রিন্ট বা PDF সেভ করা যাবে`,
      });
    } catch (err) {
      console.error('Print error:', err);
      setPdfStatus({
        state: 'error',
        reportType,
        message: 'প্রিন্ট প্রস্তুত করতে সমস্যা হয়েছে, অনুগ্রহ করে আবার চেষ্টা করুন।',
      });
    }
  };

  const handleDownloadPng = async (reportType: PdfReportType) => {
    if (pdfStatus.state === 'loading') return;

    const labels: Record<PdfReportType, string> = {
      all: 'সকল হিসাব একসাথে',
      students: 'শিক্ষার্থীর তথ্য ও বকেয়া',
      fee: 'বেতন হিসাব',
      income: 'আয় হিসাব',
      expense: 'ব্যয় হিসাব',
      deposit: 'জমা হিসাব',
    };

    setPdfStatus({
      state: 'loading',
      reportType,
      message: `${labels[reportType]} PNG ছবি প্রস্তুত ও ডাউনলোড হচ্ছে...`,
    });

    try {
      const result = await exportMaktabReportPng({
        ...baseReportOptions,
        reportType,
      });

      setPdfStatus({
        state: 'success',
        reportType,
        message: `PNG ডাউনলোড সম্পন্ন (${toBnNum(result.pageCount, isBn)}টি ছবি): ${result.fileName}`,
      });
    } catch (err) {
      console.error('PNG export error:', err);
      setPdfStatus({
        state: 'error',
        reportType,
        message: 'PNG তৈরি করতে সমস্যা হয়েছে, অনুগ্রহ করে আবার চেষ্টা করুন।',
      });
    }
  };

  const copyTextToClipboard = async (text: string) => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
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
      setPdfStatus({
        state: 'success',
        message: isBn
          ? 'রিপোর্টের সকল তথ্য কপি করা হয়েছে! এখন মেসেঞ্জার বা হোয়াটসঅ্যাপে পেস্ট করতে পারেন।'
          : 'Report details copied to clipboard!',
      });
    } catch (err) {
      console.error('Copy failed:', err);
      setPdfStatus({
        state: 'error',
        message: isBn ? 'তথ্য কপি করা যায়নি, অনুগ্রহ করে আবার চেষ্টা করুন।' : 'Failed to copy text.',
      });
    }
  };

  const handleCopyReportInfo = () => {
    const branchStaffLines = selectedBranchObj
      ? `\n👨‍🏫 শিক্ষক: ${selectedBranchObj.teacherName || '-'}${selectedBranchObj.teacherPhone ? ` (${toBnNum(selectedBranchObj.teacherPhone, isBn)})` : ''}${
          selectedBranchObj.jimmadarName || selectedBranchObj.jimmadarPhone
            ? `\n🕌 জিম্মাদার: ${selectedBranchObj.jimmadarName || '-'}${selectedBranchObj.jimmadarPhone ? ` (${toBnNum(selectedBranchObj.jimmadarPhone, isBn)})` : ''}`
            : ''
        }`
      : '';

    const header = `দ্বীনিয়াত মক্তব সাতক্ষীরা
🏢 কেন্দ্র: ${currentBranchName}${selectedBranchObj?.location ? ` (${selectedBranchObj.location})` : ''}${branchStaffLines}
📅 মাস ও বছর: ${selMonthNameBn} ${toBnNum(selYear, isBn)} (${displayMMYYYY})
🗓️ তারিখ: ${formatDateDDMMYYYY(printDateInput, isBn)}
---------------------------------`;

    const footer = `---------------------------------
পরিচালক: ${DIRECTOR_NAME} (${toBnNum(DIRECTOR_PHONE, isBn)})`;

    if (activeTab === 'students') {
      let text = `${header}
👥 মোট শিক্ষার্থী: ${toBnNum(studentLedger.length, isBn)} জন | ✅ পরিশোধ: ${toBnNum(studentLedger.filter((i) => i.isPaid).length, isBn)} | ❌ বকেয়া: ${toBnNum(studentLedger.filter((i) => !i.isPaid).length, isBn)}
---------------------------------\n`;
      studentLedger.forEach((item, idx) => {
        const s = item.student;
        const statusText = item.isPaid ? `জমা: ${toBnCurrency(item.paidAmount, isBn)}` : `বকেয়া (৳ ০)`;
        const dueText = item.dueMonthsCount > 0 ? `[বকেয়া: ${toBnNum(item.dueMonthsCount, isBn)} মাস]` : `[পরিশোধিত]`;
        text += `${toBnNum(idx + 1, isBn)}. রোল ${toBnNum(s.roll, isBn)}: ${s.name} - ${statusText} | ${dueText}\n`;
      });
      text += footer;
      copyTextToClipboard(text);
      return;
    }

    if (activeTab === 'fees') {
      let text = `${header}
💰 মাসিক বেতন আদায় (${toBnNum(filteredFees.length, isBn)} জন)
---------------------------------\n`;
      filteredFees.forEach((f, idx) => {
        text += `${toBnNum(idx + 1, isBn)}. ${f.studentName} (রোল ${toBnNum(f.studentRoll, isBn)}) - ${toBnCurrency(f.amount, isBn)} [${formatDateDDMMYYYY(f.date, isBn)}]\n`;
      });
      text += `---------------------------------\nসর্বমোট আদায়কৃত বেতন: ${toBnCurrency(totalFeeAmount, isBn)}\n${footer}`;
      copyTextToClipboard(text);
      return;
    }

    if (activeTab === 'expense') {
      let text = `${header}
📉 মাসিক ব্যয় হিসাব (${toBnNum(filteredExpenses.length, isBn)} টি)
---------------------------------\n`;
      filteredExpenses.forEach((e, idx) => {
        text += `${toBnNum(idx + 1, isBn)}. ${e.description || e.category} - ${toBnCurrency(e.amount, isBn)} [${formatDateDDMMYYYY(e.date, isBn)}]\n`;
      });
      text += `---------------------------------\nসর্বমোট ব্যয়: ${toBnCurrency(totalExpense, isBn)}\n${footer}`;
      copyTextToClipboard(text);
      return;
    }

    if (activeTab === 'deposit') {
      let text = `${header}
🏦 মাসিক জমা হিসাব (${toBnNum(filteredDeposits.length, isBn)} টি)
---------------------------------\n`;
      filteredDeposits.forEach((d, idx) => {
        text += `${toBnNum(idx + 1, isBn)}. প্রাপক: ${d.recipient} - ${toBnCurrency(d.amount, isBn)} [${formatDateDDMMYYYY(d.date, isBn)}]\n`;
      });
      text += `---------------------------------\nসর্বমোট জমা: ${toBnCurrency(totalDeposited, isBn)}\n${footer}`;
      copyTextToClipboard(text);
      return;
    }

    // summary or income (strictly omits কেন্দ্রীয় নিট স্থিতি)
    const text = `${header}
💰 মোট আদায়কৃত বেতন: ${toBnCurrency(totalFeeAmount, isBn)}
📚 বই বিক্রি আয়: ${toBnCurrency(totalBookSalesAmount, isBn)}
🎁 হাদিয়া ও অনুদান: ${toBnCurrency(totalOtherIncome, isBn)}
📈 সর্বমোট আয়: ${toBnCurrency(grossTotalIncome, isBn)}
📉 মক্তবের মোট ব্যয়: -${toBnCurrency(totalExpense, isBn)}
🏦 মোট জমা: -${toBnCurrency(totalDeposited, isBn)}
${footer}`;
    copyTextToClipboard(text);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl w-full max-w-2xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col text-white">
        {/* Header (Fixed Top) */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-cyan-950 via-teal-950 to-slate-900 border-b border-cyan-500/20 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-cyan-600/30 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
              <i className="fa-solid fa-file-invoice-dollar text-sm"></i>
            </div>
            <div>
              <h3 className="font-bold text-sm text-white leading-tight">
                {isBn ? 'মাসিক পূর্ণাঙ্গ রিপোর্ট ও খতিয়ান' : 'Monthly Comprehensive Report'}
              </h3>
              <p className="text-[11px] text-cyan-300 font-mono">
                {displayMMYYYY} ({selMonthNameBn} {toBnNum(selYear, isBn)})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-gray-300 hover:text-white transition cursor-pointer shrink-0"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Top Bar: Single-Row 3 Actions (Download, Print, Copy Info) + Month & Centre Controls */}
        <div className="px-3.5 py-2.5 bg-slate-950/95 border-b border-emerald-500/20 shrink-0 space-y-2">
          {/* Single Line Action Bar: PNG ডাউনলোড | প্রিন্ট | তথ্য কপি */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pdfStatus.state === 'loading'}
              onClick={() => handleDownloadPng(activeReportType)}
              className="flex-[1.3] min-w-0 py-2 px-2 bg-gradient-to-r from-emerald-600 to-blue-600 hover:from-emerald-500 hover:to-blue-500 disabled:opacity-60 rounded-xl text-[11px] font-black text-white flex items-center justify-center gap-1.5 transition shadow-md cursor-pointer whitespace-nowrap"
            >
              <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-image'} text-[11px] shrink-0`}></i>
              <span className="truncate">{isBn ? 'PNG ডাউনলোড' : 'PNG'}</span>
            </button>

            <button
              type="button"
              disabled={pdfStatus.state === 'loading'}
              onClick={() => handlePrintReport(activeReportType)}
              className="flex-1 min-w-0 py-2 px-2 bg-slate-800 hover:bg-slate-700 border border-emerald-400/45 disabled:opacity-60 rounded-xl text-[11px] font-black text-white flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <i className={`fa-solid ${pdfStatus.state === 'loading' ? 'fa-spinner fa-spin' : 'fa-print'} text-emerald-300 text-[11px] shrink-0`}></i>
              <span className="truncate">{isBn ? 'প্রিন্ট' : 'Print'}</span>
            </button>

            <button
              type="button"
              onClick={handleCopyReportInfo}
              className="flex-1 min-w-0 py-2 px-2 bg-emerald-600 hover:bg-emerald-500 rounded-xl text-[11px] font-black text-white flex items-center justify-center gap-1.5 transition shadow cursor-pointer whitespace-nowrap"
            >
              <i className="fa-solid fa-copy text-[11px] shrink-0"></i>
              <span className="truncate">{isBn ? 'তথ্য কপি' : 'Copy'}</span>
            </button>
          </div>

          {/* Live Export / Print Progress Status */}
          {pdfStatus.state !== 'idle' && (
            <div
              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-2 ${
                pdfStatus.state === 'loading'
                  ? 'bg-cyan-950/90 border-cyan-400/50 text-cyan-200'
                  : pdfStatus.state === 'success'
                  ? 'bg-emerald-950/90 border-emerald-400/50 text-emerald-200'
                  : 'bg-rose-950/90 border-rose-400/50 text-rose-200'
              }`}
            >
              <i
                className={`fa-solid ${
                  pdfStatus.state === 'loading'
                    ? 'fa-spinner fa-spin text-cyan-300'
                    : pdfStatus.state === 'success'
                    ? 'fa-circle-check text-emerald-400'
                    : 'fa-triangle-exclamation text-rose-400'
                }`}
              ></i>
              <span className="break-all flex-1">{pdfStatus.message}</span>
            </div>
          )}

          {/* Centre + Month/Year + Custom Report Date Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] font-bold text-emerald-200 block mb-1">
                {isBn ? 'শাখা / কেন্দ্র নির্বাচন' : 'Select Centre'}
              </label>
              <div className="relative">
                <select
                  value={selectedBranchId}
                  onChange={(e) => setSelectedBranchId(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/40 rounded-xl px-2.5 py-1.5 text-xs text-white font-bold outline-none appearance-none pr-6 cursor-pointer"
                >
                  {(isAdmin || safeBranches.length > 1) && <option value="all">{isBn ? 'সব শাখা (একত্রে)' : 'All Centres'}</option>}
                  {safeBranches.length === 0 ? (
                    <option value="none">{isBn ? 'কোনো কেন্দ্র যুক্ত নেই' : 'No centre connected'}</option>
                  ) : (
                    safeBranches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))
                  )}
                </select>
                <i className="fa-solid fa-chevron-down absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-400 text-[9px] pointer-events-none"></i>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-bold text-emerald-200 block mb-1">
                {isBn ? 'মাসিক হিসাব (MM:YYYY)' : 'Month & Year'}
              </label>
              <MonthYearPicker
                month={selMonthNum}
                year={selYear}
                onChange={(m, y) => {
                  const mPad = m < 10 ? `0${m}` : `${m}`;
                  setMonthYearInput(`${mPad}:${y}`);
                }}
                isBn={isBn}
                compact
              />
            </div>

            <div>
              <label className="text-[10px] font-bold text-emerald-200 flex items-center justify-between mb-1">
                <span>{isBn ? 'রিপোর্ট / প্রিন্ট তারিখ' : 'Report Date'}</span>
                <span className="font-sutonny text-[10.5px] text-amber-300">{formatDateDDMMYYYY(printDateInput, isBn)}</span>
              </label>
              <input
                type="date"
                value={printDateInput}
                onChange={(e) => setPrintDateInput(e.target.value)}
                className="w-full bg-slate-900 border border-emerald-500/40 rounded-xl px-2.5 py-1 text-xs text-white font-bold outline-none cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* 6 Clean Wrapped Tabs — শিক্ষার্থী, বেতন, আয়, ব্যয়, জমা, সকল হিসাব */}
        <div className="bg-slate-950 border-b border-emerald-500/20 px-3 py-2 shrink-0">
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => setActiveTab('students')}
              className={`min-w-0 py-1.5 px-1.5 rounded-xl font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'students'
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow'
                  : 'bg-slate-900 text-gray-300 hover:text-white border border-slate-800'
              }`}
            >
              <i className="fa-solid fa-user-graduate text-[10px] shrink-0"></i>
              <span className="truncate">{isBn ? `শিক্ষার্থী (${toBnNum(branchStudents.length, isBn)})` : 'Students'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('fees')}
              className={`min-w-0 py-1.5 px-1.5 rounded-xl font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'fees'
                  ? 'bg-gradient-to-r from-emerald-600 to-green-600 text-white shadow'
                  : 'bg-slate-900 text-emerald-200 hover:text-white border border-emerald-500/20'
              }`}
            >
              <i className="fa-solid fa-money-bill-wave text-[10px] shrink-0"></i>
              <span className="truncate">{isBn ? `বেতন (${toBnCurrency(totalFeeAmount, isBn)})` : 'Fees'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('income')}
              className={`min-w-0 py-1.5 px-1.5 rounded-xl font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'income'
                  ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow'
                  : 'bg-slate-900 text-gray-300 hover:text-white border border-slate-800'
              }`}
            >
              <i className="fa-solid fa-sack-dollar text-[10px] shrink-0"></i>
              <span className="truncate">{isBn ? `আয় (${toBnCurrency(grossTotalIncome, isBn)})` : 'Income'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('expense')}
              className={`min-w-0 py-1.5 px-1.5 rounded-xl font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'expense'
                  ? 'bg-gradient-to-r from-rose-600 to-pink-600 text-white shadow'
                  : 'bg-slate-900 text-gray-300 hover:text-white border border-slate-800'
              }`}
            >
              <i className="fa-solid fa-receipt text-[10px] shrink-0"></i>
              <span className="truncate">{isBn ? `ব্যয় (${toBnCurrency(totalExpense, isBn)})` : 'Expense'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('deposit')}
              className={`min-w-0 py-1.5 px-1.5 rounded-xl font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'deposit'
                  ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white shadow'
                  : 'bg-slate-900 text-gray-300 hover:text-white border border-slate-800'
              }`}
            >
              <i className="fa-solid fa-building-columns text-[10px] shrink-0"></i>
              <span className="truncate">{isBn ? `জমা (${toBnCurrency(totalDeposited, isBn)})` : 'Deposit'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`min-w-0 py-1.5 px-1.5 rounded-xl font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'summary'
                  ? 'bg-gradient-to-r from-amber-600 to-yellow-600 text-white shadow'
                  : 'bg-slate-900 text-amber-200 hover:text-white border border-amber-500/30'
              }`}
            >
              <i className="fa-solid fa-file-invoice text-[10px] shrink-0"></i>
              <span className="truncate">{isBn ? 'সকল হিসাব' : 'Summary'}</span>
            </button>
          </div>
        </div>

        {/* Scrollable Tab Body */}
        <div className="p-3.5 sm:p-4 space-y-4 flex-1 overflow-y-auto">
          {/* ========================================================
              TAB 1: শিক্ষার্থীর তালিকা ও বকেয়া
              ======================================================== */}
          {activeTab === 'students' && (
            <div className="space-y-3">
              {/* Badges */}
              <div className="grid grid-cols-4 gap-1.5">
                <div className="bg-slate-800/80 border border-emerald-500/20 rounded-xl p-2 text-center">
                  <div className="text-[10px] text-gray-400">মোট শিক্ষার্থী</div>
                  <div className="text-xs font-black text-white mt-0.5">{toBnNum(studentLedger.length, isBn)}</div>
                </div>
                <div className="bg-emerald-950/50 border border-emerald-500/30 rounded-xl p-2 text-center">
                  <div className="text-[10px] text-emerald-300">পরিশোধিত</div>
                  <div className="text-xs font-black text-emerald-400 mt-0.5">
                    {toBnNum(studentLedger.filter((i) => i.isPaid).length, isBn)}
                  </div>
                </div>
                <div className="bg-rose-950/50 border border-rose-500/30 rounded-xl p-2 text-center">
                  <div className="text-[10px] text-rose-300">বকেয়া</div>
                  <div className="text-xs font-black text-rose-400 mt-0.5">
                    {toBnNum(studentLedger.filter((i) => !i.isPaid).length, isBn)}
                  </div>
                </div>
                <div className="bg-amber-950/50 border border-amber-500/30 rounded-xl p-2 text-center">
                  <div className="text-[10px] text-amber-300">মোট আদায়</div>
                  <div className="text-xs font-black text-amber-400 mt-0.5">{toBnCurrency(totalFeeAmount, isBn)}</div>
                </div>
              </div>

              {/* Search & Status & Gender Filter */}
              <div className="space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <i className="fa-solid fa-magnifying-glass absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs"></i>
                    <input
                      type="text"
                      value={studentSearch}
                      onChange={(e) => setStudentSearch(e.target.value)}
                      placeholder="নাম বা রোল দিয়ে খুঁজুন..."
                      className="w-full bg-slate-800 border border-emerald-500/30 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-gray-500 outline-none focus:border-emerald-400"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as any)}
                    className="bg-slate-800 border border-emerald-500/30 rounded-xl px-2 py-1.5 text-xs text-emerald-200 outline-none"
                  >
                    <option value="all">সকল অবস্থা</option>
                    <option value="paid">শুধুমাত্র পরিশোধিত</option>
                    <option value="unpaid">শুধুমাত্র বকেয়া</option>
                  </select>
                </div>

                {/* Gender filter pills */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setGenderFilter('all')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1 ${
                      genderFilter === 'all'
                        ? 'bg-emerald-600 text-white shadow'
                        : 'bg-slate-800/80 text-gray-400 hover:text-white border border-emerald-500/20'
                    }`}
                  >
                    <span>সকল</span>
                    <span className="text-[10px] opacity-80 font-mono">({toBnNum(studentLedger.length, isBn)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenderFilter('boy')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1 ${
                      genderFilter === 'boy'
                        ? 'bg-blue-600 text-white shadow'
                        : 'bg-slate-800/80 text-blue-300 hover:text-white border border-blue-500/20'
                    }`}
                  >
                    <span>👦 ছাত্র</span>
                    <span className="text-[10px] opacity-80 font-mono">
                      ({toBnNum(studentLedger.filter((i) => i.student.gender !== 'girl').length, isBn)})
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setGenderFilter('girl')}
                    className={`px-3 py-1 rounded-xl text-xs font-bold transition flex items-center gap-1 ${
                      genderFilter === 'girl'
                        ? 'bg-pink-600 text-white shadow'
                        : 'bg-slate-800/80 text-pink-300 hover:text-white border border-pink-500/20'
                    }`}
                  >
                    <span>👧 ছাত্রী</span>
                    <span className="text-[10px] opacity-80 font-mono">
                      ({toBnNum(studentLedger.filter((i) => i.student.gender === 'girl').length, isBn)})
                    </span>
                  </button>
                </div>
              </div>

              {/* Student Cards */}
              {filteredStudentLedger.length === 0 ? (
                <div className="p-6 bg-slate-800/40 rounded-2xl border border-dashed border-emerald-500/20 text-center">
                  <i className="fa-solid fa-user-xmark text-gray-500 text-2xl mb-1.5"></i>
                  <p className="text-xs text-gray-400">কোনো শিক্ষার্থী পাওয়া যায়নি।</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                  {filteredStudentLedger.map((item) => {
                    const s = item.student;
                    return (
                      <div
                        key={s.id}
                        className={`p-3 rounded-2xl border transition shadow-sm ${
                          item.isPaid
                            ? 'bg-slate-800/80 border-emerald-500/30 hover:border-emerald-400'
                            : 'bg-slate-800/60 border-rose-500/30 hover:border-rose-400'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-sutonny text-sm font-bold text-white">{s.name}</span>
                              <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold border ${
                                s.gender === 'girl'
                                  ? 'bg-pink-950/80 text-pink-300 border-pink-500/40'
                                  : 'bg-blue-950/80 text-blue-300 border-blue-500/40'
                              }`}>
                                {s.gender === 'girl' ? '👧 ছাত্রী' : '👦 ছাত্র'}
                              </span>
                              <span className="text-[10px] bg-slate-900 border border-gray-600 px-1.5 py-0.2 rounded font-bold text-amber-300">
                                রোল: {toBnNum(s.roll, isBn)}
                              </span>
                            </div>

                            <div className="text-[10px] text-gray-400 mt-0.5 flex items-center gap-1">
                              <i className="fa-solid fa-mosque text-teal-400 text-[9px]"></i>
                              <span>{item.branchName}</span>
                              <span className="text-gray-500">•</span>
                              <span>{s.classLevel}</span>
                            </div>

                            <div className="text-[10px] text-gray-400 mt-1 flex flex-wrap items-center gap-2">
                              <span>ভর্তির তারিখ: <b className="font-sutonny text-gray-200">{s.admissionDate ? formatDateDDMMYYYY(s.admissionDate, isBn) : toBnNum(item.admissionMonthYearStr, isBn)}</b></span>
                              {s.guardianPhone && (
                                <a
                                  href={toTelHref(s.guardianPhone)}
                                  className="inline-flex items-center gap-1 text-emerald-300 hover:underline font-mono"
                                  title={isBn ? 'অভিভাবককে কল করুন' : 'Call Guardian'}
                                >
                                  <span>📞 {toBnNum(s.guardianPhone, isBn)}</span>
                                </a>
                              )}
                            </div>
                          </div>

                          {/* Fee Status & Actions */}
                          <div className="text-right flex flex-col items-end shrink-0">
                            {item.isPaid ? (
                              <div className="space-y-0.5">
                                <div className="text-xs font-black text-emerald-400">
                                  {toBnCurrency(item.paidAmount, isBn)}
                                </div>
                                <span className="inline-block text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 px-1.5 py-0.5 rounded-md font-bold">
                                  উক্ত মাসে পরিশোধিত ✓
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-0.5">
                                <div className="text-xs font-black text-rose-400">
                                  {toBnCurrency(0, isBn)}
                                </div>
                                <span className="inline-block text-[9px] bg-rose-500/20 text-rose-300 border border-rose-400/40 px-1.5 py-0.5 rounded-md font-bold">
                                  এই মাসে বকেয়া ✗
                                </span>
                              </div>
                            )}

                            {/* Due Months */}
                            <div className="mt-1">
                              {item.dueMonthsCount > 0 ? (
                                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded-md font-bold">
                                  {toBnNum(item.dueMonthsCount, isBn)} মাস বাকি
                                </span>
                              ) : (
                                <span className="text-[10px] bg-teal-500/20 text-teal-300 border border-teal-500/40 px-2 py-0.5 rounded-md font-bold">
                                  কোনো বকেয়া নেই
                                </span>
                              )}
                            </div>

                            {/* Edit & Delete Action Buttons (User/Teacher Only) */}
                            {!isAdmin && (
                              <div className="flex items-center gap-1 mt-1.5">
                                {item.isPaid && item.paymentRecord && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setEditingFeePayment(item.paymentRecord!)}
                                      className="px-1.5 py-0.5 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 rounded text-[9px] font-bold border border-amber-500/40 flex items-center gap-0.5"
                                      title="বেতন এন্ট্রি সংশোধন"
                                    >
                                      <i className="fa-solid fa-pen-to-square"></i>
                                      <span>ফি এডিট</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteFeePayment?.(item.paymentRecord!.id)}
                                      className="px-1.5 py-0.5 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 rounded text-[9px] font-bold border border-rose-500/40 flex items-center gap-0.5"
                                      title="বেতন এন্ট্রি মুছুন"
                                    >
                                      <i className="fa-solid fa-trash-can"></i>
                                      <span>ফি মুছুন</span>
                                    </button>
                                  </>
                                )}

                                <button
                                  type="button"
                                  onClick={() => setEditingStudent(s)}
                                  className="px-1.5 py-0.5 bg-teal-600/30 hover:bg-teal-600/50 text-teal-300 rounded text-[9px] font-bold border border-teal-500/40 flex items-center gap-0.5"
                                  title="শিক্ষার্থীর তথ্য সংশোধন"
                                >
                                  <i className="fa-solid fa-user-pen"></i>
                                  <span>ছাত্র এডিট</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="text-center text-[10px] text-gray-400 pt-1">
                ওপরে থাকা <strong className="text-cyan-300">ডাউনলোড</strong> বা <strong className="text-emerald-300">প্রিন্ট</strong> বাটন ব্যবহার করুন।
              </div>
            </div>
          )}

          {/* ========================================================
              TAB 2: মাসিক বেতন হিসাব (Dedicated Fee Tab)
              ======================================================== */}
          {activeTab === 'fees' && (
            <div className="space-y-4">
              {/* Fee Summary Header */}
              <div className="bg-gradient-to-r from-emerald-950/90 to-teal-950/80 border border-emerald-500/40 rounded-2xl p-3.5 flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] text-emerald-200 font-bold block">নির্বাচিত মাসের মোট আদায়কৃত বেতন:</span>
                  <span className="text-lg font-black text-amber-300">{toBnCurrency(totalFeeAmount, isBn)}</span>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-gray-300 block">মোট আদায় সংখ্যা</span>
                  <span className="text-sm font-black text-white">{toBnNum(filteredFees.length, isBn)} জন</span>
                </div>
              </div>

              {/* Fee Payment Records */}
              {filteredFees.length === 0 ? (
                <div className="p-8 bg-slate-800/40 rounded-2xl border border-dashed border-emerald-500/20 text-center space-y-2">
                  <i className="fa-solid fa-money-bill-wave text-gray-500 text-3xl"></i>
                  <p className="text-xs text-gray-400">এই মাসে কোনো বেতন আদায় এন্ট্রি পাওয়া যায়নি।</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[48vh] overflow-y-auto pr-1">
                  {filteredFees.map((fee, idx) => (
                    <div
                      key={fee.id}
                      className="p-3 bg-slate-800/80 hover:bg-slate-800 border border-emerald-500/30 rounded-2xl flex items-start justify-between gap-2 shadow"
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] text-gray-400 font-mono">{toBnNum(idx + 1, isBn)}.</span>
                          <span className="font-sutonny text-sm font-bold text-white">{fee.studentName}</span>
                          <span className="text-[10px] bg-slate-900 text-amber-300 px-1.5 py-0.5 rounded border border-gray-700 font-mono">
                            রোল: {toBnNum(fee.studentRoll, isBn)}
                          </span>
                        </div>
                        <div className="text-[10px] text-gray-400 mt-1 flex flex-wrap items-center gap-2">
                          <span>📅 <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(fee.date, isBn)}</span></span>
                          <span>• মাস: {fee.month} {toBnNum(fee.year, isBn)}</span>
                          {fee.branchId && (
                            <span className="text-teal-300 font-semibold">
                              • 🏢 {safeBranches.find((b) => b.id === fee.branchId)?.name || 'কেন্দ্র'}
                            </span>
                          )}
                          {fee.collectorName && <span>• শিক্ষক: {fee.collectorName}</span>}
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0 gap-1.5">
                        <span className="text-xs font-black text-emerald-400">{toBnCurrency(fee.amount, isBn)}</span>
                        <div className="flex items-center gap-1 flex-wrap justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveReceiptPayment({
                                ...fee,
                                receiptNo: fee.receiptNo || resolveReceiptNo(fee, globalFeePayments),
                              })
                            }
                            className="px-2 py-1 bg-emerald-700/60 hover:bg-emerald-600/80 text-emerald-100 rounded-lg text-[10px] font-bold border border-emerald-400/50 flex items-center gap-1 cursor-pointer"
                            title={isBn ? 'বেতন রসিদ স্লিপ (৮.৫"×৩.৫") দেখুন' : 'View Fee Receipt Slip'}
                          >
                            <i className="fa-solid fa-receipt text-amber-300"></i>
                            <span>{isBn ? 'রসিদ' : 'Slip'}</span>
                          </button>
                          {!isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingFeePayment(fee)}
                                className="px-2 py-1 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 rounded-lg text-[10px] font-bold border border-amber-500/40 flex items-center gap-1 cursor-pointer"
                                title="সংশোধন করুন"
                              >
                                <i className="fa-solid fa-pen-to-square"></i>
                                <span>এডিট</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteFeePayment?.(fee.id)}
                                className="px-2 py-1 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 rounded-lg text-[10px] font-bold border border-rose-500/40 flex items-center gap-1 cursor-pointer"
                                title="মুছে ফেলুন"
                              >
                                <i className="fa-solid fa-trash-can"></i>
                                <span>মুছুন</span>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

            </div>
          )}

          {/* ========================================================
              TAB 3: মাসিক আয় (Fees, Book Sales, Hadia/Donations)
              ======================================================== */}
          {activeTab === 'income' && (
            <div className="space-y-4">
              {/* Summary Card */}
              <div className="bg-gradient-to-r from-teal-900/80 to-emerald-900/80 border border-emerald-400/40 rounded-2xl p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-emerald-200 font-bold block">নির্বাচিত মাসের মোট আয়:</span>
                  <span className="text-base sm:text-lg font-black text-amber-300">{toBnCurrency(grossTotalIncome, isBn)}</span>
                </div>
                <div className="text-right text-[10px] text-gray-300 space-y-0.5">
                  <div>বেতন: {toBnCurrency(totalFeeAmount, isBn)}</div>
                  <div>বই বিক্রি: {toBnCurrency(totalBookSalesAmount, isBn)}</div>
                  {totalOtherIncome > 0 && <div>হাদিয়া/দান: {toBnCurrency(totalOtherIncome, isBn)}</div>}
                </div>
              </div>

              {/* 1. বেতন আদায় তালিকা */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <i className="fa-solid fa-money-bill-wave text-amber-400"></i>
                    <span>আদায়কৃত বেতন তালিকা ({toBnNum(filteredFees.length, isBn)} টি)</span>
                  </h4>
                  <span className="text-xs font-black text-emerald-400">{toBnCurrency(totalFeeAmount, isBn)}</span>
                </div>

                {filteredFees.length === 0 ? (
                  <div className="p-3 bg-slate-800/40 rounded-xl border border-dashed border-slate-700 text-center text-[11px] text-gray-400">
                    এই মাসে কোনো বেতন আদায় এন্ট্রি নেই।
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[30vh] overflow-y-auto pr-1">
                    {filteredFees.map((fee) => (
                      <div
                        key={fee.id}
                        className="p-2.5 bg-slate-800/80 border border-emerald-500/20 rounded-xl flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-white flex items-center gap-1.5">
                            <span className="font-sutonny text-sm">{fee.studentName}</span>
                            <span className="text-[10px] bg-slate-900 text-amber-300 px-1 rounded border border-gray-700 font-mono">
                              রোল: {toBnNum(fee.studentRoll, isBn)}
                            </span>
                          </div>
                          <div className="text-[10px] text-gray-400 mt-0.5">
                            তারিখ: <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(fee.date, isBn)}</span> • মাস: {fee.month} {toBnNum(fee.year, isBn)}
                            {fee.branchId ? ` • 🏢 ${safeBranches.find((b) => b.id === fee.branchId)?.name || ''}` : ''}
                            {fee.collectorName && ` • শিক্ষক: ${fee.collectorName}`}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-black text-emerald-400">{toBnCurrency(fee.amount, isBn)}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveReceiptPayment({
                                ...fee,
                                receiptNo: fee.receiptNo || resolveReceiptNo(fee, globalFeePayments),
                              })
                            }
                            className="p-1.5 bg-emerald-700/60 hover:bg-emerald-600/80 text-amber-200 rounded-lg text-[10px] border border-emerald-400/40 cursor-pointer"
                            title={isBn ? 'বেতন রসিদ স্লিপ (৮.৫"×৩.৫")' : 'Fee Receipt Slip'}
                          >
                            <i className="fa-solid fa-receipt"></i>
                          </button>
                          {!isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingFeePayment(fee)}
                                className="p-1.5 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 rounded-lg text-[10px]"
                                title="সংশোধন করুন"
                              >
                                <i className="fa-solid fa-pen-to-square"></i>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteFeePayment?.(fee.id)}
                                className="p-1.5 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 rounded-lg text-[10px]"
                                title="মুছে ফেলুন"
                              >
                                <i className="fa-solid fa-trash-can"></i>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. বই বিক্রি তালিকা ও কে কে বই নিয়েছে */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                    <i className="fa-solid fa-book-open text-blue-400"></i>
                    <span>
                      বই বিক্রি ও ক্রেতা ({toBnNum(totalBookBuyersCount, isBn)} জন • {toBnNum(totalBookQtySold, isBn)}টি বই)
                    </span>
                  </h4>
                  <span className="text-xs font-black text-blue-400">{toBnCurrency(totalBookSalesAmount, isBn)}</span>
                </div>

                {filteredSales.length === 0 ? (
                  <div className="p-3 bg-slate-800/40 rounded-xl border border-dashed border-slate-700 text-center text-[11px] text-gray-400">
                    এই মাসে কোনো বই বিক্রি হয়নি।
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[25vh] overflow-y-auto pr-1">
                    {filteredSales.map((sale) => (
                      <div
                        key={sale.id}
                        className="p-2.5 bg-slate-800/80 border border-blue-500/20 rounded-xl flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">{sale.bookName}</div>
                          <div className="text-[10px] text-gray-400 mt-0.5">
                            ক্রেতা: <span className="font-sutonny text-xs text-gray-200 font-semibold">{sale.studentName}</span> (রোল: {toBnNum(sale.studentRoll, isBn)}) • পরিমাণ: {toBnNum(sale.quantity, isBn)}টি • তারিখ: <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(sale.date, isBn)}</span>
                            {sale.branchId ? ` • 🏢 ${safeBranches.find((b) => b.id === sale.branchId)?.name || ''}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-blue-300">{toBnCurrency(sale.totalAmount, isBn)}</span>
                          {!isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingBookSale(sale)}
                                className="p-1.5 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 rounded-lg text-[10px] cursor-pointer"
                                title="বিক্রির তারিখ / তথ্য পরিবর্তন"
                              >
                                <i className="fa-solid fa-pen-to-square"></i>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteBookSale?.(sale.id)}
                                className="p-1.5 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 rounded-lg text-[10px] cursor-pointer"
                                title="মুছে ফেলুন"
                              >
                                <i className="fa-solid fa-trash-can"></i>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 3. হাদিয়া ও অনুদান তালিকা */}
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <i className="fa-solid fa-hand-holding-heart text-amber-400"></i>
                    <span>হাদিয়া, দান ও অনুদান ({toBnNum(filteredOtherIncomes.length, isBn)} টি)</span>
                  </h4>
                  <span className="text-xs font-black text-amber-400">{toBnCurrency(totalOtherIncome, isBn)}</span>
                </div>

                {filteredOtherIncomes.length === 0 ? (
                  <div className="p-3 bg-slate-800/40 rounded-xl border border-dashed border-slate-700 text-center text-[11px] text-gray-400">
                    এই মাসে কোনো অতিরিক্ত হাদিয়া বা দান এন্ট্রি নেই।
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[25vh] overflow-y-auto pr-1">
                    {filteredOtherIncomes.map((inc) => (
                      <div
                        key={inc.id}
                        className="p-2.5 bg-slate-800/80 border border-amber-500/20 rounded-xl flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-bold text-white">{inc.title}</div>
                          <div className="text-[10px] text-gray-400 mt-0.5">
                            খাত: {inc.category} • তারিখ: <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(inc.date, isBn)}</span> {(inc.donorName || inc.source) ? `• দাতা: ${inc.donorName || inc.source}` : ''}
                            {inc.branchId ? ` • 🏢 ${safeBranches.find((b) => b.id === inc.branchId)?.name || ''}` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="font-black text-amber-300">{toBnCurrency(inc.amount, isBn)}</span>
                          {!isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingOtherIncome(inc)}
                                className="p-1.5 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 rounded-lg text-[10px]"
                                title="সংশোধন করুন"
                              >
                                <i className="fa-solid fa-pen-to-square"></i>
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteOtherIncome?.(inc.id)}
                                className="p-1.5 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 rounded-lg text-[10px]"
                                title="মুছে ফেলুন"
                              >
                                <i className="fa-solid fa-trash-can"></i>
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================
              TAB 3: মাসিক ব্যয় (Expenses with Edit & Delete)
              ======================================================== */}
          {activeTab === 'expense' && (
            <div className="space-y-4">
              {/* Expense Summary Header */}
              <div className="bg-gradient-to-r from-rose-950/80 to-slate-900 border border-rose-500/40 rounded-2xl p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-rose-200 font-bold block">নির্বাচিত মাসের মোট ব্যয়:</span>
                  <span className="text-base sm:text-lg font-black text-rose-400">{toBnCurrency(totalExpense, isBn)}</span>
                </div>
                <div className="text-right text-[10px] text-gray-300">
                  মোট ভাউচার সংখ্যা: <b className="text-white font-mono">{toBnNum(filteredExpenses.length, isBn)}</b> টি
                </div>
              </div>

              {/* Expense List */}
              {filteredExpenses.length === 0 ? (
                <div className="p-8 bg-slate-800/40 rounded-2xl border border-dashed border-rose-500/20 text-center space-y-2">
                  <i className="fa-solid fa-file-circle-minus text-gray-500 text-3xl"></i>
                  <p className="text-xs text-gray-400">এই মাসে কোনো খরচের এন্ট্রি পাওয়া যায়নি।</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                  {filteredExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="p-3 bg-slate-800/80 hover:bg-slate-800 border border-rose-500/30 rounded-2xl flex items-start justify-between gap-2 shadow"
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">{exp.description || exp.category}</span>
                          <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-400/30 px-1.5 py-0.2 rounded font-bold">
                            {exp.category}
                          </span>
                        </div>

                        <div className="text-[10px] text-gray-400 mt-1 flex flex-wrap items-center gap-2">
                          <span>📅 <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(exp.date, isBn)}</span></span>
                          {exp.branchId && (
                            <span>
                              🏢 {branches.find(b => b.id === exp.branchId)?.name || 'সকল কেন্দ্র'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0 gap-1.5">
                        <span className="text-xs font-black text-rose-400">-{toBnCurrency(exp.amount, isBn)}</span>

                        {/* Action buttons: Edit & Delete (User/Teacher Only) */}
                        {!isAdmin && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingExpense(exp)}
                              className="px-2 py-1 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 rounded-lg text-[10px] font-bold border border-amber-500/40 flex items-center gap-1 transition"
                              title="খরচ সংশোধন করুন"
                            >
                              <i className="fa-solid fa-pen-to-square"></i>
                              <span>এডিট</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteExpense?.(exp.id)}
                              className="px-2 py-1 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 rounded-lg text-[10px] font-bold border border-rose-500/40 flex items-center gap-1 transition"
                              title="খরচ মুছে ফেলুন"
                            >
                              <i className="fa-solid fa-trash-can"></i>
                              <span>মুছুন</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================
              TAB 4: মাসিক জমা (Deposits with Edit & Delete)
              ======================================================== */}
          {activeTab === 'deposit' && (
            <div className="space-y-4">
              {/* Deposit Summary Header */}
              <div className="bg-gradient-to-r from-indigo-950/80 to-slate-900 border border-indigo-500/40 rounded-2xl p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-[11px] text-indigo-200 font-bold block">নির্বাচিত মাসে মোট জমা:</span>
                  <span className="text-base sm:text-lg font-black text-indigo-400">{toBnCurrency(totalDeposited, isBn)}</span>
                </div>
                <div className="text-right text-[10px] text-gray-300">
                  মোট জমা রেকর্ড: <b className="text-white font-mono">{toBnNum(filteredDeposits.length, isBn)}</b> টি
                </div>
              </div>

              {/* Deposit List */}
              {filteredDeposits.length === 0 ? (
                <div className="p-8 bg-slate-800/40 rounded-2xl border border-dashed border-indigo-500/20 text-center space-y-2">
                  <i className="fa-solid fa-building-columns text-gray-500 text-3xl"></i>
                  <p className="text-xs text-gray-400">এই মাসে কোনো জমার এন্ট্রি পাওয়া যায়নি।</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                  {filteredDeposits.map((dep) => (
                    <div
                      key={dep.id}
                      className="p-3 bg-slate-800/80 hover:bg-slate-800 border border-indigo-500/30 rounded-2xl flex items-start justify-between gap-2 shadow"
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-white">প্রাপক: {dep.recipient}</span>
                        </div>

                        <div className="text-[10px] text-gray-400 mt-1 flex flex-wrap items-center gap-2">
                          <span>📅 <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(dep.date, isBn)}</span></span>
                          {dep.depositedBy && <span>👤 জমাকারী: {dep.depositedBy}</span>}
                          {dep.branchId && (
                            <span>🏢 {branches.find(b => b.id === dep.branchId)?.name || ''}</span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0 gap-1.5">
                        <span className="text-xs font-black text-indigo-400">-{toBnCurrency(dep.amount, isBn)}</span>

                        {/* Action buttons: Edit & Delete (User/Teacher Only) */}
                        {!isAdmin && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setEditingDeposit(dep)}
                              className="px-2 py-1 bg-amber-600/30 hover:bg-amber-600/50 text-amber-300 rounded-lg text-[10px] font-bold border border-amber-500/40 flex items-center gap-1 transition"
                              title="জমা সংশোধন করুন"
                            >
                              <i className="fa-solid fa-pen-to-square"></i>
                              <span>এডিট</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteDeposit?.(dep.id)}
                              className="px-2 py-1 bg-rose-600/30 hover:bg-rose-600/50 text-rose-300 rounded-lg text-[10px] font-bold border border-rose-500/40 flex items-center gap-1 transition"
                              title="জমা মুছে ফেলুন"
                            >
                              <i className="fa-solid fa-trash-can"></i>
                              <span>মুছুন</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================
              TAB 5: সার্বিক খতিয়ান ও স্থিতি (Financial Statement)
              ======================================================== */}
          {activeTab === 'summary' && (
            <div className="space-y-4">
              {/* Top 3 KPI Mini-Cards (No কেন্দ্রীয় নিট স্থিতি) */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-emerald-950/70 border border-emerald-500/40 rounded-2xl p-2.5 text-center">
                  <div className="text-[10px] text-emerald-200 font-bold">সর্বমোট আয়</div>
                  <div className="text-sm font-black text-emerald-300 mt-0.5">{toBnCurrency(grossTotalIncome, isBn)}</div>
                </div>
                <div className="bg-rose-950/70 border border-rose-500/40 rounded-2xl p-2.5 text-center">
                  <div className="text-[10px] text-rose-200 font-bold">মোট ব্যয়</div>
                  <div className="text-sm font-black text-rose-300 mt-0.5">-{toBnCurrency(totalExpense, isBn)}</div>
                </div>
                <div className="bg-indigo-950/70 border border-indigo-500/40 rounded-2xl p-2.5 text-center">
                  <div className="text-[10px] text-indigo-200 font-bold">মোট জমা</div>
                  <div className="text-sm font-black text-indigo-300 mt-0.5">-{toBnCurrency(totalDeposited, isBn)}</div>
                </div>
              </div>

              {/* Financial Statement Summary Card */}
              <div className="bg-slate-950 border border-emerald-500/30 rounded-2xl p-4 shadow-xl space-y-3 print:bg-white print:text-black">
                <div className="text-center border-b border-emerald-500/20 pb-2.5">
                  <h2 className="text-sm font-black text-emerald-300">{t.appTitle}</h2>
                  <p className="text-xs font-bold text-white mt-0.5">{currentBranchName}</p>
                  <p className="text-[11px] text-amber-300 mt-0.5 font-bold font-mono">
                    হিসাব বিবরণী মাস: {displayMMYYYY} ({selMonthNameBn} {toBnNum(selYear, isBn)})
                  </p>
                </div>

                {/* Rows */}
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between items-center py-1 border-b border-slate-800/80">
                    <span className="text-gray-300 flex items-center gap-1.5">
                      <i className="fa-solid fa-money-bill-wave text-amber-400 text-xs"></i>
                      আদায়কৃত বেতন ({toBnNum(filteredFees.length, isBn)} জন)
                    </span>
                    <span className="font-bold text-emerald-400">{toBnCurrency(totalFeeAmount, isBn)}</span>
                  </div>

                  <div className="flex justify-between items-center py-1 border-b border-slate-800/80">
                    <span className="text-gray-300 flex items-center gap-1.5">
                      <i className="fa-solid fa-book-open text-blue-400 text-xs"></i>
                      বই বিক্রি আয় ({toBnNum(totalBookBuyersCount, isBn)} জন • {toBnNum(totalBookQtySold, isBn)}টি)
                    </span>
                    <span className="font-bold text-blue-300">{toBnCurrency(totalBookSalesAmount, isBn)}</span>
                  </div>

                  {totalOtherIncome > 0 && (
                    <div className="flex justify-between items-center py-1 border-b border-slate-800/80">
                      <span className="text-gray-300 flex items-center gap-1.5">
                        <i className="fa-solid fa-hand-holding-heart text-amber-400 text-xs"></i>
                        হাদিয়া ও অনুদান
                      </span>
                      <span className="font-bold text-amber-300">{toBnCurrency(totalOtherIncome, isBn)}</span>
                    </div>
                  )}

                  <div className="flex justify-between items-center py-1.5 px-2 rounded-lg bg-emerald-950/50 border border-emerald-500/20 font-bold">
                    <span className="text-emerald-200">সর্বমোট অর্জিত আয়</span>
                    <span className="text-emerald-300">{toBnCurrency(grossTotalIncome, isBn)}</span>
                  </div>

                  <div className="flex justify-between items-center py-1 border-b border-slate-800/80">
                    <span className="text-gray-300 flex items-center gap-1.5">
                      <i className="fa-solid fa-receipt text-rose-400 text-xs"></i>
                      মক্তবের মোট ব্যয়
                    </span>
                    <span className="font-bold text-rose-400">-{toBnCurrency(totalExpense, isBn)}</span>
                  </div>

                  <div className="flex justify-between items-center py-1">
                    <span className="text-gray-300 flex items-center gap-1.5">
                      <i className="fa-solid fa-building-columns text-indigo-400 text-xs"></i>
                      মোট জমা
                    </span>
                    <span className="font-bold text-indigo-300">-{toBnCurrency(totalDeposited, isBn)}</span>
                  </div>
                </div>
              </div>

              {/* সুসংগঠিত বিস্তারিত খতিয়ান — প্রতিটি খাত আলাদা পরিচ্ছন্ন টেবিল কার্ডে */}
              <div className="space-y-3">
                {/* ১. বেতন আদায় টেবিল */}
                <div className="bg-slate-950/90 border border-emerald-500/30 rounded-2xl overflow-hidden shadow">
                  <div className="px-3 py-2 bg-emerald-950/80 border-b border-emerald-500/20 flex items-center justify-between text-xs font-black text-emerald-200">
                    <span>💰 ১. বেতন আদায় ({toBnNum(filteredFees.length, isBn)} জন)</span>
                    <span className="text-emerald-300">{toBnCurrency(totalFeeAmount, isBn)}</span>
                  </div>
                  {filteredFees.length === 0 ? (
                    <p className="text-[11px] text-gray-500 p-3 text-center">এই মাসে কোনো বেতন আদায় হয়নি।</p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-900 text-gray-400 text-[10px] sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5 text-left">নাম ও রোল</th>
                            <th className="py-1.5 px-2 text-center">তারিখ</th>
                            <th className="py-1.5 px-2.5 text-right">টাকা</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredFees.map((f, idx) => (
                            <tr key={f.id} className="odd:bg-slate-900/40">
                              <td className="py-1.5 px-2.5 text-gray-200 font-medium">
                                <div>
                                  <span className="text-gray-500 mr-1">{toBnNum(idx + 1, isBn)}.</span>
                                  <span className="font-sutonny text-[13px] font-bold text-white">{f.studentName}</span> <span className="text-amber-300 font-mono text-[10px]">(রোল {toBnNum(f.studentRoll, isBn)})</span>
                                </div>
                                {f.branchId && (
                                  <div className="text-[9.5px] text-teal-300">
                                    🏢 {safeBranches.find((b) => b.id === f.branchId)?.name || ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-center text-gray-200 font-sutonny whitespace-nowrap">{formatDateDDMMYYYY(f.date, isBn)}</td>
                              <td className="py-1.5 px-2.5 text-right font-bold text-emerald-400 whitespace-nowrap">{toBnCurrency(f.amount, isBn)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ২. বই বিক্রি ও কে কে বই নিয়েছে টেবিল */}
                <div className="bg-slate-950/90 border border-blue-500/30 rounded-2xl overflow-hidden shadow">
                  <div className="px-3 py-2 bg-blue-950/80 border-b border-blue-500/20 flex items-center justify-between text-xs font-black text-blue-200">
                    <span>📚 ২. বই বিক্রি ও কে কে বই নিয়েছে ({toBnNum(totalBookBuyersCount, isBn)} জন • {toBnNum(totalBookQtySold, isBn)}টি)</span>
                    <span className="text-blue-300">{toBnCurrency(totalBookSalesAmount, isBn)}</span>
                  </div>
                  {filteredSales.length === 0 ? (
                    <p className="text-[11px] text-gray-500 p-3 text-center">এই মাসে কেউ বই নেয়নি।</p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-900 text-gray-400 text-[10px] sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5 text-left">ক্রেতা ও বই</th>
                            <th className="py-1.5 px-2 text-center">তারিখ</th>
                            <th className="py-1.5 px-2.5 text-right">টাকা</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredSales.map((s, idx) => (
                            <tr key={s.id} className="odd:bg-slate-900/40">
                              <td className="py-1.5 px-2.5 text-gray-200">
                                <div className="font-bold text-white">
                                  <span className="text-gray-500 mr-1">{toBnNum(idx + 1, isBn)}.</span>
                                  <span className="font-sutonny text-[13px]">{s.studentName}</span>
                                  {s.studentRoll && s.studentRoll !== 'N/A' ? (
                                    <span className="text-amber-300 font-mono text-[10px] ml-1">(রোল {toBnNum(s.studentRoll, isBn)})</span>
                                  ) : null}
                                </div>
                                <div className="text-[10px] text-blue-300">
                                  {s.bookName} • {toBnNum(s.quantity, isBn)}টি
                                  {s.branchId ? <span className="text-teal-300 ml-1">• 🏢 {safeBranches.find((b) => b.id === s.branchId)?.name || ''}</span> : null}
                                </div>
                              </td>
                              <td className="py-1.5 px-2 text-center text-gray-200 font-sutonny whitespace-nowrap">{formatDateDDMMYYYY(s.date, isBn)}</td>
                              <td className="py-1.5 px-2.5 text-right font-bold text-blue-300 whitespace-nowrap">{toBnCurrency(s.totalAmount, isBn)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ৩. অন্যান্য আয় টেবিল */}
                {filteredOtherIncomes.length > 0 && (
                  <div className="bg-slate-950/90 border border-amber-500/30 rounded-2xl overflow-hidden shadow">
                    <div className="px-3 py-2 bg-amber-950/70 border-b border-amber-500/20 flex items-center justify-between text-xs font-black text-amber-200">
                      <span>🎁 ৩. অন্যান্য আয় / হাদিয়া ({toBnNum(filteredOtherIncomes.length, isBn)} টি)</span>
                      <span className="text-amber-300">{toBnCurrency(totalOtherIncome, isBn)}</span>
                    </div>
                    <div className="max-h-36 overflow-y-auto">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-900 text-gray-400 text-[10px] sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5 text-left">বিবরণ ও খাত</th>
                            <th className="py-1.5 px-2 text-center">তারিখ</th>
                            <th className="py-1.5 px-2.5 text-right">টাকা</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredOtherIncomes.map((o, idx) => (
                            <tr key={o.id} className="odd:bg-slate-900/40">
                              <td className="py-1.5 px-2.5 text-gray-200">
                                <div>
                                  <span className="text-gray-500 mr-1">{toBnNum(idx + 1, isBn)}.</span>
                                  {o.title} <span className="text-amber-200/80 text-[10px]">({o.category})</span>
                                </div>
                                {o.branchId && (
                                  <div className="text-[9.5px] text-teal-300">
                                    🏢 {safeBranches.find((b) => b.id === o.branchId)?.name || ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-center text-gray-200 font-sutonny whitespace-nowrap">{formatDateDDMMYYYY(o.date, isBn)}</td>
                              <td className="py-1.5 px-2.5 text-right font-bold text-amber-300 whitespace-nowrap">{toBnCurrency(o.amount, isBn)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* ৪. ব্যয় টেবিল */}
                <div className="bg-slate-950/90 border border-rose-500/30 rounded-2xl overflow-hidden shadow">
                  <div className="px-3 py-2 bg-rose-950/70 border-b border-rose-500/20 flex items-center justify-between text-xs font-black text-rose-200">
                    <span>📉 ৪. ব্যয় হিসাব ({toBnNum(filteredExpenses.length, isBn)} টি)</span>
                    <span className="text-rose-300">-{toBnCurrency(totalExpense, isBn)}</span>
                  </div>
                  {filteredExpenses.length === 0 ? (
                    <p className="text-[11px] text-gray-500 p-3 text-center">এই মাসে কোনো ব্যয় নেই।</p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-900 text-gray-400 text-[10px] sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5 text-left">খরচের বিবরণ</th>
                            <th className="py-1.5 px-2 text-center">তারিখ</th>
                            <th className="py-1.5 px-2.5 text-right">টাকা</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredExpenses.map((e, idx) => (
                            <tr key={e.id} className="odd:bg-slate-900/40">
                              <td className="py-1.5 px-2.5 text-gray-200">
                                <div>
                                  <span className="text-gray-500 mr-1">{toBnNum(idx + 1, isBn)}.</span>
                                  {e.description || e.category} <span className="text-rose-300/80 text-[10px]">({e.category})</span>
                                </div>
                                {e.branchId && (
                                  <div className="text-[9.5px] text-teal-300">
                                    🏢 {safeBranches.find((b) => b.id === e.branchId)?.name || ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-center text-gray-200 font-sutonny whitespace-nowrap">{formatDateDDMMYYYY(e.date, isBn)}</td>
                              <td className="py-1.5 px-2.5 text-right font-bold text-rose-400 whitespace-nowrap">-{toBnCurrency(e.amount, isBn)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* ৫. জমা টেবিল */}
                <div className="bg-slate-950/90 border border-indigo-500/30 rounded-2xl overflow-hidden shadow">
                  <div className="px-3 py-2 bg-indigo-950/70 border-b border-indigo-500/20 flex items-center justify-between text-xs font-black text-indigo-200">
                    <span>🏦 ৫. জমা হিসাব ({toBnNum(filteredDeposits.length, isBn)} টি)</span>
                    <span className="text-indigo-300">-{toBnCurrency(totalDeposited, isBn)}</span>
                  </div>
                  {filteredDeposits.length === 0 ? (
                    <p className="text-[11px] text-gray-500 p-3 text-center">এই মাসে কোনো জমা নেই।</p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-900 text-gray-400 text-[10px] sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2.5 text-left">প্রাপক ও জমাকারী</th>
                            <th className="py-1.5 px-2 text-center">তারিখ</th>
                            <th className="py-1.5 px-2.5 text-right">টাকা</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {filteredDeposits.map((d, idx) => (
                            <tr key={d.id} className="odd:bg-slate-900/40">
                              <td className="py-1.5 px-2.5 text-gray-200">
                                <div>
                                  <span className="text-gray-500 mr-1">{toBnNum(idx + 1, isBn)}.</span>
                                  প্রাপক: {d.recipient}
                                  {d.depositedBy ? <span className="text-indigo-200/80 text-[10px] ml-1">({d.depositedBy})</span> : null}
                                </div>
                                {d.branchId && (
                                  <div className="text-[9.5px] text-teal-300">
                                    🏢 {safeBranches.find((b) => b.id === d.branchId)?.name || ''}
                                  </div>
                                )}
                              </td>
                              <td className="py-1.5 px-2 text-center text-gray-200 font-sutonny whitespace-nowrap">{formatDateDDMMYYYY(d.date, isBn)}</td>
                              <td className="py-1.5 px-2.5 text-right font-bold text-indigo-300 whitespace-nowrap">-{toBnCurrency(d.amount, isBn)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>

              {/* Signatures with Call & WhatsApp Action Trigger */}
              <div className="px-2.5 py-2 bg-slate-950 border border-slate-800 rounded-xl text-[9px] text-gray-400 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-1.5">
                <div>
                  <p className="font-semibold text-gray-200">{t.directorLabel} {DIRECTOR_NAME}</p>
                  <PhoneActionTrigger
                    phone={DIRECTOR_PHONE}
                    contactName={DIRECTOR_NAME}
                    roleLabel={isBn ? 'পরিচালক' : 'Director'}
                    displayText={`${t.mobileLabel} ${toBnNum(DIRECTOR_PHONE, isBn)}`}
                    language={language}
                    className="text-[8.5px] text-amber-300 hover:text-amber-200 underline decoration-amber-400/40"
                  />
                </div>
                <div className="sm:text-right">
                  <p className="font-semibold text-teal-200/90">{t.developerLabel} {DEVELOPER_NAME}</p>
                  <PhoneActionTrigger
                    phone={DEVELOPER_PHONE}
                    contactName={DEVELOPER_NAME}
                    roleLabel={isBn ? 'অ্যাপস প্রস্তুতকারক' : 'App Developer'}
                    displayText={`${t.mobileLabel} ${toBnNum(DEVELOPER_PHONE, isBn)}`}
                    language={language}
                    className="text-[8.5px] text-teal-300 hover:text-teal-200 underline decoration-teal-400/40"
                  />
                </div>
              </div>

              {/* Quick Category PNG & Print Export Rows */}
              <div className="space-y-1.5 pt-1">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handleDownloadPng('fee')}
                    className="py-2 px-2 bg-emerald-950/60 hover:bg-emerald-900 border border-cyan-400/40 rounded-xl text-[11px] font-bold text-cyan-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-image text-cyan-400 text-[10px]"></i>
                    <span>বেতন PNG</span>
                  </button>
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handleDownloadPng('income')}
                    className="py-2 px-2 bg-teal-950/60 hover:bg-teal-900 border border-cyan-400/40 rounded-xl text-[11px] font-bold text-cyan-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-image text-cyan-400 text-[10px]"></i>
                    <span>আয় PNG</span>
                  </button>
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handleDownloadPng('expense')}
                    className="py-2 px-2 bg-rose-950/60 hover:bg-rose-900 border border-pink-400/40 rounded-xl text-[11px] font-bold text-pink-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-image text-pink-400 text-[10px]"></i>
                    <span>ব্যয় PNG</span>
                  </button>
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handleDownloadPng('deposit')}
                    className="py-2 px-2 bg-indigo-950/60 hover:bg-indigo-900 border border-blue-400/40 rounded-xl text-[11px] font-bold text-blue-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-image text-blue-400 text-[10px]"></i>
                    <span>জমা PNG</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handlePrintReport('fee')}
                    className="py-2 px-2 bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-500/40 rounded-xl text-[11px] font-bold text-emerald-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-print text-emerald-400 text-[10px]"></i>
                    <span>বেতন প্রিন্ট</span>
                  </button>
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handlePrintReport('income')}
                    className="py-2 px-2 bg-teal-950/80 hover:bg-teal-900 border border-teal-500/40 rounded-xl text-[11px] font-bold text-teal-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-print text-teal-400 text-[10px]"></i>
                    <span>আয় প্রিন্ট</span>
                  </button>
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handlePrintReport('expense')}
                    className="py-2 px-2 bg-rose-950/80 hover:bg-rose-900 border border-rose-500/40 rounded-xl text-[11px] font-bold text-rose-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-print text-rose-400 text-[10px]"></i>
                    <span>ব্যয় প্রিন্ট</span>
                  </button>
                  <button
                    type="button"
                    disabled={pdfStatus.state === 'loading'}
                    onClick={() => handlePrintReport('deposit')}
                    className="py-2 px-2 bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-500/40 rounded-xl text-[11px] font-bold text-indigo-200 flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-60"
                  >
                    <i className="fa-solid fa-print text-indigo-400 text-[10px]"></i>
                    <span>জমা প্রিন্ট</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 bg-slate-900 border-t border-emerald-500/20 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full bg-slate-800 hover:bg-slate-700 text-gray-300 font-bold py-2 rounded-xl text-xs transition cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>

      {/* ========================================================
          EDIT MODAL: Fee Payment (User/Teacher Only)
          ======================================================== */}
      {!isAdmin && editingFeePayment && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-sm p-4 text-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="font-bold text-xs text-amber-300">বেতন এন্ট্রি সংশোধন</h4>
              <button onClick={() => setEditingFeePayment(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">শিক্ষার্থীর নাম</label>
              <input
                type="text"
                value={editingFeePayment.studentName}
                onChange={(e) => setEditingFeePayment({ ...editingFeePayment, studentName: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-sm font-sutonny text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">রোল নম্বর</label>
                <input
                  type="text"
                  value={editingFeePayment.studentRoll}
                  onChange={(e) => setEditingFeePayment({ ...editingFeePayment, studentRoll: e.target.value })}
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">টাকার পরিমাণ (৳)</label>
                <input
                  type="number"
                  value={editingFeePayment.amount}
                  onChange={(e) => setEditingFeePayment({ ...editingFeePayment, amount: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-amber-300 font-bold"
                />
              </div>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">তারিখ</label>
              <input
                type="date"
                value={editingFeePayment.date}
                onChange={(e) => setEditingFeePayment({ ...editingFeePayment, date: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingFeePayment(null)}
                className="flex-1 py-2 bg-slate-800 rounded-xl text-xs font-bold text-gray-300"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveFeePayment?.(editingFeePayment);
                  setEditingFeePayment(null);
                }}
                className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 rounded-xl text-xs font-bold text-white"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          EDIT MODAL: Expense (User/Teacher Only)
          ======================================================== */}
      {!isAdmin && editingExpense && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl w-full max-w-sm p-4 text-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="font-bold text-xs text-rose-300">ব্যয় এন্ট্রি সংশোধন</h4>
              <button onClick={() => setEditingExpense(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">খরচের বিবরণ</label>
              <input
                type="text"
                value={editingExpense.description}
                onChange={(e) => setEditingExpense({ ...editingExpense, description: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">খরচের খাত</label>
                <input
                  type="text"
                  value={editingExpense.category}
                  onChange={(e) => setEditingExpense({ ...editingExpense, category: e.target.value })}
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">টাকার পরিমাণ (৳)</label>
                <input
                  type="number"
                  value={editingExpense.amount}
                  onChange={(e) => setEditingExpense({ ...editingExpense, amount: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-rose-400 font-bold"
                />
              </div>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">তারিখ</label>
              <input
                type="date"
                value={editingExpense.date}
                onChange={(e) => setEditingExpense({ ...editingExpense, date: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingExpense(null)}
                className="flex-1 py-2 bg-slate-800 rounded-xl text-xs font-bold text-gray-300"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveExpense?.(editingExpense);
                  setEditingExpense(null);
                }}
                className="flex-1 py-2 bg-rose-600 hover:bg-rose-500 rounded-xl text-xs font-bold text-white"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          EDIT MODAL: Deposit (User/Teacher Only)
          ======================================================== */}
      {!isAdmin && editingDeposit && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80">
          <div className="bg-slate-900 border border-indigo-500/40 rounded-2xl w-full max-w-sm p-4 text-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="font-bold text-xs text-indigo-300">জমা এন্ট্রি সংশোধন</h4>
              <button onClick={() => setEditingDeposit(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">প্রাপকের নাম</label>
              <input
                type="text"
                value={editingDeposit.recipient}
                onChange={(e) => setEditingDeposit({ ...editingDeposit, recipient: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">টাকার পরিমাণ (৳)</label>
              <input
                type="number"
                value={editingDeposit.amount}
                onChange={(e) => setEditingDeposit({ ...editingDeposit, amount: parseFloat(e.target.value) || 0 })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-indigo-300 font-bold"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">তারিখ</label>
              <input
                type="date"
                value={editingDeposit.date}
                onChange={(e) => setEditingDeposit({ ...editingDeposit, date: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingDeposit(null)}
                className="flex-1 py-2 bg-slate-800 rounded-xl text-xs font-bold text-gray-300"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveDeposit?.(editingDeposit);
                  setEditingDeposit(null);
                }}
                className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-xl text-xs font-bold text-white"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          EDIT MODAL: Book Sale Date & Amount (User/Teacher Only)
          ======================================================== */}
      {!isAdmin && editingBookSale && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80">
          <div className="bg-slate-900 border border-blue-500/40 rounded-2xl w-full max-w-sm p-4 text-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="font-bold text-xs text-blue-300">বই বিক্রির তারিখ ও তথ্য সংশোধন</h4>
              <button type="button" onClick={() => setEditingBookSale(null)} className="text-gray-400 hover:text-white cursor-pointer">✕</button>
            </div>
            <div className="text-xs bg-slate-950/70 p-2 rounded-xl border border-slate-800">
              <div className="font-bold text-white">{editingBookSale.bookName}</div>
              <div className="text-[11px] text-gray-400">ক্রেতা: <span className="font-sutonny text-xs text-gray-200">{editingBookSale.studentName}</span></div>
            </div>
            <div>
              <label className="text-[10px] text-gray-300 block mb-0.5">বিক্রির তারিখ</label>
              <input
                type="date"
                value={editingBookSale.date}
                onChange={(e) => setEditingBookSale({ ...editingBookSale, date: e.target.value })}
                style={{ colorScheme: 'dark' }}
                className="w-full bg-slate-800 border border-blue-400/50 rounded-xl px-2.5 py-1.5 text-xs text-amber-200 font-bold"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">পরিমাণ</label>
                <input
                  type="number"
                  min="1"
                  value={editingBookSale.quantity}
                  onChange={(e) => setEditingBookSale({ ...editingBookSale, quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">মোট টাকা (৳)</label>
                <input
                  type="number"
                  min="0"
                  value={editingBookSale.totalAmount}
                  onChange={(e) => setEditingBookSale({ ...editingBookSale, totalAmount: Math.max(0, parseFloat(e.target.value) || 0) })}
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-blue-300 font-bold"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingBookSale(null)}
                className="flex-1 py-2 bg-slate-800 rounded-xl text-xs font-bold text-gray-300 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  onSaveBookSale?.(editingBookSale);
                  setEditingBookSale(null);
                }}
                className="flex-1 py-2 bg-blue-600 hover:bg-blue-500 rounded-xl text-xs font-bold text-white cursor-pointer"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          EDIT MODAL: Other Income (User/Teacher Only)
          ======================================================== */}
      {!isAdmin && editingOtherIncome && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-sm p-4 text-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="font-bold text-xs text-amber-300">আয় এন্ট্রি সংশোধন</h4>
              <button onClick={() => setEditingOtherIncome(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">আয়ের বিবরণ</label>
              <input
                type="text"
                value={editingOtherIncome.title}
                onChange={(e) => setEditingOtherIncome({ ...editingOtherIncome, title: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">টাকার পরিমাণ (৳)</label>
              <input
                type="number"
                value={editingOtherIncome.amount}
                onChange={(e) => setEditingOtherIncome({ ...editingOtherIncome, amount: parseFloat(e.target.value) || 0 })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-amber-300 font-bold"
              />
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">তারিখ</label>
              <input
                type="date"
                value={editingOtherIncome.date}
                onChange={(e) => setEditingOtherIncome({ ...editingOtherIncome, date: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingOtherIncome(null)}
                className="flex-1 py-2 bg-slate-800 rounded-xl text-xs font-bold text-gray-300"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  onAddOtherIncome?.(editingOtherIncome);
                  setEditingOtherIncome(null);
                }}
                className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 rounded-xl text-xs font-bold text-white"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================
          EDIT MODAL: Student Details (User/Teacher Only)
          ======================================================== */}
      {!isAdmin && editingStudent && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-3 bg-black/80">
          <div className="bg-slate-900 border border-teal-500/40 rounded-2xl w-full max-w-sm p-4 text-white space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="font-bold text-xs text-teal-300">শিক্ষার্থী তথ্য সংশোধন</h4>
              <button onClick={() => setEditingStudent(null)} className="text-gray-400 hover:text-white">✕</button>
            </div>
            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">নাম</label>
              <input
                type="text"
                value={editingStudent.name}
                onChange={(e) => setEditingStudent({ ...editingStudent, name: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-sm font-sutonny text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">রোল</label>
                <input
                  type="text"
                  value={editingStudent.roll}
                  onChange={(e) => setEditingStudent({ ...editingStudent, roll: e.target.value })}
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-0.5">মোবাইল</label>
                <input
                  type="tel"
                  value={editingStudent.guardianPhone || ''}
                  onChange={(e) => setEditingStudent({ ...editingStudent, guardianPhone: e.target.value })}
                  placeholder="01711000000"
                  className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
                />
              </div>
            </div>
            {/* জেন্ডার নির্বাচন */}
            <div>
              <label className="text-[10px] text-gray-400 block mb-1">শিক্ষার্থীর ধরণ (জেন্ডার)</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEditingStudent({ ...editingStudent, gender: 'boy' })}
                  className={`py-1.5 px-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                    editingStudent.gender !== 'girl'
                      ? 'bg-blue-600/30 border-blue-400 text-blue-300 shadow'
                      : 'bg-slate-800 border-gray-700 text-gray-400'
                  }`}
                >
                  <i className="fa-solid fa-child text-xs"></i>
                  <span>👦 ছাত্র</span>
                </button>
                <button
                  type="button"
                  onClick={() => setEditingStudent({ ...editingStudent, gender: 'girl' })}
                  className={`py-1.5 px-2 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1.5 ${
                    editingStudent.gender === 'girl'
                      ? 'bg-pink-600/30 border-pink-400 text-pink-300 shadow'
                      : 'bg-slate-800 border-gray-700 text-gray-400'
                  }`}
                >
                  <i className="fa-solid fa-child-dress text-xs"></i>
                  <span>👧 ছাত্রী</span>
                </button>
              </div>
            </div>

            <div>
              <label className="text-[10px] text-gray-400 block mb-0.5">ভর্তির তারিখ</label>
              <input
                type="date"
                value={editingStudent.admissionDate}
                onChange={(e) => setEditingStudent({ ...editingStudent, admissionDate: e.target.value })}
                className="w-full bg-slate-800 border border-gray-700 rounded-xl px-2.5 py-1.5 text-xs text-white"
              />
            </div>
            {editStudentError && (
              <div className="bg-rose-950/90 border border-rose-500 text-rose-200 text-[11px] p-2 rounded-xl flex items-center gap-1.5 shadow">
                <i className="fa-solid fa-triangle-exclamation text-rose-400"></i>
                <span>{editStudentError}</span>
              </div>
            )}
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setEditingStudent(null);
                  setEditStudentError('');
                }}
                className="flex-1 py-2 bg-slate-800 rounded-xl text-xs font-bold text-gray-300"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={() => {
                  const cleanRoll = editingStudent.roll.trim().toLowerCase();
                  const targetGender = editingStudent.gender === 'girl' ? 'girl' : 'boy';
                  const duplicate = safeStudents.find(
                    (s) =>
                      s.id !== editingStudent.id &&
                      s.branchId === editingStudent.branchId &&
                      (s.gender === 'girl' ? 'girl' : 'boy') === targetGender &&
                      s.roll.trim().toLowerCase() === cleanRoll
                  );
                  if (duplicate) {
                    setEditStudentError(
                      `এই কেন্দ্রে ${targetGender === 'girl' ? 'ছাত্রী' : 'ছাত্র'} শাখায় রোল "${editingStudent.roll}" ইতোমধ্যেই "${duplicate.name}" এর জন্য ব্যবহৃত হয়েছে!`
                    );
                    return;
                  }
                  if (!isValidMin11Mobile(editingStudent.guardianPhone || '', true)) {
                    setEditStudentError(
                      'মোবাইল নাম্বার ১১ ডিজিটের নিচে সেভ করা যাবে না! অনুগ্রহ করে কমপক্ষে ১১ ডিজিটের সঠিক মোবাইল নাম্বার লিখুন।'
                    );
                    return;
                  }
                  setEditStudentError('');
                  onSaveStudent?.(editingStudent);
                  setEditingStudent(null);
                }}
                className="flex-1 py-2 bg-teal-600 hover:bg-teal-500 rounded-xl text-xs font-bold text-white"
              >
                সংরক্ষণ করুন
              </button>
            </div>
          </div>
        </div>
      )}
      <FeeReceiptModal
        isOpen={Boolean(activeReceiptPayment)}
        onClose={() => setActiveReceiptPayment(null)}
        payment={activeReceiptPayment}
        student={
          activeReceiptPayment
            ? safeStudents.find((s) => s.id === activeReceiptPayment.studentId) || null
            : null
        }
        branch={
          activeReceiptPayment
            ? safeBranches.find((b) => b.id === activeReceiptPayment.branchId) || null
            : null
        }
        allPayments={globalFeePayments}
        language={language}
      />
    </div>
  );
};
