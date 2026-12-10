import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import {
  Branch,
  Student,
  FeePayment,
  BookSale,
  OtherIncome,
  Expense,
  Deposit,
  DailyAttendanceRecord,
} from '../types';
import {
  DIRECTOR_NAME,
  DIRECTOR_PHONE,
  toBnCurrency,
  toBnNum,
  toAsciiDigits,
  formatDateDDMMYYYY,
  toTelHref,
  numberToBengaliWords,
} from './storage';
import {
  ABDUR_RAHMAN_SIGNATURE_SRC,
  fetchAbdurRahmanSignatureDataUrl,
  fetchShahedSignatureDataUrl,
  generateAutoSignatureSvgHtml,
  SHAHED_SIGNATURE_SRC,
} from './signatureGenerator';

export type PdfReportType = 'all' | 'students' | 'fee' | 'income' | 'expense' | 'deposit';

export interface ExportMaktabPdfOptions {
  reportType: PdfReportType;
  branchName: string;
  branchDetails?: Branch | null;
  displayMMYYYY: string;
  dashMMYYYY: string;
  monthNameBn: string;
  yearNum: number;
  customPrintDate?: string;
  fees: FeePayment[];
  bookSales: BookSale[];
  otherIncomes: OtherIncome[];
  expenses: Expense[];
  deposits: Deposit[];
  totalFeeAmount: number;
  teacherShare50?: number;
  netFeeShare50?: number;
  totalBookSalesAmount: number;
  totalBookBuyersCount: number;
  totalBookQtySold: number;
  totalOtherIncome: number;
  grossTotalIncome: number;
  totalExpense: number;
  totalDeposited: number;
  netAccountBalance: number;
  students?: Student[];
  allStudents?: Student[];
  branches?: Branch[];
  studentsLedger?: Array<{
    student: Student;
    branchName?: string;
    admissionMonthYearStr?: string;
    paidAmount?: number;
    isPaid?: boolean;
    dueMonthsCount?: number;
  }>;
  periodLabel?: string;
  logoSrc?: string;
  shahedSigSrc?: string;
  abdurRahmanSigSrc?: string;
  isBn?: boolean;
  forPrint?: boolean;
}

export interface ExportPdfResult {
  success: boolean;
  fileName: string;
  pageCount: number;
  openedPreview?: boolean;
}

const REPORT_FONT_FAMILY =
  "'Hind Siliguri', 'Noto Serif Bengali', 'SolaimanLipi', sans-serif";
const STUDENT_NAME_FONT_FAMILY =
  "'SutonnyOMJ', 'SolaimanLipi', 'Noto Serif Bengali', serif";
const REPORT_EMBEDDED_FONT_STYLE = `
  <style>
    @font-face {
      font-family: 'SutonnyOMJ';
      src: url('/fonts/SutonnyOMJ.ttf') format('truetype');
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: 'Bengali Handwritten Signature';
      src: url('/fonts/BenSenHandwriting.ttf') format('truetype');
      font-weight: 400;
      font-style: normal;
    }
    @font-face {
      font-family: 'BenSenHandwriting';
      src: url('/fonts/BenSenHandwriting.ttf') format('truetype');
      font-weight: 400;
      font-style: normal;
    }
    .pdf-sutonny-name {
      font-family: 'SutonnyOMJ', 'SolaimanLipi', 'Noto Serif Bengali', serif !important;
      font-synthesis: weight !important;
      font-weight: 800 !important;
      color: #020617 !important;
      -webkit-text-stroke: 0.32px #020617;
      letter-spacing: 0.015em;
    }
    .pdf-sutonny-date {
      font-family: 'SutonnyOMJ', 'SolaimanLipi', 'Noto Serif Bengali', serif !important;
      font-synthesis: weight !important;
      font-weight: 800 !important;
      color: #020617 !important;
      -webkit-text-stroke: 0.24px #020617;
      letter-spacing: 0.015em;
    }
  </style>
`;

const escapeHtml = (str: unknown): string =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const REPORT_TITLES: Record<PdfReportType, { title: string; slug: string; accent: string; softBg: string }> = {
  all: {
    title: 'মাসিক পূর্ণাঙ্গ হিসাব ও খতিয়ান (সকল খাত একত্রে)',
    slug: 'full_report',
    accent: '#065f46',
    softBg: '#ecfdf5',
  },
  students: {
    title: 'শিক্ষার্থীর তথ্য ও নিবন্ধন তালিকা',
    slug: 'students_list',
    accent: '#0f766e',
    softBg: '#f0fdfa',
  },
  fee: {
    title: 'মাসিক বেতন আদায় খতিয়ান',
    slug: 'beton_report',
    accent: '#047857',
    softBg: '#ecfdf5',
  },
  income: {
    title: 'মাসিক মোট আয় খতিয়ান (বেতন, বই বিক্রি ও হাদিয়া)',
    slug: 'ay_report',
    accent: '#0f766e',
    softBg: '#f0fdfa',
  },
  expense: {
    title: 'মাসিক ব্যয় ও খরচ খতিয়ান',
    slug: 'bay_report',
    accent: '#9f1239',
    softBg: '#fff1f2',
  },
  deposit: {
    title: 'মাসিক জমা হিসাব খতিয়ান',
    slug: 'joma_report',
    accent: '#3730a3',
    softBg: '#eef2ff',
  },
};

const safeFilePart = (raw: string): string => {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^\u0980-\u09FFa-zA-Z0-9_-]/g, '');
  return cleaned.slice(0, 36) || 'maktab';
};

const MAX_ROWS_PER_A4_PAGE = 25;

let cachedLogoDataUrl: string | null = null;
async function fetchLogoDataUrl(): Promise<string> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  try {
    const res = await fetch('/doc-logo.png');
    if (!res.ok) return '/doc-logo.png';
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '/doc-logo.png');
      reader.onerror = () => resolve('/doc-logo.png');
      reader.readAsDataURL(blob);
    });
    cachedLogoDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return '/doc-logo.png';
  }
}

