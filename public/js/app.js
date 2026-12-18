import { api } from './api.js';
import { language, languages, locale, setLanguage, t, errorMessage, localized, itemTitle, itemDescription } from './i18n.js';
import { icon } from './icons.js';
import { createLendingUI } from './lending-ui.js';
import { createWishlistUI } from './wishlist-ui.js';
import { translationFields, bindTranslationForm, prepareTranslations } from './translation-form.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const state = { user: null, meta: null, items: [], total: 0, page: 1, view: 'campus', heroItems: [],
  q: '', category: '', location: '', condition: '', format: '', sort: 'newest', searchVersion: 0 };
let toastTimer;
let searchTimer;
let lastFocus;

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const attr = escape;
const option = (value, label, selected) => `<option value="${attr(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${escape(label)}</option>`;
const button = (label, action, className = 'button', extra = '') => `<button type="button" class="${className}" data-action="${action}" ${extra}>${label}</button>`;
const categoryName = item => localized(item, 'category');
const locationName = item => localized(item, 'location');
const languageLabels = { kk: 'KZ', en: 'EN', ru: 'RU' };
const lending = createLendingUI({ state, escape, button, openDialog, closeDialog, toast, render, itemDialog, authDialog });
const wishlist = createWishlistUI({ state, escape, option, button, authDialog, openDialog, closeDialog, toast });

function toast(message) {
  const element = document.querySelector('#toast');
  element.textContent = message;
  element.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => element.classList.remove('visible'), 4000);
}

function header() {
  return `<header class="site-header"><div class="header-inner">
    <a class="brand" href="#campus" aria-label="Ortaq Söre"><span class="brand-mark" aria-hidden="true"><img class="kbtu-logo" src="/assets/kbtu-mark.png" alt=""></span><span>Ortaq<span class="brand-light"> Söre</span><small>${t('tagline')}</small></span></a>
    <nav aria-label="${t('mainNav')}">
      ${[['campus', 'campusCatalog'], ['giveaways', 'giveawayCatalog'], ['explore', 'studentCatalog'], ...(state.user ? [['bookings', 'bookings']] : []), ['wishlist', 'wishlist'], ['support', 'support'], ...(state.user?.role === 'admin' ? [['admin', 'admin']] : [])].map(([route, key]) => `<a href="#${route}" class="nav-link ${state.view === route ? 'selected' : ''}" ${state.view === route ? 'aria-current="page"' : ''}>${t(key)}${route === 'notifications' ? '<span id="notification-count"></span>' : ''}</a>`).join('')}
    </nav>
    <div class="header-actions"><label class="language-select"><span class="sr-only">${t('language')}</span><select id="language" aria-label="${t('language')}">${languages.map(code => option(code, languageLabels[code], language)).join('')}</select></label>
      <details class="account-menu"><summary class="button ghost account">${icon('user')}<span>${escape(state.user?.name.split(' ')[0] || t('accountMenu'))}</span><span id="notification-count"></span></summary><div class="account-links">
        ${state.user ? button(t('profile'), 'profile', 'text-button') : button(t('login'), 'login', 'text-button')}
        ${[['mine', 'mine'], ['saved', 'saved'], ...(state.user ? [['notifications', 'notifications']] : [])].map(([route, key]) => `<a href="#${route}" ${state.view === route ? 'aria-current="page"' : ''}>${t(key)}</a>`).join('')}
      </div></details>
      ${button(`${icon('plus')}${t(state.user?.role === 'admin' ? 'campusAdd' : 'submitListing')}`, 'new', 'button primary lend-button')}
    </div>
  </div></header>`;
}

function footer() {
  return `<footer class="site-footer"><div class="footer-identity"><div class="footer-university"><img class="kbtu-logo" src="/assets/kbtu-mark.png" alt="Kazakh-British Technical University" loading="lazy"></div><a class="footer-brand" href="#campus">${icon('box')} Ortaq Söre</a><p>${t('footerText')}</p></div>
    <div class="footer-end"><a href="#about">${t('about')}</a><p>${t('team')}</p>${state.meta?.features.demo_accounts ? `<small>${t('sample')}</small>` : ''}</div></footer>`;
}

