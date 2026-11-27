import * as S from './store.js';
import { I, LOGO } from './icons.js';
import {
  $, $$, esc, num, timeAgo, fullDate, monthYear, richText, toast, openModal, closeModal, modalOpen,
  confirmBox, menu, closeMenu, readImage, avatar,
} from './ui.js';

S.load();
const app = $('#app');
const GUEST_KEY = 'bk_guest';
const isGuestBrowsing = () => sessionStorage.getItem(GUEST_KEY) === '1';
const userExists = h => !!S.userByHandle(h);
const PLACEHOLDERS = ['بقولك ايه…', 'اسمع دي بقى…', 'حصل ايه النهارده؟', 'قول اللي في نفسك…', 'عندك رأي؟ قوله…', 'فضفض شوية…'];
const pick = a => a[Math.floor(Math.random() * a.length)];

/* ====================== theme ====================== */
function applyTheme() {
  const pref = localStorage.getItem('bk_theme') || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]')?.setAttribute('content', dark ? '#14101F' : '#7B5CFF');
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

/* ====================== PWA install ====================== */
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $$('[data-act=install]').forEach(b => (b.hidden = false)); });
addEventListener('appinstalled', () => { installEvt = null; toast('التطبيق اتنزل على جهازك 🎉'); render(); });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

/* ====================== router ====================== */
function route() {
  const raw = location.hash.slice(1) || '/home';
  const [path, qs] = raw.split('?');
  return { parts: path.split('/').filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || '') };
}
const go = h => { location.hash = h; };

function render(keepScroll = false) {
  closeMenu();
  const y = scrollY;
  const r = route();
  const meU = S.me();
  const page = r.parts[0] || 'home';

  if (page === 'login' || page === 'signup' || (!meU && !isGuestBrowsing() && page === 'home')) {
    if (meU) return go('#/home');
    app.innerHTML = authView(page === 'signup' ? 'signup' : 'login');
    document.title = 'بقولك ايه';
    return;
  }
  if (!meU && ['notifications', 'bookmarks', 'settings'].includes(page)) return go('#/login');

  let view;
  try { view = VIEWS[page]?.(r, meU) ?? notFound(); }
  catch (err) { console.error(err); view = notFound('حصلت مشكلة وإحنا بنفتح الصفحة دي'); }

  app.innerHTML = shell(page, meU, view);
  if (keepScroll) scrollTo(0, y); else scrollTo(0, 0);
  if (r.q.get('compose') === '1' && meU && !modalOpen()) openComposer({});
}
addEventListener('hashchange', () => { closeModal(); render(); });
const refresh = () => render(true);

/* ====================== shell ====================== */
const NAV = [
  ['home', '#/home', I.home, 'الرئيسية'],
  ['explore', '#/explore', I.search, 'استكشف'],
  ['notifications', '#/notifications', I.bell, 'الإشعارات'],
  ['bookmarks', '#/bookmarks', I.bookmark, 'المحفوظات'],
  ['profile', null, I.user, 'بروفايلي'],
  ['settings', '#/settings', I.settings, 'الإعدادات'],
];

function shell(page, meU, view) {
  const unread = meU ? S.unreadCount(meU.id) : 0;
  const myProfile = meU && page === 'u' && route().parts[1]?.toLowerCase() === meU.handle.toLowerCase();
  const navItem = ([key, href, icon, label], mobile = false) => {
    if (!meU && ['notifications', 'bookmarks', 'profile', 'settings'].includes(key)) return '';
    if (mobile && ['bookmarks', 'settings'].includes(key)) return '';
    const h = key === 'profile' ? `#/u/${meU.handle}` : href;
    const active = key === page || (key === 'profile' && myProfile);
    const badge = key === 'notifications' && unread ? `<span class="badge">${num(unread)}</span>` : '';
    return `<a href="${h}" class="nav-item ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''}>${icon}${badge}<span>${label}</span></a>`;
  };
  return `
  <div class="shell">
    <aside class="side-nav">
      <a href="#/home" class="brand">${LOGO}<span class="wordmark">بقولك ايه</span></a>
      <nav>${NAV.map(n => navItem(n)).join('')}</nav>
      ${meU ? `<button class="btn btn-primary btn-big compose-btn" data-act="compose">${I.pen}<span>قول حاجة</span></button>`
            : `<a class="btn btn-primary btn-big" href="#/signup">${I.sparkle}<span>اعمل حساب</span></a>`}
      <button class="btn btn-ghost install-btn" data-act="install" ${installEvt ? '' : 'hidden'}>${I.download}<span>نزّل التطبيق</span></button>
      ${meU ? `<button class="me-chip" data-act="meMenu">${avatar(meU, 'sm', false)}<span class="me-names"><b>${esc(meU.name)}</b><small>@${esc(meU.handle)}</small></span>${I.more}</button>` : ''}
    </aside>
    <main id="main" class="main">${view}</main>
    <aside class="side-extra">${extraColumn(meU)}</aside>
  </div>
  <nav class="bottom-nav">${NAV.map(n => navItem(n, true)).join('')}</nav>
  ${meU ? `<button class="fab" data-act="compose" aria-label="قول حاجة">${I.pen}</button>` : ''}
  ${!meU ? `<div class="guest-bar"><span>${LOGO}<b>انت بتتفرج كزائر.</b> سجّل عشان تقول وتتفاعل.</span><span class="row"><a class="btn btn-ghost" href="#/login">دخول</a><a class="btn btn-lime" href="#/signup">حساب جديد</a></span></div>` : ''}`;
}