function chunkArray<T>(items: T[], size: number): T[][] {
  if (items.length === 0) return [[]];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

export function buildMaktabReportDocumentHtml(options: ExportMaktabPdfOptions): string {
  const isBn = options.isBn ?? true;
  const meta = REPORT_TITLES[options.reportType];
  const bn = (val: string | number) => toBnNum(val, isBn);
  const cur = (val: number) => toBnCurrency(val, isBn);
  const logoUrl = options.logoSrc || '/doc-logo.png';

  const allKnownStudents = [...(options.allStudents || []), ...(options.students || [])];
  const studentByIdMap = new Map<string, Student>();
  const studentByCompositeMap = new Map<string, Student>();
  allKnownStudents.forEach((s) => {
    if (!s) return;
    if (s.id) studentByIdMap.set(String(s.id).trim(), s);
    const normRoll = toAsciiDigits(String(s.roll || '').trim()).toLowerCase();
    const key = `${String(s.branchId || '').trim()}|${normRoll}|${String(s.name || '').trim().toLowerCase()}`;
    if (!studentByCompositeMap.has(key)) studentByCompositeMap.set(key, s);
  });

  const resolveFeeStudent = (f: FeePayment): Student | undefined =>
    f.studentId ? studentByIdMap.get(String(f.studentId).trim()) : undefined;

  const resolveFeeGender = (f: FeePayment): 'boy' | 'girl' => {
    const byId = resolveFeeStudent(f);
    if (byId) return byId.gender === 'girl' ? 'girl' : 'boy';
    const normRoll = toAsciiDigits(String(f.studentRoll || '').trim()).toLowerCase();
    const compKey = `${String(f.branchId || '').trim()}|${normRoll}|${String(f.studentName || '').trim().toLowerCase()}`;
    const byComp = studentByCompositeMap.get(compKey);
    if (byComp) return byComp.gender === 'girl' ? 'girl' : 'boy';
    const byBranchName = allKnownStudents.find(
      (s) =>
        String(s.branchId || '').trim() === String(f.branchId || '').trim() &&
        String(s.name || '').trim().toLowerCase() === String(f.studentName || '').trim().toLowerCase()
    );
    if (byBranchName) return byBranchName.gender === 'girl' ? 'girl' : 'boy';
    return f.studentGender === 'girl' ? 'girl' : 'boy';
  };

  const renderPageWatermark = () => `
    <div style="position:absolute;inset:0;padding-top:75px;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:1;">
      <img src="${logoUrl}" alt="" style="width:540px;height:540px;object-fit:contain;border-radius:9999px;opacity:0.13;" />
    </div>
  `;

  const rawDate = options.customPrintDate ? new Date(options.customPrintDate) : new Date();
  const safePrintDate = Number.isNaN(rawDate.getTime()) ? new Date() : rawDate;
  const printDateStr = formatDateDDMMYYYY(safePrintDate, isBn);

  const resolveBranchName = (branchId?: string): string => {
    if (branchId) {
      const found = (options.branches || []).find((b) => b.id === branchId);
      if (found?.name) return found.name;
    }
    if (options.branchDetails?.name) return options.branchDetails.name;
    return options.branchName || '-';
  };

  const renderBranchMetaLine = () => {
    const b = options.branchDetails;
    if (!b) {
      return `<span style="margin-right:10px;">• সকল অনুমোদিত কেন্দ্রের সমন্বিত হিসাব বিবরণী</span><span>• পরিচালক: ${escapeHtml(DIRECTOR_NAME)}</span>`;
    }
    const parts: string[] = [];
    if (b.location) parts.push(`ঠিকানা: ${escapeHtml(b.location)}`);
    if (b.timeSlot) parts.push(`সময়: ${escapeHtml(b.timeSlot)}`);
    if (b.teacherName) parts.push(`শিক্ষক: ${escapeHtml(b.teacherName)}`);
    if (b.jimmadarName) parts.push(`জিম্মাদার: ${escapeHtml(b.jimmadarName)}`);
    parts.push(`পরিচালক: ${escapeHtml(DIRECTOR_NAME)}`);
    return parts.map((p) => `<span style="margin-right:10px;">• ${p}</span>`).join('');
  };

  const renderMastheadHtml = (): string => {
    return `
      <div style="height:4px;background:linear-gradient(90deg,#064e3b 0%,#0f766e 55%,#d97706 100%);border-radius:4px 4px 0 0;margin-bottom:4px;flex-shrink:0;"></div>
      <div data-pdf-break-safe="1" style="border:1.5px solid #cbd5e1;border-top:3px solid ${meta.accent};border-radius:8px;background:linear-gradient(180deg,#ffffff 0%,${meta.softBg} 100%);padding:6px 12px 5px 12px;margin-bottom:5px;flex-shrink:0;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1.5px dashed #cbd5e1;padding-bottom:4px;margin-bottom:4px;">
          <div style="width:68px;flex-shrink:0;display:flex;align-items:center;justify-content:flex-start;">
            <img src="${logoUrl}" alt="দ্বীনিয়াত লোগো" style="width:62px;height:62px;object-fit:contain;border-radius:9999px;border:2px solid #d97706;background:#ffffff;box-shadow:0 2px 5px rgba(15,23,42,0.1);" />
          </div>
          <div style="flex:1;min-width:0;text-align:center;">
            <div style="margin-bottom:2px;">
              <span style="display:inline-block;font-size:10.5pt;font-weight:800;color:#92400e;background:#fef3c7;border:1px solid #f59e0b;padding:1px 13px;border-radius:14px;">
                বিসমিল্লাহির রাহমানির রাহীম
              </span>
            </div>
            <div style="font-size:21pt;font-weight:800;color:#064e3b;line-height:1.12;letter-spacing:-0.2px;margin:1px 0 3px 0;">
              দ্বীনিয়াত মক্তব সাতক্ষীরা
            </div>
            <div>
              <span style="display:inline-block;padding:2.5px 15px;border-radius:5px;background:${meta.accent};color:#ffffff;font-size:12pt;font-weight:800;vertical-align:middle;">
                ${escapeHtml(meta.title)}
              </span>
            </div>
          </div>
          <div style="width:68px;flex-shrink:0;"></div>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div style="flex:1;min-width:0;">
            <div style="font-size:13pt;font-weight:800;color:#0f172a;line-height:1.18;">
              <span style="color:${meta.accent};">কেন্দ্র: </span>${escapeHtml(options.branchName)}
            </div>
            <div style="font-size:10.2pt;font-weight:600;color:#334155;line-height:1.26;margin-top:2px;">
              ${renderBranchMetaLine()}
            </div>
          </div>
          <div style="text-align:right;white-space:nowrap;background:#ffffff;border:1.5px solid #cbd5e1;border-top:2.5px solid #d97706;border-radius:6px;padding:4px 11px;flex-shrink:0;">
            <div style="font-size:11.5pt;font-weight:800;color:#0f172a;line-height:1.2;">
              ${options.periodLabel ? escapeHtml(options.periodLabel) : `${escapeHtml(options.monthNameBn)} ${bn(options.yearNum)} (${escapeHtml(options.displayMMYYYY)})`}
            </div>
            <div style="font-size:10.4pt;font-weight:700;color:#475569;line-height:1.2;margin-top:1px;">
              তারিখ: <span class="pdf-sutonny-date" style="font-family:${STUDENT_NAME_FONT_FAMILY};font-size:11pt;">${bn(printDateStr)}</span>
            </div>
          </div>
        </div>
      </div>
    `;
  };

  const renderSignaturesFooterHtml = (pageIndex?: number, totalPages?: number): string => {
    const teacherNameText = escapeHtml(options.branchDetails?.teacherName || 'দায়িত্বপ্রাপ্ত শিক্ষক');
    const teacherPhoneHtml = options.branchDetails?.teacherPhone
      ? `<div style="font-size:8.4pt;color:#065f46;font-weight:700;line-height:1.18;margin-top:1px;">মোবাইল: <a href="${toTelHref(options.branchDetails.teacherPhone)}" style="color:#065f46;text-decoration:none;font-weight:800;">${bn(options.branchDetails.teacherPhone)}</a></div>`
      : '';
    const jimmadarRawName = options.branchDetails?.jimmadarName?.trim() || 'জিম্মাদার';
    const jimmadarNameText = escapeHtml(jimmadarRawName);
    const jimmadarPhoneHtml = options.branchDetails?.jimmadarPhone
      ? `<div style="font-size:8.4pt;color:#065f46;font-weight:700;line-height:1.18;margin-top:1px;">মোবাইল: <a href="${toTelHref(options.branchDetails.jimmadarPhone)}" style="color:#065f46;text-decoration:none;font-weight:800;">${bn(options.branchDetails.jimmadarPhone)}</a></div>`
      : '';

    const hasPageNum = totalPages !== undefined && totalPages >= 1 && pageIndex !== undefined;
    const shahedUrl = options.shahedSigSrc || SHAHED_SIGNATURE_SRC;
    const abdurRahmanUrl = options.abdurRahmanSigSrc || ABDUR_RAHMAN_SIGNATURE_SRC;
    const teacherSigHtml = generateAutoSignatureSvgHtml(
      options.branchDetails?.teacherName || 'দায়িত্বপ্রাপ্ত শিক্ষক',
      '#0f172a',
      30,
      shahedUrl,
      abdurRahmanUrl
    );
    const jimmadarSigHtml = generateAutoSignatureSvgHtml(
      jimmadarRawName,
      '#0f172a',
      30,
      shahedUrl,
      abdurRahmanUrl
    );
    const directorSigHtml = generateAutoSignatureSvgHtml(
      DIRECTOR_NAME,
      '#0f172a',
      30,
      shahedUrl,
      abdurRahmanUrl
    );

    return `
    <div data-pdf-break-safe="1" style="margin-top:auto;padding-top:5px;flex-shrink:0;break-inside:avoid;">
      <div style="padding:5px 12px 4px 12px;border:1.2px solid #cbd5e1;border-radius:7px;background:#f8fafc;">
        <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:14px;padding-top:2px;font-size:9.8pt;">
          <div style="text-align:center;flex:1;">
            <div style="height:30px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:0px;">${teacherSigHtml}</div>
            <div style="border-top:1.4px solid #334155;padding-top:2.5px;font-weight:800;color:#0f172a;">শিক্ষকের স্বাক্ষর</div>
            <div style="font-size:8.8pt;color:#0f172a;font-weight:800;line-height:1.18;">${teacherNameText}</div>
            ${teacherPhoneHtml}
          </div>
          <div style="text-align:center;flex:1;">
            <div style="height:30px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:0px;">${jimmadarSigHtml}</div>
            <div style="border-top:1.4px solid #334155;padding-top:2.5px;font-weight:800;color:#0f172a;">জিম্মাদারের স্বাক্ষর</div>
            <div style="font-size:8.8pt;color:#0f172a;font-weight:800;line-height:1.18;">${jimmadarNameText}</div>
            ${jimmadarPhoneHtml}
          </div>
          <div style="text-align:center;flex:1;">
            <div style="height:30px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:0px;">${directorSigHtml}</div>
            <div style="border-top:1.4px solid #065f46;padding-top:2.5px;font-weight:800;color:#064e3b;">পরিচালকের স্বাক্ষর</div>
            <div style="font-size:8.8pt;color:#0f172a;font-weight:800;line-height:1.18;">${escapeHtml(DIRECTOR_NAME)}</div>
            <div style="font-size:8.4pt;color:#065f46;font-weight:700;line-height:1.18;margin-top:1px;">
              মোবাইল: <a href="${toTelHref(DIRECTOR_PHONE)}" style="color:#065f46;text-decoration:none;font-weight:800;">${bn(DIRECTOR_PHONE)}</a>
            </div>
          </div>
        </div>

        <div style="position:relative;margin-top:3px;padding:3px 72px 0 72px;border-top:1px dashed #cbd5e1;text-align:center;font-size:8.6pt;font-weight:700;color:#475569;">
          <span>দ্বীনিয়াত মক্তব সাতক্ষীরা — অফিশিয়াল মাসিক রিপোর্ট</span>
          ${hasPageNum ? `<span style="position:absolute;right:0;top:3px;color:#065f46;font-weight:800;">পৃষ্ঠা ${bn(pageIndex! + 1)}/${bn(totalPages!)}</span>` : ''}
        </div>
      </div>
    </div>
  `;
  };

  // Balanced summary cards — NO net balance / কেন্দ্রীয় নিট স্থিতি anywhere
  const buildSummaryCardsHtml = (): string => {
    const card = (label: string, value: string, color: string, bg: string, border: string) => `
      <div style="flex:1;min-width:0;background:${bg};border:1px solid ${border};border-top:3px solid ${color};border-radius:6px;padding:4px 6px;text-align:center;">
        <div style="font-size:10.5pt;font-weight:700;color:#334155;line-height:1.15;">${label}</div>
        <div style="font-size:13pt;font-weight:800;color:${color};line-height:1.2;margin-top:1px;">${value}</div>
      </div>
    `;

    if (options.reportType === 'students') {
      const ledgerRows = options.studentsLedger
        ? options.studentsLedger
        : (options.students || []).map((s) => ({ student: s, isPaid: undefined, dueMonthsCount: undefined }));
      const totalSt = ledgerRows.length;
      const boysCount = ledgerRows.filter((r) => r.student.gender !== 'girl').length;
      const girlsCount = ledgerRows.filter((r) => r.student.gender === 'girl').length;
      const hasFeeStatus = Boolean(options.studentsLedger);
      const paidCount = hasFeeStatus ? ledgerRows.filter((r) => r.isPaid).length : 0;
      const unpaidCount = hasFeeStatus ? ledgerRows.filter((r) => !r.isPaid).length : 0;

      return `
        <div data-pdf-break-safe="1" style="display:flex;gap:6px;margin-bottom:6px;flex-shrink:0;">
          ${card('মোট শিক্ষার্থী', `${bn(totalSt)} জন`, '#0f172a', '#f8fafc', '#cbd5e1')}
          ${card('ছাত্র (ছেলে)', `${bn(boysCount)} জন`, '#1d4ed8', '#eff6ff', '#bfdbfe')}
          ${card('ছাত্রী (মেয়ে)', `${bn(girlsCount)} জন`, '#be185d', '#fdf2f8', '#fbcfe8')}
          ${
            hasFeeStatus
              ? `${card('পরিশোধিত', `${bn(paidCount)} জন`, '#047857', '#ecfdf5', '#a7f3d0')}${card('বকেয়া', `${bn(unpaidCount)} জন`, '#be123c', '#fff1f2', '#fecdd3')}`
              : ''
          }
        </div>
      `;
    }

    if (options.reportType === 'fee') {
      return `
        <div data-pdf-break-safe="1" style="display:flex;gap:8px;margin-bottom:6px;flex-shrink:0;">
          ${card('মোট আদায় সংখ্যা', `${bn(options.fees.length)} জন`, '#0f172a', '#f8fafc', '#cbd5e1')}
          ${card('মোট বেতন আদায়', cur(options.totalFeeAmount), '#047857', '#ecfdf5', '#a7f3d0')}
        </div>
      `;
    }

    if (options.reportType === 'income') {
      return `
        <div data-pdf-break-safe="1" style="display:flex;gap:6px;margin-bottom:6px;flex-shrink:0;">
          ${card('বেতন আয়', cur(options.totalFeeAmount), '#047857', '#ecfdf5', '#a7f3d0')}
          ${card('বই বিক্রি আয়', cur(options.totalBookSalesAmount), '#1d4ed8', '#eff6ff', '#bfdbfe')}
          ${card('হাদিয়া ও অনুদান', cur(options.totalOtherIncome), '#b45309', '#fffbeb', '#fde68a')}
          ${card('সর্বমোট আয়', cur(options.grossTotalIncome), '#065f46', '#d1fae5', '#6ee7b7')}
        </div>
      `;
    }

    if (options.reportType === 'expense') {
      return `
        <div data-pdf-break-safe="1" style="display:flex;gap:8px;margin-bottom:6px;flex-shrink:0;">
          ${card('মোট ভাউচার', `${bn(options.expenses.length)} টি`, '#0f172a', '#f8fafc', '#cbd5e1')}
          ${card('সর্বমোট ব্যয়', `-${cur(options.totalExpense)}`, '#be123c', '#fff1f2', '#fecdd3')}
        </div>
      `;
    }

    if (options.reportType === 'deposit') {
      return `
        <div data-pdf-break-safe="1" style="display:flex;gap:8px;margin-bottom:6px;flex-shrink:0;">
          ${card('মোট জমা রেকর্ড', `${bn(options.deposits.length)} টি`, '#0f172a', '#f8fafc', '#cbd5e1')}
          ${card('সর্বমোট জমা টাকা', `-${cur(options.totalDeposited)}`, '#3730a3', '#eef2ff', '#c7d2fe')}
        </div>
      `;
    }

    // 'all' — Strictly NO 50% and NO কেন্দ্রীয় নিট স্থিতি
    return `
      <div data-pdf-break-safe="1" style="display:flex;gap:6px;margin-bottom:6px;flex-shrink:0;">
        ${card('মোট বেতন', cur(options.totalFeeAmount), '#047857', '#ecfdf5', '#a7f3d0')}
        ${card('বই ও হাদিয়া', cur(options.totalBookSalesAmount + options.totalOtherIncome), '#1d4ed8', '#eff6ff', '#bfdbfe')}
        ${card('সর্বমোট আয়', cur(options.grossTotalIncome), '#0f766e', '#f0fdfa', '#99f6e4')}
        ${card('মোট ব্যয় ও জমা', `-${cur(options.totalExpense + options.totalDeposited)}`, '#be123c', '#fff1f2', '#fecdd3')}
      </div>
    `;
  };

  // Statement table for 'all' — Strictly omits Teacher 50% and কেন্দ্রীয় নিট স্থিতি
  const buildOverallStatementHtml = (): string => `
    <div data-pdf-break-safe="1" style="margin-bottom:6px;border-radius:6px;overflow:hidden;border:1px solid #94a3b8;">
      <div style="background:linear-gradient(90deg,#064e3b,#0f766e);color:#ffffff;padding:4px 8px;font-size:9.5pt;font-weight:800;display:flex;justify-content:space-between;align-items:center;">
        <span>সার্বিক মাসিক হিসাব-নিকাশ সারসংক্ষেপ (জমা-খরচ খতিয়ান)</span>
        <span style="background:rgba(255,255,255,0.18);padding:1px 6px;border-radius:3px;font-size:8.5pt;">অফিশিয়াল স্টেটমেন্ট</span>
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:9.5pt;line-height:1.2;font-family:${REPORT_FONT_FAMILY};">
        <thead>
          <tr style="background:#f1f5f9;color:#0f172a;">
            <th style="border:1px solid #cbd5e1;padding:3.5px 6px;text-align:left;font-weight:800;">হিসাবের খাত / বিবরণ</th>
            <th style="border:1px solid #cbd5e1;padding:3.5px 6px;text-align:center;width:120px;font-weight:800;">সংখ্যা / মন্তব্য</th>
            <th style="border:1px solid #cbd5e1;padding:3.5px 6px;text-align:right;width:120px;font-weight:800;">টাকার পরিমাণ (৳)</th>
          </tr>
        </thead>
        <tbody>
          <tr data-pdf-break-safe="1" style="background:transparent;">
            <td style="border:1px solid #cbd5e1;padding:3px 6px;font-weight:700;">আদায়কৃত মোট বেতন</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:center;">${bn(options.fees.length)} জন</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:right;font-weight:700;color:#047857;">${cur(options.totalFeeAmount)}</td>
          </tr>
          <tr data-pdf-break-safe="1" style="background:rgba(241,245,249,0.22);">
            <td style="border:1px solid #cbd5e1;padding:3px 6px;font-weight:700;">বই বিক্রি থেকে আয়</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:center;">${bn(options.totalBookBuyersCount)} জন • ${bn(options.totalBookQtySold)}টি</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:right;font-weight:700;color:#1d4ed8;">${cur(options.totalBookSalesAmount)}</td>
          </tr>
          <tr data-pdf-break-safe="1" style="background:transparent;">
            <td style="border:1px solid #cbd5e1;padding:3px 6px;font-weight:700;">অন্যান্য আয় / হাদিয়া ও অনুদান</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:center;">${bn(options.otherIncomes.length)} টি</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:right;font-weight:700;color:#b45309;">${cur(options.totalOtherIncome)}</td>
          </tr>
          <tr data-pdf-break-safe="1" style="background:rgba(236,253,245,0.8);">
            <td style="border:1px solid #cbd5e1;padding:3px 6px;font-weight:800;color:#065f46;">সর্বমোট অর্জিত আয় (বেতন + বই + হাদিয়া)</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:center;color:#065f46;font-weight:700;">মোট আয়</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:right;font-weight:800;color:#065f46;">${cur(options.grossTotalIncome)}</td>
          </tr>
          <tr data-pdf-break-safe="1" style="background:rgba(255,241,242,0.8);">
            <td style="border:1px solid #cbd5e1;padding:3px 6px;font-weight:700;color:#9f1239;">মক্তবের মোট ব্যয়</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:center;color:#9f1239;">${bn(options.expenses.length)} টি ভাউচার</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:right;font-weight:800;color:#be123c;">-${cur(options.totalExpense)}</td>
          </tr>
          <tr data-pdf-break-safe="1" style="background:rgba(238,242,255,0.8);">
            <td style="border:1px solid #cbd5e1;padding:3px 6px;font-weight:700;color:#3730a3;">মোট জমা</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:center;color:#3730a3;">${bn(options.deposits.length)} টি জমা</td>
            <td style="border:1px solid #cbd5e1;padding:3px 6px;text-align:right;font-weight:800;color:#3730a3;">-${cur(options.totalDeposited)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;

  const getPageRowHeight = (hasSummaryCards: boolean, hasTfoot: boolean): number => {
    if (options.forPrint) {
      if (hasSummaryCards) return hasTfoot ? 25 : 26;
      return hasTfoot ? 27 : 28;
    }
    if (hasSummaryCards) return hasTfoot ? 28 : 29;
    return hasTfoot ? 30 : 31;
  };
  const rowH = getPageRowHeight(true, true);

  const buildFeeTableHtml = (
    feesSubset: FeePayment[],
    startIndex: number,
    showTotalFooter: boolean,
    sectionPrefix = '',
    padTo25 = false,
    customRowH?: number,
    genderSection: 'boy' | 'girl' | null = null,
    sectionTotalCount?: number,
    sectionTotalAmount?: number
  ): string => {
    const activeRowH = customRowH ?? rowH;
    const displayCount = sectionTotalCount !== undefined ? sectionTotalCount : options.fees.length;
    const displayAmount = sectionTotalAmount !== undefined ? sectionTotalAmount : options.totalFeeAmount;
    const sectionHeaderText =
      genderSection === 'boy'
        ? `${sectionPrefix}ছাত্র (ছেলে) — বেতন আদায় হিসাব (${bn(displayCount)} জন)`
        : genderSection === 'girl'
        ? `${sectionPrefix}ছাত্রী (মেয়ে) — বেতন আদায় হিসাব (${bn(displayCount)} জন)`
        : `${sectionPrefix}বেতন আদায় হিসাব (${bn(displayCount)} জন)`;
    const headerGradient =
      genderSection === 'boy'
        ? 'linear-gradient(90deg,#1d4ed8,#0f766e)'
        : genderSection === 'girl'
        ? 'linear-gradient(90deg,#be185d,#9d174d)'
        : 'linear-gradient(90deg,#047857,#0d9488)';
    const theadStyle =
      genderSection === 'boy'
        ? 'background:#eff6ff;color:#1e3a8a;'
        : genderSection === 'girl'
        ? 'background:#fdf2f8;color:#831843;'
        : 'background:#ecfdf5;color:#065f46;';
    const dataRows = feesSubset
      .map((f, i) => {
        const liveStudent = resolveFeeStudent(f);
        const displayStudentName = liveStudent?.name || f.studentName;
        const displayStudentRoll = liveStudent?.roll || f.studentRoll;
        const g = resolveFeeGender(f);
        const isGirl = g === 'girl';
        const genderLabel = isGirl ? 'ছাত্রী' : 'ছাত্র';
        const genderColor = isGirl ? '#be185d' : '#1d4ed8';
        const rowStyle = padTo25
          ? `height:${activeRowH}px;background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;`
          : `background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;`;
        const cellPad = padTo25 ? '0 4px' : '3px 4px';
        const cellH = padTo25 ? `height:${activeRowH}px;` : '';
        return `
          <tr data-pdf-break-safe="1" style="${rowStyle}">
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;white-space:nowrap;font-size:10.2pt;${cellH}">${bn(startIndex + i + 1)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-weight:800;font-size:10.4pt;color:#b45309;white-space:nowrap;${cellH}">${bn(displayStudentRoll)}</td>
            <td class="pdf-sutonny-name" style="border:1px solid #cbd5e1;padding:${cellPad};font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:12.2pt;color:#020617;line-height:1.15;white-space:${padTo25 ? 'nowrap' : 'normal'};overflow:hidden;text-overflow:ellipsis;${cellH}">
              ${escapeHtml(displayStudentName)}
            </td>
            <td style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;font-size:9.2pt;font-weight:800;color:${genderColor};white-space:nowrap;${cellH}">${genderLabel}</td>
            <td class="pdf-sutonny-date" style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:10.6pt;color:#020617;white-space:nowrap;${cellH}">${formatDateDDMMYYYY(f.date, isBn)}</td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};color:#0f766e;font-weight:700;font-size:9.4pt;line-height:1.12;white-space:normal;word-break:break-word;${cellH}">${escapeHtml(resolveBranchName(f.branchId))}</td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};color:#334155;font-size:9.5pt;line-height:1.12;white-space:normal;word-break:break-word;${cellH}">${escapeHtml(f.collectorName || '-')}${f.receiptNo ? ` • ${escapeHtml(f.receiptNo)}` : ''}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;font-weight:800;font-size:10.4pt;color:#047857;white-space:nowrap;${cellH}">${cur(f.amount)}</td>
          </tr>
        `;
      })
      .join('');

    const emptyCount = padTo25 ? Math.max(0, MAX_ROWS_PER_A4_PAGE - feesSubset.length) : 0;
    const blankRows = Array.from({ length: emptyCount }, (_, idx) => {
      const rowIdx = feesSubset.length + idx;
      return `
        <tr style="height:${activeRowH}px;background:${rowIdx % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};">
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
        </tr>
      `;
    }).join('');

    const bodyHtml = dataRows
      ? `${dataRows}${blankRows}`
      : padTo25
      ? `<tr style="height:${activeRowH}px;"><td colspan="8" style="border:1px solid #cbd5e1;padding:0 6px;text-align:center;color:#64748b;height:${activeRowH}px;">এই মাসে কোনো বেতন আদায় এন্ট্রি নেই।</td></tr>` +
        Array.from({ length: MAX_ROWS_PER_A4_PAGE - 1 }, (_, idx) => {
          const r = idx + 1;
          return `<tr style="height:${activeRowH}px;background:${r % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};"><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td></tr>`;
        }).join('')
      : `<tr data-pdf-break-safe="1"><td colspan="8" style="border:1px solid #cbd5e1;padding:8px;text-align:center;color:#64748b;">এই মাসে কোনো বেতন আদায় এন্ট্রি নেই।</td></tr>`;

    return `
      <div style="position:relative;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;background:transparent;">
        <div data-pdf-break-safe="1" style="position:relative;z-index:2;background:${headerGradient};color:#ffffff;padding:5px 9px;display:flex;justify-content:space-between;align-items:center;font-size:11pt;font-weight:800;">
          <span>${sectionHeaderText}</span>
          <span style="background:rgba(255,255,255,0.2);padding:1px 8px;border-radius:4px;font-size:10.5pt;">মোট বেতন: ${cur(displayAmount)}</span>
        </div>
        <table style="position:relative;z-index:2;width:100%;table-layout:fixed;border-collapse:collapse;font-size:10pt;line-height:1.15;font-family:${REPORT_FONT_FAMILY};background:transparent;">
          <thead>
            <tr data-pdf-break-safe="1" style="${theadStyle}font-size:10.4pt;height:27px;">
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:28px;">ক্রম</th>
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:34px;">রোল</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;">শিক্ষার্থীর নাম</th>
              <th style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;width:42px;">ধরন</th>
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:74px;">তারিখ</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:160px;">কেন্দ্রের নাম</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:154px;">আদায়কারী</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;width:74px;">পরিমাণ (৳)</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
          </tbody>
          ${
            showTotalFooter
              ? `
          <tfoot>
            <tr data-pdf-break-safe="1" style="background:#d1fae5;font-weight:800;color:#065f46;font-size:10.2pt;height:27px;">
              <td colspan="5" style="border:1px solid #cbd5e1;padding:2px 7px;text-align:left;font-size:9.8pt;color:#064e3b;">
                মোট বেতন কথায়: ${escapeHtml(numberToBengaliWords(options.totalFeeAmount))} টাকা মাত্র
              </td>
              <td colspan="2" style="border:1px solid #cbd5e1;padding:0 6px;text-align:right;white-space:nowrap;">সর্বমোট আদায়কৃত বেতন:</td>
              <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;white-space:nowrap;font-size:10.6pt;">${cur(options.totalFeeAmount)}</td>
            </tr>
          </tfoot>`
              : ''
          }
        </table>
      </div>
    `;
  };

  const buildBookSalesSectionHtml = (sectionPrefix = ''): string => {
    const rows = options.bookSales
      .map(
        (s, i) => {
          const liveBuyer = s.studentId && s.studentId !== 'general' ? studentByIdMap.get(String(s.studentId).trim()) : undefined;
          const buyerName = liveBuyer?.name || s.studentName;
          const buyerRoll = liveBuyer?.roll || s.studentRoll;
          return `
          <tr data-pdf-break-safe="1" style="background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;">
            <td style="border:1px solid #cbd5e1;padding:3px 3px;text-align:center;">${bn(i + 1)}</td>
            <td style="border:1px solid #cbd5e1;padding:3px 3px;text-align:center;font-weight:800;color:#b45309;">${buyerRoll && buyerRoll !== 'N/A' ? bn(buyerRoll) : '-'}</td>
            <td class="pdf-sutonny-name" style="border:1px solid #cbd5e1;padding:3px 5px;font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:11.8pt;color:#020617;">
              ${escapeHtml(buyerName)}
            </td>
            <td class="pdf-sutonny-date" style="border:1px solid #cbd5e1;padding:3px 3px;white-space:nowrap;text-align:center;font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:10.5pt;color:#020617;">${formatDateDDMMYYYY(s.date, isBn)}</td>
            <td style="border:1px solid #cbd5e1;padding:3px 5px;color:#0f766e;font-weight:700;line-height:1.12;white-space:normal;word-break:break-word;">${escapeHtml(resolveBranchName(s.branchId))}</td>
            <td style="border:1px solid #cbd5e1;padding:3px 5px;white-space:normal;word-break:break-word;">${escapeHtml(s.bookName)} (${bn(s.quantity)}টি)</td>
            <td style="border:1px solid #cbd5e1;padding:3px 5px;text-align:right;font-weight:700;color:#1d4ed8;white-space:nowrap;">${cur(s.totalAmount)}</td>
          </tr>
        `;
        }
      )
      .join('');

    return `
      <div style="margin-bottom:6px;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;background:transparent;">
        <div data-pdf-break-safe="1" style="background:linear-gradient(90deg,#1e40af,#2563eb);color:#ffffff;padding:3.5px 8px;display:flex;justify-content:space-between;align-items:center;font-size:10pt;font-weight:800;">
          <span>${sectionPrefix}বই বিক্রি ও ক্রেতা (${bn(options.totalBookBuyersCount)} জন • ${bn(options.totalBookQtySold)}টি)</span>
          <span style="background:rgba(255,255,255,0.2);padding:1px 7px;border-radius:3px;">মোট: ${cur(options.totalBookSalesAmount)}</span>
        </div>
        <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:9.4pt;line-height:1.15;font-family:${REPORT_FONT_FAMILY};background:transparent;">
          <thead>
            <tr data-pdf-break-safe="1" style="background:#eff6ff;color:#1e3a8a;">
              <th style="border:1px solid #cbd5e1;padding:3.5px 3px;text-align:center;width:28px;">ক্রম</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 3px;text-align:center;width:36px;">রোল</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:left;">ক্রেতার নাম</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 3px;text-align:center;width:74px;">তারিখ</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:left;width:160px;">কেন্দ্রের নাম</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:left;width:165px;">বইয়ের নাম ও পরিমাণ</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:right;width:74px;">পরিমাণ (৳)</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows ||
              `<tr data-pdf-break-safe="1"><td colspan="7" style="border:1px solid #cbd5e1;padding:8px;text-align:center;color:#64748b;">এই মাসে কোনো বই বিক্রি হয়নি।</td></tr>`
            }
          </tbody>
          <tfoot>
            <tr data-pdf-break-safe="1" style="background:#dbeafe;font-weight:800;color:#1e3a8a;">
              <td colspan="6" style="border:1px solid #cbd5e1;padding:3.5px 6px;text-align:right;">বই বিক্রি সর্বমোট</td>
              <td style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:right;white-space:nowrap;">${cur(options.totalBookSalesAmount)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  };

  const buildOtherIncomeSectionHtml = (sectionPrefix = ''): string => {
    const rows = options.otherIncomes
      .map(
        (o, i) => `
          <tr data-pdf-break-safe="1" style="background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;">
            <td style="border:1px solid #cbd5e1;padding:2.5px 3px;text-align:center;">${bn(i + 1)}</td>
            <td class="pdf-sutonny-date" style="border:1px solid #cbd5e1;padding:2.5px 3px;white-space:nowrap;text-align:center;font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:10.5pt;color:#020617;">${formatDateDDMMYYYY(o.date, isBn)}</td>
            <td style="border:1px solid #cbd5e1;padding:2.5px 5px;font-weight:700;white-space:normal;word-break:break-word;">${escapeHtml(o.title)}</td>
            <td style="border:1px solid #cbd5e1;padding:2.5px 5px;color:#0f766e;font-weight:700;line-height:1.12;white-space:normal;word-break:break-word;">${escapeHtml(resolveBranchName(o.branchId))}</td>
            <td style="border:1px solid #cbd5e1;padding:2.5px 5px;color:#475569;white-space:normal;word-break:break-word;">${escapeHtml(o.category)}${(o.donorName || o.source) ? ` • ${escapeHtml(o.donorName || o.source)}` : ''}</td>
            <td style="border:1px solid #cbd5e1;padding:2.5px 5px;text-align:right;font-weight:700;color:#b45309;white-space:nowrap;">${cur(o.amount)}</td>
          </tr>
        `
      )
      .join('');

    return `
      <div style="margin-bottom:6px;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;">
        <div data-pdf-break-safe="1" style="background:linear-gradient(90deg,#b45309,#d97706);color:#ffffff;padding:3.5px 8px;display:flex;justify-content:space-between;align-items:center;font-size:9.5pt;font-weight:800;">
          <span>${sectionPrefix}অন্যান্য আয় / হাদিয়া ও অনুদান (${bn(options.otherIncomes.length)} টি)</span>
          <span style="background:rgba(255,255,255,0.2);padding:1px 7px;border-radius:3px;">মোট: ${cur(options.totalOtherIncome)}</span>
        </div>
        <table style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:9.3pt;line-height:1.15;font-family:${REPORT_FONT_FAMILY};">
          <thead>
            <tr data-pdf-break-safe="1" style="background:#fffbeb;color:#92400e;">
              <th style="border:1px solid #cbd5e1;padding:3.5px 3px;text-align:center;width:28px;">ক্রম</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 3px;text-align:center;width:74px;">তারিখ</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:left;">আয়ের বিবরণ</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:left;width:162px;">কেন্দ্রের নাম</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:left;width:140px;">খাত / দাতা</th>
              <th style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:right;width:74px;">পরিমাণ (৳)</th>
            </tr>
          </thead>
          <tbody>
            ${
              rows ||
              `<tr data-pdf-break-safe="1"><td colspan="6" style="border:1px solid #cbd5e1;padding:8px;text-align:center;color:#64748b;">এই মাসে কোনো অন্যান্য আয় বা অনুদান নেই।</td></tr>`
            }
          </tbody>
          <tfoot>
            <tr data-pdf-break-safe="1" style="background:#fef3c7;font-weight:800;color:#92400e;">
              <td colspan="5" style="border:1px solid #cbd5e1;padding:3.5px 6px;text-align:right;">অন্যান্য আয় সর্বমোট</td>
              <td style="border:1px solid #cbd5e1;padding:3.5px 5px;text-align:right;white-space:nowrap;">${cur(options.totalOtherIncome)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    `;
  };

  const buildExpenseTableHtml = (
    expenseSubset: Expense[],
    startIndex: number,
    showTotalFooter: boolean,
    sectionPrefix = '',
    padTo25 = false,
    customRowH?: number
  ): string => {
    const activeRowH = customRowH ?? rowH;
    const dataRows = expenseSubset
      .map((e, i) => {
        const rowStyle = padTo25
          ? `height:${activeRowH}px;background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;`
          : `background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;`;
        const cellPad = padTo25 ? '0 4px' : '3px 5px';
        const cellH = padTo25 ? `height:${activeRowH}px;` : '';
        return `
          <tr data-pdf-break-safe="1" style="${rowStyle}">
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;white-space:nowrap;font-size:10.2pt;${cellH}">${bn(startIndex + i + 1)}</td>
            <td class="pdf-sutonny-date" style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:10.6pt;color:#020617;white-space:nowrap;${cellH}">${formatDateDDMMYYYY(e.date, isBn)}</td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};font-weight:700;font-size:10.2pt;line-height:1.12;white-space:${padTo25 ? 'nowrap' : 'normal'};${padTo25 ? 'overflow:hidden;text-overflow:ellipsis;' : 'word-break:break-word;'}${cellH}">${escapeHtml(e.description || e.category)}</td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};color:#0f766e;font-weight:700;font-size:9.5pt;line-height:1.12;white-space:normal;word-break:break-word;${cellH}">${escapeHtml(resolveBranchName(e.branchId))}</td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};color:#475569;font-size:9.5pt;line-height:1.12;white-space:normal;word-break:break-word;${cellH}">${escapeHtml(e.category)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;font-weight:800;font-size:10.4pt;color:#be123c;white-space:nowrap;${cellH}">-${cur(e.amount)}</td>
          </tr>
        `;
      })
      .join('');

    const emptyCount = padTo25 ? Math.max(0, MAX_ROWS_PER_A4_PAGE - expenseSubset.length) : 0;
    const blankRows = Array.from({ length: emptyCount }, (_, idx) => {
      const rowIdx = expenseSubset.length + idx;
      return `
        <tr style="height:${activeRowH}px;background:${rowIdx % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};">
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
        </tr>
      `;
    }).join('');

    const bodyHtml = dataRows
      ? `${dataRows}${blankRows}`
      : padTo25
      ? `<tr style="height:${activeRowH}px;"><td colspan="6" style="border:1px solid #cbd5e1;padding:0 6px;text-align:center;color:#64748b;height:${activeRowH}px;">এই মাসে কোনো খরচের এন্ট্রি নেই।</td></tr>` +
        Array.from({ length: MAX_ROWS_PER_A4_PAGE - 1 }, (_, idx) => {
          const r = idx + 1;
          return `<tr style="height:${activeRowH}px;background:${r % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};"><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td></tr>`;
        }).join('')
      : `<tr data-pdf-break-safe="1"><td colspan="6" style="border:1px solid #cbd5e1;padding:8px;text-align:center;color:#64748b;">এই মাসে কোনো খরচের এন্ট্রি নেই।</td></tr>`;

    return `
      <div style="position:relative;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;background:transparent;">
        <div data-pdf-break-safe="1" style="position:relative;z-index:2;background:linear-gradient(90deg,#9f1239,#be123c);color:#ffffff;padding:5px 9px;display:flex;justify-content:space-between;align-items:center;font-size:11pt;font-weight:800;">
          <span>${sectionPrefix}মক্তবের ব্যয় ও খরচ খতিয়ান (${bn(options.expenses.length)} টি)</span>
          <span style="background:rgba(255,255,255,0.2);padding:1px 8px;border-radius:4px;font-size:10.5pt;">মোট ব্যয়: -${cur(options.totalExpense)}</span>
        </div>
        <table style="position:relative;z-index:2;width:100%;table-layout:fixed;border-collapse:collapse;font-size:10pt;line-height:1.15;font-family:${REPORT_FONT_FAMILY};background:transparent;">
          <thead>
            <tr data-pdf-break-safe="1" style="background:#fff1f2;color:#881337;font-size:10.4pt;height:27px;">
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:30px;">ক্রম</th>
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:74px;">তারিখ</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;">খরচের বিবরণ</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:162px;">কেন্দ্রের নাম</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:144px;">খাত</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;width:78px;">পরিমাণ (৳)</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
          </tbody>
          ${
            showTotalFooter
              ? `
          <tfoot>
            <tr data-pdf-break-safe="1" style="background:#ffe4e6;font-weight:800;color:#881337;font-size:10.4pt;height:27px;">
              <td colspan="5" style="border:1px solid #cbd5e1;padding:0 6px;text-align:right;">সর্বমোট ব্যয়</td>
              <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;white-space:nowrap;">-${cur(options.totalExpense)}</td>
            </tr>
          </tfoot>`
              : ''
          }
        </table>
      </div>
    `;
  };

  const buildDepositTableHtml = (
    depositSubset: Deposit[],
    startIndex: number,
    showTotalFooter: boolean,
    sectionPrefix = '',
    padTo25 = false,
    customRowH?: number
  ): string => {
    const activeRowH = customRowH ?? rowH;
    const dataRows = depositSubset
      .map((d, i) => {
        const rowStyle = padTo25
          ? `height:${activeRowH}px;background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;`
          : `background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;`;
        const cellPad = padTo25 ? '0 4px' : '3px 5px';
        const cellH = padTo25 ? `height:${activeRowH}px;` : '';
        return `
          <tr data-pdf-break-safe="1" style="${rowStyle}">
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;white-space:nowrap;font-size:10.2pt;${cellH}">${bn(startIndex + i + 1)}</td>
            <td class="pdf-sutonny-date" style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:10.6pt;color:#020617;white-space:nowrap;${cellH}">${formatDateDDMMYYYY(d.date, isBn)}</td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};font-weight:700;font-size:10.2pt;line-height:1.12;white-space:${padTo25 ? 'nowrap' : 'normal'};${padTo25 ? 'overflow:hidden;text-overflow:ellipsis;' : 'word-break:break-word;'}${cellH}">
              প্রাপক: ${escapeHtml(d.recipient)}${d.note ? ` <span style="font-size:9.2pt;color:#64748b;font-weight:400;">(${escapeHtml(d.note)})</span>` : ''}
            </td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};color:#0f766e;font-weight:700;font-size:9.5pt;line-height:1.12;white-space:normal;word-break:break-word;${cellH}">${escapeHtml(resolveBranchName(d.branchId))}</td>
            <td style="border:1px solid #cbd5e1;padding:${cellPad};color:#475569;font-size:9.5pt;line-height:1.12;white-space:normal;word-break:break-word;${cellH}">${escapeHtml(d.depositedBy || '-')}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;font-weight:800;font-size:10.4pt;color:#3730a3;white-space:nowrap;${cellH}">-${cur(d.amount)}</td>
          </tr>
        `;
      })
      .join('');

    const emptyCount = padTo25 ? Math.max(0, MAX_ROWS_PER_A4_PAGE - depositSubset.length) : 0;
    const blankRows = Array.from({ length: emptyCount }, (_, idx) => {
      const rowIdx = depositSubset.length + idx;
      return `
        <tr style="height:${activeRowH}px;background:${rowIdx % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};">
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
        </tr>
      `;
    }).join('');

    const bodyHtml = dataRows
      ? `${dataRows}${blankRows}`
      : padTo25
      ? `<tr style="height:${activeRowH}px;"><td colspan="6" style="border:1px solid #cbd5e1;padding:0 6px;text-align:center;color:#64748b;height:${activeRowH}px;">এই মাসে কোনো জমার এন্ট্রি নেই।</td></tr>` +
        Array.from({ length: MAX_ROWS_PER_A4_PAGE - 1 }, (_, idx) => {
          const r = idx + 1;
          return `<tr style="height:${activeRowH}px;background:${r % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};"><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td></tr>`;
        }).join('')
      : `<tr data-pdf-break-safe="1"><td colspan="6" style="border:1px solid #cbd5e1;padding:8px;text-align:center;color:#64748b;">এই মাসে কোনো জমার এন্ট্রি নেই।</td></tr>`;

    return `
      <div style="position:relative;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;background:transparent;">
        <div data-pdf-break-safe="1" style="position:relative;z-index:2;background:linear-gradient(90deg,#3730a3,#4f46e5);color:#ffffff;padding:5px 9px;display:flex;justify-content:space-between;align-items:center;font-size:11pt;font-weight:800;">
          <span>${sectionPrefix}জমা হিসাব খতিয়ান (${bn(options.deposits.length)} টি জমা)</span>
          <span style="background:rgba(255,255,255,0.2);padding:1px 8px;border-radius:4px;font-size:10.5pt;">মোট জমা: -${cur(options.totalDeposited)}</span>
        </div>
        <table style="position:relative;z-index:2;width:100%;table-layout:fixed;border-collapse:collapse;font-size:10pt;line-height:1.15;font-family:${REPORT_FONT_FAMILY};background:transparent;">
          <thead>
            <tr data-pdf-break-safe="1" style="background:#eef2ff;color:#312e81;font-size:10.4pt;height:27px;">
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:30px;">ক্রম</th>
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:74px;">তারিখ</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;">প্রাপকের নাম ও বিবরণ</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:162px;">কেন্দ্রের নাম</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:144px;">জমাকারী</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;width:78px;">পরিমাণ (৳)</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
          </tbody>
          ${
            showTotalFooter
              ? `
          <tfoot>
            <tr data-pdf-break-safe="1" style="background:#e0e7ff;font-weight:800;color:#312e81;font-size:10.4pt;height:27px;">
              <td colspan="5" style="border:1px solid #cbd5e1;padding:0 6px;text-align:right;">সর্বমোট জমা</td>
              <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;white-space:nowrap;">-${cur(options.totalDeposited)}</td>
            </tr>
          </tfoot>`
              : ''
          }
        </table>
      </div>
    `;
  };

  const getAllStudentLedgerItems = () =>
    options.studentsLedger
      ? options.studentsLedger
      : (options.students || []).map((student) => {
          const brName = options.branches?.find((b) => b.id === student.branchId)?.name || student.branchLocation || '-';
          return {
            student,
            branchName: brName,
            admissionMonthYearStr: student.admissionDate || '-',
            paidAmount: undefined as number | undefined,
            isPaid: undefined as boolean | undefined,
            dueMonthsCount: undefined as number | undefined,
          };
        });

  const buildStudentsTableHtml = (
    itemsSubset: ReturnType<typeof getAllStudentLedgerItems>,
    startIndex: number,
    totalCount: number,
    customRowH?: number,
    genderSection: 'boy' | 'girl' | null = null,
    sectionFeeTotal?: number
  ): string => {
    const activeRowH = customRowH ?? rowH;
    const hasLedger = Boolean(options.studentsLedger);
    const displayFeeTotal = sectionFeeTotal !== undefined ? sectionFeeTotal : options.totalFeeAmount;

    const sectionTitle =
      genderSection === 'boy'
        ? `ছাত্র (ছেলে) — নিবন্ধিত শিক্ষার্থীর তালিকা (${bn(totalCount)} জন)`
        : genderSection === 'girl'
        ? `ছাত্রী (মেয়ে) — নিবন্ধিত শিক্ষার্থীর তালিকা (${bn(totalCount)} জন)`
        : `নিবন্ধিত শিক্ষার্থীর সম্পূর্ণ হিসাব ও তালিকা (${bn(totalCount)} জন)`;

    const headerGrad =
      genderSection === 'boy'
        ? 'linear-gradient(90deg,#1d4ed8,#0f766e)'
        : genderSection === 'girl'
        ? 'linear-gradient(90deg,#be185d,#9d174d)'
        : 'linear-gradient(90deg,#0f766e,#0d9488)';

    const theadStyle =
      genderSection === 'boy'
        ? 'background:#eff6ff;color:#1e3a8a;'
        : genderSection === 'girl'
        ? 'background:#fdf2f8;color:#831843;'
        : 'background:#f0fdfa;color:#115e59;';

    const emptyLabel =
      genderSection === 'boy'
        ? 'এই তালিকায় কোনো ছাত্র নিবন্ধিত নেই।'
        : genderSection === 'girl'
        ? 'এই তালিকায় কোনো ছাত্রী নিবন্ধিত নেই।'
        : 'এই তালিকায় কোনো শিক্ষার্থী নিবন্ধিত নেই।';

    const dataRows = itemsSubset
      .map((item, i) => {
        const s = item.student;
        const isGirl = s.gender === 'girl';
        const genderText = isGirl ? 'ছাত্রী' : 'ছাত্র';
        const genderColor = isGirl ? '#be185d' : '#1d4ed8';
        const brName =
          item.branchName ||
          options.branches?.find((b) => b.id === s.branchId)?.name ||
          s.branchLocation ||
          '-';
        const phoneCell = s.guardianPhone
          ? `<a href="${toTelHref(s.guardianPhone)}" style="color:#0f172a;font-weight:700;text-decoration:none;">${bn(s.guardianPhone)}</a>`
          : '<span style="color:#94a3b8;">-</span>';
        const feeStatusCell = hasLedger
          ? item.isPaid
            ? `<span style="color:#047857;font-weight:800;">${cur(item.paidAmount || 0)} ✓</span>${
                item.dueMonthsCount && item.dueMonthsCount > 0
                  ? ` <span style="font-size:9pt;color:#b45309;">(${bn(item.dueMonthsCount)}মাস বাকি)</span>`
                  : ''
              }`
            : `<span style="color:#be123c;font-weight:800;">বকেয়া</span>${
                item.dueMonthsCount && item.dueMonthsCount > 0
                  ? ` <span style="font-size:9pt;color:#b45309;">(${bn(item.dueMonthsCount)}মাস)</span>`
                  : ''
              }`
          : s.admissionDate
          ? `<span class="pdf-sutonny-date" style="font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:10.6pt;color:#020617;">${escapeHtml(formatDateDDMMYYYY(s.admissionDate, isBn))}</span>`
          : '-';

        return `
          <tr data-pdf-break-safe="1" style="height:${activeRowH}px;background:${i % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};break-inside:avoid;">
            <td style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;white-space:nowrap;font-size:10.2pt;height:${activeRowH}px;">${bn(startIndex + i + 1)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-weight:800;color:#b45309;white-space:nowrap;height:${activeRowH}px;font-size:10.4pt;">${bn(s.roll)}</td>
            <td class="pdf-sutonny-name" style="border:1px solid #cbd5e1;padding:0 5px;font-family:${STUDENT_NAME_FONT_FAMILY};font-weight:800;font-size:12.2pt;color:#020617;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;height:${activeRowH}px;">
              ${escapeHtml(s.name)}
            </td>
            <td style="border:1px solid #cbd5e1;padding:0 4px;text-align:center;font-size:9.5pt;white-space:nowrap;height:${activeRowH}px;">${phoneCell}</td>
            <td style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;font-weight:800;font-size:9.2pt;color:${genderColor};white-space:nowrap;height:${activeRowH}px;">${genderText}</td>
            <td style="border:1px solid #cbd5e1;padding:0 4px;font-size:9.6pt;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;height:${activeRowH}px;">${escapeHtml(s.classLevel)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;color:#0f766e;font-weight:700;font-size:9.4pt;line-height:1.12;white-space:normal;word-break:break-word;height:${activeRowH}px;">${escapeHtml(brName)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;font-size:9.7pt;white-space:nowrap;height:${activeRowH}px;">${feeStatusCell}</td>
          </tr>
        `;
      })
      .join('');

    const emptyCount = Math.max(0, MAX_ROWS_PER_A4_PAGE - itemsSubset.length);
    const blankRows = Array.from({ length: emptyCount }, (_, idx) => {
      const rowIdx = itemsSubset.length + idx;
      return `
        <tr style="height:${activeRowH}px;background:${rowIdx % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};">
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
        </tr>
      `;
    }).join('');

    const bodyHtml = dataRows
      ? `${dataRows}${blankRows}`
      : `<tr style="height:${activeRowH}px;"><td colspan="8" style="border:1px solid #cbd5e1;padding:0 6px;text-align:center;color:#64748b;height:${activeRowH}px;">${emptyLabel}</td></tr>` +
        Array.from({ length: MAX_ROWS_PER_A4_PAGE - 1 }, (_, idx) => {
          const r = idx + 1;
          return `<tr style="height:${activeRowH}px;background:${r % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};"><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td></tr>`;
        }).join('');

    return `
      <div style="position:relative;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;background:transparent;">
        <div data-pdf-break-safe="1" style="position:relative;z-index:2;background:${headerGrad};color:#ffffff;padding:5px 9px;display:flex;justify-content:space-between;align-items:center;font-size:11pt;font-weight:800;">
          <span>${sectionTitle}</span>
          <span style="background:rgba(255,255,255,0.2);padding:1px 8px;border-radius:4px;font-size:10.5pt;">মোট আদায়: ${cur(displayFeeTotal)}</span>
        </div>
        <table style="position:relative;z-index:2;width:100%;table-layout:fixed;border-collapse:collapse;font-size:10pt;line-height:1.15;font-family:${REPORT_FONT_FAMILY};background:transparent;">
          <thead>
            <tr data-pdf-break-safe="1" style="${theadStyle}font-size:10.4pt;height:27px;">
              <th style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;width:28px;">ক্রম</th>
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:34px;">রোল</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;">শিক্ষার্থীর নাম</th>
              <th style="border:1px solid #cbd5e1;padding:0 4px;text-align:center;width:92px;">মোবাইল</th>
              <th style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;width:40px;font-size:9.2pt;">ধরন</th>
              <th style="border:1px solid #cbd5e1;padding:0 4px;text-align:left;width:88px;">শ্রেণী</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:168px;">কেন্দ্রের নাম</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:right;width:110px;">${hasLedger ? 'বেতন / বকেয়া' : 'ভর্তির তারিখ'}</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
          </tbody>
        </table>
      </div>
    `;
  };

  // Fixed-height A4 sheet builder (exact 25 lines per A4 sheet, blank open rows when < 25, 3 signatures pinned at very bottom with page number)
  const wrapA4SheetPage = (innerTableHtml: string, pageIndex: number, totalPages: number): string => `
    <div class="a4-sheet-page" style="position:relative;font-family:${REPORT_FONT_FAMILY};font-size:10.2pt;line-height:1.16;color:#020617;background:#ffffff;padding:${options.forPrint ? '2px 4px' : '10px 18px 8px 18px'};box-sizing:border-box;width:${options.forPrint ? '100%' : '794px'};min-height:${options.forPrint ? '280mm' : '1122px'};display:flex;flex-direction:column;${options.forPrint && pageIndex < totalPages - 1 ? 'page-break-after:always;' : ''}">
      ${REPORT_EMBEDDED_FONT_STYLE}
      ${renderPageWatermark()}
      <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;">
        ${renderMastheadHtml()}
        ${pageIndex === 0 ? buildSummaryCardsHtml() : ''}
        <div style="flex:1;display:flex;flex-direction:column;">
          ${innerTableHtml}
        </div>
        ${renderSignaturesFooterHtml(pageIndex, totalPages)}
      </div>
    </div>
  `;

  if (options.reportType === 'fee') {
    const allFees = options.fees || [];
    const feePages: Array<{
      chunk: FeePayment[];
      startIndex: number;
      sectionTotalCount: number;
      sectionTotalAmount: number;
      genderSection: 'boy' | 'girl' | null;
    }> = [];

    if (allFees.length <= MAX_ROWS_PER_A4_PAGE) {
      feePages.push({
        chunk: allFees,
        startIndex: 0,
        sectionTotalCount: allFees.length,
        sectionTotalAmount: options.totalFeeAmount,
        genderSection: null,
      });
    } else {
      const boyFees = allFees.filter((f) => resolveFeeGender(f) !== 'girl');
      const girlFees = allFees.filter((f) => resolveFeeGender(f) === 'girl');
      const calcTotal = (arr: FeePayment[]) => arr.reduce((s, f) => s + (Number(f.amount) || 0), 0);

      if (boyFees.length > 0) {
        const boyTotal = calcTotal(boyFees);
        chunkArray(boyFees, MAX_ROWS_PER_A4_PAGE).forEach((chunk, idx) => {
          feePages.push({
            chunk,
            startIndex: idx * MAX_ROWS_PER_A4_PAGE,
            sectionTotalCount: boyFees.length,
            sectionTotalAmount: boyTotal,
            genderSection: 'boy',
          });
        });
      }
      if (girlFees.length > 0) {
        const girlTotal = calcTotal(girlFees);
        chunkArray(girlFees, MAX_ROWS_PER_A4_PAGE).forEach((chunk, idx) => {
          feePages.push({
            chunk,
            startIndex: idx * MAX_ROWS_PER_A4_PAGE,
            sectionTotalCount: girlFees.length,
            sectionTotalAmount: girlTotal,
            genderSection: 'girl',
          });
        });
      }
      if (feePages.length === 0) {
        feePages.push({
          chunk: [],
          startIndex: 0,
          sectionTotalCount: 0,
          sectionTotalAmount: options.totalFeeAmount,
          genderSection: null,
        });
      }
    }

    const pagesHtml = feePages
      .map((pg, idx) => {
        const showFooter = idx === feePages.length - 1;
        const pageRowH = getPageRowHeight(idx === 0, showFooter);
        return wrapA4SheetPage(
          buildFeeTableHtml(
            pg.chunk,
            pg.startIndex,
            showFooter,
            '',
            true,
            pageRowH,
            pg.genderSection,
            pg.sectionTotalCount,
            pg.sectionTotalAmount
          ),
          idx,
          feePages.length
        );
      })
      .join('');
    return `<div>${pagesHtml}</div>`;
  }

  if (options.reportType === 'students') {
    const allItems = getAllStudentLedgerItems();
    const hasLedger = Boolean(options.studentsLedger);
    const calcFeeTotal = (items: typeof allItems) =>
      hasLedger
        ? items.reduce((sum, r) => sum + (Number(r.paidAmount) || 0), 0)
        : options.totalFeeAmount;

    const studentPages: Array<{
      chunk: typeof allItems;
      startIndex: number;
      sectionTotal: number;
      sectionFeeTotal: number;
      genderSection: 'boy' | 'girl' | null;
    }> = [];

    // When all names fit on 1 A4 page (<= 25), keep together; otherwise separate boys & girls onto separate pages
    if (allItems.length <= MAX_ROWS_PER_A4_PAGE) {
      studentPages.push({
        chunk: allItems,
        startIndex: 0,
        sectionTotal: allItems.length,
        sectionFeeTotal: calcFeeTotal(allItems),
        genderSection: null,
      });
    } else {
      const boyItems = allItems.filter((item) => item.student.gender !== 'girl');
      const girlItems = allItems.filter((item) => item.student.gender === 'girl');

      if (boyItems.length > 0) {
        const boyFee = calcFeeTotal(boyItems);
        chunkArray(boyItems, MAX_ROWS_PER_A4_PAGE).forEach((chunk, idx) => {
          studentPages.push({
            chunk,
            startIndex: idx * MAX_ROWS_PER_A4_PAGE,
            sectionTotal: boyItems.length,
            sectionFeeTotal: boyFee,
            genderSection: 'boy',
          });
        });
      }

      if (girlItems.length > 0) {
        const girlFee = calcFeeTotal(girlItems);
        chunkArray(girlItems, MAX_ROWS_PER_A4_PAGE).forEach((chunk, idx) => {
          studentPages.push({
            chunk,
            startIndex: idx * MAX_ROWS_PER_A4_PAGE,
            sectionTotal: girlItems.length,
            sectionFeeTotal: girlFee,
            genderSection: 'girl',
          });
        });
      }
    }

    if (studentPages.length === 0) {
      studentPages.push({
        chunk: [],
        startIndex: 0,
        sectionTotal: 0,
        sectionFeeTotal: options.totalFeeAmount,
        genderSection: null,
      });
    }

    const pagesHtml = studentPages
      .map((pg, idx) => {
        const pageRowH = getPageRowHeight(idx === 0, false);
        return wrapA4SheetPage(
          buildStudentsTableHtml(
            pg.chunk,
            pg.startIndex,
            pg.sectionTotal,
            pageRowH,
            pg.genderSection,
            pg.sectionFeeTotal
          ),
          idx,
          studentPages.length
        );
      })
      .join('');
    return `<div>${pagesHtml}</div>`;
  }

  if (options.reportType === 'expense') {
    const chunks = chunkArray(options.expenses, MAX_ROWS_PER_A4_PAGE);
    const pagesHtml = chunks
      .map((chunk, idx) => {
        const showFooter = idx === chunks.length - 1;
        const pageRowH = getPageRowHeight(idx === 0, showFooter);
        return wrapA4SheetPage(
          buildExpenseTableHtml(chunk, idx * MAX_ROWS_PER_A4_PAGE, showFooter, '', true, pageRowH),
          idx,
          chunks.length
        );
      })
      .join('');
    return `<div>${pagesHtml}</div>`;
  }

  if (options.reportType === 'deposit') {
    const chunks = chunkArray(options.deposits, MAX_ROWS_PER_A4_PAGE);
    const pagesHtml = chunks
      .map((chunk, idx) => {
        const showFooter = idx === chunks.length - 1;
        const pageRowH = getPageRowHeight(idx === 0, showFooter);
        return wrapA4SheetPage(
          buildDepositTableHtml(chunk, idx * MAX_ROWS_PER_A4_PAGE, showFooter, '', true, pageRowH),
          idx,
          chunks.length
        );
      })
      .join('');
    return `<div>${pagesHtml}</div>`;
  }

  // Multi-section combined reports ('all' & 'income') — clean full-A4 minimum height with bottom signatures
  const bodySectionsHtml =
    options.reportType === 'all'
      ? buildOverallStatementHtml() +
        `<div style="margin-bottom:6px;">${buildFeeTableHtml(options.fees, 0, true, '১. ')}</div>` +
        buildBookSalesSectionHtml('২. ') +
        buildOtherIncomeSectionHtml('৩. ') +
        `<div style="margin-bottom:6px;">${buildExpenseTableHtml(options.expenses, 0, true, '৪. ')}</div>` +
        `<div style="margin-bottom:6px;">${buildDepositTableHtml(options.deposits, 0, true, '৫. ')}</div>`
      : `<div style="margin-bottom:6px;">${buildFeeTableHtml(options.fees, 0, true, '১. ')}</div>` +
        buildBookSalesSectionHtml('২. ') +
        buildOtherIncomeSectionHtml('৩. ');

  return `
    <div style="position:relative;font-family:${REPORT_FONT_FAMILY};font-size:9.5pt;line-height:1.2;color:#020617;background:#ffffff;padding:${options.forPrint ? '2px 4px' : '10px 18px 8px 18px'};box-sizing:border-box;width:${options.forPrint ? '100%' : '794px'};min-height:${options.forPrint ? '270mm' : '1122px'};display:flex;flex-direction:column;">
      ${REPORT_EMBEDDED_FONT_STYLE}
      ${renderPageWatermark()}
      <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;">
        ${renderMastheadHtml()}
        ${buildSummaryCardsHtml()}
        <div style="flex:1;">
          ${bodySectionsHtml}
        </div>
        ${renderSignaturesFooterHtml()}
      </div>
    </div>
  `;
}