function hero() {
  const photos = state.heroItems.filter(item => item.photo_url).slice(0, 3);
  return `<section class="hero campus-hero" aria-labelledby="hero-title"><div class="hero-copy">
    <p class="eyebrow"><span class="dot"></span>${t('eyebrow')}</p><h1 id="hero-title">${t('heroTitle')}</h1>
    <p class="hero-description">${t('heroText')}</p><div class="hero-actions">
      <a class="button primary" href="#collection">${t('heroButton')}${icon('arrow')}</a>
      <a class="button secondary" href="#explore">${t('studentCatalog')}</a></div>
    <p class="campus-free">${icon('check')}${t('heroNote')}</p></div>
    <div class="campus-showcase" aria-label="${t('heroCard')}">
      ${photos.map((item, index) => `<figure class="showcase-photo showcase-${index}"><img src="${attr(item.photo_url)}" alt="${attr(itemTitle(item))}"><figcaption>${escape(itemTitle(item).replace(/^(?:Пример|Example|Үлгі) · /, ''))}</figcaption></figure>`).join('')}
      ${photos.length ? '' : `<div class="showcase-empty">${icon('box')}<h2>${t('campusCatalog')}</h2></div>`}
    </div></section><section class="campus-steps" aria-label="${t('about')}"><h2>${t('about')}</h2><div class="campus-steps-grid">
      ${[1, 2, 3].map((n, index) => `<article>${icon(['search','clock','check'][index])}<div><h3>${t('step' + n)}</h3><p>${t('step' + n + 'Text')}</p></div></article>`).join('')}
    </div></section>`;
}

function searchBar() {
  return `<form class="search-form" id="search-form" role="search">${icon('search')}<input id="search" name="q" type="search" maxlength="100" aria-label="${t('search')}" placeholder="${t('searchPlaceholder')}" value="${attr(state.q)}"><button class="button primary" type="submit">${t('search')}</button></form>`;
}

function filters() {
  return `<aside class="filter-panel"><h3>${icon('sliders')}${t('filters')}</h3>
    <label for="location-filter">${t('location')}</label><select id="location-filter" data-filter="location">${option('', t('allLocations'), state.location)}${state.meta.locations.map(row => option(row.id, localized(row), state.location)).join('')}</select>
    <label for="condition-filter">${t('condition')}</label><select id="condition-filter" data-filter="condition">${option('', t('allConditions'), state.condition)}${state.meta.conditions.filter(value => state.view !== 'explore' || value !== 'new').map(value => option(value, t(value), state.condition)).join('')}</select>
    ${state.view === 'campus' ? `<label for="format-filter">${t('stockFormat')}</label><select id="format-filter" data-filter="format">${option('', t('allFormats'), state.format)}${option('loan', t('formatLoan'), state.format)}${option('on_site', t('formatOnSite'), state.format)}${option('giveaway', t('formatGiveaway'), state.format)}</select>` : ''}
    ${button(t('reset'), 'reset', 'text-button reset-button')}
    <div class="sharing-note">${icon('leaf')}<h4>${t('heroNote')}</h4><p>${t('footerText')}</p></div></aside>`;
}

function catalog() {
  const scope = state.view;
  const title = scope === 'mine' ? 'mineTitle' : scope === 'saved' ? 'savedTitle' : scope === 'campus' ? 'campusCatalog' : scope === 'giveaways' ? 'giveawayCatalog' : 'studentCatalog';
  const subtitle = scope === 'mine' ? 'mineText' : scope === 'saved' ? 'savedText' : scope === 'campus' ? 'campusCatalogText' : scope === 'giveaways' ? 'giveawayCatalogText' : 'studentCatalogText';
  return `${scope === 'campus' ? hero() : ''}<section id="collection" class="collection ${scope !== 'campus' ? 'inner-collection' : ''}">
    <div class="section-heading"><div><p class="eyebrow section-kicker">ORTAQ SÖRE / ${t('collectionLabel')}</p><h2>${t(title)}</h2><p>${t(subtitle)}</p></div>${scope === 'mine' ? button(`${icon('plus')}${t('lend')}`, 'new', 'button primary') : ''}</div>
    ${scope === 'campus' && state.heroItems.some(item => item.title.startsWith('Пример · ')) ? `<p class="sample-notice">${t('sampleStock')}</p>` : ''}
    ${searchBar()}<div class="category-tabs" aria-label="${t('category')}">
      ${button(`${icon('box')}${t('all')}`, 'category', `category-tab ${!state.category ? 'active' : ''}`, 'data-id="" aria-pressed="' + !state.category + '"')}
      ${state.meta.categories.map(category => button(`${icon(category.slug)}${escape(localized(category))}`, 'category', `category-tab ${String(category.id) === state.category ? 'active' : ''}`, `data-id="${category.id}" aria-pressed="${String(category.id) === state.category}"`)).join('')}
    </div><div id="search-facets"></div>
    <div class="catalog-layout">${filters()}<div class="catalog-main"><div class="results-toolbar"><span id="result-count" role="status" aria-live="polite"></span><label>${t('sort')}<select data-filter="sort" aria-label="${t('sort')}">${option('newest', t('newest'), state.sort)}${option('title', t('alphabetical'), state.sort)}</select></label></div>
      <div id="items" class="item-grid" aria-busy="true"></div><div id="pagination" class="pagination"></div></div></div></section>`;
}