function extraColumn(meU) {
  const vid = meU?.id || null;
  const tr = S.trends(vid, 6);
  const sug = meU ? S.suggestions(vid) : S.suggestions(null);
  return `
    <form class="search-box" data-form="search"><span>${I.search}</span><input name="q" type="search" placeholder="دوّر على ناس أو كلام…" aria-label="بحث"></form>
    <section class="card trends-card"><h3>${I.sparkle} الناس بتقول ايه</h3>
      ${tr.map((t, i) => `<a class="trend" href="#/explore?q=${encodeURIComponent('#' + t.tag)}"><small>${num(i + 1)} · ترند</small><b>#${esc(t.tag)}</b><small>${num(t.count)} قولة</small></a>`).join('') || '<p class="muted">لسه مفيش ترند</p>'}
    </section>
    ${sug.length ? `<section class="card"><h3>${I.userPlus} ناس تعرفهم</h3>${sug.map(u => userRow(u, meU)).join('')}</section>` : ''}
    <footer class="foot">بقولك ايه © ${new Date().getFullYear()} · مشروع تجريبي (PWA) · البيانات متخزنة على جهازك</footer>`;
}

/* ====================== auth ====================== */
function authView(mode) {
  const signup = mode === 'signup';
  return `
  <div class="auth">
    <section class="auth-hero">
      <div class="hero-logo">${LOGO}</div>
      <h1 class="wordmark big">بقولك ايه</h1>
      <p class="hero-line">قول اللي في نفسك… <mark>في ٢٨٠ حرف</mark></p>
      <div class="stickers" aria-hidden="true">
        <span class="sticker s1">#أول_قولة</span><span class="sticker s2">❤️ ١٢٣</span><span class="sticker s3">رددها 🔁</span><span class="sticker s4">@انت</span>
      </div>
    </section>
    <section class="auth-card card">
      <div class="seg">
        <a href="#/login" class="${signup ? '' : 'on'}">دخول</a><a href="#/signup" class="${signup ? 'on' : ''}">حساب جديد</a>
      </div>
      <form data-form="${mode}" class="stack" novalidate>
        ${signup ? `<label class="field"><span>اسمك</span><input name="name" maxlength="40" required autocomplete="name" placeholder="مثلاً: نور"></label>` : ''}
        <label class="field"><span>اليوزر</span><div class="prefix"><b>@</b><input name="handle" dir="ltr" required autocomplete="username" placeholder="nour_draws"></div></label>
        <label class="field"><span>الباسورد</span><input name="password" type="password" dir="ltr" required autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="••••••"></label>
        <p class="form-err" role="alert"></p>
        <button class="btn btn-primary btn-big" type="submit">${signup ? 'يلا نبدأ' : 'ادخل'}</button>
      </form>
      <div class="or"><span>أو</span></div>
      <div class="stack">
        <button class="btn btn-lime" data-act="demo">${I.sparkle} جرّب بحساب تجريبي</button>
        <button class="btn btn-ghost" data-act="guest">اتفرج بس من غير حساب</button>
      </div>
      <p class="muted small center">الحسابات التجريبية باسورد كلها <code dir="ltr">123456</code></p>
    </section>
  </div>`;
}

/* ====================== post card ====================== */
function postCard(item, meU, opts = {}) {
  const p = item.post || item;
  const a = S.getUser(p.author);
  if (!a) return '';
  const vid = meU?.id || null;
  const c = S.counts(p.id, vid);
  const liked = S.hasLiked(p.id, vid), rep = S.hasReposted(p.id, vid), bm = S.hasBookmarked(p.id, vid);
  const by = item.kind === 'repost' ? S.getUser(item.by) : null;
  const parent = p.replyTo ? S.getPost(p.replyTo) : null;
  const parentAuthor = parent && S.getUser(parent.author);
  const big = opts.big;

  const ctx = item.kind === 'repost'
    ? `<div class="post-ctx">${I.repost}<a href="#/u/${esc(by.handle)}">${by.id === vid ? 'انت' : esc(by.name)}</a> رددها</div>`
    : item.kind === 'pinned' ? `<div class="post-ctx">${I.pin} قولة متثبتة</div>` : '';

  const replyLine = p.replyTo && !opts.hideReplyLine
    ? `<div class="reply-line">رد على ${parentAuthor ? `<a href="#/u/${esc(parentAuthor.handle)}">@${esc(parentAuthor.handle)}</a>` : '<span>قولة اتمسحت</span>'}</div>` : '';

  const lockTag = p.audience === 'followers' ? `<span class="aud-tag" title="للمتابعين بس">${I.lock}</span>` : '';

  const actions = `
    <footer class="post-actions">
      <button class="act act-reply" data-act="reply" data-id="${p.id}" aria-label="رد">${I.reply}<span>${c.replies ? num(c.replies) : ''}</span></button>
      <button class="act act-repost ${rep ? 'on' : ''}" data-act="repostMenu" data-id="${p.id}" aria-label="ردد" ${p.audience === 'followers' ? 'disabled title="القولة دي للمتابعين بس"' : ''}>${I.repost}<span>${c.reposts + c.quotes ? num(c.reposts + c.quotes) : ''}</span></button>
      <button class="act act-like ${liked ? 'on' : ''}" data-act="like" data-id="${p.id}" aria-label="عجبني" aria-pressed="${liked}">${liked ? I.heartFill : I.heart}<span>${c.likes ? num(c.likes) : ''}</span></button>
      <button class="act act-bm ${bm ? 'on' : ''}" data-act="bookmark" data-id="${p.id}" aria-label="احفظ">${bm ? I.bookmarkFill : I.bookmark}</button>
      <button class="act act-share" data-act="share" data-id="${p.id}" aria-label="شارك">${I.share}</button>
    </footer>`;

  const stats = big ? `
    <div class="post-time">${fullDate(p.createdAt)}${p.audience === 'followers' ? ` · ${I.lock} للمتابعين بس` : ''}</div>
    <div class="post-stats">
      <a href="#/post/${p.id}/reposts"><b>${num(c.reposts)}</b> ترديد</a>
      <a href="#/post/${p.id}/quotes"><b>${num(c.quotes)}</b> اقتباس</a>
      <a href="#/post/${p.id}/likes"><b>${num(c.likes)}</b> إعجاب</a>
      <a href="#/post/${p.id}"><b>${num(c.replies)}</b> رد</a>
    </div>` : '';

  return `
  <article class="post ${big ? 'post-big' : ''} ${opts.thread ? 'in-thread' : ''}" style="--vibe:${esc(a.color)}" ${big ? '' : `data-open="#/post/${p.id}"`} data-pid="${p.id}">
    ${ctx}
    <div class="post-grid">
      <div class="post-av">${avatar(a)}${opts.thread ? '<span class="thread-line"></span>' : ''}</div>
      <div class="post-body">
        <header class="post-head">
          <a class="pname" href="#/u/${esc(a.handle)}">${esc(a.name)}</a>${a.verified ? I.verified : ''}
          <span class="phandle" dir="ltr">@${esc(a.handle)}</span>
          ${big ? '' : `<span class="dot">·</span><time datetime="${new Date(p.createdAt).toISOString()}" title="${esc(fullDate(p.createdAt))}">${timeAgo(p.createdAt)}</time>`}
          ${lockTag}
          <button class="act more" data-act="postMenu" data-id="${p.id}" aria-label="خيارات">${I.more}</button>
        </header>
        ${replyLine}
        ${p.text ? `<div class="post-text" dir="auto">${richText(p.text, userExists)}</div>` : ''}
        ${p.image ? `<div class="post-img"><img src="${esc(p.image)}" alt="صورة مرفقة" loading="lazy"></div>` : ''}
        ${p.poll ? pollHTML(p, vid) : ''}
        ${p.quoteOf && !opts.noQuote ? quoteEmbed(p.quoteOf, vid) : ''}
        ${stats}
        ${opts.noActions ? '' : actions}
      </div>
    </div>
  </article>`;
}

function quoteEmbed(qid, vid) {
  const q = S.getPost(qid);
  if (!q) return `<div class="quote-embed gone">القولة دي اتمسحت 🫥</div>`;
  if (!S.canView(q, vid)) return `<div class="quote-embed gone">${I.lock} القولة دي مش متاحة ليك</div>`;
  const a = S.getUser(q.author);
  return `<div class="quote-embed" data-open="#/post/${q.id}" style="--vibe:${esc(a.color)}">
    <div class="qe-head">${avatar(a, 'xs', false)}<b>${esc(a.name)}</b><span class="phandle" dir="ltr">@${esc(a.handle)}</span><span class="dot">·</span><span>${timeAgo(q.createdAt)}</span></div>
    ${q.text ? `<div class="post-text" dir="auto">${richText(q.text, userExists)}</div>` : ''}
    ${q.image ? `<div class="post-img sm"><img src="${esc(q.image)}" alt="" loading="lazy"></div>` : ''}
  </div>`;
}

function pollHTML(p, vid) {
  const total = p.poll.options.reduce((s, o) => s + o.votes.length, 0);
  const voted = vid && p.poll.options.some(o => o.votes.includes(vid));
  const ended = Date.now() > p.poll.endsAt;
  const show = voted || ended || !vid || vid === p.author;
  const left = p.poll.endsAt - Date.now();
  const leftTxt = ended ? 'الاستطلاع خلص' : left > 36e5 ? `فاضل ${num(Math.ceil(left / 36e5))} ساعة` : `فاضل ${num(Math.ceil(left / 6e4))} دقيقة`;
  return `<div class="poll">${p.poll.options.map((o, i) => {
    const pct = total ? Math.round((o.votes.length / total) * 100) : 0;
    const mine = vid && o.votes.includes(vid);
    return show
      ? `<div class="poll-res ${mine ? 'mine' : ''}"><span class="bar" style="width:${pct}%"></span><span class="lbl">${esc(o.t)} ${mine ? I.check : ''}</span><b>${num(pct)}٪</b></div>`
      : `<button class="poll-opt" data-act="vote" data-id="${p.id}" data-i="${i}">${esc(o.t)}</button>`;
  }).join('')}<small class="muted">${num(total)} صوت · ${leftTxt}</small></div>`;
}

function userRow(u, meU, extra = '') {
  const vid = meU?.id;
  let btn = '';
  if (vid && u.id !== vid) {
    btn = S.hasBlocked(vid, u.id)
      ? `<button class="btn btn-danger btn-sm" data-act="unblock" data-uid="${u.id}">شيل البلوك</button>`
      : S.isFollowing(vid, u.id)
        ? `<button class="btn btn-ghost btn-sm following" data-act="unfollow" data-uid="${u.id}"><span class="t1">متابعه</span><span class="t2">الغي</span></button>`
        : `<button class="btn btn-ink btn-sm" data-act="follow" data-uid="${u.id}">تابع</button>`;
  } else if (!vid) btn = `<a class="btn btn-ink btn-sm" href="#/login">تابع</a>`;
  const followsYou = vid && u.id !== vid && S.isFollowing(u.id, vid) ? '<span class="chip">بيتابعك</span>' : '';
  return `<div class="user-row" data-open="#/u/${esc(u.handle)}">
    ${avatar(u)}
    <div class="ur-names"><a href="#/u/${esc(u.handle)}"><b>${esc(u.name)}</b></a>${u.verified ? I.verified : ''}<small dir="ltr">@${esc(u.handle)}</small>${followsYou}${u.bio ? `<p>${esc(u.bio)}</p>` : ''}</div>
    <div class="ur-btns">${extra}${btn}</div>
  </div>`;
}

const feedList = (items, meU, empty) =>
  items.length ? items.map(it => postCard(it, meU)).join('') : `<div class="empty">${empty}</div>`;

const header = (title, sub = '', back = false) =>
  `<header class="page-head">${back ? `<button class="icon-btn" data-act="back" aria-label="رجوع">${I.back}</button>` : ''}<div><h2>${title}</h2>${sub ? `<small>${sub}</small>` : ''}</div></header>`;

const tabs = (list, active) =>
  `<div class="tabs" role="tablist">${list.map(([k, label, href]) => `<a role="tab" href="${href}" class="${k === active ? 'on' : ''}" aria-selected="${k === active}">${label}</a>`).join('')}</div>`;

/* ====================== views ====================== */
const VIEWS = {
  home(r, meU) {
    const mode = meU && r.q.get('tab') === 'following' ? 'following' : 'all';
    const items = S.timeline(meU?.id || null, mode);
    const tr = S.trends(meU?.id || null, 8);
    document.title = 'الرئيسية · بقولك ايه';
    return `
      <header class="page-head home-head"><a href="#/home" class="mobile-brand">${LOGO}</a><h2 class="wordmark">بقولك ايه</h2>
        ${meU ? `<a href="#/u/${esc(meU.handle)}" class="mobile-me">${avatar(meU, 'sm', false)}</a>` : ''}</header>
      ${tr.length ? `<div class="ticker" aria-label="الترند"><div class="ticker-track">${[...tr, ...tr].map(t => `<a href="#/explore?q=${encodeURIComponent('#' + t.tag)}">#${esc(t.tag)}</a>`).join('<span>✦</span>')}</div></div>` : ''}
      ${meU ? tabs([['all', 'ليك', '#/home'], ['following', 'اللي بتتابعهم', '#/home?tab=following']], mode) : ''}
      ${meU ? `<div class="inline-composer">${composerHTML({})}</div>` : ''}
      <div class="feed">${feedList(items, meU, mode === 'following' ? 'لسه مش متابع حد؟ روح <a href="#/explore">استكشف</a> وتابع ناس 👀' : 'مفيش قولات لسه')}</div>`;
  },

  explore(r, meU) {
    const q = r.q.get('q') || '';
    const t = r.q.get('t') || 'posts';
    const vid = meU?.id || null;
    document.title = (q ? q + ' · ' : '') + 'استكشف · بقولك ايه';
    let body;
    if (q) {
      const res = S.search(q, vid);
      const enc = encodeURIComponent(q);
      body = tabs([['posts', `قولات (${num(res.posts.length)})`, `#/explore?q=${enc}`], ['people', `ناس (${num(res.users.length)})`, `#/explore?q=${enc}&t=people`]], t) +
        (t === 'people'
          ? (res.users.map(u => userRow(u, meU)).join('') || '<div class="empty">مفيش حد بالاسم ده</div>')
          : feedList(res.posts.map(post => ({ post })), meU, `مفيش قولات فيها “${esc(q)}”`));
    } else {
      const tr = S.trends(vid, 10);
      body = `<section class="explore-trends">${tr.map((x, i) => `<a class="trend-tile tt${i % 5}" href="#/explore?q=${encodeURIComponent('#' + x.tag)}"><small>${num(i + 1)}</small><b>#${esc(x.tag)}</b><span>${num(x.count)} قولة</span></a>`).join('')}</section>
        <h3 class="section-title">ناس ممكن تعجبك</h3>${S.allUsers().filter(u => u.id !== vid && !S.hasBlocked(u.id, vid)).map(u => userRow(u, meU)).join('')}`;
    }
    return `${header('استكشف')}
      <form class="search-box big" data-form="search"><span>${I.search}</span><input name="q" type="search" value="${esc(q)}" placeholder="دوّر على #هاشتاج أو @حد أو أي كلام…" aria-label="بحث"></form>
      ${body}`;
  },

  notifications(r, meU) {
    const list = S.notificationsOf(meU.id);
    const html = list.map(n => {
      const from = S.getUser(n.from);
      const p = n.postId && S.getPost(n.postId);
      const map = {
        like: [I.heartFill, 'like', 'عجبته قولتك'], repost: [I.repost, 'repost', 'ردد قولتك'],
        reply: [I.reply, 'reply', 'رد عليك'], quote: [I.quote, 'quote', 'اقتبس قولتك'],
        follow: [I.userPlus, 'follow', 'بقى بيتابعك'], mention: [I.at, 'mention', 'جاب سيرتك'],
      }[n.type];
      if (!map) return '';
      const href = n.type === 'follow' ? `#/u/${from.handle}` : p ? `#/post/${p.id}` : `#/u/${from.handle}`;
      return `<div class="notif ${n.read ? '' : 'unread'}" data-open="${href}">
        <span class="n-ico n-${map[1]}">${map[0]}</span>
        <div>${avatar(from, 'sm')}<p><a href="#/u/${esc(from.handle)}"><b>${esc(from.name)}</b></a> ${map[2]} <small class="muted">· ${timeAgo(n.at)}</small></p>
        ${p?.text ? `<p class="muted clamp">${esc(p.text)}</p>` : ''}</div></div>`;
    }).join('');
    setTimeout(() => { S.markAllRead(meU.id); $$('.nav-item .badge').forEach(b => b.remove()); }, 1200);
    document.title = 'الإشعارات · بقولك ايه';
    return `${header('الإشعارات')}${html || '<div class="empty">هادي خالص هنا… قول حاجة عشان الناس تتفاعل 🌱</div>'}`;
  },

  bookmarks(r, meU) {
    document.title = 'المحفوظات · بقولك ايه';
    const items = S.bookmarksOf(meU.id).map(post => ({ post }));
    return `${header('المحفوظات', 'محدش غيرك بيشوفها')}${feedList(items, meU, 'احفظ القولات اللي عاجباك بزرار ' + I.bookmark + ' وهتلاقيها هنا')}`;
  },

  u(r, meU) {
    const u = S.userByHandle(r.parts[1] || '');
    if (!u) return notFound('الحساب ده مش موجود');
    const vid = meU?.id || null;
    const sub = r.parts[2];
    if (sub === 'followers' || sub === 'following') return followList(u, sub, meU);
    document.title = `${u.name} (@${u.handle}) · بقولك ايه`;
    const tab = r.q.get('tab') || 'posts';
    const isMe = vid === u.id;
    const blockedMe = S.hasBlocked(u.id, vid);
    const iBlocked = S.hasBlocked(vid, u.id);
    const muted = S.hasMuted(vid, u.id);
    const fers = S.followersOf(u.id).length, fing = S.followingOf(u.id).length;
    const followsMe = vid && !isMe && S.isFollowing(u.id, vid);
    let btns = '';
    if (isMe) btns = `<a class="btn btn-ghost" href="#/settings">${I.pen} عدّل البروفايل</a>`;
    else if (vid) {
      btns = `<button class="icon-btn bordered" data-act="userMenu" data-uid="${u.id}" aria-label="خيارات">${I.more}</button>` +
        (iBlocked ? `<button class="btn btn-danger" data-act="unblock" data-uid="${u.id}">شيل البلوك</button>`
          : blockedMe ? '' : S.isFollowing(vid, u.id)
            ? `<button class="btn btn-ghost following" data-act="unfollow" data-uid="${u.id}"><span class="t1">متابعه</span><span class="t2">الغي المتابعة</span></button>`
            : `<button class="btn btn-ink" data-act="follow" data-uid="${u.id}">${I.userPlus} تابع</button>`);
    } else btns = `<a class="btn btn-ink" href="#/login">تابع</a>`;

    let body;
    if (blockedMe) body = `<div class="empty">${I.block}<br>الحساب ده عاملك بلوك، مش هتقدر تشوف قولاته.</div>`;
    else if (iBlocked) body = `<div class="empty">${I.block}<br>انت عامل بلوك لـ @${esc(u.handle)}.<br><small>شيل البلوك عشان تشوف قولاته.</small></div>`;
    else {
      const items = S.userFeed(u.id, tab, vid);
      body = tabs([['posts', 'قولات', `#/u/${u.handle}`], ['replies', 'ردود', `#/u/${u.handle}?tab=replies`], ['media', 'صور', `#/u/${u.handle}?tab=media`], ['likes', 'إعجابات', `#/u/${u.handle}?tab=likes`]], tab) +
        (tab === 'media' && items.length
          ? `<div class="media-grid">${items.map(it => `<a href="#/post/${it.post.id}"><img src="${esc(it.post.image)}" alt="" loading="lazy"></a>`).join('')}</div>`
          : feedList(items, meU, isMe ? 'لسه مقولتش حاجة هنا ✨' : 'مفيش حاجة هنا لسه'));
    }
    return `${header(esc(u.name), `${num(S.userFeed(u.id, 'posts', vid).length)} قولة`, true)}
      <section class="profile" style="--vibe:${esc(u.color)}">
        <div class="banner"><span class="b1"></span><span class="b2"></span><span class="b3"></span></div>
        <div class="profile-top">${avatar(u, 'xl', false)}<div class="row">${btns}</div></div>
        <h1 class="pname-big">${esc(u.name)} ${u.verified ? I.verified : ''}</h1>
        <div class="phandle" dir="ltr">@${esc(u.handle)} ${followsMe ? '<span class="chip">بيتابعك</span>' : ''} ${muted ? '<span class="chip warn">مكتوم</span>' : ''}</div>
        ${u.bio ? `<p class="bio" dir="auto">${richText(u.bio, userExists)}</p>` : ''}
        <div class="meta">
          ${u.location ? `<span>${I.location}${esc(u.location)}</span>` : ''}
          ${u.website ? `<a href="${esc(/^https?:/.test(u.website) ? u.website : 'https://' + u.website)}" target="_blank" rel="noopener noreferrer">${I.link}${esc(u.website.replace(/^https?:\/\//, ''))}</a>` : ''}
          <span>${I.calendar}انضم ${monthYear(u.joined)}</span>
        </div>
        <div class="counts"><a href="#/u/${esc(u.handle)}/following"><b>${num(fing)}</b> بيتابع</a><a href="#/u/${esc(u.handle)}/followers"><b>${num(fers)}</b> متابع</a></div>
      </section>
      ${body}`;
  },

  post(r, meU) {
    const p = S.getPost(r.parts[1]);
    const vid = meU?.id || null;
    if (!p) return `${header('قولة', '', true)}<div class="empty">القولة دي اتمسحت أو مش موجودة 🫥</div>`;
    if (!S.canView(p, vid)) {
      const a = S.getUser(p.author);
      const why = S.hasBlocked(vid, p.author) ? 'انت عامل بلوك لصاحب القولة دي.'
        : S.hasBlocked(p.author, vid) ? 'صاحب القولة دي عاملك بلوك.'
          : `القولة دي للمتابعين بس. تابع @${esc(a?.handle || '')} عشان تشوفها.`;
      return `${header('قولة', '', true)}<div class="empty">${I.lock}<br>${why}</div>`;
    }
    const a = S.getUser(p.author);
    document.title = `${a.name}: “${[...p.text].slice(0, 40).join('')}” · بقولك ايه`;
    // سلسلة الردود اللي فوق
    const chain = [];
    let cur = p.replyTo && S.getPost(p.replyTo);
    while (cur && chain.length < 10) { chain.unshift(cur); cur = cur.replyTo && S.getPost(cur.replyTo); }
    const parentsHTML = chain.map(x => S.canView(x, vid) ? postCard({ post: x }, meU, { thread: true }) : `<div class="quote-embed gone">${I.lock} قولة مش متاحة</div>`).join('');
    const missingRoot = p.replyTo && !S.getPost(p.replyTo) ? `<div class="quote-embed gone">القولة الأصلية اتمسحت 🫥</div>` : '';

    const tab = r.parts[2] || 'replies';
    let list;
    if (tab === 'quotes') list = feedList(S.quotesOf(p.id, vid).map(post => ({ post })), meU, 'محدش اقتبسها لسه');
    else if (tab === 'likes') list = S.likersOf(p.id).map(id => userRow(S.getUser(id), meU)).join('') || '<div class="empty">محدش عمل إعجاب لسه</div>';
    else if (tab === 'reposts') list = S.repostersOf(p.id).map(id => userRow(S.getUser(id), meU)).join('') || '<div class="empty">محدش رددها لسه</div>';
    else list = (meU ? `<div class="inline-composer reply-composer">${composerHTML({ replyTo: p.id, compact: true })}</div>` : '') +
      feedList(S.repliesTo(p.id, vid).map(post => ({ post })), meU, 'مفيش ردود لسه — كن أول واحد يرد 💬');

    return `${header('قولة', '', true)}${missingRoot}${parentsHTML}
      ${postCard({ post: p }, meU, { big: true, hideReplyLine: chain.length > 0 })}
      ${tabs([['replies', 'الردود', `#/post/${p.id}`], ['quotes', 'الاقتباسات', `#/post/${p.id}/quotes`], ['reposts', 'رددوها', `#/post/${p.id}/reposts`], ['likes', 'عجبتهم', `#/post/${p.id}/likes`]], tab)}
      ${list}`;
  },

  settings(r, meU) {
    document.title = 'الإعدادات · بقولك ايه';
    const theme = localStorage.getItem('bk_theme') || 'auto';
    const muted = S.mutedList(meU.id).map(S.getUser);
    const blocked = S.blockedList(meU.id).map(S.getUser);
    return `${header('الإعدادات')}
    <section class="card settings-card">
      <h3>${I.user} البروفايل</h3>
      <form data-form="profile" class="stack">
        <div class="av-edit">${avatar(meU, 'xl', false)}
          <div class="stack"><label class="btn btn-ghost btn-sm">${I.image} غيّر الصورة<input type="file" accept="image/*" hidden data-avatar></label>
          ${meU.avatar ? `<button type="button" class="btn btn-ghost btn-sm" data-act="removeAvatar">شيل الصورة</button>` : ''}</div></div>
        <label class="field"><span>الاسم</span><input name="name" maxlength="40" value="${esc(meU.name)}" required></label>
        <label class="field"><span>نبذة</span><textarea name="bio" maxlength="160" rows="3">${esc(meU.bio)}</textarea></label>
        <div class="grid2">
          <label class="field"><span>المكان</span><input name="location" maxlength="30" value="${esc(meU.location)}"></label>
          <label class="field"><span>الموقع</span><input name="website" maxlength="60" dir="ltr" value="${esc(meU.website)}" placeholder="example.com"></label>
        </div>
        <fieldset class="field"><legend>لونك (الفايب بتاعك)</legend><div class="swatches">
          ${S.COLORS.map(c => `<label class="sw" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === meU.color ? 'checked' : ''}><span></span></label>`).join('')}
        </div></fieldset>
        <button class="btn btn-primary" type="submit">احفظ</button>
      </form>
    </section>
    <section class="card settings-card"><h3>${I.sun} الشكل</h3>
      <div class="seg wide">${[['light', 'فاتح'], ['dark', 'غامق'], ['auto', 'زي الجهاز']].map(([k, l]) => `<button data-act="theme" data-v="${k}" class="${theme === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    </section>
    <section class="card settings-card"><h3>${I.mute} المكتومين <small class="muted">(${num(muted.length)})</small></h3>
      <p class="muted small">قولاتهم مش بتظهر في التايم لاين بتاعك، وهما مش بيعرفوا.</p>
      ${muted.map(u => userRow(u, meU, `<button class="btn btn-ghost btn-sm" data-act="unmute" data-uid="${u.id}">شيل الكتم</button>`)).join('') || '<p class="muted">مفيش حد</p>'}
    </section>
    <section class="card settings-card"><h3>${I.block} المحظورين <small class="muted">(${num(blocked.length)})</small></h3>
      <p class="muted small">مش هيقدروا يشوفوا قولاتك ولا يتابعوك.</p>
      ${blocked.map(u => userRow(u, meU)).join('') || '<p class="muted">مفيش حد</p>'}
    </section>
    <section class="card settings-card"><h3>${I.download} التطبيق</h3>
      <p class="muted small">بقولك ايه شغال كـ PWA — تقدر تنزله على الموبايل أو الكمبيوتر ويشتغل من غير نت.</p>
      <div class="row wrap">
        <button class="btn btn-lime" data-act="install" ${installEvt ? '' : 'hidden'}>${I.download} نزّل التطبيق</button>
        <button class="btn btn-ghost" data-act="logout">${I.logout} اخرج</button>
        <button class="btn btn-danger" data-act="reset">${I.trash} امسح كل البيانات</button>
      </div>
    </section>`;
  },
};

function followList(u, which, meU) {
  const vid = meU?.id;
  const ids = which === 'followers' ? S.followersOf(u.id) : S.followingOf(u.id);
  const isMine = vid === u.id && which === 'followers';
  document.title = `${which === 'followers' ? 'متابعين' : 'بيتابع'} ${u.name} · بقولك ايه`;
  return `${header(esc(u.name), '@' + esc(u.handle), true)}
    ${tabs([['followers', 'المتابعين', `#/u/${u.handle}/followers`], ['following', 'بيتابع', `#/u/${u.handle}/following`]], which)}
    ${ids.map(id => userRow(S.getUser(id), meU, isMine ? `<button class="btn btn-ghost btn-sm" data-act="removeFollower" data-uid="${id}" title="شيله من متابعينك">${I.userMinus} شيل</button>` : '')).join('')
      || `<div class="empty">${which === 'followers' ? 'مفيش متابعين لسه' : 'مش متابع حد لسه'}</div>`}`;
}

function notFound(msg = 'الصفحة دي مش موجودة') {
  return `${header('مش لاقيين حاجة', '', true)}<div class="empty big-empty">${LOGO}<p>${msg}</p><a class="btn btn-primary" href="#/home">ارجع للرئيسية</a></div>`;
}

/* ====================== composer ====================== */
function composerHTML({ replyTo = null, quoteOf = null, compact = false }) {
  const meU = S.me();
  const ph = replyTo ? 'اكتب ردك…' : quoteOf ? 'زوّد رأيك…' : pick(PLACEHOLDERS);
  return `<form class="composer ${compact ? 'compact' : ''}" data-form="compose" data-reply="${replyTo || ''}" data-quote="${quoteOf || ''}" data-aud="public">
    <div class="composer-row">${avatar(meU, 'md', false)}
      <div class="composer-main">
        <textarea name="text" rows="${compact ? 1 : 2}" placeholder="${ph}" aria-label="اكتب قولتك" dir="auto"></textarea>
        <div class="composer-media"></div>
        <div class="composer-poll" hidden>
          ${[0, 1, 2, 3].map(i => `<input name="opt${i}" maxlength="25" placeholder="اختيار ${num(i + 1)}${i > 1 ? ' (اختياري)' : ''}">`).join('')}
          <small class="muted">الاستطلاع بيفضل مفتوح ٢٤ ساعة</small>
        </div>
        ${quoteOf ? quoteEmbed(quoteOf, meU.id) : ''}
        <div class="composer-bar">
          <div class="tools">
            <label class="tool" title="صورة" aria-label="ضيف صورة">${I.image}<input type="file" accept="image/*" hidden data-img></label>
            ${replyTo ? '' : `<button type="button" class="tool" data-act="togglePoll" title="استطلاع" aria-label="استطلاع">${I.poll}</button>`}
            ${replyTo ? '' : `<button type="button" class="aud" data-act="audience">${I.globe}<span>الكل يشوفها</span></button>`}
          </div>
          <div class="send">
            <svg class="ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" class="ring-bg"/><circle cx="12" cy="12" r="10" class="ring-fg" stroke-dasharray="62.83" stroke-dashoffset="62.83"/></svg>
            <span class="left" aria-live="polite"></span>
            <button class="btn btn-primary" type="submit" disabled>${replyTo ? 'رد' : 'قول'}</button>
          </div>
        </div>
      </div>
    </div></form>`;
}

function openComposer({ replyTo = null, quoteOf = null }) {
  if (!S.me()) return askLogin();
  const meU = S.me();
  const ctx = replyTo ? postCard({ post: S.getPost(replyTo) }, meU, { noActions: true, thread: true, noQuote: true }) : '';
  openModal(`<div class="modal-head"><button class="icon-btn" data-act="closeModal" aria-label="اقفل">${I.close}</button><b>${replyTo ? 'رد' : quoteOf ? 'اقتباس' : 'قولة جديدة'}</b></div>
    ${ctx}${composerHTML({ replyTo, quoteOf })}`, 'modal-compose');
}

function updateComposer(form) {
  const ta = form.querySelector('textarea');
  const len = [...ta.value].length;
  const left = S.MAX_LEN - len;
  const fg = form.querySelector('.ring-fg');
  fg.setAttribute('stroke-dashoffset', String(62.83 * (1 - Math.min(len / S.MAX_LEN, 1))));
  form.querySelector('.ring').classList.toggle('warn', left <= 20);
  form.querySelector('.ring').classList.toggle('over', left < 0);
  form.querySelector('.left').textContent = left <= 20 ? num(left) : '';
  const pollOn = !form.querySelector('.composer-poll').hidden;
  const pollOk = !pollOn || [...form.querySelectorAll('.composer-poll input')].filter(i => i.value.trim()).length >= 2;
  const has = ta.value.trim() || form._img || form.dataset.quote || pollOn;
  form.querySelector('[type=submit]').disabled = !has || left < 0 || !pollOk;
  ta.style.height = 'auto';
  ta.style.height = Math.min(ta.scrollHeight, 320) + 'px';
}

function submitCompose(form) {
  const meU = S.me();
  const pollOn = !form.querySelector('.composer-poll').hidden;
  const poll = pollOn ? [...form.querySelectorAll('.composer-poll input')].map(i => i.value.trim()).filter(Boolean) : null;
  try {
    const p = S.createPost({
      author: meU.id, text: form.text.value, image: form._img || null,
      audience: form.dataset.aud, replyTo: form.dataset.reply || null, quoteOf: form.dataset.quote || null,
      poll: poll && poll.length >= 2 ? poll : null,
    });
    closeModal();
    toast(p.replyTo ? 'ردك وصل 💬' : 'اتقالت! 🎉', 'ok');
    if (route().q.get('compose')) go('#/home'); else refresh();
  } catch (e) { toast(e.message, 'err'); }
}

/* ====================== actions ====================== */
function askLogin() {
  openModal(`<div class="confirm center">${LOGO}<h3>سجّل الأول 👋</h3><p>عشان تقول وتتفاعل مع الناس محتاج حساب. بياخد ثواني.</p>
    <div class="stack"><a class="btn btn-primary" href="#/signup">اعمل حساب</a><a class="btn btn-ghost" href="#/login">عندي حساب</a></div></div>`, 'modal-sm');
}
const need = () => { if (!S.me()) { askLogin(); return false; } return true; };

function updatePostButtons(pid) {
  const vid = S.meId();
  const c = S.counts(pid, vid);
  const liked = S.hasLiked(pid, vid), rep = S.hasReposted(pid, vid), bm = S.hasBookmarked(pid, vid);
  $$(`[data-act=like][data-id="${pid}"]`).forEach(b => { b.classList.toggle('on', liked); b.setAttribute('aria-pressed', liked); b.innerHTML = (liked ? I.heartFill : I.heart) + `<span>${c.likes ? num(c.likes) : ''}</span>`; });
  $$(`[data-act=repostMenu][data-id="${pid}"]`).forEach(b => { b.classList.toggle('on', rep); b.querySelector('span').textContent = c.reposts + c.quotes ? num(c.reposts + c.quotes) : ''; });
  $$(`[data-act=bookmark][data-id="${pid}"]`).forEach(b => { b.classList.toggle('on', bm); b.innerHTML = bm ? I.bookmarkFill : I.bookmark; });
  const stats = $(`.post-big[data-pid="${pid}"] .post-stats`);
  if (stats) { const bs = stats.querySelectorAll('b'); bs[0].textContent = num(c.reposts); bs[1].textContent = num(c.quotes); bs[2].textContent = num(c.likes); }
}

const postURL = pid => location.href.split('#')[0] + '#/post/' + pid;

const ACTIONS = {
  compose: () => openComposer({}),
  closeModal: () => closeModal(),
  back: () => (history.length > 1 ? history.back() : go('#/home')),
  reply: el => need() && openComposer({ replyTo: el.dataset.id }),
  like: el => {
    if (!need()) return;
    const on = S.toggleLike(el.dataset.id, S.meId());
    updatePostButtons(el.dataset.id);
    if (on) $$(`[data-act=like][data-id="${el.dataset.id}"]`).forEach(b => b.classList.add('pop'));
  },
  bookmark: el => {
    if (!need()) return;
    const on = S.toggleBookmark(el.dataset.id, S.meId());
    updatePostButtons(el.dataset.id);
    toast(on ? 'اتحفظت في المحفوظات 📌' : 'اتشالت من المحفوظات');
  },
  repostMenu: el => {
    if (!need()) return;
    const pid = el.dataset.id, rep = S.hasReposted(pid, S.meId());
    menu(el, [
      { icon: I.repost, label: rep ? 'شيل الترديد' : 'رددها', fn: () => { const on = S.toggleRepost(pid, S.meId()); updatePostButtons(pid); toast(on ? 'رددتها 🔁' : 'اتشال الترديد'); } },
      { icon: I.quote, label: 'اقتبسها وقول رأيك', fn: () => openComposer({ quoteOf: pid }) },
    ]);
  },
  share: async el => {
    const url = postURL(el.dataset.id);
    if (navigator.share) { try { await navigator.share({ title: 'بقولك ايه', url }); } catch { /* cancelled */ } return; }
    try { await navigator.clipboard.writeText(url); toast('اللينك اتنسخ 🔗'); } catch { toast(url); }
  },
  vote: el => { if (!need()) return; S.vote(el.dataset.id, +el.dataset.i, S.meId()); refresh(); },
  postMenu: el => {
    const pid = el.dataset.id, p = S.getPost(pid), vid = S.meId();
    const a = S.getUser(p.author);
    const items = [{ icon: I.link, label: 'انسخ اللينك', fn: async () => { try { await navigator.clipboard.writeText(postURL(pid)); toast('اللينك اتنسخ 🔗'); } catch { toast(postURL(pid)); } } }];
    if (vid === p.author) {
      if (!p.replyTo) items.unshift({ icon: I.pin, label: S.me().pinned === pid ? 'شيل التثبيت' : 'ثبّتها في البروفايل', fn: () => { const on = S.togglePin(vid, pid); toast(on ? 'اتثبتت 📌' : 'اتشال التثبيت'); refresh(); } });
      items.push({ icon: I.trash, label: 'امسح القولة', danger: true, fn: async () => {
        if (await confirmBox({ title: 'تمسح القولة؟', body: 'مش هتقدر ترجعها تاني، وهتختفي من عند كل الناس.', ok: 'امسح', danger: true })) {
          S.deletePost(pid); toast('اتمسحت 🗑️');
          if (route().parts[0] === 'post' && route().parts[1] === pid) go('#/home'); else refresh();
        }
      } });
    } else if (vid) items.push(...userMenuItems(a));
    menu(el, items);
  },
  userMenu: el => menu(el, userMenuItems(S.getUser(el.dataset.uid))),
  follow: el => { if (!need()) return; S.follow(S.meId(), el.dataset.uid); toast(`بقيت بتتابع ${S.getUser(el.dataset.uid).name} ✨`); refresh(); },
  unfollow: el => { S.unfollow(S.meId(), el.dataset.uid); refresh(); },
  unmute: el => { S.unmute(S.meId(), el.dataset.uid); toast('اتشال الكتم 🔊'); refresh(); },
  unblock: el => { S.unblock(S.meId(), el.dataset.uid); toast('اتشال البلوك'); refresh(); },
  removeFollower: async el => {
    const u = S.getUser(el.dataset.uid);
    if (await confirmBox({ title: `تشيل @${u.handle} من متابعينك؟`, body: 'مش هيوصله إشعار، وهيقدر يتابعك تاني لو حب.', ok: 'شيله' })) {
      S.removeFollower(S.meId(), u.id); toast('اتشال من متابعينك'); refresh();
    }
  },
  togglePoll: el => {
    const f = el.closest('form'), box = f.querySelector('.composer-poll');
    box.hidden = !box.hidden;
    el.classList.toggle('on', !box.hidden);
    if (!box.hidden) { f._img = null; f.querySelector('.composer-media').innerHTML = ''; box.querySelector('input').focus(); }
    updateComposer(f);
  },
  audience: el => {
    const f = el.closest('form');
    const pub = f.dataset.aud !== 'public';
    f.dataset.aud = pub ? 'public' : 'followers';
    el.innerHTML = pub ? `${I.globe}<span>الكل يشوفها</span>` : `${I.lock}<span>المتابعين بس</span>`;
    el.classList.toggle('on', !pub);
  },
  removeImg: el => { const f = el.closest('form'); f._img = null; f.querySelector('.composer-media').innerHTML = ''; updateComposer(f); },
  theme: el => { localStorage.setItem('bk_theme', el.dataset.v); applyTheme(); refresh(); },
  install: async () => {
    if (!installEvt) return toast('من قايمة المتصفح اختار “Add to Home screen” 📲');
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    $$('[data-act=install]').forEach(b => (b.hidden = true));
  },
  logout: () => { S.logout(); sessionStorage.removeItem(GUEST_KEY); toast('مع السلامة 👋'); go('#/login'); render(); },
  reset: async () => {
    if (await confirmBox({ title: 'تمسح كل البيانات؟', body: 'كل الحسابات والقولات اللي على الجهاز ده هتتمسح وهيرجع الديمو من الأول.', ok: 'امسح الكل', danger: true })) {
      S.resetAll(); sessionStorage.removeItem(GUEST_KEY); go('#/login'); render();
    }
  },
  removeAvatar: () => { S.updateProfile(S.meId(), { avatar: null }); refresh(); },
  meMenu: el => menu(el, [
    { icon: I.user, label: 'بروفايلي', fn: () => go('#/u/' + S.me().handle) },
    { icon: I.settings, label: 'الإعدادات', fn: () => go('#/settings') },
    { icon: I.logout, label: `اخرج من @${S.me().handle}`, danger: true, fn: ACTIONS.logout },
  ]),
  demo: () => { S.demoLogin(); toast('أهلاً يا نور 👋 ده حساب تجريبي'); go('#/home'); render(); },
  guest: () => { sessionStorage.setItem(GUEST_KEY, '1'); go('#/home'); render(); },
};

function userMenuItems(u) {
  const vid = S.meId();
  if (!vid || !u || u.id === vid) return [];
  const items = [];
  if (S.isFollowing(u.id, vid)) items.push({ icon: I.userMinus, label: `شيل @${u.handle} من متابعينك`, fn: () => ACTIONS.removeFollower({ dataset: { uid: u.id } }) });
  items.push(S.hasMuted(vid, u.id)
    ? { icon: I.mute, label: `شيل الكتم عن @${u.handle}`, fn: () => { S.unmute(vid, u.id); toast('اتشال الكتم 🔊'); refresh(); } }
    : { icon: I.mute, label: `اكتم @${u.handle}`, fn: () => { S.mute(vid, u.id); toast(`كتمت @${u.handle} 🔇`); refresh(); } });
  items.push(S.hasBlocked(vid, u.id)
    ? { icon: I.block, label: `شيل البلوك عن @${u.handle}`, fn: () => { S.unblock(vid, u.id); toast('اتشال البلوك'); refresh(); } }
    : { icon: I.block, label: `اعمل بلوك لـ @${u.handle}`, danger: true, fn: async () => {
      if (await confirmBox({ title: `بلوك لـ @${u.handle}؟`, body: 'مش هيقدر يشوف قولاتك ولا يتابعك، وهتتشال المتابعة بينكم.', ok: 'بلوك', danger: true })) {
        S.block(vid, u.id); toast(`عملت بلوك لـ @${u.handle} 🚫`); refresh();
      }
    } });
  return items;
}

/* ====================== events ====================== */
document.addEventListener('click', e => {
  if (!e.target.closest('.popover')) closeMenu();
  if (e.target.matches('[data-backdrop]')) return closeModal();
  const act = e.target.closest('[data-act]');
  if (act && !act.disabled) {
    e.preventDefault(); e.stopPropagation();
    return ACTIONS[act.dataset.act]?.(act, e);
  }
  const open = e.target.closest('[data-open]');
  if (open && !e.target.closest('a, button, input, textarea, label, select, .poll')) {
    if (getSelection()?.toString()) return;
    if (modalOpen()) closeModal();
    go(open.dataset.open);
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeMenu(); if (modalOpen()) closeModal(); }
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    const f = e.target.closest?.('form[data-form=compose]');
    if (f && !f.querySelector('[type=submit]').disabled) submitCompose(f);
  }
  if (e.key === 'n' && !e.target.closest('input, textarea') && !modalOpen() && S.me()) { e.preventDefault(); openComposer({}); }
});

document.addEventListener('input', e => {
  const f = e.target.closest('form[data-form=compose]');
  if (f) updateComposer(f);
});

document.addEventListener('change', async e => {
  const t = e.target;
  if (t.matches('[data-img]') && t.files[0]) {
    const f = t.closest('form');
    try {
      f._img = await readImage(t.files[0]);
      f.querySelector('.composer-poll').hidden = true;
      f.querySelector('[data-act=togglePoll]')?.classList.remove('on');
      f.querySelector('.composer-media').innerHTML = `<div class="media-prev"><img src="${f._img}" alt="معاينة"><button type="button" class="icon-btn" data-act="removeImg" aria-label="شيل الصورة">${I.close}</button></div>`;
      updateComposer(f);
    } catch (err) { toast(err.message, 'err'); }
    t.value = '';
  }
  if (t.matches('[data-avatar]') && t.files[0]) {
    try { S.updateProfile(S.meId(), { avatar: await readImage(t.files[0], 320) }); toast('الصورة اتغيرت 📸'); refresh(); }
    catch (err) { toast(err.message === 'QUOTA' ? 'المساحة خلصت' : err.message, 'err'); }
  }
});

document.addEventListener('submit', async e => {
  const f = e.target;
  const kind = f.dataset.form;
  if (!kind) return;
  e.preventDefault();
  if (kind === 'compose') return submitCompose(f);
  if (kind === 'search') { const q = f.q.value.trim(); if (q) go('#/explore?q=' + encodeURIComponent(q)); return; }
  if (kind === 'profile') {
    const d = Object.fromEntries(new FormData(f));
    if (!d.name.trim()) return toast('الاسم مينفعش يبقى فاضي', 'err');
    S.updateProfile(S.meId(), { name: d.name.trim(), bio: d.bio.trim(), location: d.location.trim(), website: d.website.trim(), color: d.color });
    toast('اتحفظ ✅', 'ok'); return refresh();
  }
  if (kind === 'login' || kind === 'signup') {
    const err = f.querySelector('.form-err');
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true; err.textContent = '';
    try {
      const d = Object.fromEntries(new FormData(f));
      const u = kind === 'signup' ? await S.signup(d) : await S.login(d.handle, d.password);
      toast(kind === 'signup' ? `أهلاً بيك يا ${u.name} 🎉` : `منور يا ${u.name} 👋`, 'ok');
      go('#/home'); render();
      if (kind === 'signup') setTimeout(() => openComposer({}), 400);
    } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  }
});

// لو حد عدّل البيانات في تاب تاني
addEventListener('storage', e => { if (e.key === 'bk_db_v1' || e.key === 'bk_session') { S.load(); refresh(); } });

render();
