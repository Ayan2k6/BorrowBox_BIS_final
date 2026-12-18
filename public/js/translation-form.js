import { api } from './api.js';
import { t, language, languages, errorMessage } from './i18n.js';
import { storedTranslations, catalogTitle, catalogDescription } from './catalog-translations.js';

const languageNames = { kk: 'Қазақша (KZ)', en: 'English (EN)', ru: 'Русский (RU)' };
function detect(value, fallback) {
  if (/[ӘәҒғҚқҢңӨөҰұҮүҺһІі]/u.test(value)) return 'kk';
  if (/[А-Яа-яЁё]/u.test(value)) return 'ru';
  if (/[A-Za-z]/u.test(value)) return 'en';
  return fallback;
}

export function translationFields(item, admin, escape) {
  const saved = storedTranslations(item);
  const source = saved.source || (item ? detect(item.description || item.title, language) : language);
  function field(lang, key) {
    if (saved[lang]?.[key] != null) return saved[lang][key];
    if (!item || lang === source) return '';
    const name = catalogTitle(item, lang);
    const description = catalogDescription(item, lang);
    // Preserve the existing curated catalog translations when editing an old example.
    if (name !== item.title || description !== item.description) return key === 'title' ? name : description;
    return '';
  }
  return `<fieldset class="stack-form"><legend>${t('translationHeading')}</legend>
    <label>${t('sourceLanguage')}<select name="source_language">${languages.map(lang => `<option value="${lang}" ${source === lang ? 'selected' : ''}>${languageNames[lang]}</option>`).join('')}</select></label>
    <label><span><input type="checkbox" name="auto_translate" ${admin ? 'checked' : ''}> ${t('translationAuto')}</span><small>${t('translationPrivacy')}</small></label>
    <details id="translation-details"><summary>${t('translationReview')}</summary>
    <div class="stack-form">${languages.map(lang => `<div class="stack-form" data-translation-language="${lang}" ${lang === source ? 'hidden' : ''}>
      <h3>${languageNames[lang]}</h3><label>${t('title')}<input name="title_${lang}" maxlength="180" value="${escape(field(lang, 'title'))}"></label>
      <label>${t('description')}<textarea name="description_${lang}" rows="3" maxlength="4000">${escape(field(lang, 'description'))}</textarea></label></div>`).join('')}
    <button type="button" id="translation-preview" class="button secondary">${t('translationPreview')}</button>
    <small>${t('translationCheck')}</small><p id="translation-status" role="status"></p></div></details></fieldset>`;
}

function sourceOf(form) { return form.elements.source_language.value; }
function collected(form) {
  const source = sourceOf(form);
  const result = { source };
  for (const lang of languages.filter(lang => lang !== source)) {
    const title = form.elements['title_' + lang].value.trim();
    const description = form.elements['description_' + lang].value.trim();
    if (title || description) result[lang] = { title, description };
  }
  return result;
}

async function fill(form) {
  const current = collected(form);
  const missing = languages.some(lang => lang !== current.source && (!current[lang]?.title || !current[lang]?.description));
  if (!missing) return current;
  const title = form.elements.title.value.trim(), description = form.elements.description.value.trim();
  const source = sourceOf(form);
  if (title.length < 3 || title.length > 90 || description.length < 15 || description.length > 1500) throw new Error('invalid_fields');
  const { translations } = await api('/api/translate-item', { method: 'POST', body: { title, description, translations: current, consent: true } });
  // A draft edited while the service is working must not receive translations of stale text.
  if (form.elements.title.value.trim() !== title || form.elements.description.value.trim() !== description || sourceOf(form) !== source) throw new Error('translation_changed');
  for (const lang of languages.filter(lang => lang !== source)) {
    for (const key of ['title', 'description']) {
      const input = form.elements[key + '_' + lang];
      if (!input.value.trim()) input.value = translations[lang]?.[key] || '';
    }
  }
  return collected(form);
}

export function bindTranslationForm(form, item) {
  let manual = Boolean(item);
  const source = form.elements.source_language;
  const updateVisibility = () => {
    for (const group of form.querySelectorAll('[data-translation-language]')) {
      group.hidden = group.dataset.translationLanguage === source.value;
      // stack-form uses display:grid, so also use the standard hidden utility.
      group.classList.toggle('hidden', group.hidden);
    }
  };
  const clear = key => {
    for (const lang of languages) form.elements[key + '_' + lang].value = '';
  };
  source.addEventListener('change', () => { manual = true; clear('title'); clear('description'); updateVisibility(); });
  form.addEventListener('input', event => {
    const key = event.target.name;
    if (!['title', 'description'].includes(key)) return;
    if (!manual) {
      const detected = detect(form.elements.description.value || form.elements.title.value, language);
      if (source.value !== detected) { source.value = detected; clear('title'); clear('description'); updateVisibility(); }
    }
    clear(key);
  });
  const preview = form.querySelector('#translation-preview');
  preview.addEventListener('click', async () => {
    const status = form.querySelector('#translation-status');
    if (!form.elements.auto_translate.checked) { status.textContent = t('translationConsent'); return; }
    const submit = form.querySelector('[type="submit"]');
    preview.disabled = true; submit.disabled = true; status.textContent = t('translationWorking');
    try { await fill(form); status.textContent = t('translationCheck'); }
    catch (error) { status.textContent = errorMessage(error.message); }
    finally { preview.disabled = false; submit.disabled = false; }
  });
  updateVisibility();
}

export async function prepareTranslations(form, body) {
  if (form.elements.auto_translate.checked) {
    form.querySelector('#translation-preview').disabled = true;
    try { body.translations = await fill(form); }
    catch (error) { form.querySelector('#translation-details').open = true; throw error; }
    finally { form.querySelector('#translation-preview').disabled = false; }
  } else body.translations = collected(form);
  delete body.source_language;
  delete body.auto_translate;
  for (const lang of languages) {
    delete body['title_' + lang];
    delete body['description_' + lang];
  }
}