function card(item) {
  const image = item.photo_url || `/assets/${item.art}.svg`;
  const title = itemTitle(item);
  const publication = item.publication_status;
  return `<article class="item-card ${!item.active ? 'item-paused' : ''}"><div class="card-image art-${attr(item.category_slug)}"><a href="#item-${item.id}" data-action="detail" data-id="${item.id}" aria-label="${attr(`${t('view')}: ${title}`)}"><img src="${attr(image)}" alt="${attr(title)}" loading="lazy"></a>
    ${button(icon('heart', item.saved ? 'filled' : ''), 'favorite', `save-button ${item.saved ? 'is-saved' : ''}`, `data-id="${item.id}" aria-label="${attr(t(item.saved ? 'unsave' : 'save'))}" aria-pressed="${item.saved}"`)}
    <span class="condition-pill">${t(item.condition)}</span></div><div class="card-body"><div class="card-category">${escape(categoryName(item))}${publication !== 'approved' ? `<span>${t('listing_' + publication)}</span>` : !item.active ? `<span>${t('paused')}</span>` : ''}</div>
    <h3><a href="#item-${item.id}" data-action="detail" data-id="${item.id}">${escape(title)}</a></h3><p class="card-location">${icon('pin')}${escape(locationName(item))}</p>
    ${item.channel === 'campus' ? `<div class="stock-line"><span>${t('stockTotal', { count: item.quantity })}</span><strong>${t('stockAvailable', { count: item.available_now ?? 0 })}</strong></div>` : ''}<div class="card-bottom"><span class="free-text">${t('free')}</span><span>${item.format === 'giveaway' ? t('formatGiveaway') : item.format === 'on_site' ? t('formatOnSite') : t('days', { count: item.max_days })}</span></div>
    ${state.view === 'mine' && item.channel !== 'campus' ? `${item.publication_reason ? `<p class="muted">${escape(item.publication_reason)}</p>` : ''}<div class="owner-controls">${button(t('edit'), 'edit', 'text-button', `data-id="${item.id}"`)}${publication === 'approved' ? button(t(item.active ? 'pause' : 'restore'), 'toggle-active', 'text-button', `data-id="${item.id}"`) : ''}</div>` : ''}</div></article>`;
}

function renderItems() {
  const element = document.querySelector('#items');
  if (!element) return;
  element.setAttribute('aria-busy', 'false');
  document.querySelector('#result-count').textContent = t(state.total === 1 ? 'oneResult' : 'results', { count: state.total });
  element.innerHTML = state.items.length ? state.items.map(card).join('') : `<div class="empty-state">${icon('box')}<h3>${t('emptyTitle')}</h3><p>${t('emptyText')}</p>${button(t('reset'), 'reset', 'button secondary')}</div>`;
  const pages = Math.max(1, Math.ceil(state.total / 8));
  document.querySelector('#pagination').innerHTML = pages > 1 ? `${button(t('previous'), 'previous', 'button secondary', state.page <= 1 ? 'disabled' : '')}<span>${t('page', { page: state.page, pages })}</span>${button(t('next'), 'next', 'button secondary', state.page >= pages ? 'disabled' : '')}` : '';
}

