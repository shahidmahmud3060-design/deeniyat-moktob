import { jsPDF } from 'jspdf';
import html2canvas from 'html2canvas-pro';
import { Branch, FeePayment, Student } from '../types';
import {
  DIRECTOR_NAME,
  formatDateDDMMYYYY,
  numberToBengaliWords,
  toAsciiDigits,
  toBnCurrency,
  toBnNum,
  sortFeePaymentsChronologically,
} from './storage';
import {
  ABDUR_RAHMAN_SIGNATURE_SRC,
  fetchAbdurRahmanSignatureDataUrl,
  fetchShahedSignatureDataUrl,
  generateAutoSignatureSvgHtml,
  SHAHED_SIGNATURE_SRC,
} from './signatureGenerator';

export interface FeeReceiptOptions {
  payment: FeePayment;
  student?: Student | null;
  branch?: Branch | null;
  allPayments?: FeePayment[];
  isBn?: boolean;
  templateSrc?: string;
  shahedSigSrc?: string;
  abdurRahmanSigSrc?: string;
}

const escapeHtml = (str: unknown): string =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Generates an automatic sequential Serial No. (ক্রঃ) starting from 01 (০১, ০질, ০৩...)
 */
export function generateAutoReceiptNo(existingPayments: FeePayment[]): string {
  const sorted = sortFeePaymentsChronologically(existingPayments);
  return String(sorted.length + 1).padStart(2, '0');
}

export function resolveReceiptNo(payment: FeePayment, allPayments: FeePayment[] = []): string {
  const sorted = sortFeePaymentsChronologically(allPayments);
  const idx = sorted.findIndex((p) => p.id === payment.id);
  const seq = idx >= 0 ? idx + 1 : sorted.length + 1;
  return String(seq).padStart(2, '0');
}

export function computeStudentDueText(
  payment: FeePayment,
  student?: Student | null,
  allPayments: FeePayment[] = [],
  isBn = true
): string {
  if (!student || !student.admissionDate) {
    return isBn ? 'নেই' : 'None';
  }
  const admDate = new Date(student.admissionDate);
  if (Number.isNaN(admDate.getTime())) {
    return isBn ? 'নেই' : 'None';
  }
  const admYear = admDate.getFullYear();
  const admMonth = admDate.getMonth() + 1;

  let payYear = Number(payment.year) || new Date().getFullYear();
  let payMonth = new Date().getMonth() + 1;
  if (payment.monthYear && /^\d{1,2}[-:]\d{4}$/.test(payment.monthYear)) {
    const [mPart, yPart] = payment.monthYear.split(/[-:]/);
    payMonth = parseInt(mPart, 10) || payMonth;
    payYear = parseInt(yPart, 10) || payYear;
  }

  const totalElapsed = Math.max(1, (payYear - admYear) * 12 + (payMonth - admMonth) + 1);
  const paidForStudent = (allPayments || []).filter((f) => f.studentId === student.id);
  const includesCurrent = paidForStudent.some((f) => f.id === payment.id);
  const paidCount = paidForStudent.length + (includesCurrent ? 0 : 1);
  const dueMonths = Math.max(0, totalElapsed - paidCount);

  if (dueMonths === 0) {
    return isBn ? 'নেই (পরিশোধিত)' : 'None (Paid)';
  }
  const unitFee = Number(payment.amount) > 0 ? Number(payment.amount) : 200;
  return isBn
    ? `${toBnNum(dueMonths, true)} মাস (${toBnCurrency(dueMonths * unitFee, true)})`
    : `${dueMonths} mo (${toBnCurrency(dueMonths * unitFee, false)})`;
}

let cachedTemplateDataUrl: string | null = null;
async function fetchReceiptTemplateDataUrl(): Promise<string> {
  if (cachedTemplateDataUrl) return cachedTemplateDataUrl;
  try {
    const res = await fetch('/receipt-template.png');
    if (!res.ok) return '/receipt-template.png';
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : '/receipt-template.png');
      reader.onerror = () => resolve('/receipt-template.png');
      reader.readAsDataURL(blob);
    });
    cachedTemplateDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return '/receipt-template.png';
  }
}

/**
 * Exact 8.5" x 3.5" (816px x 336px at 96dpi) Receipt Slip overlaid 1:1 on the exact user-provided template
 */
