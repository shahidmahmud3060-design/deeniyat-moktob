import React, { useState } from 'react';
import { Book, BookSale, Student, Branch } from '../types';
import {
  toBnNum,
  toBnCurrency,
  DEENIYAT_CLASSES,
  sortStudentsByRoll,
  matchesMonthYear,
  formatDateDDMMYYYY,
} from '../utils/storage';
import { translations, Language } from '../utils/translations';
import { MonthYearPicker } from './MonthYearPicker';

interface BookModalProps {
  isOpen: boolean;
  onClose: () => void;
  books: Book[];
  students: Student[];
  branches: Branch[];
  sales: BookSale[];
  onSaveBook: (book: Book) => void;
  onDeleteBook: (bookId: string) => void;
  onRecordSale: (sale: BookSale, updatedBook?: Book) => void;
  onUpdateSale?: (sale: BookSale) => void;
  onDeleteSale?: (saleId: string) => void;
  defaultBranchId?: string;
  viewOnly?: boolean;
  isAdmin?: boolean;
  language?: Language;
}

export const BookModal: React.FC<BookModalProps> = ({
  isOpen,
  onClose,
  books,
  students,
  branches,
  sales,
  onSaveBook,
  onDeleteBook,
  onRecordSale,
  onUpdateSale,
  onDeleteSale,
  defaultBranchId,
  viewOnly = false,
  isAdmin = false,
  language = 'bn',
}) => {
  const isBn = language === 'bn';
  const t = translations[language];

  const safeBooks = Array.isArray(books) ? books : [];
  const safeStudents = Array.isArray(students) ? students : [];
  const safeBranches = Array.isArray(branches) ? branches : [];
  const safeSales = Array.isArray(sales) ? sales : [];

  const [activeTab, setActiveTab] = useState<'sell' | 'monthly' | 'buy' | 'inventory'>(
    viewOnly ? 'monthly' : 'sell'
  );
  const [viewFilterBranchId, setViewFilterBranchId] = useState<string>('all');
  const now = new Date();
  const curMM = now.getMonth() + 1;
  const curYYYY = now.getFullYear();
  const initialMMYYYY = `${curMM < 10 ? '0' + curMM : curMM}:${curYYYY}`;
  const [selectedMonthKey, setSelectedMonthKey] = useState<string>(initialMMYYYY);

  // Tab 1: Book Sale state
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [saleBranchId, setSaleBranchId] = useState<string>('');
  const [studentSearchInput, setStudentSearchInput] = useState<string>('');
  const [studentRoll, setStudentRoll] = useState<string>('');
  const [selectedBookId, setSelectedBookId] = useState<string>(safeBooks[0]?.id || '');
  const [quantity, setQuantity] = useState<string>('1');
  const [discount, setDiscount] = useState<string>('0');
  const [saleDate, setSaleDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [saleSuccessMsg, setSaleSuccessMsg] = useState('');
  const [saleErrorMsg, setSaleErrorMsg] = useState('');
  const [editingSale, setEditingSale] = useState<BookSale | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    if (viewOnly && (activeTab === 'sell' || activeTab === 'buy')) {
      setActiveTab('monthly');
    }
    const validDefault =
      defaultBranchId && defaultBranchId !== 'all' && defaultBranchId !== 'none' && safeBranches.some((b) => b.id === defaultBranchId)
        ? defaultBranchId
        : safeBranches[0]?.id || '';
    setSaleBranchId(validDefault);
    if (!isAdmin && safeBranches.length <= 1) {
      setViewFilterBranchId(safeBranches[0]?.id || 'none');
    } else if (defaultBranchId && defaultBranchId !== 'none') {
      setViewFilterBranchId(defaultBranchId);
    } else {
      setViewFilterBranchId('all');
    }
    setSaleErrorMsg('');
  }, [isOpen, viewOnly, isAdmin, defaultBranchId, safeBranches]);

  // Tab 2: Book Purchase / Add Stock state
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [bookName, setBookName] = useState('');
  const [stockQuantity, setStockQuantity] = useState('10');
  const [buyPrice, setBuyPrice] = useState('80');
  const [sellPrice, setSellPrice] = useState('100');
  const [bookClass, setBookClass] = useState(DEENIYAT_CLASSES[0]);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [buyErrorMsg, setBuyErrorMsg] = useState('');
  const [buySuccessMsg, setBuySuccessMsg] = useState('');

  if (!isOpen) return null;

  // Selected Student
  const matchedStudent = safeStudents.find((s) => s.id === selectedStudentId);
  const studentBranch = matchedStudent ? safeBranches.find((b) => b.id === matchedStudent.branchId)?.name || '' : '';

  // Selected Book
  const currentBook = safeBooks.find((b) => b.id === (selectedBookId || safeBooks[0]?.id));
  const currentBookPrice = currentBook ? currentBook.sellPrice : 0;
  const currentBookStock = currentBook ? currentBook.stock : 0;

  const qtyNum = parseInt(quantity, 10) || 1;
  const discountNum = parseInt(discount, 10) || 0;
  const subTotal = currentBookPrice * qtyNum;
  const grandTotal = Math.max(0, subTotal - discountNum);

  // Student Search Filter: Strictly sorted by roll number 1, 2, 3...
  const filteredStudents = sortStudentsByRoll(
    safeStudents.filter((s) => {
      if (!studentSearchInput.trim()) return true;
      const term = studentSearchInput.toLowerCase();
      return s.name.toLowerCase().includes(term) || s.roll.toLowerCase().includes(term);
    })
  );

  const handleSelectStudent = (st: Student) => {
    setSelectedStudentId(st.id);
    setStudentSearchInput(st.name);
    setStudentRoll(st.roll);
  };

  const handleStudentNameInput = (val: string) => {
    setStudentSearchInput(val);
    const exact = safeStudents.find((s) => s.name.toLowerCase() === val.toLowerCase());
    if (exact) {
      setSelectedStudentId(exact.id);
      setStudentRoll(exact.roll);
    }
  };

  const handleRollSearch = (rVal: string) => {
    setStudentRoll(rVal);
    const exact = safeStudents.find((s) => s.roll === rVal.trim());
    if (exact) {
      setSelectedStudentId(exact.id);
      setStudentSearchInput(exact.name);
    }
  };

  const handleCompleteSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentBook) {
      setSaleErrorMsg(isBn ? 'অনুগ্রহ করে বই নির্বাচন করুন' : 'Please select a book');
      return;
    }

    const resolvedBranchId = matchedStudent ? matchedStudent.branchId : saleBranchId;
    const validBranch = safeBranches.find((b) => b.id === resolvedBranchId);
    if (!validBranch) {
      setSaleErrorMsg(
        isBn
          ? 'বই বিক্রি সংরক্ষণ করতে একটি নির্দিষ্ট কেন্দ্র নির্বাচন করুন (কেন্দ্র ছাড়া হিসাব সংরক্ষণ হবে না)।'
          : 'Please select a valid centre before recording sale.'
      );
      return;
    }
    setSaleErrorMsg('');

    const saleRecord: BookSale = {
      id: `sale_${Date.now()}`,
      date: saleDate,
      studentId: matchedStudent ? matchedStudent.id : 'general',
      studentName: matchedStudent ? matchedStudent.name : (studentSearchInput.trim() || (isBn ? 'সাধারণ শিক্ষার্থী' : 'General Student')),
      studentRoll: studentRoll || 'N/A',
      studentGender: matchedStudent ? (matchedStudent.gender === 'girl' ? 'girl' : 'boy') : undefined,
      bookId: currentBook.id,
      bookName: currentBook.name,
      quantity: qtyNum,
      unitPrice: currentBookPrice,
      discount: discountNum,
      totalAmount: grandTotal,
      branchId: validBranch.id,
    };

    // Reduce stock atomically with sale record
    const updatedBook: Book = {
      ...currentBook,
      stock: Math.max(0, currentBook.stock - qtyNum),
    };
    onRecordSale(saleRecord, updatedBook);

    setSaleSuccessMsg(
      isBn
        ? `বই বিক্রি সম্পন্ন হয়েছে! মোট: ${toBnCurrency(grandTotal, isBn)}`
        : `Book sale confirmed! Total: ${toBnCurrency(grandTotal, isBn)}`
    );
    setTimeout(() => setSaleSuccessMsg(''), 3000);

    setSelectedStudentId('');
    setStudentSearchInput('');
    setStudentRoll('');
    setQuantity('1');
    setDiscount('0');
  };

  const handleSaveBookStock = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookName.trim()) {
      setBuyErrorMsg(isBn ? 'বইয়ের নাম লিখুন' : 'Please enter book title');
      return;
    }
    setBuyErrorMsg('');

    const newBook: Book = {
      id: editingBookId || `book_${Date.now()}`,
      name: bookName.trim(),
      stock: parseInt(stockQuantity, 10) || 0,
      buyPrice: parseFloat(buyPrice) || 0,
      sellPrice: parseFloat(sellPrice) || 0,
      classLevel: bookClass,
    };

    onSaveBook(newBook);
    setEditingBookId(null);
    setBookName('');
    setStockQuantity('10');
    setBuyPrice('80');
    setSellPrice('100');
    setActiveTab('inventory');
  };

  const handleStartEditBook = (b: Book) => {
    setEditingBookId(b.id);
    setBookName(b.name);
    setStockQuantity(String(b.stock));
    setBuyPrice(String(b.buyPrice));
    setSellPrice(String(b.sellPrice));
    setBookClass(b.classLevel || DEENIYAT_CLASSES[0]);
    setActiveTab('buy');
  };

  // Monthly book sales computation (প্রতি মাসের হিসাব প্রতি মাসে)
  const [mPart, yPart] = selectedMonthKey.split(':');
  const selMonthNum = parseInt(mPart, 10) || curMM;
  const selYearNum = parseInt(yPart, 10) || curYYYY;

  const filteredSalesAll = safeSales.filter(
    (sl) => viewFilterBranchId === 'all' || (viewFilterBranchId !== 'none' && sl.branchId === viewFilterBranchId)
  );

  const monthlySales = filteredSalesAll
    .filter((sl) => matchesMonthYear(sl, selMonthNum, selYearNum))
    .slice()
    .reverse();

  const monthlyQtySold = monthlySales.reduce((sum, s) => sum + (Number(s.quantity) || 0), 0);
  const monthlyTotalAmount = monthlySales.reduce((sum, s) => sum + (Number(s.totalAmount) || 0), 0);
  const monthlyUniqueBuyersCount = new Set(
    monthlySales.map((s) =>
      s.studentId && s.studentId !== 'general'
        ? `id:${s.studentId}`
        : `name:${(s.studentName || '').trim().toLowerCase()}_${(s.studentRoll || '').trim()}`
    )
  ).size;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl w-full max-w-md max-h-[92vh] overflow-hidden shadow-2xl flex flex-col text-white">
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-blue-950 via-teal-950 to-slate-900 border-b border-emerald-500/20 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-600/30 border border-blue-400/40 flex items-center justify-center text-blue-300">
              <i className="fa-solid fa-book-bookmark text-sm"></i>
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">
                {isBn ? 'বই ক্রয় ও বিক্রি ব্যবস্থাপনা' : 'Book Sales & Inventory'}
              </h3>
              <p className="text-[10px] text-blue-300">https://www.deeniyatbd.com/books</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-gray-300 hover:text-white transition"
          >
            <i className="fa-solid fa-xmark text-sm"></i>
          </button>
        </div>

        {/* Tab Switcher */}
        <div className={`grid ${viewOnly ? 'grid-cols-2' : 'grid-cols-4'} border-b border-emerald-500/20 bg-slate-950/60 p-1.5 gap-1 shrink-0`}>
          {!viewOnly && (
            <button
              type="button"
              onClick={() => setActiveTab('sell')}
              className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'sell'
                  ? 'bg-gradient-to-r from-blue-600 to-teal-600 text-white shadow-md'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <i className="fa-solid fa-cart-shopping text-[10px]"></i>
              <span>{isBn ? 'বই বিক্রি' : 'Sell'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('monthly')}
            className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'monthly'
                ? 'bg-gradient-to-r from-amber-600 to-teal-600 text-white shadow-md'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <i className="fa-solid fa-calendar-check text-[10px]"></i>
            <span>{isBn ? 'মাসিক বিক্রি হিসাব' : 'Monthly Sales'}</span>
          </button>
          {!viewOnly && (
            <button
              type="button"
              onClick={() => setActiveTab('buy')}
              className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
                activeTab === 'buy'
                  ? 'bg-gradient-to-r from-blue-600 to-teal-600 text-white shadow-md'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <i className="fa-solid fa-box-archive text-[10px]"></i>
              <span>{editingBookId ? (isBn ? 'এডিট' : 'Edit') : (isBn ? 'বই ক্রয়' : 'Stock')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('inventory')}
            className={`py-1.5 px-1 rounded-xl text-[11px] font-bold transition flex items-center justify-center gap-1 cursor-pointer ${
              activeTab === 'inventory'
                ? 'bg-gradient-to-r from-blue-600 to-teal-600 text-white shadow-md'
                : 'text-gray-400 hover:text-white'
            }`}
          >
            <i className="fa-solid fa-layer-group text-[10px]"></i>
            <span>{isBn ? `ক্যাটালগ ও স্টক (${toBnNum(books.length, isBn)})` : `Catalog (${books.length})`}</span>
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4 flex-1 overflow-y-auto">
          {viewOnly && (
            <div className="bg-blue-950/60 border border-blue-400/35 rounded-xl p-2 text-center text-[11px] text-blue-200 font-bold flex items-center justify-center gap-1.5">
              <i className="fa-solid fa-eye text-amber-300"></i>
              <span>{isBn ? 'শুধুমাত্র দেখার মোড (অ্যাডমিন প্যানেল থেকে বই কেনা/বিক্রি এন্ট্রি বন্ধ)' : 'Read-only Oversight Mode'}</span>
            </div>
          )}

          {(isAdmin || safeBranches.length > 1) && safeBranches.length > 0 && activeTab === 'monthly' && (
            <div className="flex items-center justify-between gap-2 bg-slate-950/70 border border-blue-500/25 rounded-xl px-3 py-2">
              <span className="text-[11px] font-bold text-blue-200">{isBn ? 'কেন্দ্র ফিল্টার:' : 'Filter Centre:'}</span>
              <select
                value={viewFilterBranchId}
                onChange={(e) => setViewFilterBranchId(e.target.value)}
                className="bg-slate-900 border border-blue-500/35 rounded-lg px-2 py-1 text-xs text-white font-bold outline-none"
              >
                <option value="all">{isBn ? 'সব কেন্দ্র' : 'All Centres'}</option>
                {safeBranches.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>
          )}

          {!viewOnly && activeTab === 'sell' ? (
            <form onSubmit={handleCompleteSale} className="space-y-3">
              {saleErrorMsg && (
                <div className="bg-rose-950/90 border border-rose-500 text-rose-200 text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 shadow">
                  <i className="fa-solid fa-triangle-exclamation text-rose-400"></i>
                  <span>{saleErrorMsg}</span>
                </div>
              )}

              {saleSuccessMsg && (
                <div className="bg-emerald-950 border border-emerald-400 text-emerald-200 text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 shadow">
                  <i className="fa-solid fa-circle-check text-emerald-400"></i>
                  <span>{saleSuccessMsg}</span>
                </div>
              )}

              {/* Requirement 10: নাম সার্চ করলে অন্য ঘরে রোল ও দেখা যাবে */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 relative">
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'শিক্ষার্থীর নাম সার্চ / নির্বাচন' : 'Search / Select Student'}
                  </label>
                  <input
                    type="text"
                    value={studentSearchInput}
                    onChange={(e) => handleStudentNameInput(e.target.value)}
                    placeholder={isBn ? 'নাম লিখুন...' : 'Student name...'}
                    className="w-full bg-slate-800 border border-emerald-500/30 rounded-xl px-3 py-2 text-sm font-sutonny text-white placeholder-gray-500 outline-none focus:border-blue-400 font-bold"
                  />
                  {studentSearchInput && filteredStudents.length > 0 && !matchedStudent && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-slate-800 border border-emerald-500/40 rounded-xl shadow-xl z-20 max-h-40 overflow-y-auto">
                      {filteredStudents.slice(0, 5).map((st) => (
                        <div
                          key={st.id}
                          onClick={() => handleSelectStudent(st)}
                          className="px-3 py-2 text-xs hover:bg-emerald-900/60 cursor-pointer border-b border-slate-700/50 flex items-center justify-between"
                        >
                          <span className="font-bold text-white flex items-center gap-1">
                            <span>{st.gender === 'girl' ? '👧' : '👦'}</span>
                            <span className="font-sutonny text-[13px]">{st.name}</span>
                          </span>
                          <span className="text-[10px] text-amber-300">
                            {isBn ? `রোল: ${toBnNum(st.roll, isBn)}` : `Roll: ${st.roll}`} ({st.classLevel})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* স্বয়ংক্রিয় অন্য ঘরে রোল */}
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'রোল (অটো)' : 'Roll (Auto)'}
                  </label>
                  <input
                    type="text"
                    value={studentRoll}
                    onChange={(e) => handleRollSearch(e.target.value)}
                    placeholder={isBn ? 'রোল' : 'Roll'}
                    className="w-full bg-slate-900 border border-amber-400/50 rounded-xl px-2.5 py-2 text-xs text-amber-300 font-black outline-none text-center"
                  />
                </div>
              </div>

              {matchedStudent ? (
                <div className="p-2 bg-slate-950/80 rounded-xl border border-emerald-500/20 text-xs flex justify-between items-center text-gray-300">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className={`text-[10px] px-1.5 py-0.2 rounded font-bold border ${
                      matchedStudent.gender === 'girl'
                        ? 'bg-pink-950/80 text-pink-300 border-pink-500/40'
                        : 'bg-blue-950/80 text-blue-300 border-blue-500/40'
                    }`}>
                      {matchedStudent.gender === 'girl' ? '👧 ছাত্রী' : '👦 ছাত্র'}
                    </span>
                    <span className="font-sutonny text-sm font-bold text-white">{matchedStudent.name}</span>
                    <span className="text-amber-300 font-mono">রোল: {toBnNum(matchedStudent.roll, isBn)}</span>
                    <span className="text-gray-500">•</span>
                    <span>{matchedStudent.classLevel}</span>
                  </div>
                  <span className="text-emerald-300 font-semibold">{studentBranch}</span>
                </div>
              ) : (
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'কোন কেন্দ্রের অধীনে বিক্রি হবে' : 'Selling Centre'} <span className="text-rose-400">*</span>
                  </label>
                  {safeBranches.length === 0 ? (
                    <div className="bg-amber-950/40 border border-amber-500/40 text-amber-200 p-2 rounded-xl text-[11px]">
                      {isBn ? 'কোনো কেন্দ্র যুক্ত নেই। প্রথমে কেন্দ্র তৈরি বা যুক্ত করুন।' : 'No centre available.'}
                    </div>
                  ) : (
                    <select
                      value={saleBranchId}
                      onChange={(e) => setSaleBranchId(e.target.value)}
                      className="w-full bg-slate-800 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-emerald-200 font-bold outline-none"
                    >
                      {safeBranches.map((b) => (
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Requirement 10: শুধুমাত্র বইয়ের নাম থাকবে (দাম বা কোয়ান্টিটি ড্রপডাউনে থাকবে না) */}
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'বই নির্বাচন করুন (শুধুমাত্র বইয়ের নাম)' : 'Select Book (Title Only)'} <span className="text-rose-400">*</span>
                </label>
                <select
                  value={selectedBookId}
                  onChange={(e) => setSelectedBookId(e.target.value)}
                  className="w-full bg-slate-800 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white font-medium outline-none focus:border-blue-400"
                >
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Requirement 10: দাম অন্য ঘরে এবং স্টক অন্য ঘরে এবং পরিমাণ অন্য ঘরে */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'বইয়ের দাম (৳)' : 'Price (৳)'}
                  </label>
                  <div className="bg-slate-950 border border-emerald-500/20 rounded-xl px-2.5 py-2 text-xs text-amber-300 font-black text-center">
                    {toBnCurrency(currentBookPrice, isBn)}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'বর্তমান স্টক' : 'Stock'}
                  </label>
                  <div className="bg-slate-950 border border-emerald-500/20 rounded-xl px-2.5 py-2 text-xs text-emerald-300 font-bold text-center">
                    {isBn ? `${toBnNum(currentBookStock, isBn)}টি` : `${currentBookStock} pcs`}
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'পরিমাণ (বিক্রি)' : 'Quantity'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full bg-slate-800 border border-emerald-500/30 rounded-xl px-2.5 py-2 text-xs text-white font-bold outline-none focus:border-blue-400 text-center"
                  />
                </div>
              </div>

              {/* ছাড়ের ঘর ও বিক্রির তারিখ */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'ছাড়ের পরিমাণ (টাকা)' : 'Discount (৳)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    placeholder="0"
                    className="w-full bg-slate-800 border border-rose-400/40 rounded-xl px-2.5 py-2 text-xs text-rose-300 font-bold outline-none text-center"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'বিক্রির তারিখ (পরিবর্তনযোগ্য)' : 'Sale Date'}
                  </label>
                  <input
                    type="date"
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="w-full bg-slate-800 border border-amber-400/50 focus:border-amber-300 rounded-xl px-2.5 py-2 text-xs text-amber-200 font-bold outline-none cursor-pointer"
                  />
                </div>
              </div>

              {/* মোট প্রদেয় হিসাব কার্ড */}
              <div className="bg-slate-950 border border-blue-500/30 rounded-2xl p-3 flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-gray-400">{isBn ? 'মোট বিক্রয় মূল্য (ছাড় বাদে)' : 'Net Payable Total'}</div>
                  <div className="text-sm font-black text-amber-300">{toBnCurrency(grandTotal, isBn)}</div>
                </div>
                <div className="text-right text-[10px] text-gray-400">
                  <div>{isBn ? 'উপ-মোট: ' : 'Subtotal: '}{toBnCurrency(subTotal, isBn)}</div>
                  {discountNum > 0 && <div className="text-rose-400">{isBn ? 'ছাড়: -' : 'Disc: -'}{toBnCurrency(discountNum, isBn)}</div>}
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-gradient-to-r from-blue-600 to-teal-600 hover:from-blue-500 hover:to-teal-500 text-white font-extrabold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
              >
                <i className="fa-solid fa-cart-check text-xs"></i>
                <span>{isBn ? 'বিক্রি নিশ্চিত করুন' : 'Confirm Book Sale'}</span>
              </button>
            </form>
          ) : activeTab === 'monthly' ? (
            /* TAB 2: মাসিক বই বিক্রি ও ক্রেতা তালিকা */
            <div className="space-y-3">
              {/* Single-box MM:YYYY Wheel Selector (চলতি মাস আগে) */}
              <div className="bg-slate-950/80 border border-blue-500/30 rounded-2xl p-3 space-y-2">
                <label className="text-[11px] font-bold text-blue-200 flex items-center justify-between">
                  <span>{isBn ? 'মাসিক হিসাবের তারিখ (MM:YYYY)' : 'Monthly Date (MM:YYYY)'}</span>
                  <span className="text-amber-300 font-mono">{selectedMonthKey}</span>
                </label>
                <MonthYearPicker
                  month={selMonthNum}
                  year={selYearNum}
                  onChange={(m, y) => {
                    const mPad = m < 10 ? `0${m}` : `${m}`;
                    setSelectedMonthKey(`${mPad}:${y}`);
                  }}
                  isBn={isBn}
                />
              </div>

              {/* Monthly Stats Summary (প্রতি মাসের হিসাব প্রতি মাসে) */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-slate-800/90 border border-blue-500/30 rounded-2xl p-2.5 text-center">
                  <div className="text-[10px] text-gray-400">{isBn ? 'কতজন বই নিয়েছে' : 'Buyers Count'}</div>
                  <div className="text-sm font-black text-blue-300 mt-0.5">
                    {isBn ? `${toBnNum(monthlyUniqueBuyersCount, true)} জন` : `${monthlyUniqueBuyersCount}`}
                  </div>
                  <div className="text-[9px] text-gray-500">
                    {isBn ? `রশিদ: ${toBnNum(monthlySales.length, true)} টি` : `${monthlySales.length} receipts`}
                  </div>
                </div>
                <div className="bg-slate-800/90 border border-teal-500/30 rounded-2xl p-2.5 text-center">
                  <div className="text-[10px] text-gray-400">{isBn ? 'মোট বিক্রিত বই' : 'Books Sold'}</div>
                  <div className="text-sm font-black text-teal-300 mt-0.5">
                    {isBn ? `${toBnNum(monthlyQtySold, true)} টি` : `${monthlyQtySold}`}
                  </div>
                  <div className="text-[9px] text-gray-500">{isBn ? 'মাসিক সংখ্যা' : 'Monthly qty'}</div>
                </div>
                <div className="bg-slate-800/90 border border-amber-500/30 rounded-2xl p-2.5 text-center">
                  <div className="text-[10px] text-gray-400">{isBn ? 'মোট বিক্রি টাকা' : 'Monthly Sales'}</div>
                  <div className="text-sm font-black text-amber-300 mt-0.5">
                    {toBnCurrency(monthlyTotalAmount, isBn)}
                  </div>
                  <div className="text-[9px] text-gray-500">{isBn ? 'উক্ত মাসের আয়' : 'Monthly total'}</div>
                </div>
              </div>

              {/* কে কে বই নিয়েছে তালিকা */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-emerald-200 px-0.5">
                  <span className="flex items-center gap-1.5">
                    <i className="fa-solid fa-users-line text-amber-400"></i>
                    <span>{isBn ? 'কে কে বই নিয়েছে (তালিকা)' : 'Who Bought Books'}</span>
                  </span>
                  <span className="text-[10px] text-gray-400 font-mono">{selectedMonthKey}</span>
                </div>

                {monthlySales.length === 0 ? (
                  <div className="p-6 bg-slate-800/40 border border-dashed border-blue-500/20 rounded-2xl text-center space-y-1.5">
                    <i className="fa-solid fa-book-open text-gray-500 text-2xl"></i>
                    <p className="text-xs text-gray-400">
                      {isBn
                        ? `এই মাসে (${selectedMonthKey}) এখনো কোনো বই বিক্রি হয়নি — ৳ ০`
                        : `No book sales recorded in ${selectedMonthKey}`}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-[42vh] overflow-y-auto pr-1">
                    {monthlySales.map((sl, idx) => {
                      const bName = safeBranches.find((b) => b.id === sl.branchId)?.name;
                      return (
                        <div
                          key={sl.id}
                          className="p-2.5 bg-slate-800/80 border border-blue-500/25 rounded-2xl flex items-center justify-between gap-2 text-xs shadow-sm"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] bg-slate-900 text-gray-300 px-1.5 py-0.2 rounded font-mono">
                                {toBnNum(idx + 1, isBn)}
                              </span>
                              <span className="font-bold text-white truncate">
                                {sl.studentGender === 'girl' ? '👧 ' : sl.studentGender === 'boy' ? '👦 ' : ''}
                                <span className="font-sutonny text-[13px]">{sl.studentName}</span>
                              </span>
                              {sl.studentRoll && sl.studentRoll !== 'N/A' && (
                                <span className="text-[10px] bg-slate-900 border border-gray-700 text-amber-300 px-1.5 py-0.2 rounded font-mono">
                                  {isBn ? `রোল: ${toBnNum(sl.studentRoll, isBn)}` : `Roll: ${sl.studentRoll}`}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-blue-300 font-semibold mt-0.5 truncate">
                              📘 {sl.bookName} • {isBn ? `${toBnNum(sl.quantity, true)} টি` : `${sl.quantity} pcs`}
                            </div>
                            <div className="text-[10px] text-gray-400 mt-0.5 flex items-center gap-2 flex-wrap">
                              <span>📅 <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(sl.date, isBn)}</span></span>
                              {bName && <span>🏢 {bName}</span>}
                              {sl.discount > 0 && (
                                <span className="text-rose-300">
                                  {isBn ? `ছাড়: ${toBnCurrency(sl.discount, true)}` : `Disc: ${sl.discount}`}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right shrink-0 flex flex-col items-end gap-1">
                            <div className="text-xs font-black text-emerald-400 tabular-nums">
                              {toBnCurrency(sl.totalAmount, isBn)}
                            </div>
                            {!viewOnly && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingSale(sl)}
                                  className="px-1.5 py-0.5 bg-amber-600/25 hover:bg-amber-600/45 border border-amber-500/40 text-amber-300 rounded text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                                  title={isBn ? 'বিক্রির তারিখ / তথ্য পরিবর্তন' : 'Edit sale date'}
                                >
                                  <i className="fa-solid fa-calendar-pen text-[9px]"></i>
                                  <span>{isBn ? 'তারিখ / এডিট' : 'Edit'}</span>
                                </button>
                                {onDeleteSale && (
                                  <button
                                    type="button"
                                    onClick={() => onDeleteSale(sl.id)}
                                    className="px-1.5 py-0.5 bg-rose-600/25 hover:bg-rose-600/45 border border-rose-500/40 text-rose-300 rounded text-[10px] cursor-pointer"
                                    title={t.delete}
                                  >
                                    <i className="fa-solid fa-trash-can text-[9px]"></i>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : !viewOnly && activeTab === 'buy' ? (
            /* TAB 2: BUY / ADD BOOK STOCK */
            <form onSubmit={handleSaveBookStock} className="bg-slate-800/80 border border-emerald-500/20 rounded-2xl p-3.5 space-y-3">
              <div className="text-xs font-bold text-amber-300 flex items-center justify-between border-b border-slate-700/60 pb-2">
                <span className="flex items-center gap-1.5">
                  <i className="fa-solid fa-plus-circle text-xs"></i>
                  {editingBookId ? (isBn ? 'বইয়ের তথ্য পরিবর্তন করুন' : 'Edit Book') : (isBn ? 'নতুন বই ক্রয় ও স্টক যুক্তকরণ' : 'Purchase Book & Add Stock')}
                </span>
                {editingBookId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBookId(null);
                      setBookName('');
                      setStockQuantity('10');
                      setBuyPrice('80');
                      setSellPrice('100');
                    }}
                    className="text-[10px] text-rose-300 hover:underline"
                  >
                    {t.cancel}
                  </button>
                )}
              </div>

              {buyErrorMsg && (
                <div className="bg-rose-950/90 border border-rose-500 text-rose-200 text-xs px-3 py-2 rounded-xl flex items-center gap-1.5 shadow">
                  <i className="fa-solid fa-triangle-exclamation text-rose-400"></i>
                  <span>{buyErrorMsg}</span>
                </div>
              )}

              {/* Requirement 10: ক্রয়ের অপশনে তারিখ এর অপশন থাকবে */}
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'ক্রয়ের তারিখ' : 'Purchase Date'} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="date"
                  value={purchaseDate}
                  onChange={(e) => setPurchaseDate(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              {/* Requirement 10: বইয়ের নাম আলাদা ঘরে */}
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'বইয়ের নাম (https://www.deeniyatbd.com/books)' : 'Book Title'} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={bookName}
                  onChange={(e) => setBookName(e.target.value)}
                  placeholder={isBn ? 'যেমন: দ্বীনিয়াত মক্তব কোর্স প্রথম বর্ষ' : 'e.g. Deeniyat Maktab Course Part 1'}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500 outline-none focus:border-blue-400"
                />
              </div>

              {/* Requirement 10: পরিমাণ (স্টক) আলাদা ঘরে */}
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'পরিমাণ (স্টক সংখ্যা)' : 'Quantity / Stock Count'} <span className="text-rose-400">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  value={stockQuantity}
                  onChange={(e) => setStockQuantity(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none focus:border-blue-400"
                />
              </div>

              {/* Requirement 10: ক্রয় মূল্য ও বিক্রয় মূল্য আলাদা আলাদা ঘরে */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'ক্রয় মূল্য (টাকা)' : 'Buy Price (৳)'}
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    placeholder="85"
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-white font-bold outline-none focus:border-blue-400"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                    {isBn ? 'বিক্রয় মূল্য (টাকা)' : 'Sell Price (৳)'} <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={sellPrice}
                    onChange={(e) => setSellPrice(e.target.value)}
                    placeholder="100"
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-amber-300 font-bold outline-none focus:border-blue-400"
                  />
                </div>
              </div>

              {/* সংশ্লিষ্ট শ্রেণী */}
              <div>
                <label className="text-[11px] font-semibold text-emerald-200 block mb-1">
                  {isBn ? 'সংশ্লিষ্ট শ্রেণী (সিলেবাস)' : 'Class / Curriculum'}
                </label>
                <select
                  value={bookClass}
                  onChange={(e) => setBookClass(e.target.value)}
                  className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-xs text-emerald-100 outline-none"
                >
                  {DEENIYAT_CLASSES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="সকল শ্রেণী">{isBn ? 'সকল শ্রেণী' : 'All Classes'}</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full bg-gradient-to-r from-teal-600 to-blue-600 hover:from-teal-500 hover:to-blue-500 text-white font-bold py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition"
              >
                <i className="fa-solid fa-check"></i>
                <span>{editingBookId ? (isBn ? 'বই আপডেট করুন' : 'Update Book') : (isBn ? 'বই স্টক যুক্ত করুন' : 'Save Book Stock')}</span>
              </button>
            </form>
          ) : (
            /* TAB 3: BOOK INVENTORY & CATALOG */
            <div className="space-y-3">
              <div className="text-xs font-bold text-blue-300 flex items-center justify-between">
                <span>{isBn ? 'দ্বীনিয়াত সিলেবাস বই ও স্টক বিবরণী' : 'Deeniyat Books & Stock'}</span>
                <span className="text-[10px] text-gray-400">deeniyatbd.com/books</span>
              </div>

              <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
                {books.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 bg-slate-800/80 border border-blue-500/20 rounded-2xl flex items-center justify-between gap-2 shadow"
                  >
                    <div>
                      <h4 className="text-xs font-bold text-white">{b.name}</h4>
                      <p className="text-[10px] text-gray-400">{b.classLevel || (isBn ? 'সাধারণ' : 'General')}</p>
                      <div className="flex items-center gap-2 mt-1 text-[11px]">
                        <span className="text-emerald-300 font-bold">{isBn ? 'বিক্রয়: ' : 'Sell: '}{toBnCurrency(b.sellPrice, isBn)}</span>
                        <span className="text-gray-400">{isBn ? 'ক্রয়: ' : 'Buy: '}{toBnCurrency(b.buyPrice, isBn)}</span>
                        <span className="bg-slate-900 text-amber-300 px-1.5 py-0.5 rounded text-[10px] font-bold">
                          {isBn ? `স্টক: ${toBnNum(b.stock, isBn)}টি` : `Stock: ${b.stock}`}
                        </span>
                      </div>
                    </div>

                    {!viewOnly && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleStartEditBook(b)}
                          className="px-2 py-1 bg-amber-600/20 hover:bg-amber-600/40 text-amber-300 rounded-lg text-xs cursor-pointer"
                          title={t.edit}
                        >
                          <i className="fa-solid fa-pen-to-square text-[11px]"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteBook(b.id)}
                          className="px-2 py-1 bg-rose-600/20 hover:bg-rose-600/40 text-rose-300 rounded-lg text-xs cursor-pointer"
                          title={t.delete}
                        >
                          <i className="fa-solid fa-trash-can text-[11px]"></i>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Recent Sales Ledger snippet */}
              {filteredSalesAll.length > 0 && (
                <div className="mt-4 pt-3 border-t border-slate-700">
                  <div className="text-xs font-bold text-amber-300 mb-2 flex items-center gap-1">
                    <i className="fa-solid fa-receipt text-xs"></i>
                    <span>{isBn ? `সাম্প্রতিক বিক্রয় রশিদ (${toBnNum(filteredSalesAll.length, isBn)}টি)` : `Recent Sales (${filteredSalesAll.length})`}</span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {filteredSalesAll.slice(-12).reverse().map((sl) => (
                      <div key={sl.id} className="p-2 bg-slate-950/70 border border-slate-800 rounded-xl text-[11px] flex justify-between items-center gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">
                            {sl.bookName} <span className="font-sutonny text-xs text-gray-300 font-normal">({sl.studentName})</span>
                          </div>
                          <div className="text-[10px] text-gray-400">📅 <span className="font-sutonny text-gray-200">{formatDateDDMMYYYY(sl.date, isBn)}</span> • {toBnNum(sl.quantity, isBn)}টি</div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-bold text-emerald-300">{toBnCurrency(sl.totalAmount, isBn)}</span>
                          {!viewOnly && (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingSale(sl)}
                                className="px-1.5 py-1 bg-amber-600/25 hover:bg-amber-600/45 text-amber-300 rounded-lg text-[10px] font-bold cursor-pointer"
                                title={isBn ? 'বিক্রির তারিখ পরিবর্তন' : 'Edit Date'}
                              >
                                <i className="fa-solid fa-pen-to-square"></i>
                              </button>
                              {onDeleteSale && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteSale(sl.id)}
                                  className="px-1.5 py-1 bg-rose-600/25 hover:bg-rose-600/45 text-rose-300 rounded-lg text-[10px] cursor-pointer"
                                  title={t.delete}
                                >
                                  <i className="fa-solid fa-trash-can"></i>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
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

      {/* Edit Sale Date & Details Sub-Modal */}
      {!viewOnly && editingSale && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-amber-500/50 rounded-2xl w-full max-w-sm p-4 text-white space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <h4 className="font-bold text-xs text-amber-300 flex items-center gap-1.5">
                <i className="fa-solid fa-calendar-day"></i>
                <span>{isBn ? 'বই বিক্রির তারিখ ও তথ্য পরিবর্তন' : 'Edit Book Sale'}</span>
              </h4>
              <button
                type="button"
                onClick={() => setEditingSale(null)}
                className="text-gray-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-2.5 bg-slate-950/80 rounded-xl border border-slate-800 text-xs">
              <div className="font-bold text-white">{editingSale.bookName}</div>
              <div className="text-[11px] text-gray-400 mt-0.5">
                ক্রেতা: <span className="font-sutonny text-xs text-gray-200">{editingSale.studentName}</span>
              </div>
            </div>

            <div>
              <label className="text-[11px] font-bold text-emerald-200 block mb-1">
                {isBn ? 'বিক্রির তারিখ পরিবর্তন করুন' : 'Sale Date'}
              </label>
              <input
                type="date"
                value={editingSale.date}
                onChange={(e) => setEditingSale({ ...editingSale, date: e.target.value })}
                style={{ colorScheme: 'dark' }}
                className="w-full bg-slate-800 border border-amber-400/50 rounded-xl px-3 py-2 text-xs text-amber-200 font-bold outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="text-[10px] text-gray-400 block mb-1">{isBn ? 'পরিমাণ' : 'Qty'}</label>
                <input
                  type="number"
                  min="1"
                  value={editingSale.quantity}
                  onChange={(e) => {
                    const q = Math.max(1, parseInt(e.target.value, 10) || 1);
                    const total = Math.max(0, editingSale.unitPrice * q - (editingSale.discount || 0));
                    setEditingSale({ ...editingSale, quantity: q, totalAmount: total });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-2 py-1.5 text-xs text-white font-bold text-center"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-1">{isBn ? 'ছাড় (৳)' : 'Disc'}</label>
                <input
                  type="number"
                  min="0"
                  value={editingSale.discount}
                  onChange={(e) => {
                    const d = Math.max(0, parseFloat(e.target.value) || 0);
                    const total = Math.max(0, editingSale.unitPrice * editingSale.quantity - d);
                    setEditingSale({ ...editingSale, discount: d, totalAmount: total });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-2 py-1.5 text-xs text-rose-300 font-bold text-center"
                />
              </div>
              <div>
                <label className="text-[10px] text-gray-400 block mb-1">{isBn ? 'মোট (৳)' : 'Total'}</label>
                <input
                  type="number"
                  min="0"
                  value={editingSale.totalAmount}
                  onChange={(e) =>
                    setEditingSale({ ...editingSale, totalAmount: Math.max(0, parseFloat(e.target.value) || 0) })
                  }
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-2 py-1.5 text-xs text-emerald-300 font-bold text-center"
                />
              </div>
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditingSale(null)}
                className="flex-1 py-2 bg-slate-800 rounded-xl text-xs font-bold text-gray-300 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onUpdateSale?.(editingSale);
                  setEditingSale(null);
                  setSaleSuccessMsg(isBn ? 'বই বিক্রির তারিখ ও তথ্য আপডেট হয়েছে!' : 'Sale updated!');
                  setTimeout(() => setSaleSuccessMsg(''), 2500);
                }}
                className="flex-1 py-2 bg-amber-600 hover:bg-amber-500 rounded-xl text-xs font-black text-white cursor-pointer"
              >
                {isBn ? 'সংরক্ষণ করুন' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