async function loadItems() {
  const version = ++state.searchVersion;
  const scope = state.view;
  const target = document.querySelector('#items');
  if (!target) return;
  target.setAttribute('aria-busy', 'true');
  const params = new URLSearchParams({ lang: language });
  if (['campus', 'giveaways', 'explore'].includes(scope)) params.set('channel', scope === 'explore' ? 'student' : 'campus');
  for (const key of ['q', 'category', 'location', 'condition', 'format', 'sort', 'page']) if (state[key]) params.set(key, state[key]);
  if (scope === 'giveaways') params.set('format', 'giveaway');
  const endpoint = scope === 'mine' ? '/api/my/items' : scope === 'saved' ? '/api/favorites' : '/api/items';
  try {
    const [data, facets] = await Promise.all([api(`${endpoint}?${params}`), api(`/api/search?q=${encodeURIComponent(state.q)}`)]);
    if (version !== state.searchVersion || scope !== state.view) return;
    if (data.total && data.page > Math.ceil(data.total / 8)) { state.page = 1; return loadItems(); }
    state.items = data.items; state.total = data.total;
    renderItems();
    const facetElement = document.querySelector('#search-facets');
    facetElement.innerHTML = [['categories', 'relatedCategories', 'category'], ['locations', 'relatedLocations', 'location']].map(([key, label, action]) => facets[key].length ? `<div class="search-facet"><span>${t(label)}</span>${facets[key].map(row => button(escape(localized(row)), 'facet', 'facet-chip', `data-filter-key="${action}" data-id="${row.id}"`)).join('')}</div>` : '').join('');
  } catch (error) {
    if (version !== state.searchVersion) return;
    target.setAttribute('aria-busy', 'false');
    target.innerHTML = `<div class="empty-state"><h3>${t('offlineTitle')}</h3><p>${errorMessage(error.message)}</p>${button(t('retry'), 'retry', 'button secondary')}</div>`;
  }
}

function about() {
  return `<section class="about-page"><p class="eyebrow">ORTAQ SÖRE / ${t('communityLabel')}</p><h1>${t('aboutTitle')}</h1><p class="about-intro">${t('aboutIntro')}</p><div class="steps">${[1, 2, 3].map(number => `<article><span>0${number}</span><h2>${t(`step${number}`)}</h2><p>${t(`step${number}Text`)}</p></article>`).join('')}</div><div class="community-note">${icon('leaf')}<div><h2>${t('community')}</h2><p>${t('communityText')}</p></div></div><a href="#campus" class="button primary">${t('heroButton')}${icon('arrow')}</a></section>`;
}

function support() {
  const donation = state.meta.donation;
  const goal = donation?.goalKzt && new Intl.NumberFormat(locale(), {
    style: 'currency', currency: 'KZT', maximumFractionDigits: 0,
  }).format(donation.goalKzt);
  return `<section class="about-page" aria-labelledby="support-title">
    <h1 id="support-title">${t('supportTitle')}</h1>
    <p class="about-intro">${t('supportIntro')}</p>
    <div class="community-note">${icon('heart')}<div>
      ${donation ? `<h2>${t('supportRecipient')}</h2><p>${escape(donation.recipient)}</p>
        ${goal ? `<p><strong>${t('supportGoal')}</strong> ${escape(goal)}</p>` : ''}`
        : `<h2>${t('supportPendingTitle')}</h2><p>${t('supportPendingText')}</p>
          <figure class="support-demo"><img src="/assets/donation-demo.svg" width="152" height="152" alt="${t('supportDemoAlt')}">
            <figcaption>${t('supportDemoCaption')}</figcaption></figure>`}
    </div></div>
    <div class="hero-actions">
      ${donation ? `<a href="${attr(donation.url)}" target="_blank" rel="noopener noreferrer" class="button primary">${t('supportAction')}${icon('arrow')}</a>` : ''}
      <a href="#campus" class="button secondary">${t('heroButton')}</a>
    </div>
    ${donation ? `<p class="support-note">${t('supportCheckout')}</p>` : ''}
  </section>`;
}

