/* Azure AI Speech (neural TTS) adapter.

   Off until the owner's Azure account lands. Two things must both be true:
     1. Worker secrets AZURE_SPEECH_KEY + AZURE_SPEECH_REGION are set.
     2. The database setting `azure_enabled` is '1'.
   Until then readiness() reports the engine as not ready and nothing routes to it.

   Voice short names come from the live Azure voice list (16 Arabic locales,
   32 neural voices as of Dec 2026). provider_voice_id on a library voice holds
   the short name, e.g. ar-EG-SalmaNeural. */

export const AZURE_LOCALES = [
  { locale: 'ar-EG', dialect: 'eg', country: 'مصر', countryEn: 'Egypt' },
  { locale: 'ar-SA', dialect: 'sa', country: 'السعودية', countryEn: 'Saudi Arabia' },
  { locale: 'ar-AE', dialect: 'ae', country: 'الإمارات', countryEn: 'UAE' },
  { locale: 'ar-KW', dialect: 'kw', country: 'الكويت', countryEn: 'Kuwait' },
  { locale: 'ar-QA', dialect: 'qa', country: 'قطر', countryEn: 'Qatar' },
  { locale: 'ar-BH', dialect: 'bh', country: 'البحرين', countryEn: 'Bahrain' },
  { locale: 'ar-OM', dialect: 'om', country: 'عمان', countryEn: 'Oman' },
  { locale: 'ar-JO', dialect: 'jo', country: 'الأردن', countryEn: 'Jordan' },
  { locale: 'ar-LB', dialect: 'lb', country: 'لبنان', countryEn: 'Lebanon' },
  { locale: 'ar-SY', dialect: 'sy', country: 'سوريا', countryEn: 'Syria' },
  { locale: 'ar-IQ', dialect: 'iq', country: 'العراق', countryEn: 'Iraq' },
  { locale: 'ar-YE', dialect: 'ye', country: 'اليمن', countryEn: 'Yemen' },
  { locale: 'ar-LY', dialect: 'ly', country: 'ليبيا', countryEn: 'Libya' },
  { locale: 'ar-TN', dialect: 'tn', country: 'تونس', countryEn: 'Tunisia' },
  { locale: 'ar-DZ', dialect: 'dz', country: 'الجزائر', countryEn: 'Algeria' },
  { locale: 'ar-MA', dialect: 'ma', country: 'المغرب', countryEn: 'Morocco' }
];

/* live list, speech.platform.bing.com voices/list, 5 Dec 2026 */
export const AZURE_VOICES = [
  ['ar-EG', 'ar-EG-SalmaNeural', 'female', 'سلمى'], ['ar-EG', 'ar-EG-ShakirNeural', 'male', 'شاكر'],
  ['ar-SA', 'ar-SA-ZariyahNeural', 'female', 'زارية'], ['ar-SA', 'ar-SA-HamedNeural', 'male', 'حامد'],
  ['ar-AE', 'ar-AE-FatimaNeural', 'female', 'فاطمة'], ['ar-AE', 'ar-AE-HamdanNeural', 'male', 'حمدان'],
  ['ar-KW', 'ar-KW-NouraNeural', 'female', 'نورة'], ['ar-KW', 'ar-KW-FahedNeural', 'male', 'فهد'],
  ['ar-QA', 'ar-QA-AmalNeural', 'female', 'أمل'], ['ar-QA', 'ar-QA-MoazNeural', 'male', 'معاذ'],
  ['ar-BH', 'ar-BH-LailaNeural', 'female', 'ليلى'], ['ar-BH', 'ar-BH-AliNeural', 'male', 'علي'],
  ['ar-OM', 'ar-OM-AyshaNeural', 'female', 'عائشة'], ['ar-OM', 'ar-OM-AbdullahNeural', 'male', 'عبدالله'],
  ['ar-JO', 'ar-JO-SanaNeural', 'female', 'سناء'], ['ar-JO', 'ar-JO-TaimNeural', 'male', 'تيم'],
  ['ar-LB', 'ar-LB-LaylaNeural', 'female', 'ليلى'], ['ar-LB', 'ar-LB-RamiNeural', 'male', 'رامي'],
  ['ar-SY', 'ar-SY-AmanyNeural', 'female', 'أماني'], ['ar-SY', 'ar-SY-LaithNeural', 'male', 'ليث'],
  ['ar-IQ', 'ar-IQ-RanaNeural', 'female', 'رنا'], ['ar-IQ', 'ar-IQ-BasselNeural', 'male', 'باسل'],
  ['ar-YE', 'ar-YE-MaryamNeural', 'female', 'مريم'], ['ar-YE', 'ar-YE-SalehNeural', 'male', 'صالح'],
  ['ar-LY', 'ar-LY-ImanNeural', 'female', 'إيمان'], ['ar-LY', 'ar-LY-OmarNeural', 'male', 'عمر'],
  ['ar-TN', 'ar-TN-ReemNeural', 'female', 'ريم'], ['ar-TN', 'ar-TN-HediNeural', 'male', 'هادي'],
  ['ar-DZ', 'ar-DZ-AminaNeural', 'female', 'أمينة'], ['ar-DZ', 'ar-DZ-IsmaelNeural', 'male', 'إسماعيل'],
  ['ar-MA', 'ar-MA-MounaNeural', 'female', 'منى'], ['ar-MA', 'ar-MA-JamalNeural', 'male', 'جمال']
];

