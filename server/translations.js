import { HttpError, text } from './http.js';

const languages = ['kk', 'en', 'ru'];
const sourceDescription = 'Традиционный казахский двухструнный музыкальный инструмент. Подходит для обучения, самостоятельных репетиций и студенческих мероприятий. Доступен бесплатно для студентов КБТУ. Просьба бережно обращаться с инструментом и возвращать его вовремя.';
export const dombra = {
  title: 'Домбыра',
  description: sourceDescription,
  translations: {
    source: 'ru',
    kk: { title: 'Домбыра', description: 'Қазақтың дәстүрлі екі ішекті музыкалық аспабы. Үйренуге, жеке дайындалуға және студенттік іс-шараларға арналған. ҚБТУ студенттері аспапты тегін пайдалана алады. Аспапты ұқыпты ұстап, уақытында қайтарыңыз.' },
    en: { title: 'Dombra', description: 'A traditional Kazakh two-stringed musical instrument. Suitable for learning, individual practice and student events. Available free of charge to KBTU students. Please handle the instrument with care and return it on time.' },
  },
};

function optional(value, max) {
  if (value === undefined || value === '') return '';
  return text(value, 1, max);
}

function normalized(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !languages.includes(value.source)) throw new HttpError(400, 'invalid_fields');
  const result = { source: value.source };
  for (const lang of languages) {
    if (lang === value.source || value[lang] === undefined) continue;
    const entry = value[lang];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new HttpError(400, 'invalid_fields');
    const title = optional(entry.title, 180);
    const description = optional(entry.description, 4000);
    if (title || description) result[lang] = { ...(title ? { title } : {}), ...(description ? { description } : {}) };
  }
  return result;
}

// A stock-only edit keeps translations; changing the original without replacement removes stale translations.
export function translationInput(value, item, existing) {
  if (value !== undefined) return JSON.stringify(normalized(value));
  if (existing && existing.title === item.title && existing.description === item.description) return existing.translations_json || '{}';
  return '{}';
}

// Limit each query to the provider's 500-byte cap without truncating long descriptions.
export function chunks(value) {
  const result = [];
  let rest = value;
  while (Buffer.byteLength(rest, 'utf8') > 475) {
    let part = '';
    for (const char of rest) {
      if (Buffer.byteLength(part + char, 'utf8') > 475) break;
      part += char;
    }
    const sentence = Math.max(part.lastIndexOf('. '), part.lastIndexOf('! '), part.lastIndexOf('? '));
    const space = part.lastIndexOf(' ');
    const end = sentence > part.length / 2 ? sentence + 1 : space > part.length / 2 ? space : part.length;
    result.push(rest.slice(0, end).trim());
    rest = rest.slice(end).trimStart();
  }
  if (rest.trim()) result.push(rest.trim());
  return result;
}

function decode(value) {
  return value.replace(/&(?:amp|quot|apos|lt|gt|#\d+|#x[\da-f]+);/gi, entity => {
    const named = { '&amp;': '&', '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>' };
    if (named[entity]) return named[entity];
    const point = entity[2]?.toLowerCase() === 'x' ? parseInt(entity.slice(3, -1), 16) : Number(entity.slice(2, -1));
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : entity;
  });
}

export async function translateDraft(draft, { budget = { day: '', chars: 0 }, fetchImpl = fetch } = {}) {
  const title = text(draft.title, 3, 90);
  const description = text(draft.description, 15, 1500);
  const result = normalized(draft.translations);
  const source = result.source;
  const tasks = [];
  for (const target of languages) {
    if (target === source) continue;
    const entry = result[target] ?? (result[target] = {});
    for (const [field, value] of [['title', title], ['description', description]]) {
      if (!entry[field]) tasks.push({ target, entry, field, parts: chunks(value) });
    }
  }
  if (!tasks.length) return result;
  const chars = tasks.reduce((sum, task) => sum + task.parts.reduce((n, value) => n + value.length, 0), 0);
  const day = new Date().toISOString().slice(0, 10);
  if (budget.day !== day) Object.assign(budget, { day, chars: 0 });
  if (budget.chars + chars > 4800) throw new HttpError(429, 'translation_limit');
  budget.chars += chars;
  const signal = AbortSignal.timeout(20000);
  try {
    await Promise.all(tasks.map(async task => {
      const parts = [];
      for (const part of task.parts) {
        const url = new URL('https://api.mymemory.translated.net/get');
        url.search = new URLSearchParams({ q: part, langpair: source + '|' + task.target, mt: '1' }).toString();
        const response = await fetchImpl(url, { signal, redirect: 'error', headers: { Accept: 'application/json' } });
        const data = response.ok ? await response.json() : null;
        const translated = data?.responseData?.translatedText;
        if (Number(data?.responseStatus) !== 200 || data.quotaFinished || data.mtLangSupported === false || typeof translated !== 'string' || !translated.trim()) throw new Error('Translation unavailable');
        parts.push(decode(translated.trim()));
      }
      task.entry[task.field] = parts.join(' ');
    }));
    return normalized(result);
  } catch {
    throw new HttpError(503, 'translation_failed');
  }
}