function render() {
  document.documentElement.lang = language;
  document.querySelector('.skip-link').textContent = t('skip');
  document.title = t('documentTitle');
  document.querySelector('meta[name="description"]').content = t('metaDescription');
  const protectedView = ['mine', 'saved', 'bookings', 'notifications', 'admin'].includes(state.view) && !state.user;
  const workView = ['bookings', 'notifications', 'admin'].includes(state.view);
  const staticPage = { about, support, wishlist: wishlist.shell }[state.view];
  app.innerHTML = `${header()}<main id="main" class="container">${staticPage ? staticPage() : protectedView ? `<section class="sign-in-prompt">${icon('user')}<h1>${t('loginTitle')}</h1><p>${t('loginNeeded')}</p>${button(t('login'), 'login', 'button primary')}</section>` : workView ? lending.shell() : catalog()}</main>${footer()}`;
  if (!protectedView) {
    if (state.view === 'wishlist') wishlist.load();
    else if (workView) lending.page();
    else if (!staticPage) loadItems();
  }
  lending.badgeCount();
}

function openDialog(content, className = '') {
  lastFocus = document.activeElement;
  dialog.className = className;
  dialog.innerHTML = `${button(icon('close'), 'close-dialog', 'dialog-close', `aria-label="${t('close')}"`)}${content}`;
  if (!dialog.open) dialog.showModal();
}

function closeDialog() { dialog.close(); lastFocus?.focus?.(); }

function authDialog(register = false) {
  openDialog(`<div class="dialog-heading"><div class="dialog-brand">${icon('box')}</div><h2 id="dialog-title">${t(register ? 'registerTitle' : 'loginTitle')}</h2><p>${t(register ? 'registerText' : 'loginText')}</p></div>
    <form id="auth-form" class="stack-form" novalidate data-register="${register}">${register ? `<label>${t('name')}<input name="name" autocomplete="name" maxlength="70" required></label>` : ''}
    <label>${t('email')}<input name="email" type="email" autocomplete="email" maxlength="254" required></label><label>${t('password')}<input name="password" type="password" autocomplete="${register ? 'new-password' : 'current-password'}" minlength="8" maxlength="128" required></label>${register ? `<small>${t('passwordHint')}</small>` : ''}
    <p class="form-error" role="alert"></p><button class="button primary wide" type="submit">${t(register ? 'register' : 'login')}</button>
    ${!register && state.meta.features.demo_accounts ? button(t('demo'), 'demo', 'button secondary wide') : ''}</form><p class="auth-switch">${t(register ? 'haveAccount' : 'noAccount')} ${button(t(register ? 'login' : 'register'), register ? 'login' : 'register', 'text-button')}</p>`);
}

function profileDialog() {
  const user = state.user;
  openDialog(`<div class="dialog-heading"><h2 id="dialog-title">${t('profileTitle')}</h2><p>${t('profileText')}</p></div><form id="profile-form" class="stack-form" novalidate>
    <label>${t('name')}<input name="name" value="${attr(user.name)}" maxlength="70" required></label><label>${t('email')}<input value="${attr(user.email)}" disabled></label>
    <label>${t('bio')}<textarea name="bio" rows="3" maxlength="240">${escape(user.bio)}</textarea></label><p class="form-error" role="alert"></p><button class="button primary wide" type="submit">${t('saveChanges')}</button></form>
    ${button(t('logout'), 'logout', 'text-button logout-button')}`);
}

