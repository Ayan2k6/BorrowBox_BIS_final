import { api } from './api.js';
import { errorMessage, language, localized, t } from './i18n.js';

const messages = {
  kk: {
    title: 'Студенттердің ұсыныстары',
    intro: 'Қажет заттарды ұсынып, пайдаланғыңыз келетін заттарға дауыс беріңіз. Дауыс саны ҚБТУ-ға қай затты алдымен сатып алу керегін анықтауға көмектеседі.',
    propose: 'Зат ұсыну', demand: 'Дауыс саны бойынша ұсыныстар', decisions: 'Жоспарланған және қолжетімді заттар',
    noIdeas: 'Кампусқа қажет алғашқы затты ұсыныңыз.',
    onSite: 'Сол жерде пайдалану', loan: 'Уақытша алып, қайтару', format: 'Затты пайдалану тәсілі',
    onSiteHint: 'Студенттер кампуста сол жерде пайдалана алатын кез келген затты ұсыныңыз. Мысалы, пианино, бильярд үстелі немесе ойын автоматы.',
    venue: 'Кампустағы орны', room: 'Бөлме немесе аймақ', roomHint: 'Мысалы, бірінші қабаттағы демалыс бөлмесі',
    proposed: 'Дауыс беру жүріп жатыр', planned: 'Жоспарланған', available: 'Қолжетімді', status: 'Күйі', manage: 'Күйін өзгерту',
    vote: 'Дауыс беру', unvote: 'Дауысты қайтарып алу', voted: 'Дауыс берілді', votes: 'Дауыс саны', posted: 'Ұсыныс қосылды.',
    saved: 'Ұсыныс жаңартылды.', wish_duplicate: 'Мұндай ұсыныс бар. Сол ұсынысқа дауыс бере аласыз.',
    wish_vote_closed: 'Бұл ұсыныс бойынша дауыс беру аяқталды.', admin_required: 'Ұсыныстың күйін тек әкімші өзгерте алады.',
  },
  en: {
    title: 'Student wish list', intro: 'Suggest equipment and vote for what you would use. KBTU can use the ranking to decide what to buy next.',
    propose: 'Suggest an item', demand: 'Ideas ranked by votes', decisions: 'Planned and available',
    noIdeas: 'Be the first to suggest something for campus.',
    onSite: 'Use on site', loan: 'Borrow and return', format: 'How students would use it',
    onSiteHint: 'Suggest anything students can use on campus, such as a piano, pool table or arcade machine.',
    venue: 'Campus location', room: 'Room or area', roomHint: 'Example: ground-floor recreation room',
    proposed: 'Open for voting', planned: 'Planned', available: 'Available', status: 'Status', manage: 'Update status',
    vote: 'Vote', unvote: 'Remove vote', voted: 'Voted', votes: 'Votes', posted: 'Suggestion added.',
    saved: 'Suggestion updated.', wish_duplicate: 'This idea already exists. Vote for the original suggestion.',
    wish_vote_closed: 'Voting has closed for this suggestion.', admin_required: 'Only an admin can update this status.',
  },
  ru: {
    title: 'Список пожеланий студентов', intro: 'Предлагайте вещи и голосуйте за то, чем будете пользоваться. Рейтинг поможет КБТУ решить, что закупить в первую очередь.',
    propose: 'Предложить вещь', demand: 'Идеи по числу голосов', decisions: 'Запланировано и доступно',
    noIdeas: 'Предложите первую вещь для кампуса.',
    onSite: 'На месте', loan: 'Взять и вернуть', format: 'Как пользоваться вещью',
    onSiteHint: 'Предложите любую вещь, которой студенты смогут пользоваться на месте в кампусе, например пианино, бильярдный стол или игровой автомат.',
    venue: 'Место в кампусе', room: 'Кабинет или зона', roomHint: 'Например, комната отдыха на первом этаже',
    proposed: 'Идёт голосование', planned: 'Запланировано', available: 'Доступно', status: 'Статус', manage: 'Изменить статус',
    vote: 'Голосовать', unvote: 'Убрать голос', voted: 'Голос учтён', votes: 'Голоса', posted: 'Идея добавлена.',
    saved: 'Идея обновлена.', wish_duplicate: 'Такая идея уже есть. Можно проголосовать за неё.',
    wish_vote_closed: 'Голосование за эту идею уже закрыто.', admin_required: 'Изменить статус может администратор.',
  },
};