export async function exportMaktabReportPdf(options: ExportMaktabPdfOptions): Promise<ExportPdfResult> {
  const meta = REPORT_TITLES[options.reportType];
  const [logoSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchLogoDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const documentHtml = buildMaktabReportDocumentHtml({
    ...options,
    logoSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
    forPrint: false,
  });
  const fileName = `deeniyat_${meta.slug}_${safeFilePart(options.branchName)}_${options.dashMMYYYY}.pdf`;
  return renderHtmlToA4Pdf(documentHtml, fileName);
}

export async function exportMaktabReportPng(options: ExportMaktabPdfOptions): Promise<ExportPdfResult> {
  const meta = REPORT_TITLES[options.reportType];
  const [logoSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchLogoDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const documentHtml = buildMaktabReportDocumentHtml({
    ...options,
    logoSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
    forPrint: false,
  });
  const baseName = `deeniyat_${meta.slug}_${safeFilePart(options.branchName)}_${options.dashMMYYYY}`;
  return renderHtmlToPng(documentHtml, baseName);
}

async function downloadCanvasAsPng(canvas: HTMLCanvasElement, fileName: string): Promise<void> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } else {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }
}

async function renderHtmlToPng(documentHtml: string, baseFileName: string): Promise<ExportPdfResult> {
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-12000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.backgroundColor = '#ffffff';
  container.style.zIndex = '-1';
  container.innerHTML = documentHtml;
  document.body.appendChild(container);

  try {
    if (document.fonts) {
      await Promise.all([
        document.fonts.load("400 14px 'SutonnyOMJ'").catch(() => {}),
        document.fonts.load("700 14px 'SutonnyOMJ'").catch(() => {}),
        document.fonts.load("400 24px 'Bengali Handwritten Signature'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
        document.fonts.load("400 18px 'Galada'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
      ]);
      await document.fonts.ready;
    }

    const rootEl = container.firstElementChild as HTMLElement;
    const sheetPages = Array.from(rootEl.querySelectorAll('.a4-sheet-page')) as HTMLElement[];

    if (sheetPages.length > 0) {
      let firstFileName = `${baseFileName}.png`;
      for (let i = 0; i < sheetPages.length; i++) {
        const pageCanvas = await html2canvas(sheetPages[i], {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
          windowWidth: 794,
        });
        const name = sheetPages.length === 1 ? `${baseFileName}.png` : `${baseFileName}_page_${i + 1}.png`;
        if (i === 0) firstFileName = name;
        await downloadCanvasAsPng(pageCanvas, name);
        if (i < sheetPages.length - 1) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
      return {
        success: true,
        fileName: firstFileName,
        pageCount: sheetPages.length,
      };
    }

    const canvas = await html2canvas(rootEl, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 794,
    });
    const fileName = `${baseFileName}.png`;
    await downloadCanvasAsPng(canvas, fileName);
    return {
      success: true,
      fileName,
      pageCount: 1,
    };
  } finally {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}

async function renderHtmlToA4Pdf(documentHtml: string, fileName: string): Promise<ExportPdfResult> {
  // Create off-screen full-width A4 DOM node cleanly (isolated from dark-mode modal styles)
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-12000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.backgroundColor = '#ffffff';
  container.style.zIndex = '-1';
  container.innerHTML = documentHtml;
  document.body.appendChild(container);

  try {
    if (document.fonts) {
      await Promise.all([
        document.fonts.load("400 14px 'SutonnyOMJ'").catch(() => {}),
        document.fonts.load("700 14px 'SutonnyOMJ'").catch(() => {}),
        document.fonts.load("400 24px 'Bengali Handwritten Signature'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
        document.fonts.load("400 18px 'Galada'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
      ]);
      await document.fonts.ready;
    }

    const rootEl = container.firstElementChild as HTMLElement;
    const sheetPages = Array.from(rootEl.querySelectorAll('.a4-sheet-page')) as HTMLElement[];
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    const pageWidthMm = 210;
    const pageHeightMm = 297;

    // 1-to-1 exact A4 sheet capture when paginated (.a4-sheet-page, max 25 rows/page)
    if (sheetPages.length > 0) {
      for (let i = 0; i < sheetPages.length; i++) {
        if (i > 0) pdf.addPage('a4', 'portrait');
        const pageCanvas = await html2canvas(sheetPages[i], {
          scale: 2,
          useCORS: true,
          backgroundColor: '#ffffff',
          logging: false,
          windowWidth: 794,
        });
        const imgData = pageCanvas.toDataURL('image/jpeg', 0.96);
        const rawHeightMm = (pageCanvas.height * pageWidthMm) / pageCanvas.width;
        const drawHeightMm = Math.min(pageHeightMm, rawHeightMm);
        pdf.addImage(imgData, 'JPEG', 0, 0, pageWidthMm, drawHeightMm, undefined, 'FAST');
      }

      pdf.save(fileName);
      return {
        success: true,
        fileName,
        pageCount: sheetPages.length,
      };
    }

    // Fallback safe-slice pagination for combined multi-table reports ('all', 'income', attendance)
    const scale = 2;
    const rootRect = rootEl.getBoundingClientRect();
    const breakElements = Array.from(rootEl.querySelectorAll('[data-pdf-break-safe="1"]')) as HTMLElement[];
    const boundaries = breakElements
      .map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          top: rect.top - rootRect.top,
          bottom: rect.bottom - rootRect.top,
        };
      })
      .filter((b) => b.bottom > 0)
      .sort((a, b) => a.bottom - b.bottom);

    const canvas = await html2canvas(rootEl, {
      scale,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: 794,
    });

    const totalCssHeight = rootEl.scrollHeight || canvas.height / scale;
    const maxSliceCssHeight = 1095;
    const pageSlices: Array<{ startY: number; endY: number }> = [];

    let cursorY = 0;
    while (cursorY < totalCssHeight - 2) {
      const targetMaxY = cursorY + maxSliceCssHeight;
      if (targetMaxY >= totalCssHeight) {
        pageSlices.push({ startY: cursorY, endY: totalCssHeight });
        break;
      }

      let safeCutY = -1;
      for (const b of boundaries) {
        if (b.bottom <= targetMaxY && b.bottom > cursorY + 140) {
          safeCutY = b.bottom;
        }
      }

      const endY = safeCutY > cursorY ? safeCutY : targetMaxY;
      pageSlices.push({ startY: cursorY, endY });
      cursorY = endY;
    }

    if (pageSlices.length === 0) {
      pageSlices.push({ startY: 0, endY: totalCssHeight });
    }

    pageSlices.forEach((slice, index) => {
      if (index > 0) {
        pdf.addPage('a4', 'portrait');
      }

      const srcY = Math.max(0, Math.floor(slice.startY * scale));
      const srcBottom = Math.min(canvas.height, Math.ceil(slice.endY * scale));
      const srcH = Math.max(1, srcBottom - srcY);

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = srcH;
      const ctx = pageCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);
      }

      const imgData = pageCanvas.toDataURL('image/jpeg', 0.95);
      const renderedHeightMm = Math.min(pageHeightMm - 4, (srcH * pageWidthMm) / canvas.width);
      pdf.addImage(imgData, 'JPEG', 0, 2, pageWidthMm, renderedHeightMm, undefined, 'FAST');
    });

    pdf.save(fileName);

    return {
      success: true,
      fileName,
      pageCount: pageSlices.length,
    };
  } finally {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}

export interface ExportMonthlyAttendancePdfOptions {
  branchName: string;
  branchDetails?: Branch | null;
  branches?: Branch[];
  monthName: string;
  monthNum: number;
  yearNum: number;
  records: DailyAttendanceRecord[];
  students?: Student[];
  isBn?: boolean;
  logoSrc?: string;
  shahedSigSrc?: string;
  abdurRahmanSigSrc?: string;
  forPrint?: boolean;
}

export function buildMonthlyAttendanceDocumentHtml(options: ExportMonthlyAttendancePdfOptions): string {
  const isBn = options.isBn ?? true;
  const bn = (val: string | number) => toBnNum(val, isBn);
  const accent = '#065f46';
  const softBg = '#ecfdf5';
  const logoUrl = options.logoSrc || '/doc-logo.png';

  const today = new Date();
  const printDateStr = formatDateDDMMYYYY(today, isBn);

  const resolveBranchName = (branchId?: string, fallbackName?: string): string => {
    if (branchId) {
      const found = (options.branches || []).find((b) => b.id === branchId);
      if (found?.name) return found.name;
    }
    if (fallbackName) return fallbackName;
    if (options.branchDetails?.name) return options.branchDetails.name;
    return options.branchName || '-';
  };

  const renderBranchMetaLine = () => {
    const b = options.branchDetails;
    if (!b) {
      return `<span style="margin-right:10px;">• সকল অনুমোদিত কেন্দ্রের সমন্বিত দৈনিক উপস্থিতি বিবরণী</span><span>• পরিচালক: ${escapeHtml(DIRECTOR_NAME)}</span>`;
    }
    const parts: string[] = [];
    if (b.location) parts.push(`ঠিকানা: ${escapeHtml(b.location)}`);
    if (b.timeSlot) parts.push(`সময়: ${escapeHtml(b.timeSlot)}`);
    if (b.teacherName) parts.push(`শিক্ষক: ${escapeHtml(b.teacherName)}`);
    if (b.jimmadarName) parts.push(`জিম্মাদার: ${escapeHtml(b.jimmadarName)}`);
    parts.push(`পরিচালক: ${escapeHtml(DIRECTOR_NAME)}`);
    return parts.map((p) => `<span style="margin-right:10px;">• ${p}</span>`).join('');
  };

  const records = [...(options.records || [])].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );

  const totalBoysAtt = records.reduce((s, r) => s + (Number(r.boysCount) || 0), 0);
  const totalGirlsAtt = records.reduce((s, r) => s + (Number(r.girlsCount) || 0), 0);
  const totalAttAll = records.reduce((s, r) => s + (Number(r.totalCount) || 0), 0);
  const avgDaily = records.length > 0 ? Math.round(totalAttAll / records.length) : 0;

  const getPageRowHeight = (hasSummaryCards: boolean, hasTfoot: boolean): number => {
    if (options.forPrint) {
      if (hasSummaryCards) return hasTfoot ? 25 : 26;
      return hasTfoot ? 27 : 28;
    }
    if (hasSummaryCards) return hasTfoot ? 28 : 29;
    return hasTfoot ? 30 : 31;
  };

  const renderPageWatermark = () => `
    <div style="position:absolute;inset:0;padding-top:75px;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:1;">
      <img src="${logoUrl}" alt="" style="width:540px;height:540px;object-fit:contain;border-radius:9999px;opacity:0.13;" />
    </div>
  `;

  const renderMastheadHtml = () => `
    <div style="height:4px;background:linear-gradient(90deg,#064e3b 0%,#0f766e 55%,#d97706 100%);border-radius:4px 4px 0 0;margin-bottom:4px;flex-shrink:0;"></div>
    <div data-pdf-break-safe="1" style="border:1.5px solid #cbd5e1;border-top:3px solid ${accent};border-radius:8px;background:linear-gradient(180deg,#ffffff 0%,${softBg} 100%);padding:6px 12px 5px 12px;margin-bottom:5px;flex-shrink:0;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1.5px dashed #cbd5e1;padding-bottom:4px;margin-bottom:4px;">
        <div style="width:68px;flex-shrink:0;display:flex;align-items:center;justify-content:flex-start;">
          <img src="${logoUrl}" alt="দ্বীনিয়াত লোগো" style="width:62px;height:62px;object-fit:contain;border-radius:9999px;border:2px solid #d97706;background:#ffffff;box-shadow:0 2px 5px rgba(15,23,42,0.1);" />
        </div>
        <div style="flex:1;min-width:0;text-align:center;">
          <div style="margin-bottom:2px;">
            <span style="display:inline-block;font-size:10.5pt;font-weight:800;color:#92400e;background:#fef3c7;border:1px solid #f59e0b;padding:1px 13px;border-radius:14px;">
              বিসমিল্লাহির রাহমানির রাহীম
            </span>
          </div>
          <div style="font-size:21pt;font-weight:800;color:#064e3b;line-height:1.12;letter-spacing:-0.2px;margin:1px 0 3px 0;">
            দ্বীনিয়াত মক্তব সাতক্ষীরা
          </div>
          <div>
            <span style="display:inline-block;padding:2.5px 15px;border-radius:5px;background:${accent};color:#ffffff;font-size:12pt;font-weight:800;vertical-align:middle;">
              মাসিক দৈনিক উপস্থিতি বিবরণী
            </span>
          </div>
        </div>
        <div style="width:68px;flex-shrink:0;"></div>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
        <div style="flex:1;min-width:0;">
          <div style="font-size:13pt;font-weight:800;color:#0f172a;line-height:1.18;">
            <span style="color:${accent};">কেন্দ্র: </span>${escapeHtml(options.branchName)}
          </div>
          <div style="font-size:10.2pt;font-weight:600;color:#334155;line-height:1.26;margin-top:2px;">
            ${renderBranchMetaLine()}
          </div>
        </div>
        <div style="text-align:right;white-space:nowrap;background:#ffffff;border:1.5px solid #cbd5e1;border-top:2.5px solid #d97706;border-radius:6px;padding:4px 11px;flex-shrink:0;">
          <div style="font-size:11.5pt;font-weight:800;color:#0f172a;line-height:1.2;">
            ${escapeHtml(options.monthName)} ${bn(options.yearNum)}
          </div>
          <div style="font-size:10.4pt;font-weight:700;color:#475569;line-height:1.2;margin-top:1px;">
            তারিখ: <span class="pdf-sutonny-date" style="font-family:${STUDENT_NAME_FONT_FAMILY};font-size:11pt;">${bn(printDateStr)}</span>
          </div>
        </div>
      </div>
    </div>
  `;

  const card = (label: string, value: string, color: string, bg: string, border: string) => `
    <div style="flex:1;min-width:0;background:${bg};border:1px solid ${border};border-top:3px solid ${color};border-radius:6px;padding:4px 6px;text-align:center;">
      <div style="font-size:10.5pt;font-weight:700;color:#334155;line-height:1.15;">${label}</div>
      <div style="font-size:13pt;font-weight:800;color:${color};line-height:1.2;margin-top:1px;">${value}</div>
    </div>
  `;

  const buildSummaryCardsHtml = () => `
    <div data-pdf-break-safe="1" style="display:flex;gap:6px;margin-bottom:6px;flex-shrink:0;">
      ${card('মোট কার্যদিবস এন্ট্রি', `${bn(records.length)} দিন`, '#047857', '#ecfdf5', '#a7f3d0')}
      ${card('মোট ছাত্র উপস্থিতি', `${bn(totalBoysAtt)} জন`, '#1d4ed8', '#eff6ff', '#bfdbfe')}
      ${card('মোট ছাত্রী উপস্থিতি', `${bn(totalGirlsAtt)} জন`, '#be185d', '#fdf2f8', '#fbcfe8')}
      ${card('সর্বমোট উপস্থিতি', `${bn(totalAttAll)} জন (গড় ${bn(avgDaily)})`, '#b45309', '#fffbeb', '#fde68a')}
    </div>
  `;

  const buildDailyTableHtml = (
    subset: DailyAttendanceRecord[],
    startIndex: number,
    showTotalFooter: boolean,
    activeRowH: number
  ): string => {
    const dataRows = subset
      .map((r, idx) => {
        const bg = idx % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)';
        return `
          <tr data-pdf-break-safe="1" style="height:${activeRowH}px;background:${bg};break-inside:avoid;">
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;white-space:nowrap;font-size:10.2pt;height:${activeRowH}px;">${bn(startIndex + idx + 1)}</td>
            <td class="pdf-sutonny-date" style="border:1px solid #cbd5e1;padding:0 4px;text-align:center;font-family:${STUDENT_NAME_FONT_FAMILY};font-size:10.6pt;color:#020617;white-space:nowrap;font-weight:800;height:${activeRowH}px;">${formatDateDDMMYYYY(r.date, isBn)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;font-size:9.7pt;white-space:nowrap;height:${activeRowH}px;">${escapeHtml(r.dayName)}, ${escapeHtml(r.timeSlot)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;color:#0f766e;font-weight:700;font-size:9.5pt;line-height:1.12;white-space:normal;word-break:break-word;height:${activeRowH}px;">${escapeHtml(resolveBranchName(r.branchId, r.branchName))}</td>
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-weight:800;font-size:10.3pt;color:#1d4ed8;white-space:nowrap;height:${activeRowH}px;">${bn(r.boysCount)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-weight:800;font-size:10.3pt;color:#be185d;white-space:nowrap;height:${activeRowH}px;">${bn(r.girlsCount)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;font-weight:800;font-size:10.4pt;color:#047857;white-space:nowrap;height:${activeRowH}px;">${bn(r.totalCount)}</td>
            <td style="border:1px solid #cbd5e1;padding:0 5px;color:#334155;font-size:9.4pt;line-height:1.12;white-space:normal;word-break:break-word;height:${activeRowH}px;">
              ${escapeHtml(r.teacherName || '-')}${r.newAdmission && r.newAdmission !== 'নেই' ? ` • নতুন: ${escapeHtml(r.newAdmission)}` : ''}
            </td>
          </tr>
        `;
      })
      .join('');

    const emptyCount = Math.max(0, MAX_ROWS_PER_A4_PAGE - subset.length);
    const blankRows = Array.from({ length: emptyCount }, (_, idx) => {
      const rowIdx = subset.length + idx;
      return `
        <tr style="height:${activeRowH}px;background:${rowIdx % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};">
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
          <td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td>
        </tr>
      `;
    }).join('');

    const bodyHtml = dataRows
      ? `${dataRows}${blankRows}`
      : `<tr style="height:${activeRowH}px;"><td colspan="8" style="border:1px solid #cbd5e1;padding:0 6px;text-align:center;color:#64748b;height:${activeRowH}px;">এই মাসে কোনো দৈনিক উপস্থিতি এন্ট্রি পাওয়া যায়নি।</td></tr>` +
        Array.from({ length: MAX_ROWS_PER_A4_PAGE - 1 }, (_, idx) => {
          const r = idx + 1;
          return `<tr style="height:${activeRowH}px;background:${r % 2 === 0 ? 'transparent' : 'rgba(241,245,249,0.22)'};"><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td><td style="border:1px solid #cbd5e1;height:${activeRowH}px;">&nbsp;</td></tr>`;
        }).join('');

    return `
      <div style="position:relative;border-radius:6px;overflow:hidden;border:1px solid #cbd5e1;background:transparent;">
        <div data-pdf-break-safe="1" style="position:relative;z-index:2;background:linear-gradient(90deg,#064e3b,#047857);color:#ffffff;padding:5px 9px;display:flex;justify-content:space-between;align-items:center;font-size:11pt;font-weight:800;">
          <span>দৈনিক উপস্থিতি বিবরণী (${escapeHtml(options.monthName)} ${bn(options.yearNum)})</span>
          <span style="background:rgba(255,255,255,0.2);padding:1px 8px;border-radius:4px;font-size:10.5pt;">মোট এন্ট্রি: ${bn(records.length)} দিন</span>
        </div>
        <table style="position:relative;z-index:2;width:100%;table-layout:fixed;border-collapse:collapse;font-size:9.8pt;line-height:1.15;font-family:${REPORT_FONT_FAMILY};background:transparent;">
          <thead>
            <tr data-pdf-break-safe="1" style="background:#ecfdf5;color:#065f46;font-size:10.2pt;height:27px;">
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:28px;">ক্রম</th>
              <th style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;width:74px;">তারিখ</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:88px;">বার ও সময়</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;width:162px;">কেন্দ্রের নাম</th>
              <th style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;width:40px;">ছাত্র</th>
              <th style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;width:40px;">ছাত্রী</th>
              <th style="border:1px solid #cbd5e1;padding:0 2px;text-align:center;width:42px;">মোট</th>
              <th style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;">ওস্তাদ ও নতুন ভর্তি</th>
            </tr>
          </thead>
          <tbody>
            ${bodyHtml}
          </tbody>
          ${
            showTotalFooter
              ? `
          <tfoot>
            <tr data-pdf-break-safe="1" style="background:#d1fae5;font-weight:800;color:#065f46;font-size:10.2pt;height:27px;">
              <td colspan="4" style="border:1px solid #cbd5e1;padding:0 6px;text-align:right;">মাসিক সর্বমোট উপস্থিতি (${bn(records.length)} দিন):</td>
              <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;color:#1d4ed8;">${bn(totalBoysAtt)}</td>
              <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;color:#be185d;">${bn(totalGirlsAtt)}</td>
              <td style="border:1px solid #cbd5e1;padding:0 3px;text-align:center;color:#065f46;">${bn(totalAttAll)}</td>
              <td style="border:1px solid #cbd5e1;padding:0 5px;text-align:left;">গড়: ${bn(avgDaily)} জন/দিন</td>
            </tr>
          </tfoot>`
              : ''
          }
        </table>
      </div>
    `;
  };

  const renderSignaturesFooterHtml = (pageIndex: number, totalPages: number): string => {
    const teacherNameText = escapeHtml(options.branchDetails?.teacherName || 'দায়িত্বপ্রাপ্ত শিক্ষক');
    const teacherPhoneHtml = options.branchDetails?.teacherPhone
      ? `<div style="font-size:8.4pt;color:#065f46;font-weight:700;line-height:1.18;margin-top:1px;">মোবাইল: <a href="${toTelHref(options.branchDetails.teacherPhone)}" style="color:#065f46;text-decoration:none;font-weight:800;">${bn(options.branchDetails.teacherPhone)}</a></div>`
      : '';
    const jimmadarRawName = options.branchDetails?.jimmadarName?.trim() || 'জিম্মাদার';
    const jimmadarNameText = escapeHtml(jimmadarRawName);
    const jimmadarPhoneHtml = options.branchDetails?.jimmadarPhone
      ? `<div style="font-size:8.4pt;color:#065f46;font-weight:700;line-height:1.18;margin-top:1px;">মোবাইল: <a href="${toTelHref(options.branchDetails.jimmadarPhone)}" style="color:#065f46;text-decoration:none;font-weight:800;">${bn(options.branchDetails.jimmadarPhone)}</a></div>`
      : '';

    const shahedUrl = options.shahedSigSrc || SHAHED_SIGNATURE_SRC;
    const abdurRahmanUrl = options.abdurRahmanSigSrc || ABDUR_RAHMAN_SIGNATURE_SRC;
    const teacherSigHtml = generateAutoSignatureSvgHtml(
      options.branchDetails?.teacherName || 'দায়িত্বপ্রাপ্ত শিক্ষক',
      '#0f172a',
      30,
      shahedUrl,
      abdurRahmanUrl
    );
    const jimmadarSigHtml = generateAutoSignatureSvgHtml(
      jimmadarRawName,
      '#0f172a',
      30,
      shahedUrl,
      abdurRahmanUrl
    );
    const directorSigHtml = generateAutoSignatureSvgHtml(
      DIRECTOR_NAME,
      '#0f172a',
      30,
      shahedUrl,
      abdurRahmanUrl
    );

    return `
      <div data-pdf-break-safe="1" style="margin-top:auto;padding-top:5px;flex-shrink:0;break-inside:avoid;">
        <div style="padding:5px 12px 4px 12px;border:1.2px solid #cbd5e1;border-radius:7px;background:#f8fafc;">
          <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:14px;padding-top:2px;font-size:9.8pt;">
            <div style="text-align:center;flex:1;">
              <div style="height:30px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:0px;">${teacherSigHtml}</div>
              <div style="border-top:1.4px solid #334155;padding-top:2.5px;font-weight:800;color:#0f172a;">শিক্ষকের স্বাক্ষর</div>
              <div style="font-size:8.8pt;color:#0f172a;font-weight:800;line-height:1.18;">${teacherNameText}</div>
              ${teacherPhoneHtml}
            </div>
            <div style="text-align:center;flex:1;">
              <div style="height:30px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:0px;">${jimmadarSigHtml}</div>
              <div style="border-top:1.4px solid #334155;padding-top:2.5px;font-weight:800;color:#0f172a;">জিম্মাদারের স্বাক্ষর</div>
              <div style="font-size:8.8pt;color:#0f172a;font-weight:800;line-height:1.18;">${jimmadarNameText}</div>
              ${jimmadarPhoneHtml}
            </div>
            <div style="text-align:center;flex:1;">
              <div style="height:30px;display:flex;align-items:flex-end;justify-content:center;margin-bottom:0px;">${directorSigHtml}</div>
              <div style="border-top:1.4px solid #065f46;padding-top:2.5px;font-weight:800;color:#064e3b;">পরিচালকের স্বাক্ষর</div>
              <div style="font-size:8.8pt;color:#0f172a;font-weight:800;line-height:1.18;">${escapeHtml(DIRECTOR_NAME)}</div>
              <div style="font-size:8.4pt;color:#065f46;font-weight:700;line-height:1.18;margin-top:1px;">
                মোবাইল: <a href="${toTelHref(DIRECTOR_PHONE)}" style="color:#065f46;text-decoration:none;font-weight:800;">${bn(DIRECTOR_PHONE)}</a>
              </div>
            </div>
          </div>

          <div style="position:relative;margin-top:3px;padding:3px 72px 0 72px;border-top:1px dashed #cbd5e1;text-align:center;font-size:8.6pt;font-weight:700;color:#475569;">
            <span>দ্বীনিয়াত মক্তব সাতক্ষীরা — অফিশিয়াল মাসিক রিপোর্ট</span>
            <span style="position:absolute;right:0;top:3px;color:#065f46;font-weight:800;">পৃষ্ঠা ${bn(pageIndex + 1)}/${bn(totalPages)}</span>
          </div>
        </div>
      </div>
    `;
  };

  const chunks = chunkArray(records, MAX_ROWS_PER_A4_PAGE);
  const pagesHtml = chunks
    .map((chunk, idx) => {
      const showFooter = idx === chunks.length - 1;
      const pageRowH = getPageRowHeight(idx === 0, showFooter);
      return `
      <div class="a4-sheet-page" style="position:relative;font-family:${REPORT_FONT_FAMILY};font-size:10.2pt;line-height:1.16;color:#020617;background:#ffffff;padding:${options.forPrint ? '2px 4px' : '10px 18px 8px 18px'};box-sizing:border-box;width:${options.forPrint ? '100%' : '794px'};min-height:${options.forPrint ? '280mm' : '1122px'};display:flex;flex-direction:column;${options.forPrint && idx < chunks.length - 1 ? 'page-break-after:always;' : ''}">
        ${REPORT_EMBEDDED_FONT_STYLE}
        ${renderPageWatermark()}
        <div style="position:relative;z-index:2;flex:1;display:flex;flex-direction:column;">
          ${renderMastheadHtml()}
          ${idx === 0 ? buildSummaryCardsHtml() : ''}
          <div style="flex:1;display:flex;flex-direction:column;">
            ${buildDailyTableHtml(chunk, idx * MAX_ROWS_PER_A4_PAGE, showFooter, pageRowH)}
          </div>
          ${renderSignaturesFooterHtml(idx, chunks.length)}
        </div>
      </div>
    `;
    })
    .join('');

  return `<div>${pagesHtml}</div>`;
}