function itemDialog(item = null, admin = false) {
  if (!state.user) return authDialog();
  const campus = admin && (!item || item.channel === 'campus');
  const value = item || { category_id: '', location_id: '', condition: campus ? 'new' : 'good', max_days: campus && state.view === 'giveaways' ? 1 : 3, quantity: 1, format: campus && state.view === 'giveaways' ? 'giveaway' : 'loan', room: '' };
  openDialog(`<div class="dialog-heading"><p class="eyebrow">ORTAQ SÖRE / ${t(campus ? 'collectionLabel' : 'shareLabel')}</p><h2 id="dialog-title">${t(campus ? (item ? 'adminEdit' : 'adminNewEquipment') : item ? 'editItem' : 'newItem')}</h2><p>${t(admin ? (value.format === 'giveaway' ? 'giveawayCatalogText' : 'campusCatalogText') : 'listingReviewHelp')}</p></div>
    <form id="item-form" class="stack-form" novalidate data-id="${item?.id || ''}" data-admin="${admin}"><label>${t('title')}<input name="title" value="${attr(value.title || '')}" placeholder="${t('titlePlaceholder')}" maxlength="90" required></label>
    <label>${t('description')}<textarea name="description" rows="4" minlength="15" maxlength="1500" placeholder="${t('descriptionPlaceholder')}" required>${escape(value.description || '')}</textarea></label>
    ${translationFields(item, admin, escape)}
    <div class="form-row"><label>${t('category')}<select name="category_id" required>${option('', t('chooseCategory'), value.category_id)}${state.meta.categories.map(row => option(row.id, localized(row), value.category_id)).join('')}</select></label>
    <label>${t('location')}<select name="location_id" required>${option('', t('chooseLocation'), value.location_id)}${state.meta.locations.map(row => option(row.id, localized(row), value.location_id)).join('')}</select></label></div>
    <div class="form-row"><label>${t('condition')}<select name="condition">${state.meta.conditions.filter(condition => campus || condition !== 'new').map(condition => option(condition, t(condition), value.condition)).join('')}</select></label>
    <label id="max-days-field" ${value.format === 'giveaway' ? 'hidden style="display:none"' : ''}>${t('maxDays')}<input name="max_days" type="number" min="1" max="30" value="${value.max_days}" required></label></div>
    ${campus ? `<div class="form-row"><label>${t('stockQuantity')}<input name="quantity" type="number" min="1" max="${value.format === 'giveaway' ? 10000 : 500}" value="${value.quantity || 1}" required></label><label>${t('stockFormat')}<select name="format">${option('loan', t('formatLoan'), value.format)}${option('on_site', t('formatOnSite'), value.format)}${option('giveaway', t('formatGiveaway'), value.format)}</select></label></div><small id="giveaway-stock-hint" ${value.format === 'giveaway' ? '' : 'hidden'}>${t('giveawayStockHint')}</small><label>${t('stockRoom')}<input name="room" maxlength="120" value="${attr(value.room || '')}" placeholder="${attr(t('roomPlaceholder'))}"><small>${t('roomHint')}</small></label>` : ''}
    <label class="upload-label">${t('photo')}<input name="photo" id="photo-input" type="file" accept="image/png,image/jpeg,image/webp"><small>${t(item?.photo_url ? 'replacePhoto' : 'photoHint')}</small></label>
    <img id="photo-preview" class="photo-preview ${item?.photo_url ? '' : 'hidden'}" src="${item?.photo_url || '/assets/box.svg'}" alt="${t('photo')}">
    <p class="form-error" role="alert"></p><div class="form-actions">${button(t('cancel'), 'close-dialog', 'button secondary')}<button type="submit" class="button primary">${t(admin ? (item ? 'saveChanges' : 'publish') : 'sendForReview')}</button></div></form>`, 'listing-dialog');
  bindTranslationForm(dialog.querySelector('#item-form'), item);
}

async function detailDialog(id) {
  const { item } = await api(`/api/items/${id}`);
  const lendingContent = await lending.detail(item);
  openDialog(`<div class="detail-art art-${attr(item.category_slug)}"><img src="${attr(item.photo_url || `/assets/${item.art}.svg`)}" alt="${attr(itemTitle(item))}"></div>
    <div class="detail-copy"><p class="eyebrow">${escape(categoryName(item))}</p><h2 id="dialog-title">${escape(itemTitle(item))}</h2><div class="detail-pills"><span class="free-pill">${t('free')}</span><span class="condition-pill static">${t(item.condition)}</span></div>
    <h3>${t('details')}</h3><p class="item-description">${escape(itemDescription(item))}</p><div class="detail-facts"><div>${icon('pin')}<span>${t('pickup')}<strong>${escape(locationName(item))}${item.room ? ` · ${escape(item.room)}` : item.format === 'on_site' ? ` · ${t('roomPending')}` : ''}</strong></span></div><div>${icon('clock')}<span>${t(item.format === 'giveaway' ? 'stockFormat' : 'lendingPeriod')}<strong>${item.format === 'giveaway' ? t('formatGiveaway') : item.format === 'on_site' ? t('formatOnSite') : t('days', { count: item.max_days })}</strong></span></div></div>
    <div class="owner-line"><span class="avatar">${escape(item.owner_name.charAt(0))}</span><div><small>${t('owner')}</small><strong>${escape(item.owner_name)}</strong></div></div>
    <div class="detail-care"><h3>${t(item.format === 'giveaway' ? 'formatGiveaway' : 'care')}</h3><p>${t(item.format === 'giveaway' ? 'giveawayRule' : 'careText')}</p></div><div class="form-actions">${button(`${icon('heart', item.saved ? 'filled' : '')}${t(item.saved ? 'unsave' : 'save')}`, 'favorite', 'button secondary', `data-id="${item.id}" data-detail="true"`)}${state.user?.id === item.owner_id && item.channel !== 'campus' ? button(t('edit'), 'edit', 'button primary', `data-id="${item.id}"`) : ''}</div>${lendingContent}</div>`, 'detail-dialog');
}

