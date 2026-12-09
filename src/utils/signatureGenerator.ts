export const SHAHED_SIGNATURE_SRC =
  '/assets/aistudio/file_00000000caa08211b1e415f36a41b887_fbd9fc48.png';

export const ABDUR_RAHMAN_SIGNATURE_SRC =
  '/assets/aistudio/file_00000000f08081f4bad7f98f88f32e5a_2affb9a6.png';

const escapeHtml = (str: unknown): string =>
  String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Checks whether the given name refers to Shahad Al Mahmud.
 * Only when true is the uploaded Shahad Al Mahmud handwritten signature PNG used.
 */
export function isShahedAlMahmudName(name?: string | null): boolean {
  const normalized = String(name || '')
    .trim()
    .replace(/[.\-_:ঃ,]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes('শাহেদ আল মাহমুদ') ||
    normalized.includes('শায়েদ আল মাহমুদ') ||
    normalized.includes('সাহেদ আল মাহমুদ') ||
    normalized.includes('shahed al mahmud') ||
    normalized.includes('sahed al mahmud')
  );
}

/**
 * Checks whether the given name refers to Abdur Rahman (Director / matching name).
 * Uses the user-supplied flowing Bengali handwritten signature PNG for Abdur Rahman.
 */
export function isAbdurRahmanName(name?: string | null): boolean {
  const normalized = String(name || '')
    .trim()
    .replace(/[.\-_:ঃ,]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  if (!normalized) return false;
  return (
    normalized.includes('আব্দুর রহমান') ||
    normalized.includes('আবদুর রহমান') ||
    normalized.includes('abdur rahman')
  );
}

let cachedShahedSigDataUrl: string | null = null;
export async function fetchShahedSignatureDataUrl(): Promise<string> {
  if (cachedShahedSigDataUrl) return cachedShahedSigDataUrl;
  try {
    const res = await fetch(SHAHED_SIGNATURE_SRC);
    if (!res.ok) return SHAHED_SIGNATURE_SRC;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : SHAHED_SIGNATURE_SRC);
      reader.onerror = () => resolve(SHAHED_SIGNATURE_SRC);
      reader.readAsDataURL(blob);
    });
    cachedShahedSigDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return SHAHED_SIGNATURE_SRC;
  }
}

let cachedAbdurRahmanSigDataUrl: string | null = null;
export async function fetchAbdurRahmanSignatureDataUrl(): Promise<string> {
  if (cachedAbdurRahmanSigDataUrl) return cachedAbdurRahmanSigDataUrl;
  try {
    const res = await fetch(ABDUR_RAHMAN_SIGNATURE_SRC);
    if (!res.ok) return ABDUR_RAHMAN_SIGNATURE_SRC;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : ABDUR_RAHMAN_SIGNATURE_SRC);
      reader.onerror = () => resolve(ABDUR_RAHMAN_SIGNATURE_SRC);
      reader.readAsDataURL(blob);
    });
    cachedAbdurRahmanSigDataUrl = dataUrl;
    return dataUrl;
  } catch {
    return ABDUR_RAHMAN_SIGNATURE_SRC;
  }
}

function simpleHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SIGNATURE_TITLE_PREFIXES = new Set([
  // Religious, Madrasa & Honorific Titles (পদবী / উপাধি)
  'হাফেজ', 'হাফেয', 'হাফেজা', 'হাঃ', 'হা',
  'মাওলানা', 'মাওঃ', 'মাও', 'মৌলভী', 'মৌলভি', 'মোলভী',
  'মুফতি', 'মুফতী', 'মুফঃ',
  'ক্বারী', 'কারী', 'ক্বারি', 'কারি',
  'শাইখ', 'শায়েখ', 'শায়খ', 'আল্লামা', 'পীর', 'হযরত', 'হজরত',
  'ওস্তাদ', 'উস্তাদ', 'শিক্ষক', 'শিক্ষিকা', 'মাস্টার',
  'জিম্মাদার', 'পরিচালক', 'মুহতামিম', 'মোহতামিম', 'প্রধান', 'সহকারী',
  'সভাপতি', 'সেক্রেটারি', 'সম্পাদক', 'দায়িত্বপ্রাপ্ত', 'দায়িত্বপ্রাপ্ত', 'আদায়কারী', 'আদায়কারী',
  'আলহাজ্ব', 'আলহাজ', 'হাজী', 'হাজি', 'গাজী', 'মুন্সী', 'মুন্সি',
  'ডাঃ', 'ডঃ', 'ড', 'অধ্যক্ষ', 'প্রফেসর', 'এডভোকেট', 'অ্যাডভোকেট', 'ইঞ্জিঃ',
  'জনাব', 'মুহতারাম', 'মহোদয়', 'সাহেব', 'হুজুর', 'হুযুর',
  // Common Pre-name & Ancestral Prefixes
  'মোঃ', 'মো', 'মোহাঃ', 'মোহা', 'মোহাম্মদ', 'মুহাম্মদ', 'মুহাম্মাদ',
  'মোছাঃ', 'মোসাঃ', 'মোছাম্মৎ', 'মোসাম্মৎ', 'বেগম', 'শ্রী', 'শ্রীমতি',
  'মিস্টার', 'মিঃ', 'মিসেস', 'মিস',
  'শেখ', 'সৈয়দ', 'সৈয়দ', 'কাজী', 'মির্জা',
  // English equivalents
  'hafez', 'hafiz', 'maulana', 'mawlana', 'moulana', 'mufti', 'qari', 'kari',
  'alhaj', 'haji', 'ustad', 'ostad', 'teacher', 'director', 'jimmadar',
  'md', 'mohammad', 'muhammad', 'mohammed', 'mrs', 'mr', 'ms', 'dr', 'prof', 'sheikh', 'syed', 'kazi',
]);