export async function exportMonthlyAttendancePdf(
  options: ExportMonthlyAttendancePdfOptions
): Promise<ExportPdfResult> {
  const mPad = options.monthNum < 10 ? `0${options.monthNum}` : `${options.monthNum}`;
  const [logoSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchLogoDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const documentHtml = buildMonthlyAttendanceDocumentHtml({
    ...options,
    logoSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
    forPrint: false,
  });
  const fileName = `deeniyat_attendance_${safeFilePart(options.branchName)}_${mPad}-${options.yearNum}.pdf`;
  return renderHtmlToA4Pdf(documentHtml, fileName);
}

export async function exportMonthlyAttendancePng(
  options: ExportMonthlyAttendancePdfOptions
): Promise<ExportPdfResult> {
  const mPad = options.monthNum < 10 ? `0${options.monthNum}` : `${options.monthNum}`;
  const [logoSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchLogoDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const documentHtml = buildMonthlyAttendanceDocumentHtml({
    ...options,
    logoSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
    forPrint: false,
  });
  const baseName = `deeniyat_attendance_${safeFilePart(options.branchName)}_${mPad}-${options.yearNum}`;
  return renderHtmlToPng(documentHtml, baseName);
}

async function printHtmlViaPrintRoot(documentHtml: string, printTitle: string): Promise<boolean> {
  const existing = document.getElementById('maktab-print-root');
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }

  const printRoot = document.createElement('div');
  printRoot.id = 'maktab-print-root';
  printRoot.innerHTML = documentHtml;
  document.body.appendChild(printRoot);

  if (document.fonts) {
    await Promise.all([
      document.fonts.load("400 14px 'SutonnyOMJ'").catch(() => {}),
      document.fonts.load("700 14px 'SutonnyOMJ'").catch(() => {}),
      document.fonts.load("400 24px 'Bengali Handwritten Signature'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
      document.fonts.load("400 18px 'Galada'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
    ]);
    await document.fonts.ready;
  }

  const imgs = Array.from(printRoot.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 1500);
        })
    )
  );

  const prevTitle = document.title;
  if (printTitle) {
    document.title = printTitle;
  }

  const restoreTitle = () => {
    document.title = prevTitle;
  };

  let printDialogTriggered = false;
  const markBeforePrint = () => {
    printDialogTriggered = true;
  };
  window.addEventListener('beforeprint', markBeforePrint, { once: true });
  window.addEventListener('afterprint', restoreTitle, { once: true });

  await new Promise((r) => setTimeout(r, 60));
  const t0 = Date.now();
  try {
    window.print();
  } catch {
    // window.print blocked in sandboxed iframe / WebView
  }
  const syncElapsed = Date.now() - t0;
  await new Promise((r) => setTimeout(r, 150));
  window.removeEventListener('beforeprint', markBeforePrint);
  setTimeout(restoreTitle, 3000);

  const isPrintBlocked = !printDialogTriggered && syncElapsed < 120;
  return !isPrintBlocked;
}

