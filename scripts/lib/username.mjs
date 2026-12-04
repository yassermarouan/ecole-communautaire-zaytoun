const ARABIC_CHAR_MAP = {
  '\u0627': 'a', // ا
  '\u0623': 'a', // أ
  '\u0625': 'i', // إ
  '\u0622': 'a', // آ
  '\u0671': 'a', // ٱ
  '\u0628': 'b', // ب
  '\u062a': 't', // ت
  '\u062b': 'th', // ث
  '\u062c': 'j', // ج
  '\u062d': 'h', // ح
  '\u062e': 'kh', // خ
  '\u062f': 'd', // د
  '\u0630': 'dh', // ذ
  '\u0631': 'r', // ر
  '\u0632': 'z', // ز
  '\u0633': 's', // س
  '\u0634': 'ch', // ش
  '\u0635': 's', // ص
  '\u0636': 'd', // ض
  '\u0637': 't', // ط
  '\u0638': 'z', // ظ
  '\u0639': 'a', // ع
  '\u063a': 'gh', // غ
  '\u0641': 'f', // ف
  '\u0642': 'q', // ق
  '\u0643': 'k', // ك
  '\u0644': 'l', // ل
  '\u0645': 'm', // م
  '\u0646': 'n', // ن
  '\u0647': 'h', // ه
  '\u0629': 'a', // ة
  '\u0648': 'ou', // و
  '\u0624': 'ou', // ؤ
  '\u064a': 'i', // ي
  '\u0649': 'a', // ى
  '\u0626': 'i', // ئ
  '\u0621': '', // ء
  '\u0640': '', // ـ
};

const WORD_OVERRIDES = {
  'محمد': 'mohammed',
  'أحمد': 'ahmed',
  'احمد': 'ahmed',
  'عبد': 'abd',
  'الله': 'allah',
  'فاطمة': 'fatima',
  'الزهراء': 'zahra',
  'يوسف': 'youssef',
  'العلوي': 'alaoui',
  'الإدريسي': 'idrissi',
  'الادريسي': 'idrissi',
  'العربي': 'el_arbi',
  'حمدون': 'hamdoun',
  'سعيد': 'said',
  'بوشنو': 'bouchnou',
  'طارق': 'tarik',
  'بوزيان': 'bouzian',
  'علي': 'ali',
  'بنعبورة': 'benaaboura',
  'ميمون': 'mimoun',
  'امغيل': 'amghil',
};

/**
 * Converts Arabic or accented Latin names into clean lowercase ASCII words joined by underscores.
 */
export function transliterateToUsernameBase(input) {
  const raw = String(input ?? '').trim();
  if (!raw) return '';

  // Remove Arabic diacritics (tashkeel), normalize Arabic NFC for word lookup, and strip Latin accents safely
  const stripped = raw
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .normalize('NFC');

  const tokens = stripped.split(/[\s/.-]+/).filter(Boolean);
  const outTokens = [];

  for (const token of tokens) {
    if (WORD_OVERRIDES[token]) {
      outTokens.push(WORD_OVERRIDES[token]);
      continue;
    }
    const decomposed = token.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
    if (WORD_OVERRIDES[decomposed]) {
      outTokens.push(WORD_OVERRIDES[decomposed]);
      continue;
    }
    let converted = '';
    for (const ch of decomposed) {
      if (Object.prototype.hasOwnProperty.call(ARABIC_CHAR_MAP, ch)) {
        converted += ARABIC_CHAR_MAP[ch];
      } else if (/[a-zA-Z0-9]/.test(ch)) {
        converted += ch.toLowerCase();
      } else if (ch === '_') {
        converted += '_';
      }
    }
    if (converted) outTokens.push(converted);
  }

  return outTokens
    .join('_')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Generates a unique lowercase Latin username with underscore separation and collision suffixing.
 */
export function buildUniqueUsername({
  fullNameFr,
  fullNameAr,
  fallbackCode,
  existingUsernames,
}) {
  let base = transliterateToUsernameBase(fullNameFr);
  if (base.length < 3) {
    base = transliterateToUsernameBase(fullNameAr);
  }
  if (base.length < 3) {
    base = transliterateToUsernameBase(fallbackCode || 'parent_zaytoun');
  }
  if (base.length < 3) {
    base = `${base}_parent`;
  }

  let candidate = base;
  let counter = 2;
  while (existingUsernames.has(candidate)) {
    candidate = `${base}_${counter}`;
    counter += 1;
  }
  existingUsernames.add(candidate);
  return candidate;
}

/**
 * Maps Excel class code (e.g. "1APG-1" .. "6APG-2") to exact DB level number and class section ("A" | "B").
 * Preserves original class assignments strictly without redistribution.
 */
export function parseOriginalClassAssignment(classCode, classNumber) {
  const code = String(classCode ?? '').trim().toUpperCase();
  const match = code.match(/^([1-6])APG-([12])$/);
  if (!match) {
    throw new Error(`Code de classe original invalide : "${classCode}"`);
  }
  const levelNumber = Number(match[1]);
  const parsedClassNum = Number(match[2]);
  if (classNumber != null && Number(classNumber) !== parsedClassNum) {
    throw new Error(
      `Incohérence de numéro de classe pour "${code}" : attendu ${parsedClassNum}, reçu ${classNumber}`
    );
  }
  return {
    levelNumber,
    classNumber: parsedClassNum,
    section: parsedClassNum === 1 ? 'A' : 'B',
    originalClassCode: code,
  };
}