async function favorite(id, inDetail) {
  if (!state.user) return authDialog();
  const { item } = await api(`/api/items/${id}`);
  await api(`/api/favorites/${id}`, { method: item.saved ? 'DELETE' : 'PUT', body: {} });
  toast(t(item.saved ? 'itemUnsaved' : 'itemSaved'));
  if (inDetail) await detailDialog(id);
  await loadItems();
}

function resetFilters() {
  Object.assign(state, { q: '', category: '', location: '', condition: '', format: '', sort: 'newest', page: 1 });
}

async function action(element) {
  if (await wishlist.action(element) || await lending.action(element)) return;
  const name = element.dataset.action;
  const id = Number(element.dataset.id);
  if (name === 'close-dialog') return closeDialog();
  if (name === 'login') return authDialog();
  if (name === 'register') return authDialog(true);
  if (name === 'profile') { document.querySelector('.account-menu')?.removeAttribute('open'); return profileDialog(); }
  if (name === 'new') return itemDialog(null, state.user?.role === 'admin');
  if (name === 'demo') {
    dialog.querySelector('[name="email"]').value = 'ayan@borrowbox.test';
    dialog.querySelector('[name="password"]').focus();
    return;
  }
  if (name === 'logout') {
    await api('/api/auth/logout', { method: 'POST', body: {} });
    state.user = null; closeDialog(); render(); return toast(t('logoutSuccess'));
  }
  if (name === 'detail') return detailDialog(id);
  if (name === 'edit') { const { item } = await api(`/api/items/${id}`); return itemDialog(item); }
  if (name === 'favorite') return favorite(id, element.dataset.detail);
  if (name === 'toggle-active') {
    const item = state.items.find(row => row.id === id);
    await api(`/api/items/${id}`, { method: 'PATCH', body: { active: !item.active } });
    toast(t(item.active ? 'itemPaused' : 'itemRestored')); return loadItems();
  }
  if (name === 'category') { state.category = element.dataset.id; state.page = 1; render(); }
  if (name === 'facet') { state[element.dataset.filterKey] = element.dataset.id; state.q = ''; state.page = 1; render(); }
  if (name === 'reset') { resetFilters(); render(); }
  if (name === 'previous' || name === 'next') { state.page += name === 'next' ? 1 : -1; await loadItems(); document.querySelector('#collection').scrollIntoView({ behavior: 'smooth' }); }
  if (name === 'retry') return loadItems();
}

document.addEventListener('click', event => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  event.preventDefault();
  action(target).catch(error => toast(errorMessage(error.message)));
});

document.addEventListener('change', async event => {
  wishlist.change(event.target);
  if (event.target.id === 'language') { if (dialog.open) closeDialog(); setLanguage(event.target.value); document.querySelector('#toast').classList.remove('visible'); document.querySelector('#toast').textContent = ''; state.searchVersion++; render(); }
  if (event.target.dataset.filter) { state[event.target.dataset.filter] = event.target.value; state.page = 1; await loadItems(); }
  if (event.target.name === 'format' && event.target.closest('#item-form')) {
    const giveaway = event.target.value === 'giveaway';
    const form = event.target.closest('#item-form');
    form.querySelector('#max-days-field').hidden = giveaway;
    form.querySelector('#max-days-field').style.display = giveaway ? 'none' : '';
    form.querySelector('#giveaway-stock-hint').hidden = !giveaway;
    form.elements.quantity.max = giveaway ? 10000 : 500;
    if (giveaway) form.elements.max_days.value = 1;
  }
  if (event.target.id === 'photo-input') {
    const file = event.target.files[0];
    const preview = document.querySelector('#photo-preview');
    if (!file) { preview.classList.add('hidden'); return; }
    if (file.size > 2_000_000 || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      event.target.value = ''; toast(errorMessage(file.size > 2_000_000 ? 'image_too_large' : 'invalid_image')); return;
    }
    const reader = new FileReader();
    reader.onload = () => { preview.src = reader.result; preview.classList.remove('hidden'); };
    reader.readAsDataURL(file);
  }
});