const COMPOUND_GIVEN_FIRST_PARTS = new Set([
  'আব্দু', 'আব্দুর', 'আব্দুল', 'আব্দুস', 'আব্দুছ', 'আব্দ',
  'আবদুর', 'আবদুল', 'আবদুস', 'আবদুছ', 'আবদ',
  'আবু', 'আবুল', 'আবুস', 'গোলাম', 'নূর', 'নুর', 'শাহ', 'উম্মে', 'উম্মু',
  'abdu', 'abdur', 'abdul', 'abdus', 'abu', 'abul', 'golam', 'ghulam', 'noor', 'nur', 'shah', 'umme',
]);

const FALLBACK_PLACEHOLDER_LABELS = new Set([
  'দায়িত্বপ্রাপ্ত শিক্ষক',
  'দায়িত্বপ্রাপ্ত শিক্ষক',
  'জিম্মাদার',
  'মাদ্রাসা কর্তৃপক্ষ',
  'কেন্দ্র শিক্ষক',
  'স্বাক্ষর',
]);

/**
 * Extracts only the calling name (ডাক নাম) without titles/honorifics (পদবী).
 * Examples:
 * - "হাফেজ মাওঃ আব্দুর রহমান" -> "আব্দুর রহমান"
 * - "মাওঃ মোঃ মোস্তাফিজুর রহমান" -> "মোস্তাফিজুর"
 */
export function extractSignatureShortName(fullName?: string | null): string {
  const raw = String(fullName || '').trim();
  if (!raw) return 'স্বাক্ষর';
  if (FALLBACK_PLACEHOLDER_LABELS.has(raw)) return raw;

  // Remove parenthetical suffixes like "(পরিচালক)" or "(সভাপতি)"
  const withoutParens = raw.replace(/\([^)]*\)/g, ' ');
  // Normalize dots/colons used in abbreviations while keeping letters
  const tokens = withoutParens
    .replace(/[।,:;!?'"“”‘’/\\|]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, '').replace(/ঃ+$/g, '').trim())
    .filter(Boolean);

  if (tokens.length === 0) return raw;

  const isPrefixToken = (tok: string): boolean => {
    const bare = tok.replace(/[ঃ.]+$/g, '').toLowerCase();
    const withVisarga = `${bare}ঃ`;
    return SIGNATURE_TITLE_PREFIXES.has(bare) || SIGNATURE_TITLE_PREFIXES.has(withVisarga);
  };

  let startIdx = 0;
  while (startIdx < tokens.length - 1 && isPrefixToken(tokens[startIdx])) {
    startIdx++;
  }

  let endIdx = tokens.length;
  while (endIdx - startIdx > 1 && isPrefixToken(tokens[endIdx - 1])) {
    endIdx--;
  }

  const core = tokens.slice(startIdx, endIdx);
  if (core.length === 0) return tokens[tokens.length - 1] || raw;
  if (core.length === 1) return core[0];

  const firstLower = core[0].toLowerCase();
  if (COMPOUND_GIVEN_FIRST_PARTS.has(firstLower)) {
    return `${core[0]} ${core[1]}`;
  }

  return core[0];
}

/**
 * Generates an HTML signature block for A4 sheets & Fee Receipt Slips:
 * - If `name` is Shahad Al Mahmud -> embeds his uploaded Arabic handwritten signature PNG.
 * - For all other names -> renders ONLY the calling name (ডাক নাম) in the
 *   'Bengali Handwritten Signature' font (BenSenHandwriting.ttf).
 */
export function generateAutoSignatureSvgHtml(
  name: string,
  inkColor = '#0f172a',
  heightPx = 28,
  shahedImgSrc = SHAHED_SIGNATURE_SRC,
  _abdurRahmanImgSrc = ABDUR_RAHMAN_SIGNATURE_SRC
): string {
  const cleanName = String(name || '').trim() || 'স্বাক্ষর';
  const safeColor = inkColor || '#0f172a';

  if (isShahedAlMahmudName(cleanName)) {
    const imgHeight = Math.max(24, heightPx + 4);
    return `<div style="height:${heightPx}px;display:flex;align-items:flex-end;justify-content:center;overflow:visible;">
      <img src="${shahedImgSrc}" alt="শাহেদ আল মাহমুদ এর স্বাক্ষর" style="height:${imgHeight}px;width:auto;object-fit:contain;mix-blend-mode:multiply;filter:contrast(1.45);display:block;" />
    </div>`;
  }

  // Extract only the calling name (ডাক নাম) without title/honorifics (পদবী)
  const shortSigName = extractSignatureShortName(cleanName);

  // Subtle natural pen tilt & slant in Bengali Handwritten Signature font
  const seed = simpleHash(shortSigName);
  const tiltDeg = (-1.8 + (seed % 3) * 0.5).toFixed(1);
  const skewDeg = (-8 - (seed % 4)).toFixed(0);
  const fontSize = shortSigName.length > 20 ? 18 : shortSigName.length > 14 ? 20.5 : 24;

  return `<div style="height:${heightPx}px;display:flex;align-items:flex-end;justify-content:center;line-height:1.05;padding-bottom:2px;overflow:visible;">
    <span style="display:inline-block;font-family:'Bengali Handwritten Signature','BenSenHandwriting','Galada','Noto Serif Bengali',cursive;font-style:normal;font-weight:400;font-size:${fontSize}px;color:${safeColor};letter-spacing:0.01em;white-space:nowrap;transform:skewX(${skewDeg}deg) rotate(${tiltDeg}deg);padding:0 6px;-webkit-font-smoothing:antialiased;">
      ${escapeHtml(shortSigName)}
    </span>
  </div>`;
}