export function localeForDialect(dialect) {
  const hit = AZURE_LOCALES.find(l => l.dialect === dialect);
  return hit ? hit.locale : 'ar-EG';
}

export function azureReady(env, flagOn) {
  return !!(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION && flagOn);
}

function esc(t) {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function pct(v) {
  const n = Math.round((Number(v || 1) - 1) * 100);
  return (n >= 0 ? '+' : '') + n + '%';
}

export async function azureTts(env, { text, voice, delivery }) {
  const short = voice.provider_voice_id || '';
  if (!short) throw new Error('صوت أزور بدون اسم صوت');
  const locale = short.split('-').slice(0, 2).join('-');
  const d = delivery || { speed: 1, pitch: 1 };
  const ssml = `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${locale}'>`
    + `<voice name='${short}'><prosody rate='${pct(d.speed)}' pitch='${pct(d.pitch)}'>${esc(text)}</prosody></voice></speak>`;
  const url = `https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'VelaVoiceStudio'
    },
    body: ssml
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    const err = new Error(`Azure TTS ${res.status}: ${String(t).slice(0, 200)}`);
    err.provider = 'azure';
    err.status = res.status;
    if (res.status === 429) err.code = 'provider_limit';
    if (res.status === 401 || res.status === 403) err.code = 'provider_auth';
    throw err;
  }
  return { bytes: new Uint8Array(await res.arrayBuffer()), contentType: 'audio/mpeg' };
}

/* One preview line per locale, so a Saudi voice does not audition with an
   Egyptian sentence. Kept short: previews are cached once and reused forever. */
export const AZURE_PREVIEW_LINES = {
  'ar-EG': 'أهلاً بيك في ڤيلا فويس ستوديو، هنا بنحوّل كلامك لصوت حقيقي.',
  'ar-SA': 'حياك الله في ڤيلا فويس ستوديو، هنا نحوّل كلامك إلى صوت واضح.',
  'ar-AE': 'مرحبا بك في ڤيلا فويس ستوديو، هنيحوّل كلامك إلى صوت حقيقي.',
  'ar-KW': 'هلا بك في ڤيلا فويس ستوديو، هنا نحول كلامك إلى صوت واضح.',
  'ar-QA': 'أهلاً بك في ڤيلا فويس ستوديو، هنا نحول كلامك إلى صوت واضح.',
  'ar-BH': 'أهلاً بك في ڤيلا فويس ستوديو، هنا نحول كلامك إلى صوت واضح.',
  'ar-OM': 'أهلاً بك في ڤيلا فويس ستوديو، هنا نحول كلامك إلى صوت واضح.',
  'ar-JO': 'أهلاً فيك بڤيلا فويس ستوديو، هون منحوّل حكيك لصوت واضح.',
  'ar-LB': 'أهلاً فيك بڤيلا فويس ستوديو، هون منحوّل حكيك لصوت واضح.',
  'ar-SY': 'أهلاً فيك بڤيلا فويس ستوديو، هون منحوّل حكيك لصوت واضح.',
  'ar-IQ': 'أهلاً بيك بڤيلا فويس ستوديو، هنا نحول كلامك لصوت واضح.',
  'ar-YE': 'أهلاً بك في ڤيلا فويس ستوديو، هنا نحول كلامك إلى صوت واضح.',
  'ar-LY': 'أهلاً بيك في ڤيلا فويس ستوديو، هنا نحوّلو كلامك لصوت واضح.',
  'ar-TN': 'أهلاً بيك في ڤيلا فويس ستوديو، هنا نحوّلو كلامك لصوت واضح.',
  'ar-DZ': 'أهلاً بيك في ڤيلا فويس ستوديو، هنا نحوّلو كلامك لصوت واضح.',
  'ar-MA': 'أهلاً بيك في ڤيلا فويس ستوديو، هنا كتحوّل الكلام ديالك لصوت واضح.'
};