export function buildFeeReceiptDocumentHtml(options: FeeReceiptOptions): string {
  const { payment, student, branch, allPayments = [], isBn = true } = options;
  const templateUrl = options.templateSrc || '/receipt-template.png';
  const shahedSigUrl = options.shahedSigSrc || SHAHED_SIGNATURE_SRC;
  const abdurRahmanSigUrl = options.abdurRahmanSigSrc || ABDUR_RAHMAN_SIGNATURE_SRC;
  const bn = (val: string | number) => toBnNum(val, isBn);

  const serialNoDisplay = bn(resolveReceiptNo(payment, allPayments));
  const dateFormatted = formatDateDDMMYYYY(payment.date || new Date(), isBn);

  const studentName = escapeHtml(payment.studentName || student?.name || '');
  const branchName = escapeHtml(branch?.name || student?.branchLocation || '');
  const studentRoll = bn(payment.studentRoll || student?.roll || '');
  const studentClass = escapeHtml(student?.classLevel || 'মক্তব');
  const monthDisplay = `${escapeHtml(payment.month || '')} ${bn(
    payment.year || new Date().getFullYear()
  )}`;
  const dueDisplay = escapeHtml(
    computeStudentDueText(payment, student, allPayments, isBn)
  );

  const amountVal = Math.round(Number(payment.amount) || 0);
  const amountDisplay = `৳ ${bn(amountVal)}/-`;
  const amountWordsDisplay = escapeHtml(`${numberToBengaliWords(amountVal)} টাকা মাত্র`);

  // Signatures:
  // 1) পরিচালক -> Simple Bengali handwriting
  // 2) জিম্মাদার -> Simple Bengali handwriting
  // 3) আদায়কারী -> Centre Teacher's signature (uses uploaded PNG if teacher is শাহেদ আল মাহমুদ)
  const centreTeacherName =
    branch?.teacherName || payment.collectorName || 'দায়িত্বপ্রাপ্ত শিক্ষক';
  const jimmadarName = branch?.jimmadarName || 'জিম্মাদার';

  const directorSigHtml = generateAutoSignatureSvgHtml(
    DIRECTOR_NAME,
    '#0f172a',
    30,
    shahedSigUrl,
    abdurRahmanSigUrl
  );
  const jimmadarSigHtml = generateAutoSignatureSvgHtml(
    jimmadarName,
    '#0f172a',
    30,
    shahedSigUrl,
    abdurRahmanSigUrl
  );
  const teacherCollectorSigHtml = generateAutoSignatureSvgHtml(
    centreTeacherName,
    '#0f172a',
    30,
    shahedSigUrl,
    abdurRahmanSigUrl
  );

  return `
    <div class="fee-receipt-print-sheet" style="position:relative;width:816px;height:336px;box-sizing:border-box;background-color:#ffffff;overflow:hidden;font-family:'Hind Siliguri','Noto Serif Bengali',sans-serif;color:#020617;">
      <style>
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
      </style>
      <!-- Exact 1:1 Official Receipt Template (2550x1050 @ 300DPI) -->
      <img src="${templateUrl}" alt="বেতন আদায় রশিদ" style="position:absolute;inset:0;width:816px;height:336px;object-fit:fill;display:block;pointer-events:none;user-select:none;" />

      <!-- ক্রঃ (dotted line x:72..169, y:121) -->
      <div style="position:absolute;left:72px;top:98px;width:97px;height:21px;display:flex;align-items:flex-end;justify-content:center;font-size:13.5px;font-weight:800;color:#020617;line-height:1;">
        ${serialNoDisplay}
      </div>

      <!-- তারিখ (dotted line x:670..767, y:121) -->
      <div style="position:absolute;left:668px;top:98px;width:101px;height:21px;display:flex;align-items:flex-end;justify-content:center;font-size:12.5px;font-weight:800;color:#020617;line-height:1;white-space:nowrap;">
        ${dateFormatted}
      </div>

      <!-- শিক্ষার্থীর নাম (dotted line x:140..768, y:152) -->
      <div style="position:absolute;left:144px;top:129px;width:620px;height:21px;display:flex;align-items:flex-end;justify-content:flex-start;font-size:14px;font-weight:800;color:#020617;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${studentName}
      </div>

      <!-- কেন্দ্রের নাম (dotted line x:131..536, y:179) -->
      <div style="position:absolute;left:135px;top:156px;width:398px;height:21px;display:flex;align-items:flex-end;justify-content:flex-start;font-size:13px;font-weight:700;color:#020617;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${branchName}
      </div>

      <!-- রোল (dotted line x:591..768, y:179) -->
      <div style="position:absolute;left:594px;top:156px;width:171px;height:21px;display:flex;align-items:flex-end;justify-content:center;font-size:13.5px;font-weight:800;color:#020617;line-height:1;">
        ${studentRoll}
      </div>

      <!-- শ্রেণী (dotted line x:88..277, y:205) -->
      <div style="position:absolute;left:91px;top:182px;width:183px;height:21px;display:flex;align-items:flex-end;justify-content:center;font-size:12.5px;font-weight:700;color:#020617;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${studentClass}
      </div>

      <!-- মাস (dotted line x:325..514, y:205) -->
      <div style="position:absolute;left:328px;top:182px;width:183px;height:21px;display:flex;align-items:flex-end;justify-content:center;font-size:13px;font-weight:800;color:#065f46;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${monthDisplay}
      </div>

      <!-- বকেয়া (dotted line x:579..768, y:205) -->
      <div style="position:absolute;left:582px;top:182px;width:183px;height:21px;display:flex;align-items:flex-end;justify-content:center;font-size:12px;font-weight:700;color:#020617;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${dueDisplay}
      </div>

      <!-- টাকার পরিমাণ (dotted line x:147..340, y:232) -->
      <div style="position:absolute;left:150px;top:209px;width:187px;height:21px;display:flex;align-items:flex-end;justify-content:center;font-size:14px;font-weight:900;color:#065f46;line-height:1;white-space:nowrap;">
        ${amountDisplay}
      </div>

      <!-- (কথায়) (dotted line x:413..768, y:232) -->
      <div style="position:absolute;left:416px;top:209px;width:348px;height:21px;display:flex;align-items:flex-end;justify-content:flex-start;font-size:12.5px;font-weight:700;color:#020617;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
        ${amountWordsDisplay}
      </div>

      <!-- পরিচালকের স্বাক্ষর (line x:62..255, y:288) -->
      <div style="position:absolute;left:62px;top:254px;width:193px;height:32px;display:flex;align-items:flex-end;justify-content:center;overflow:visible;">
        ${directorSigHtml}
      </div>

      <!-- জিম্মাদারের স্বাক্ষর (line x:311..504, y:288) -->
      <div style="position:absolute;left:311px;top:254px;width:193px;height:32px;display:flex;align-items:flex-end;justify-content:center;overflow:visible;">
        ${jimmadarSigHtml}
      </div>

      <!-- আদায়কারীর স্বাক্ষর (line x:560..753, y:288) -->
      <div style="position:absolute;left:560px;top:254px;width:193px;height:32px;display:flex;align-items:flex-end;justify-content:center;overflow:visible;">
        ${teacherCollectorSigHtml}
      </div>
    </div>
  `;
}

