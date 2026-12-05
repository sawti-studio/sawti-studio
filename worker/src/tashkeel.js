/* Targeted marking of words that have more than one reading.
 *
 * The owner listened to a plain take and heard one wrong word: «أقرأ» came out
 * as «أقر» because the final hamza is not voiced. Blanket diacritization made
 * things worse, so this pass is deliberately narrow: a word list plus rules,
 * no model call, nothing that can fail or cost anything. A word not in the list
 * is left exactly as the user wrote it.
 */

/* Words whose final hamza (or internal hamza) changes the reading. Keyed by the
   bare spelling; values are the certain reading. */
const WORDS = {
  // hamza on alif, final position — the family the owner reported
  'أقرأ': 'أَقْرَأُ',
  'يقرأ': 'يَقْرَأُ',
  'تقرأ': 'تَقْرَأُ',
  'نقرأ': 'نَقْرَأُ',
  'اقرأ': 'اِقْرَأْ',
  'قرأ': 'قَرَأَ',
  'قرأت': 'قَرَأْتُ',
  'قرأوا': 'قَرَأُوا',
  'يبدأ': 'يَبْدَأُ',
  'تبدأ': 'تَبْدَأُ',
  'نبدأ': 'نَبْدَأُ',
  'أبدأ': 'أَبْدَأُ',
  'بدأ': 'بَدَأَ',
  'بدأت': 'بَدَأَتْ',
  'ملجأ': 'مَلْجَأ',
  'مبدأ': 'مَبْدَأ',
  'مبتدأ': 'مُبْتَدَأ',
  'منشأ': 'مَنْشَأ',
  'مرفأ': 'مَرْفَأ',
  'مرأى': 'مَرْأَى',
  'مخبأ': 'مَخْبَأ',
  'مدفأ': 'مِدْفَأ',
  'جزأ': 'جَزَّأَ',
  'يجرؤ': 'يَجْرُؤُ',
  'جرؤ': 'جَرُؤَ',
  'امرؤ': 'امْرُؤ',
  'امرأة': 'امْرَأَة',
  'شيئاً': 'شَيْئًا',
  'شيء': 'شَيْء',
  'مسؤول': 'مَسْؤُول',
  'مسؤولية': 'مَسْؤُولِيَّة',
  'رؤية': 'رُؤْيَة',
  'رؤوف': 'رَؤُوف',
  'مؤمن': 'مُؤْمِن',
  'مؤسسة': 'مُؤَسَّسَة',
  'بؤس': 'بُؤْس'
};

/* Years are the one number class the engine gets wrong: 2026 comes out «26».
   Only four-digit years in this range are spelled out, nothing else. */
const ONES = ['صفر', 'واحد', 'اتنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة'];
const TEENS = ['عشرة', 'حداشر', 'اتناشر', 'تلاتاشر', 'أربعتاشر', 'خمستاشر', 'ستاشر', 'سبعتاشر', 'تمنتاشر', 'تسعتاشر'];
const TENS = ['', '', 'عشرين', 'تلاتين', 'أربعين', 'خمسين', 'ستين', 'سبعين', 'تمنين', 'تسعين'];
const HUNDREDS = ['', 'مية', 'ميتين', 'تلتمية', 'ربعمية', 'خمسمية', 'ستمية', 'سبعمية', 'تمنمبية', 'تسعمية'];

function under100(n) {
  if (n < 10) return ONES[n];
  if (n < 20) return TEENS[n - 10];
  const t = Math.floor(n / 10), o = n % 10;
  return o ? ONES[o] + ' و' + TENS[t] : TENS[t];
}

function under1000(n) {
  if (n < 100) return under100(n);
  const h = Math.floor(n / 100), rest = n % 100;
  return rest ? HUNDREDS[h] + ' و' + under100(rest) : HUNDREDS[h];
}

/* 1999 -> ألف وتسعمية وتسعة وتسعين ; 2026 -> ألفين وستة وعشرين */
export function spellYear(y) {
  const n = Number(y);
  if (!Number.isInteger(n) || n < 1900 || n > 2099) return null;
  const th = Math.floor(n / 1000);
  const rest = n % 1000;
  let out = th === 1 ? 'ألف' : th === 2 ? 'ألفين' : ONES[th] + ' آلاف';
  if (rest) out += ' و' + under1000(rest);
  return out;
}

const WORD_RE = /[\u0621-\u064A\u0670-\u06D3\u064B-\u0652]+/g;

/* Replace only listed words, and only when the surrounding text is untouched.
   Diacritics already written by the user are preserved: a word that arrives
   marked is never rewritten. */
export function markAmbiguous(text) {
  const src = String(text || '');
  return src.replace(WORD_RE, (word) => {
    if (/[\u064B-\u0652]/.test(word)) return word; // already marked by the writer
    const hit = WORDS[word];
    return hit || word;
  });
}

/* Years first, then the word pass, so «في 2026» is read as a year and not as
   the number 26. Everything else is left alone. */
export function tuneForEngine(text) {
  const src = String(text || '');
  const withYears = src.replace(/(^|[^\d])(1[9]\d{2}|20\d{2})(?![\d:])/g, (m, pre, y) => {
    const spelled = spellYear(y);
    return spelled ? pre + spelled : m;
  });
  return markAmbiguous(withYears);
}