const msg = key => messages[language][key];
const wishError = error => msg(error.message) || errorMessage(error.message);

export function createWishlistUI({ state, escape, option, button, authDialog, openDialog, closeDialog, toast }) {
  let ideas = [];
  let version = 0;
  const details = idea => [localized(idea, 'location'), idea.room].filter(Boolean).join(' · ');

  function shell() {
    return '<section class="about-page wishlist-page" aria-labelledby="wishlist-title">' +
      '<div class="wish-heading"><div><h1 id="wishlist-title">' + msg('title') + '</h1><p class="about-intro">' + msg('intro') +
      '</p></div>' + button(msg('propose'), 'wish-new', 'button primary') + '</div>' +
      '<p class="wish-hint">' + msg('onSiteHint') + '</p><div id="wishlist-ideas" aria-live="polite" aria-busy="true"></div></section>';
  }

  function card(idea) {
    const open = idea.status === 'proposed';
    const voteControl = open ? button(msg(idea.voted ? 'voted' : 'vote'), 'wish-vote',
      'button ' + (idea.voted ? 'primary' : 'secondary'),
      'data-id="' + idea.id + '" aria-pressed="' + Boolean(idea.voted) + '" aria-label="' + escape(msg(idea.voted ? 'unvote' : 'vote') + ' · ' + idea.title) + '"') : '';
    const manageControl = state.user?.role === 'admin'
      ? button(msg('manage'), 'wish-manage', 'button secondary', 'data-id="' + idea.id + '"') : '';
    return '<article class="wish-card"><div class="wish-copy"><div class="wish-tags"><span>' +
      msg(idea.format === 'on_site' ? 'onSite' : 'loan') + '</span>' +
      (!open ? '<span>' + msg(idea.status) + '</span>' : '') +
      '</div><h3>' + escape(idea.title) + '</h3><p>' + escape(idea.description) + '</p>' +
      (idea.format === 'on_site' ? '<p class="wish-venue">' + escape(details(idea)) + '</p>' : '') +
      '</div><div class="wish-actions"><span>' + msg('votes') + ' · <strong>' + idea.votes +
      '</strong></span>' + voteControl + manageControl + '</div></article>';
  }

  async function load(focusId) {
    const list = document.querySelector('#wishlist-ideas');
    if (!list) return;
    const request = ++version;
    try {
      const result = await api('/api/wishlist');
      if (request !== version || !list.isConnected) return;
      ideas = result.ideas;
      const proposed = ideas.filter(idea => idea.status === 'proposed');
      const decided = ideas.filter(idea => idea.status !== 'proposed');
      list.innerHTML = '<h2>' + msg('demand') + '</h2>' +
        (proposed.length ? proposed.map(card).join('') : '<p class="empty-state">' + msg('noIdeas') + '</p>') +
        (decided.length ? '<h2>' + msg('decisions') + '</h2>' + decided.map(card).join('') : '');
      if (focusId) list.querySelector('[data-action="wish-vote"][data-id="' + focusId + '"]')?.focus();
    } catch (error) {
      if (request !== version || !list.isConnected) return;
      list.innerHTML = '<p role="alert">' + escape(wishError(error)) + '</p>' +
        button(t('retry'), 'wish-retry', 'button secondary');
    } finally {
      if (request === version) list.removeAttribute('aria-busy');
    }
  }

  function locationField(selected, hidden = false) {
    return '<label class="wish-location"' + (hidden ? ' hidden' : '') + '>' + msg('venue') +
      '<select name="location_id"' + (hidden ? ' disabled' : ' required') + '>' +
      option('', t('chooseLocation'), selected) +
      state.meta.locations.map(row => option(row.id, localized(row), selected)).join('') + '</select></label>';
  }

  function form(idea) {
    const manage = Boolean(idea);
    const fields = manage
      ? '<label>' + msg('status') + '<select name="status">' +
        ['proposed', 'planned', 'available'].map(value => option(value, msg(value), idea.status)).join('') +
        '</select></label>' + (idea.format === 'on_site' ? locationField(idea.location_id) +
        '<label>' + msg('room') + '<input name="room" maxlength="120" value="' + escape(idea.room) +
        '" placeholder="' + msg('roomHint') + '"' + (idea.status === 'available' ? ' required minlength="3"' : '') + '></label>' : '')
      : '<label>' + t('title') + '<input name="title" minlength="3" maxlength="90" required></label>' +
        '<label>' + t('description') + '<textarea name="description" rows="3" minlength="10" maxlength="600" required></textarea></label>' +
        '<label>' + msg('format') + '<select name="format">' +
        option('loan', msg('loan'), 'loan') + option('on_site', msg('onSite'), 'loan') + '</select></label>' +
        locationField('', true);
    openDialog('<div class="dialog-heading"><h2 id="dialog-title">' + msg(manage ? 'manage' : 'propose') + '</h2>' +
      (manage ? '<p>' + escape(idea.title) + '</p>' : '') + '</div>' +
      '<form id="wish-form" class="stack-form" data-id="' + (idea?.id || '') + '">' + fields +
      '<p class="form-error" role="alert"></p><button class="button primary" type="submit">' +
      (manage ? t('saveChanges') : msg('propose')) + '</button></form>');
  }

  function change(element) {
    const wishForm = element.form;
    if (wishForm?.id !== 'wish-form') return;
    if (element.name === 'format') {
      const onSite = element.value === 'on_site';
      const field = wishForm.elements.location_id;
      field.closest('label').hidden = !onSite;
      field.disabled = !onSite;
      field.required = onSite;
    }
    if (element.name === 'status' && wishForm.elements.room) {
      wishForm.elements.room.required = element.value === 'available';
      wishForm.elements.room.minLength = element.value === 'available' ? 3 : 0;
    }
  }

  async function action(element) {
    const name = element.dataset.action;
    if (!name.startsWith('wish-')) return false;
    if (name === 'wish-retry') {
      await load();
    } else if (!state.user) {
      authDialog();
    } else if (name === 'wish-new') {
      form();
    } else {
      const idea = ideas.find(row => row.id === Number(element.dataset.id));
      if (!idea) return true;
      if (name === 'wish-manage' && state.user.role === 'admin') form(idea);
      if (name === 'wish-vote') {
        element.disabled = true;
        try {
          await api('/api/wishlist/' + idea.id + '/vote', { method: idea.voted ? 'DELETE' : 'PUT', body: {} });
          await load(idea.id);
        } catch (error) {
          toast(wishError(error));
          if (error.message === 'wish_vote_closed') await load();
        } finally {
          element.disabled = false;
        }
      }
    }
    return true;
  }

  async function submit(formElement) {
    if (formElement.id !== 'wish-form') return false;
    const control = formElement.querySelector('[type="submit"]');
    if (control.disabled) return true;
    const feedback = formElement.querySelector('.form-error');
    control.disabled = true;
    feedback.textContent = '';
    const body = Object.fromEntries(new FormData(formElement));
    const id = formElement.dataset.id;
    try {
      await api(id ? '/api/wishlist/' + id : '/api/wishlist', { method: id ? 'PATCH' : 'POST', body });
      if (formElement.isConnected) closeDialog();
      await load();
      toast(msg(id ? 'saved' : 'posted'));
    } catch (error) {
      feedback.textContent = wishError(error);
    } finally {
      control.disabled = false;
    }
    return true;
  }

  return { shell, load, action, change, submit };
}
