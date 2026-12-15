import { api } from './api.js';
import { itemTitle, locale, localized, t, errorMessage } from './i18n.js';
import './lending-messages.js';

export function createLendingUI({ state, escape, button, openDialog, closeDialog, toast, render, itemDialog, authDialog }) {
  const e = escape;
  const dateStyle = () => locale() === 'kk-KZ' ? 'short' : 'medium';
  const date = value => new Intl.DateTimeFormat(locale(), { dateStyle: dateStyle(), timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
  const timestamp = value => new Intl.DateTimeFormat(locale(), { dateStyle: dateStyle(), timeStyle: 'short' }).format(new Date(value.replace(' ', 'T') + 'Z'));
  const period = row => `${date(row.start_date)} — ${date(row.end_date)}`;
  const badge = status => `<span class="status-badge status-${status}">${t(status)}</span>`;
  const refresh = () => button(t('refresh'), 'lending-refresh', 'button secondary');

  async function badgeCount() {
    const userId = state.user?.id;
    if (!userId) return;
    try {
      const data = await api('/api/notifications');
      if (state.user?.id !== userId) return;
      const element = document.querySelector('#notification-count');
      if (element) element.textContent = data.unread ? ` (${data.unread})` : '';
    } catch { /* The page's Refresh action reports connection errors. */ }
  }

  function requestsList(requests) {
    return `<section class="booking-group"><h2>${t('listingRequests')} (${requests.length})</h2>${requests.length
      ? requests.map(item => `<article class="booking-card"><div>
          <h3>${e(itemTitle(item.title))}</h3><p>${e(item.owner_name)} · ${e(localized(item, 'category'))} · ${e(localized(item, 'location'))}</p>
          <p>${t(item.condition)} · ${t('days', { count: item.max_days })}</p>
          <p class="item-description">${e(item.description)}</p>
          ${item.photo_id ? `<a href="/media/${item.photo_id}" target="_blank" rel="noopener">${t('photo')}</a>` : ''}
        </div><div class="booking-side"><form class="stack-form" data-listing-review="${item.id}" data-revision="${item.revision}">
          <label>${t('listingReason')}<textarea name="reason" maxlength="500" rows="2"></textarea></label>
          <div class="form-actions"><button class="button primary" name="decision" value="approved">${t('listingApprove')}</button>
          <button class="button secondary" name="decision" value="rejected">${t('listingReject')}</button></div>
          <p class="form-error" role="alert"></p></form></div></article>`).join('')
      : `<p class="muted">${t('noListingRequests')}</p>`}</section>`;
  }

  async function page() {
    const target = document.querySelector('#workspace');
    if (!target) return;
    const view = state.view;
    const version = state.searchVersion;
    try {
      let html;
      if (view === 'bookings') {
        const { bookings } = await api('/api/bookings');
        html = `<p class="page-intro">${t('bookingsText')}</p>` + [['outgoing', bookings.filter(b => b.borrower_id === state.user.id)], ['incoming', bookings.filter(b => b.owner_id === state.user.id)]].map(([label, rows]) =>
          `<section class="booking-group"><h2>${t(label)}</h2>${rows.length ? rows.map(row => `<article class="booking-card"><div><h3>${e(itemTitle(row.item_title))}</h3><p>${e(period(row))}</p><p>${t(row.owner_id === state.user.id ? 'borrower' : 'owner')}: ${e(row.owner_id === state.user.id ? row.borrower_name : row.owner_name)}</p></div><div class="booking-side">${badge(row.status)}${button(t('viewBooking'), 'booking-detail', 'button secondary', `data-id="${row.id}"`)}</div></article>`).join('') : `<p class="muted">${t('noBookings')}</p>`}</section>`).join('');
      } else if (view === 'notifications') {
        const { notifications } = await api('/api/notifications');
        html = `<div class="page-tools">${button(t('markAllRead'), 'notifications-read', 'button secondary')}</div>` + (notifications.length ? notifications.map(row => `<article class="booking-card ${row.is_read ? '' : 'notification-unread'}"><div><h3>${t(`notice_${row.message_key}`)}</h3><p>${e(itemTitle(row.item_title))}</p><small>${timestamp(row.created_at)} · ${t(row.is_read ? 'read' : 'unread')}</small></div>${button(t('viewBooking'), 'notification-open', 'button secondary', `data-id="${row.booking_id}" data-notification="${row.id}"`)}</article>`).join('') : `<p>${t('noNotifications')}</p>`);
      } else {
        if (state.user?.role !== 'admin') { target.innerHTML = `<p role="alert">${t('adminDenied')}</p>`; return; }
        const [listing, queue] = await Promise.all([api('/api/admin/items'), api('/api/admin/listing-requests')]);
        html = requestsList(queue.requests) + `<p class="page-intro">${t('adminText')}</p><div class="page-tools">${button(t('campusAdd'), 'admin-new', 'button primary')}<span>${t('itemCount', { count: listing.items.length })}</span></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>ID</th><th>${t('title')}</th><th>${t('owner')}</th><th>${t('condition')}</th><th>${t('edit')}</th></tr></thead><tbody>${listing.items.filter(row => row.publication_status === 'approved').map(row => `<tr><td>${row.id}</td><td><strong>${e(itemTitle(row.title))}</strong><small>${t(row.active ? 'active' : 'paused')}${row.has_history ? ` · ${t('historyKept')}` : ''}</small></td><td>${e(row.owner_name)}</td><td>${t(row.condition)}</td><td><div class="table-actions">${button(t('adminEdit'), 'admin-edit', 'button secondary', `data-id="${row.id}"`)}${button(t(row.active ? 'archive' : 'restoreAdmin'), 'admin-toggle', 'button secondary', `data-id="${row.id}" data-active="${Boolean(row.active)}"`)}${button(t('deleteItem'), 'admin-delete', 'button danger', `data-id="${row.id}" ${row.has_history ? 'disabled' : ''}`)}</div></td></tr>`).join('')}</tbody></table></div>`;
      }
      if (state.view === view && state.searchVersion === version && target.isConnected) target.innerHTML = html;
      badgeCount();
    } catch (error) {
      if (target.isConnected) target.innerHTML = `<p role="alert">${errorMessage(error.message)}</p>${refresh()}`;
    }
  }

  function shell() {
    return `<section class="work-page"><div class="work-heading"><h1>${t(state.view)}</h1>${refresh()}</div><div id="workspace" aria-live="polite"><p>${t('saving')}</p></div></section>`;
  }

  async function detail(item) {
    const [{ reviews }, { periods }] = await Promise.all([api(`/api/items/${item.id}/reviews`), api(`/api/items/${item.id}/availability`)]);
    return `<section class="item-lending"><h3>${t('unavailable')}</h3>${periods.length ? `<ul>${periods.map(row => `<li>${e(period(row))}</li>`).join('')}</ul>` : `<p>${t('noReservedDates')}</p>`}
      ${item.active && state.user?.id !== item.owner_id ? button(t('bookItem'), 'booking-new', 'button primary wide', `data-id="${item.id}"`) : ''}
      <h3>${t('reviews')} (${reviews.length})</h3>${reviews.length ? reviews.map(row => `<article class="review"><strong>${e(row.author_name)} · ${row.rating}/5</strong><p>${e(row.comment)}</p></article>`).join('') : `<p>${t('noReviews')}</p>`}</section>`;
  }

  async function bookingDetail(id) {
    const { booking: row, events, review } = await api(`/api/bookings/${id}`);
    const owner = row.owner_id === state.user.id;
    const transitions = [];
    if (owner && row.status === 'pending') transitions.push(['approved', 'approve'], ['rejected', 'reject']);
    const today = new Date().toISOString().slice(0, 10);
    if (owner && row.status === 'approved' && today >= row.start_date && today <= row.end_date) transitions.push(['borrowed', 'pickupItem']);
    if (owner && row.status === 'borrowed') transitions.push(['returned', 'returnItem']);
    if ((!owner && row.status === 'pending') || row.status === 'approved') transitions.push(['cancelled', 'cancelBooking']);
    openDialog(`<div class="dialog-heading"><h2 id="dialog-title">${t('bookingDetail', { id: row.id })}</h2><p>${e(itemTitle(row.item_title))}</p>${badge(row.status)}</div><div class="booking-facts"><p>${t('period')}: ${e(period(row))}</p><p>${t('owner')}: ${e(row.owner_name)}</p><p>${t('borrower')}: ${e(row.borrower_name)}</p><p class="item-description">${e(row.message)}</p></div>
      ${owner && ['approved', 'borrowed'].includes(row.status) ? `<p class="muted">${t(row.status === 'approved' ? 'pickupHint' : 'returnHint')}</p>` : ''}
      <div class="form-actions booking-actions">${transitions.map(([status, label]) => button(t(label), 'booking-transition', 'button secondary', `data-id="${id}" data-status="${status}"`)).join('')}</div>
      <h3>${t('statusHistory')}</h3><ol class="status-history">${events.map(event => `<li><strong>${t(event.new_status)}</strong><span>${e(event.actor_name)} · ${timestamp(event.created_at)}</span></li>`).join('')}</ol>
      ${review ? `<section class="review"><h3>${t('reviews')} · ${review.rating}/5</h3><p>${e(review.comment)}</p></section>` : !owner && row.status === 'returned' ? `<form id="review-form" class="stack-form" data-id="${id}"><h3>${t('writeReview')}</h3><label>${t('rating')}<select name="rating">${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${n}/5</option>`).join('')}</select></label><label>${t('comment')}<textarea name="comment" maxlength="1000" rows="3"></textarea></label><p class="form-error" role="alert"></p><button class="button primary" type="submit">${t('submitReview')}</button></form>` : ''}`, 'booking-dialog');
  }

  async function action(element) {
    const name = element.dataset.action;
    const id = Number(element.dataset.id);
    if (name === 'lending-refresh') { await page(); return true; }
    if (name === 'booking-new') {
      if (!state.user) { authDialog(); return true; }
      const { item } = await api(`/api/items/${id}`);
      openDialog(`<div class="dialog-heading"><h2 id="dialog-title">${t('bookItem')}</h2><p>${e(itemTitle(item.title))}</p></div><form id="booking-form" class="stack-form" data-id="${id}"><p>${t('dateRule', { count: item.max_days })}</p><div class="form-row"><label>${t('startDate')}<input name="start_date" type="date" min="${new Date().toISOString().slice(0, 10)}" required></label><label>${t('endDate')}<input name="end_date" type="date" min="${new Date().toISOString().slice(0, 10)}" required></label></div><label>${t('message')}<textarea name="message" maxlength="500" rows="3"></textarea></label><p class="form-error" role="alert"></p><button class="button primary" type="submit">${t('sendRequest')}</button></form>`);
      return true;
    }
    if (name === 'booking-detail') { await bookingDetail(id); return true; }
    if (name === 'booking-transition') {
      element.disabled = true;
      try { await api(`/api/bookings/${id}`, { method: 'PATCH', body: { status: element.dataset.status } }); await bookingDetail(id); await page(); toast(t('updated')); }
      finally { element.disabled = false; }
      return true;
    }
    if (name === 'notification-open') {
      await api(`/api/notifications/${element.dataset.notification}`, { method: 'PATCH', body: {} });
      await bookingDetail(id); await page(); return true;
    }
    if (name === 'notifications-read') { await api('/api/notifications/read-all', { method: 'PATCH', body: {} }); await page(); return true; }
    if (name === 'admin-new') { itemDialog(null, true); return true; }
    if (name === 'admin-edit') { const { item } = await api(`/api/admin/items/${id}`); itemDialog(item, true); return true; }
    if (name === 'admin-toggle') {
      await api(`/api/admin/items/${id}`, { method: 'PATCH', body: { active: element.dataset.active !== 'true' } }); await page(); return true;
    }
    if (name === 'admin-delete') {
      openDialog(`<div class="dialog-heading"><h2 id="dialog-title">${t('deleteTitle')}</h2><p>${t('deleteText')}</p></div><div class="form-actions">${button(t('cancel'), 'close-dialog', 'button secondary')}${button(t('deleteItem'), 'admin-delete-confirm', 'button danger', `data-id="${id}"`)}</div>`); return true;
    }
    if (name === 'admin-delete-confirm') {
      element.disabled = true;
      try { await api(`/api/admin/items/${id}`, { method: 'DELETE', body: {} }); closeDialog(); await page(); toast(t('deleteSuccess')); }
      finally { element.disabled = false; }
      return true;
    }
    return false;
  }

  async function submit(form) {
    if (form.dataset.listingReview) {
      const controls = [...form.querySelectorAll('button')];
      const decision = form.dataset.decision;
      if (!decision || controls.some(control => control.disabled)) return true;
      controls.forEach(control => { control.disabled = true; });
      try {
        await api('/api/admin/listing-requests/' + form.dataset.listingReview, {
          method: 'PATCH',
          body: { status: decision, reason: form.elements.reason.value, revision: Number(form.dataset.revision) },
        });
        await page();
        toast(t(decision === 'approved' ? 'itemPublished' : 'listingRejected'));
      } catch (error) {
        if (error.message === 'listing_review_closed') { await page(); toast(errorMessage(error.message)); }
        else form.querySelector('.form-error').textContent = errorMessage(error.message);
      } finally { controls.forEach(control => { control.disabled = false; }); }
      return true;
    }
    if (!['booking-form', 'review-form'].includes(form.id)) return false;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    const errors = form.querySelector('.form-error');
    errors.textContent = '';
    try {
      const body = Object.fromEntries(new FormData(form));
      if (form.id === 'booking-form') {
        body.item_id = Number(form.dataset.id);
        await api('/api/bookings', { method: 'POST', body });
        closeDialog();
        if (location.hash !== '#bookings') location.hash = 'bookings'; else render();
        toast(t('requestSent'));
      } else {
        body.rating = Number(body.rating);
        await api(`/api/bookings/${form.dataset.id}/review`, { method: 'POST', body });
        await bookingDetail(Number(form.dataset.id)); await page(); toast(t('reviewSaved'));
      }
    } catch (error) { errors.textContent = errorMessage(error.message); }
    finally { submit.disabled = false; }
    return true;
  }
  return { page, shell, detail, action, submit, badgeCount };
}
