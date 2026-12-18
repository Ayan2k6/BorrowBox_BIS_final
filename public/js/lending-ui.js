import { api } from './api.js';
import { itemTitle, itemDescription, locale, localized, t, errorMessage } from './i18n.js';
import './lending-messages.js';

export function createLendingUI({ state, escape, button, openDialog, closeDialog, toast, render, itemDialog, authDialog }) {
  const e = escape;
  const dateStyle = () => locale() === 'kk-KZ' ? 'short' : 'medium';
  const date = value => new Intl.DateTimeFormat(locale(), { dateStyle: dateStyle(), timeZone: 'UTC' }).format(new Date(`${value}T00:00:00Z`));
  const timestamp = value => new Intl.DateTimeFormat(locale(), { dateStyle: dateStyle(), timeStyle: 'short' }).format(new Date(value.replace(' ', 'T') + 'Z'));
  const period = row => row.format === 'giveaway' ? t('formatGiveaway') : row.start_time ? `${date(row.start_date)}, ${row.start_time} – ${row.end_time}` : `${date(row.start_date)} – ${date(row.end_date)}`;
  const ownerFor = row => row.channel === 'campus' ? state.user?.role === 'admin' : row.owner_id === state.user?.id;
  const campusTime = () => { const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Almaty', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(p => [p.type, p.value])); return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` }; };
  const statusLabel = (status, row) => row?.format === 'giveaway' && status === 'returned' ? 'collected' : status;
  const badge = (status, row) => `<span class="status-badge status-${status}">${t(statusLabel(status, row))}</span>`;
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
          <h3>${e(itemTitle(item))}</h3><p>${e(item.owner_name)} · ${e(localized(item, 'category'))} · ${e(localized(item, 'location'))}</p>
          <p>${t(item.condition)} · ${t('days', { count: item.max_days })}</p>
          <p class="item-description">${e(itemDescription(item))}</p>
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
        html = `<p class="page-intro">${t('bookingsText')}</p>` + [['outgoing', bookings.filter(b => b.borrower_id === state.user.id)], ['incoming', bookings.filter(ownerFor)]].map(([label, rows]) =>
          `<section class="booking-group"><h2>${t(label)}</h2>${rows.length ? rows.map(row => `<article class="booking-card"><div><h3>${e(itemTitle(row))}</h3><p>${e(period(row))}</p><p>${t(ownerFor(row) ? 'borrower' : 'owner')}: ${e(ownerFor(row) ? row.borrower_name : row.owner_name)}</p></div><div class="booking-side">${badge(row.status, row)}${button(t('viewBooking'), 'booking-detail', 'button secondary', `data-id="${row.id}"`)}</div></article>`).join('') : `<p class="muted">${t('noBookings')}</p>`}</section>`).join('');
      } else if (view === 'notifications') {
        const { notifications } = await api('/api/notifications');
        html = `<div class="page-tools">${button(t('markAllRead'), 'notifications-read', 'button secondary')}</div>` + (notifications.length ? notifications.map(row => `<article class="booking-card ${row.is_read ? '' : 'notification-unread'}"><div><h3>${t(`notice_${statusLabel(row.message_key, row)}`)}</h3><p>${e(itemTitle(row))}</p><small>${timestamp(row.created_at)} · ${t(row.is_read ? 'read' : 'unread')}</small></div>${button(t('viewBooking'), 'notification-open', 'button secondary', `data-id="${row.booking_id}" data-notification="${row.id}"`)}</article>`).join('') : `<p>${t('noNotifications')}</p>`);
      } else {
        if (state.user?.role !== 'admin') { target.innerHTML = `<p role="alert">${t('adminDenied')}</p>`; return; }
        const [listing, queue, bookings] = await Promise.all([api('/api/admin/items'), api('/api/admin/listing-requests'), api('/api/bookings')]);
        const campusRows = bookings.bookings.filter(row => row.channel === 'campus' && ['pending','approved','borrowed'].includes(row.status));
        const requests = `<section class="booking-group"><h2>${t('campusRequests')} (${campusRows.length})</h2>${campusRows.length ? campusRows.map(row => `<article class="booking-card"><div><h3>${e(itemTitle(row))}</h3><p>${e(row.borrower_name)} · ${e(period(row))}</p></div><div class="booking-side">${badge(row.status, row)}${button(t('viewBooking'), 'booking-detail', 'button secondary', `data-id="${row.id}"`)}</div></article>`).join('') : `<p class="muted">${t('noBookings')}</p>`}</section>`;
        html = `<h2>${t('adminStockTitle')}</h2><p class="page-intro">${t('adminStockNote')}</p>` + requests + requestsList(queue.requests) + `<p class="page-intro">${t('adminText')}</p><div class="page-tools">${button(t('campusAdd'), 'admin-new', 'button primary')}<span>${t('itemCount', { count: listing.items.length })}</span></div><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>ID</th><th>${t('title')}</th><th>${t('owner')}</th><th>${t('condition')}</th><th>${t('stockOverview')}</th><th>${t('edit')}</th></tr></thead><tbody>${listing.items.filter(row => row.publication_status === 'approved').map(row => `<tr><td>${row.id}</td><td><strong>${e(itemTitle(row))}</strong><small>${t(row.active ? 'active' : 'paused')}${row.has_history ? ` · ${t('historyKept')}` : ''}</small></td><td>${e(row.owner_name)}</td><td>${t(row.stock_condition || row.condition)}</td><td>${row.channel === 'campus' ? `<strong>${t('stockTotal', { count: row.quantity })}</strong><small>${t('stockAvailable', { count: row.available_now ?? 0 })}</small><small>${t(row.format === 'giveaway' ? 'formatGiveaway' : row.format === 'on_site' ? 'formatOnSite' : 'formatLoan')}</small>` : '–'}</td><td><div class="table-actions">${button(t('adminEdit'), 'admin-edit', 'button secondary', `data-id="${row.id}"`)}${button(t(row.active ? 'archive' : 'restoreAdmin'), 'admin-toggle', 'button secondary', `data-id="${row.id}" data-active="${Boolean(row.active)}"`)}${button(t('deleteItem'), 'admin-delete', 'button danger', `data-id="${row.id}" ${row.has_history ? 'disabled' : ''}`)}</div></td></tr>`).join('')}</tbody></table></div>`;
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
    if (item.format === 'giveaway') return `<section class="item-lending"><div class="stock-line"><strong>${t('stockAvailable', { count: item.available_now ?? 0 })}</strong><span>${t('stockTotal', { count: item.quantity })}</span></div>${item.active && (item.available_now ?? 0) > 0 && state.user?.role !== 'admin' ? button(t('claimItem'), 'booking-new', 'button primary wide', `data-id="${item.id}"`) : (item.available_now ?? 0) === 0 ? `<p class="muted">${t('giveawayUnavailable')}</p>` : ''}</section>`;
    return `<section class="item-lending">${item.channel === 'campus' ? `<div class="stock-line"><strong>${t('stockAvailable', { count: item.available_now ?? 0 })}</strong><span>${t('stockTotal', { count: item.quantity })}</span></div>` : ''}<h3>${t(item.channel === 'campus' ? 'bookedPeriods' : 'unavailable')}</h3>${periods.length ? `<ul>${periods.map(row => `<li>${e(period(row))}</li>`).join('')}</ul>` : `<p>${t('noReservedDates')}</p>`}
      ${item.active && (item.channel === 'campus' ? state.user?.role !== 'admin' : state.user?.id !== item.owner_id) ? button(t(item.format === 'on_site' ? 'bookVisit' : 'bookItem'), 'booking-new', 'button primary wide', `data-id="${item.id}"`) : ''}
      <h3>${t('reviews')} (${reviews.length})</h3>${reviews.length ? reviews.map(row => `<article class="review"><strong>${e(row.author_name)} · ${row.rating}/5</strong><p>${e(row.comment)}</p></article>`).join('') : `<p>${t('noReviews')}</p>`}</section>`;
  }

  async function bookingDetail(id) {
    const { booking: row, events, review } = await api(`/api/bookings/${id}`);
    const owner = ownerFor(row);
    const transitions = [];
    if (owner && row.status === 'pending') transitions.push(['approved', 'approve'], ['rejected', 'reject']);
    const now = row.channel === 'campus' ? campusTime() : { date: new Date().toISOString().slice(0, 10) };
    if (owner && row.status === 'approved' && row.format === 'giveaway') transitions.push(['collected', 'confirmClaim']);
    if (owner && row.status === 'approved' && row.format !== 'giveaway' && now.date >= row.start_date && now.date <= row.end_date && (!row.start_time || (now.time >= row.start_time && now.time < row.end_time))) transitions.push(['borrowed', row.start_time ? 'onSitePickup' : 'pickupItem']);
    if (owner && row.status === 'borrowed') transitions.push(['returned', row.start_time ? 'onSiteReturn' : 'returnItem']);
    if ((!owner && row.status === 'pending') || row.status === 'approved') transitions.push(['cancelled', 'cancelBooking']);
    openDialog(`<div class="dialog-heading"><h2 id="dialog-title">${t('bookingDetail', { id: row.id })}</h2><p>${e(itemTitle(row))}</p>${badge(row.status, row)}</div><div class="booking-facts"><p>${t(row.format === 'giveaway' ? 'stockFormat' : 'period')}: ${e(period(row))}</p>${row.unit_number && row.format !== 'giveaway' ? `<p>${t('stockUnit', { number: row.unit_number })}</p>` : ''}${row.channel === 'campus' ? `<p>${t('location')}: ${e(localized(row, 'location'))}${row.room ? ` · ${e(row.room)}` : ''}</p>` : ''}<p>${t('owner')}: ${e(row.owner_name)}</p><p>${t('borrower')}: ${e(row.borrower_name)}</p><p class="item-description">${e(row.message)}</p></div>
      ${owner && ['approved', 'borrowed'].includes(row.status) ? `<p class="muted">${t(row.format === 'giveaway' ? 'giveawayPickupHint' : row.start_time ? (row.status === 'approved' ? 'visitPickupHint' : 'visitReturnHint') : (row.status === 'approved' ? 'pickupHint' : 'returnHint'))}</p>` : ''}
      <div class="form-actions booking-actions">${transitions.map(([status, label]) => button(t(label), 'booking-transition', 'button secondary', `data-id="${id}" data-status="${status}"`)).join('')}</div>
      <h3>${t('statusHistory')}</h3><ol class="status-history">${events.map(event => `<li><strong>${t(statusLabel(event.new_status, row))}</strong><span>${e(event.actor_name)} · ${timestamp(event.created_at)}</span></li>`).join('')}</ol>
      ${review ? `<section class="review"><h3>${t('reviews')} · ${review.rating}/5</h3><p>${e(review.comment)}</p></section>` : !owner && row.status === 'returned' && row.format !== 'giveaway' ? `<form id="review-form" class="stack-form" data-id="${id}"><h3>${t('writeReview')}</h3><label>${t('rating')}<select name="rating">${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${n}/5</option>`).join('')}</select></label><label>${t('comment')}<textarea name="comment" maxlength="1000" rows="3"></textarea></label><p class="form-error" role="alert"></p><button class="button primary" type="submit">${t('submitReview')}</button></form>` : ''}`, 'booking-dialog');
  }

  async function action(element) {
    const name = element.dataset.action;
    const id = Number(element.dataset.id);
    if (name === 'lending-refresh') { await page(); return true; }
    if (name === 'booking-new') {
      if (!state.user) { authDialog(); return true; }
      const { item } = await api(`/api/items/${id}`);
      const onSite = item.format === 'on_site';
      const giveaway = item.format === 'giveaway';
      const campus = item.channel === 'campus';
      const firstDay = campus ? campusTime().date : new Date().toISOString().slice(0, 10);
      if (giveaway) {
        openDialog(`<div class="dialog-heading"><h2 id="dialog-title">${t('claimItem')}</h2><p>${e(itemTitle(item))}</p></div><form id="booking-form" class="stack-form" data-id="${id}"><p>${t('giveawayRule')}</p><p>${t('location')}: ${e(localized(item, 'location'))}${item.room ? ' · ' + e(item.room) : ''}</p><label>${t('message')}<textarea name="message" maxlength="500" rows="3"></textarea></label><p class="form-error" role="alert"></p><button class="button primary" type="submit">${t('sendRequest')}</button></form>`);
        return true;
      }
      openDialog(`<div class="dialog-heading"><h2 id="dialog-title">${t(onSite ? 'bookVisit' : 'bookItem')}</h2><p>${e(itemTitle(item))}</p></div>
        <form id="booking-form" class="stack-form" data-id="${id}" data-onsite="${onSite}">
          <p>${t(onSite ? 'visitRule' : campus ? 'campusDateRule' : 'dateRule', { count: item.max_days })}</p>
          ${campus ? `<p>${t('stockSelected')}</p><p>${t('location')}: ${e(localized(item, 'location'))}${item.room ? ' · ' + e(item.room) : onSite ? ' · ' + t('roomPending') : ''}</p>` : ''}
          <div class="form-row"><label>${t(onSite ? 'visitDate' : 'startDate')}<input name="start_date" type="date" min="${firstDay}" required></label>
          ${onSite ? '' : `<label>${t('endDate')}<input name="end_date" type="date" min="${firstDay}" required></label>`}</div>
          ${onSite ? `<div class="form-row"><label>${t('visitStart')}<input name="start_time" type="time" required></label><label>${t('visitEnd')}<input name="end_time" type="time" required></label></div>` : ''}
          <label>${t('message')}<textarea name="message" maxlength="500" rows="3"></textarea></label><p class="form-error" role="alert"></p><button class="button primary" type="submit">${t('sendRequest')}</button></form>`);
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
        if (form.dataset.onsite === 'true') body.end_date = body.start_date;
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