document.addEventListener('input', event => {
  if (event.target.id !== 'search') return;
  state.q = event.target.value; state.page = 1;
  clearTimeout(searchTimer); searchTimer = setTimeout(loadItems, 250);
});

async function fileData(file) {
  if (!file || !file.size) return undefined;
  if (file.size > 2_000_000) throw new Error('image_too_large');
  return new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('invalid_image')); reader.readAsDataURL(file);
  });
}

document.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  if (form.dataset.listingReview) form.dataset.decision = event.submitter?.value;
  if (await wishlist.submit(form) || await lending.submit(form)) return;
  if (form.id === 'search-form') { clearTimeout(searchTimer); return loadItems(); }
  if (!['auth-form', 'profile-form', 'item-form'].includes(form.id)) return;
  const submit = form.querySelector('[type="submit"]');
  const originalLabel = submit.textContent;
  const errorElement = form.querySelector('.form-error');
  submit.disabled = true; submit.textContent = t('saving'); errorElement.textContent = '';
  const body = Object.fromEntries(new FormData(form));
  try {
    if (form.id === 'auth-form') {
      const register = form.dataset.register === 'true';
      const result = await api(`/api/auth/${register ? 'register' : 'login'}`, { method: 'POST', body });
      state.user = result.user; closeDialog(); render(); toast(t(register ? 'registerSuccess' : 'loginSuccess'));
    } else if (form.id === 'profile-form') {
      const result = await api('/api/me', { method: 'PATCH', body });
      state.user = result.user; closeDialog(); render(); toast(t('profileSaved'));
    } else {
      await prepareTranslations(form, body);
      const imageData = await fileData(body.photo); delete body.photo;
      if (imageData) body.imageData = imageData;
      for (const key of ['category_id', 'location_id', 'max_days', 'quantity']) if (key in body) body[key] = Number(body[key]);
      const id = form.dataset.id;
      const endpoint = form.dataset.admin === 'true' ? '/api/admin/items' : '/api/items';
      const { item } = await api(id ? `${endpoint}/${id}` : endpoint, { method: id ? 'PATCH' : 'POST', body });
      closeDialog(); resetFilters();
      const destination = form.dataset.admin === 'true' ? 'admin' : 'mine';
      if (state.view !== destination) location.hash = destination; else render();
      toast(t(item.publication_status === 'pending' ? 'listingSubmitted' : id ? 'itemUpdated' : 'itemPublished'));
    }
  } catch (error) {
    errorElement.textContent = errorMessage(error.message);
    if (error.message === 'sign_in_required') { state.user = null; }
  } finally { submit.disabled = false; submit.textContent = originalLabel; }
});

dialog.addEventListener('click', event => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeDialog();
});
dialog.addEventListener('cancel', () => lastFocus?.focus?.());

function navigate() {
  const route = location.hash.slice(1);
  if (['collection', 'main'].includes(route) && document.querySelector('#collection')) return;
  if (dialog.open) closeDialog();
  const view = ['explore', 'campus', 'giveaways', 'mine', 'saved', 'about', 'support', 'wishlist', 'bookings', 'notifications', 'admin'].includes(route) ? route : 'campus';
  state.searchVersion++;
  if (view !== state.view) resetFilters();
  state.view = view; render();
}
window.addEventListener('hashchange', navigate);

async function start() {
  try {
    const [meta, account, campus] = await Promise.all([api('/api/meta'), api('/api/me'), api('/api/items?channel=campus')]);
    state.meta = meta; state.user = account.user; state.heroItems = campus.items; navigate();
  } catch (error) {
    app.innerHTML = `<main class="container sign-in-prompt"><h1>${t('offlineTitle')}</h1><p>${t('offlineText')}</p>${button(t('retry'), 'boot-retry', 'button primary')}</main>`;
  }
}
document.addEventListener('click', event => { if (event.target.closest('[data-action="boot-retry"]')) start(); });
start();
setInterval(() => { if (!document.hidden) lending.badgeCount(); }, 30000);