async function downloadReceiptCanvasAsPng(canvas: HTMLCanvasElement, fileName: string): Promise<void> {
  const blob: Blob | null = await new Promise((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png', 1.0)
  );
  const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png', 1.0);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  if (blob) {
    setTimeout(() => {
      URL.revokeObjectURL(url);
      if (a.parentNode) document.body.removeChild(a);
    }, 1000);
  } else if (a.parentNode) {
    document.body.removeChild(a);
  }
}

export async function exportFeeReceiptPng(options: FeeReceiptOptions): Promise<{ fileName: string }> {
  const [templateSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchReceiptTemplateDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const receiptHtml = buildFeeReceiptDocumentHtml({
    ...options,
    templateSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
  });
  const rNo = resolveReceiptNo(options.payment, options.allPayments);

  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-12000px';
  container.style.top = '0';
  container.style.width = '816px';
  container.style.height = '336px';
  container.style.backgroundColor = '#ffffff';
  container.style.zIndex = '-1';
  container.innerHTML = receiptHtml;
  document.body.appendChild(container);

  try {
    if (document.fonts) {
      await Promise.all([
        document.fonts.load("700 14px 'Hind Siliguri'").catch(() => {}),
        document.fonts.load("700 14px 'Noto Serif Bengali'").catch(() => {}),
        document.fonts.load("400 24px 'Bengali Handwritten Signature'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
        document.fonts.load("400 18px 'Galada'", 'অআইঈউঊএঐওঔকখগঘচছজঝটঠডঢতথদধনপফবভমযরলশষসহড়ঢ়য়').catch(() => {}),
      ]);
      await document.fonts.ready;
    }

    const imgs = Array.from(container.querySelectorAll('img'));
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

    const sheetEl = container.firstElementChild as HTMLElement;
    const canvas = await html2canvas(sheetEl, {
      scale: 3, // High-res 2448 x 1008 preserving exact 8.5" x 3.5" ratio
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: 816,
      height: 336,
      windowWidth: 816,
      windowHeight: 336,
    });

    const fileName = `deeniyat_receipt_${rNo}.png`;
    await downloadReceiptCanvasAsPng(canvas, fileName);
    return { fileName };
  } finally {
    if (container.parentNode) {
      container.parentNode.removeChild(container);
    }
  }
}

export async function printFeeReceipt(
  options: FeeReceiptOptions
): Promise<{ fileName: string; openedPreview?: boolean }> {
  const [templateSrc, shahedSigSrc, abdurRahmanSigSrc] = await Promise.all([
    fetchReceiptTemplateDataUrl(),
    fetchShahedSignatureDataUrl(),
    fetchAbdurRahmanSignatureDataUrl(),
  ]);
  const receiptHtml = buildFeeReceiptDocumentHtml({
    ...options,
    templateSrc,
    shahedSigSrc,
    abdurRahmanSigSrc,
  });
  const rNo = resolveReceiptNo(options.payment, options.allPayments);

  const existing = document.getElementById('maktab-print-root');
  if (existing && existing.parentNode) {
    existing.parentNode.removeChild(existing);
  }
  const existingPageStyle = document.getElementById('maktab-receipt-page-style');
  if (existingPageStyle && existingPageStyle.parentNode) {
    existingPageStyle.parentNode.removeChild(existingPageStyle);
  }

  const pageStyle = document.createElement('style');
  pageStyle.id = 'maktab-receipt-page-style';
  pageStyle.textContent = `
    @media print {
      @page {
        size: 8.5in 3.5in;
        margin: 0 !important;
      }
      #maktab-print-root .fee-receipt-print-sheet {
        width: 8.5in !important;
        height: 3.5in !important;
        max-width: 8.5in !important;
        max-height: 3.5in !important;
        margin: 0 !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
    }
  `;
  document.head.appendChild(pageStyle);

  const printRoot = document.createElement('div');
  printRoot.id = 'maktab-print-root';
  printRoot.innerHTML = receiptHtml;
  document.body.appendChild(printRoot);

  if (document.fonts) {
    await Promise.all([
      document.fonts.load("700 14px 'Hind Siliguri'").catch(() => {}),
      document.fonts.load("700 14px 'Noto Serif Bengali'").catch(() => {}),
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
  const printTitle = `deeniyat_receipt_${rNo}`;
  document.title = printTitle;

  const cleanup = () => {
    document.title = prevTitle;
    const styleEl = document.getElementById('maktab-receipt-page-style');
    if (styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
  };

  let printDialogTriggered = false;
  const markBeforePrint = () => {
    printDialogTriggered = true;
  };
  window.addEventListener('beforeprint', markBeforePrint, { once: true });
  window.addEventListener('afterprint', cleanup, { once: true });

  await new Promise((r) => setTimeout(r, 60));
  const t0 = Date.now();
  try {
    window.print();
  } catch {
    // blocked by WebView / iframe
  }
  const syncElapsed = Date.now() - t0;
  await new Promise((r) => setTimeout(r, 150));
  window.removeEventListener('beforeprint', markBeforePrint);

  const isPrintBlocked = !printDialogTriggered && syncElapsed < 120;
  if (isPrintBlocked) {
    document.title = prevTitle;
    window.dispatchEvent(
      new CustomEvent('maktab:open-print-preview', {
        detail: {
          title: printTitle,
          documentHtml: receiptHtml,
          pageCount: 1,
          mode: 'receipt',
          onSavePdf: async () => {
            const container = document.createElement('div');
            container.style.position = 'fixed';
            container.style.left = '-12000px';
            container.style.top = '0';
            container.style.width = '816px';
            container.style.height = '336px';
            container.style.backgroundColor = '#ffffff';
            container.style.zIndex = '-1';
            container.innerHTML = receiptHtml;
            document.body.appendChild(container);
            try {
              const sheetEl = container.firstElementChild as HTMLElement;
              const canvas = await html2canvas(sheetEl, {
                scale: 3,
                useCORS: true,
                backgroundColor: '#ffffff',
                logging: false,
                width: 816,
                height: 336,
                windowWidth: 816,
                windowHeight: 336,
              });
              const pdf = new jsPDF({
                orientation: 'landscape',
                unit: 'in',
                format: [8.5, 3.5],
                compress: true,
              });
              pdf.addImage(canvas.toDataURL('image/png', 1.0), 'PNG', 0, 0, 8.5, 3.5, undefined, 'FAST');
              pdf.save(`${printTitle}.pdf`);
            } finally {
              if (container.parentNode) {
                container.parentNode.removeChild(container);
              }
            }
          },
        },
      })
    );
    return { fileName: `${printTitle}.pdf`, openedPreview: true };
  }

  setTimeout(cleanup, 4000);
  return { fileName: `${printTitle}.pdf`, openedPreview: false };
}