export async function printMaktabReport(options: ExportMaktabPdfOptions): Promise<ExportPdfResult> {
  const meta = REPORT_TITLES[options.reportType];
  const [logoSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchLogoDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const documentHtml = buildMaktabReportDocumentHtml({
    ...options,
    logoSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
    forPrint: true,
  });
  const temp = document.createElement('div');
  temp.innerHTML = documentHtml;
  const pageCount = Math.max(1, temp.querySelectorAll('.a4-sheet-page').length);
  const printTitle = `deeniyat_${meta.slug}_${safeFilePart(options.branchName)}_${options.dashMMYYYY}`;
  const printed = await printHtmlViaPrintRoot(documentHtml, printTitle);
  if (!printed) {
    const previewHtml = buildMaktabReportDocumentHtml({
      ...options,
      logoSrc,
      shahedSigSrc,
      abdurRahmanSigSrc,
      forPrint: false,
    });
    window.dispatchEvent(
      new CustomEvent('maktab:open-print-preview', {
        detail: {
          title: printTitle,
          documentHtml: previewHtml,
          pageCount,
          mode: 'a4',
          onSavePdf: async () => {
            await renderHtmlToA4Pdf(previewHtml, `${printTitle}.pdf`);
          },
        },
      })
    );
    return {
      success: true,
      fileName: `${printTitle}.pdf`,
      pageCount,
      openedPreview: true,
    };
  }
  return {
    success: true,
    fileName: `${printTitle}.pdf`,
    pageCount,
    openedPreview: false,
  };
}

export async function printMonthlyAttendance(
  options: ExportMonthlyAttendancePdfOptions
): Promise<ExportPdfResult> {
  const mPad = options.monthNum < 10 ? `0${options.monthNum}` : `${options.monthNum}`;
  const [logoSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchLogoDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const documentHtml = buildMonthlyAttendanceDocumentHtml({
    ...options,
    logoSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
    forPrint: true,
  });
  const temp = document.createElement('div');
  temp.innerHTML = documentHtml;
  const pageCount = Math.max(1, temp.querySelectorAll('.a4-sheet-page').length);
  const printTitle = `deeniyat_attendance_${safeFilePart(options.branchName)}_${mPad}-${options.yearNum}`;
  const printed = await printHtmlViaPrintRoot(documentHtml, printTitle);
  if (!printed) {
    const previewHtml = buildMonthlyAttendanceDocumentHtml({
      ...options,
      logoSrc,
      shahedSigSrc,
      abdurRahmanSigSrc,
      forPrint: false,
    });
    window.dispatchEvent(
      new CustomEvent('maktab:open-print-preview', {
        detail: {
          title: printTitle,
          documentHtml: previewHtml,
          pageCount,
          mode: 'a4',
          onSavePdf: async () => {
            await renderHtmlToA4Pdf(previewHtml, `${printTitle}.pdf`);
          },
        },
      })
    );
    return {
      success: true,
      fileName: `${printTitle}.pdf`,
      pageCount,
      openedPreview: true,
    };
  }
  return {
    success: true,
    fileName: `${printTitle}.pdf`,
    pageCount,
    openedPreview: false,
  };
}

