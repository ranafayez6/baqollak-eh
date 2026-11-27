import * as S from './store.js';
import { I, LOGO } from './icons.js';
import {
  $, $$, esc, num, timeAgo, fullDate, monthYear, richText, toast, openModal, closeModal, modalOpen,
  confirmBox, menu, closeMenu, readImage, avatar,
} from './ui.js';

const app = $('#app');
const GUEST_KEY = 'bk_guest';
const isGuestBrowsing = () => sessionStorage.getItem(GUEST_KEY) === '1';
const userExists = h => !!S.userByHandle(h);
const PLACEHOLDERS = ['So, listen…', "What's on your mind?", 'Spill it…', 'Guess what…', 'Say it like you mean it…', 'Hot take?'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
S.onError(e => toast(e.message, 'err'));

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
addEventListener('appinstalled', () => { installEvt = null; toast('App installed 🎉'); render(true); });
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
const seen = new Set(); // posts already shown — only new ones animate in

function render(keepScroll = false) {
  closeMenu();
  pending = false;
  const y = scrollY;
  const r = route();
  const meU = S.me();
  const page = r.parts[0] || 'home';

  if (S.signedInNoProfile()) { app.innerHTML = onboardingView(); return; }
  if (page === 'login' || page === 'signup' || page === 'reset' || (!meU && !isGuestBrowsing() && page === 'home')) {
    if (meU) return go('#/home');
    app.innerHTML = authView(page === 'signup' ? 'signup' : page === 'reset' ? 'reset' : 'login');
    document.title = 'بقولك ايه · Ba’ollak Eh';
    return;
  }
  if (!meU && ['notifications', 'bookmarks', 'settings'].includes(page)) return go('#/login');

  let view;
  try { view = VIEWS[page]?.(r, meU) ?? notFound(); }
  catch (err) { console.error(err); view = notFound('Something broke while opening this page'); }

  app.innerHTML = shell(page, meU, view);
  $$('.post[data-pid]').forEach(el => seen.add(el.dataset.pid));
  if (keepScroll) scrollTo(0, y); else scrollTo(0, 0);
  if (r.q.get('compose') === '1' && meU && !modalOpen()) openComposer({});
}
addEventListener('hashchange', () => { closeModal(); render(); });
const refresh = () => render(true);

// Live data → re-render, but never while someone is typing or a dialog is open
let pending = false;
function busy() {
  if (modalOpen() || $('.popover')) return true;
  const a = document.activeElement;
  if (a && a.matches('input, textarea, select')) return true;
  return $$('form[data-form=compose]').some(f => f.text.value.trim() || f._img || !f.querySelector('.composer-poll').hidden);
}
let authBusy = false;
S.onChange(() => {
  if (!booted) return;
  if (authBusy) { pending = true; return; }
  if (busy()) { pending = true; return; }
  refresh();
});
setInterval(() => { if (pending && !busy()) refresh(); }, 1200);

/* ====================== shell ====================== */
const NAV = [
  ['home', '#/home', I.home, 'Home'],
  ['explore', '#/explore', I.search, 'Explore'],
  ['notifications', '#/notifications', I.bell, 'Notifications'],
  ['bookmarks', '#/bookmarks', I.bookmark, 'Bookmarks'],
  ['profile', null, I.user, 'Profile'],
  ['settings', '#/settings', I.settings, 'Settings'],
];

function shell(page, meU, view) {
  const unread = meU ? S.unreadCount() : 0;
  const myProfile = meU && page === 'u' && route().parts[1]?.toLowerCase() === meU.handleLower;
  const navItem = ([key, href, icon, label], mobile = false) => {
    if (!meU && ['notifications', 'bookmarks', 'profile', 'settings'].includes(key)) return '';
    if (mobile && ['bookmarks', 'settings'].includes(key)) return '';
    const h = key === 'profile' ? `#/u/${meU.handle}` : href;
    const active = key === page || (key === 'profile' && myProfile);
    const badge = key === 'notifications' && unread ? `<span class="badge">${num(unread)}</span>` : '';
    return `<a href="${h}" class="nav-item ${active ? 'active' : ''}" ${active ? 'aria-current="page"' : ''} aria-label="${label}">${icon}${badge}<span>${label}</span></a>`;
  };
  return `
  <div class="shell">
    <aside class="side-nav">
      <a href="#/home" class="brand" aria-label="Home">${LOGO}<span class="wordmark" lang="ar">بقولك ايه</span></a>
      <nav>${NAV.map(n => navItem(n)).join('')}</nav>
      ${meU ? `<button class="btn btn-primary btn-big compose-btn" data-act="compose">${I.pen}<span>Say something</span></button>`
            : `<a class="btn btn-primary btn-big" href="#/signup">${I.sparkle}<span>Join now</span></a>`}
      <button class="btn btn-ghost install-btn" data-act="install" ${installEvt ? '' : 'hidden'}>${I.download}<span>Install app</span></button>
      ${meU ? `<button class="me-chip" data-act="meMenu">${avatar(meU, 'sm', false)}<span class="me-names"><b>${esc(meU.name)}</b><small>@${esc(meU.handle)}</small></span>${I.more}</button>` : ''}
    </aside>
    <main id="main" class="main">${view}</main>
    <aside class="side-extra">${extraColumn(meU)}</aside>
  </div>
  <nav class="bottom-nav">${NAV.map(n => navItem(n, true)).join('')}</nav>
  ${meU ? `<button class="fab" data-act="compose" aria-label="Say something">${I.pen}</button>` : ''}
  ${!meU ? `<div class="guest-bar"><span>${LOGO}<b>You're browsing as a guest.</b> Join to post and interact.</span><span class="row"><a class="btn btn-ghost" href="#/login">Log in</a><a class="btn btn-lime" href="#/signup">Sign up</a></span></div>` : ''}`;
}

function extraColumn(meU) {
  const vid = meU?.id || null;
  const tr = S.trends(vid, 6);
  const sug = S.suggestions(vid);
  return `
    <form class="search-box" data-form="search"><span>${I.search}</span><input name="q" type="search" placeholder="Search people or posts…" aria-label="Search"></form>
    <section class="card trends-card"><h3>${I.sparkle} What people are saying</h3>
      ${tr.map((t, i) => `<a class="trend" href="#/explore?q=${encodeURIComponent('#' + t.tag)}"><small>${i + 1} · Trending</small><b dir="auto">#${esc(t.tag)}</b><small>${plural(t.count, 'post')}</small></a>`).join('') || '<p class="muted">No trends yet — start one with a #hashtag</p>'}
    </section>
    ${sug.length ? `<section class="card"><h3>${I.userPlus} Who to follow</h3>${sug.map(u => userRow(u, meU)).join('')}</section>` : ''}
    <footer class="foot"><span lang="ar">بقولك ايه</span> © ${new Date().getFullYear()} · “Ba’ollak Eh” is Egyptian for “hey, listen…”</footer>`;
}

/* ====================== auth ====================== */
function authView(mode) {
  const tabsHTML = `<div class="seg"><a href="#/login" class="${mode === 'login' ? 'on' : ''}">Log in</a><a href="#/signup" class="${mode === 'signup' ? 'on' : ''}">Sign up</a></div>`;
  let form;
  if (mode === 'reset') {
    form = `<h3 class="auth-title">Reset your password</h3>
      <form data-form="reset" class="stack" novalidate>
        <label class="field"><span>Email</span><input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
        <p class="form-err" role="alert"></p>
        <button class="btn btn-primary btn-big" type="submit">Send reset link</button>
        <a class="muted small center" href="#/login">← Back to log in</a>
      </form>`;
  } else {
    const signup = mode === 'signup';
    form = `${tabsHTML}
      <form data-form="${mode}" class="stack" novalidate>
        ${signup ? `<label class="field"><span>Name</span><input name="name" maxlength="40" required autocomplete="name" placeholder="e.g. Nour"></label>
        <label class="field"><span>Username</span><div class="prefix"><b>@</b><input name="handle" required autocomplete="username" maxlength="15" placeholder="nour_draws"></div></label>` : ''}
        <label class="field"><span>Email</span><input name="email" type="email" required autocomplete="email" placeholder="you@example.com"></label>
        <label class="field"><span>Password</span><input name="password" type="password" required minlength="6" autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="••••••"></label>
        <p class="form-err" role="alert"></p>
        <button class="btn btn-primary btn-big" type="submit">${signup ? "Let's go" : 'Log in'}</button>
        ${signup ? '' : '<a class="muted small center" href="#/reset">Forgot your password?</a>'}
      </form>
      <div class="or"><span>or</span></div>
      <button class="btn btn-ghost" data-act="guest">Just look around</button>`;
  }
  return `
  <div class="auth">
    <section class="auth-hero">
      <div class="hero-logo">${LOGO}</div>
      <h1 class="wordmark big" lang="ar">بقولك ايه</h1>
      <p class="hero-sub">ba’ollak eh — <i>“hey, listen…”</i></p>
      <p class="hero-line">Say what’s on your mind… <mark>in 280 characters</mark></p>
      <div class="stickers" aria-hidden="true">
        <span class="sticker s1">#first_post</span><span class="sticker s2">❤️ 123</span><span class="sticker s3">Repost 🔁</span><span class="sticker s4">@you</span>
      </div>
    </section>
    <section class="auth-card card">${form}</section>
  </div>`;
}

function onboardingView() {
  return `<div class="auth"><section class="auth-hero"><div class="hero-logo">${LOGO}</div><h1 class="wordmark big" lang="ar">بقولك ايه</h1></section>
    <section class="auth-card card"><h3 class="auth-title">One last step 👋</h3><p class="muted small">Pick how people will see you.</p>
      <form data-form="onboard" class="stack" novalidate>
        <label class="field"><span>Name</span><input name="name" maxlength="40" required placeholder="e.g. Nour"></label>
        <label class="field"><span>Username</span><div class="prefix"><b>@</b><input name="handle" required maxlength="15" placeholder="nour_draws"></div></label>
        <p class="form-err" role="alert"></p>
        <button class="btn btn-primary btn-big" type="submit">Finish</button>
        <button class="btn btn-ghost" type="button" data-act="logout">Use another account</button>
      </form></section></div>`;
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
  const fresh = !seen.has(p.id) && !opts.noActions;

  const ctx = item.kind === 'repost'
    ? `<div class="post-ctx">${I.repost}<a href="#/u/${esc(by.handle)}">${by.id === vid ? 'You' : esc(by.name)}</a>&nbsp;reposted</div>`
    : item.kind === 'pinned' ? `<div class="post-ctx">${I.pin} Pinned</div>` : '';

  const replyLine = p.replyTo && !opts.hideReplyLine
    ? `<div class="reply-line">Replying to ${parentAuthor ? `<a href="#/u/${esc(parentAuthor.handle)}">@${esc(parentAuthor.handle)}</a>` : '<span>a deleted post</span>'}</div>` : '';

  const lockTag = p.audience === 'followers' ? `<span class="aud-tag" title="Followers only">${I.lock}</span>` : '';

  const actions = `
    <footer class="post-actions">
      <button class="act act-reply" data-act="reply" data-id="${p.id}" aria-label="Reply">${I.reply}<span>${c.replies ? num(c.replies) : ''}</span></button>
      <button class="act act-repost ${rep ? 'on' : ''}" data-act="repostMenu" data-id="${p.id}" aria-label="Repost" ${p.audience === 'followers' ? 'disabled title="Followers-only posts can’t be reposted"' : ''}>${I.repost}<span>${c.reposts + c.quotes ? num(c.reposts + c.quotes) : ''}</span></button>
      <button class="act act-like ${liked ? 'on' : ''}" data-act="like" data-id="${p.id}" aria-label="Like" aria-pressed="${liked}">${liked ? I.heartFill : I.heart}<span>${c.likes ? num(c.likes) : ''}</span></button>
      <button class="act act-bm ${bm ? 'on' : ''}" data-act="bookmark" data-id="${p.id}" aria-label="Bookmark">${bm ? I.bookmarkFill : I.bookmark}</button>
      <button class="act act-share" data-act="share" data-id="${p.id}" aria-label="Share">${I.share}</button>
    </footer>`;

  const stats = big ? `
    <div class="post-time">${fullDate(p.createdAt)}${p.audience === 'followers' ? ` · ${I.lock} Followers only` : ''}</div>
    <div class="post-stats">
      <a href="#/post/${p.id}/reposts"><b>${num(c.reposts)}</b> ${c.reposts === 1 ? 'Repost' : 'Reposts'}</a>
      <a href="#/post/${p.id}/quotes"><b>${num(c.quotes)}</b> ${c.quotes === 1 ? 'Quote' : 'Quotes'}</a>
      <a href="#/post/${p.id}/likes"><b>${num(c.likes)}</b> ${c.likes === 1 ? 'Like' : 'Likes'}</a>
      <a href="#/post/${p.id}"><b>${num(c.replies)}</b> ${c.replies === 1 ? 'Reply' : 'Replies'}</a>
    </div>` : '';

  return `
  <article class="post ${big ? 'post-big' : ''} ${opts.thread ? 'in-thread' : ''} ${fresh ? 'fresh' : ''}" style="--vibe:${esc(a.color)}" ${big ? '' : `data-open="#/post/${p.id}"`} data-pid="${p.id}">
    ${ctx}
    <div class="post-grid">
      <div class="post-av">${avatar(a)}${opts.thread ? '<span class="thread-line"></span>' : ''}</div>
      <div class="post-body">
        <header class="post-head">
          <a class="pname" href="#/u/${esc(a.handle)}" dir="auto">${esc(a.name)}</a>${a.verified ? I.verified : ''}
          <span class="phandle">@${esc(a.handle)}</span>
          ${big ? '' : `<span class="dot">·</span><time datetime="${new Date(p.createdAt).toISOString()}" title="${esc(fullDate(p.createdAt))}">${timeAgo(p.createdAt)}</time>`}
          ${lockTag}
          <button class="act more" data-act="postMenu" data-id="${p.id}" aria-label="More options">${I.more}</button>
        </header>
        ${replyLine}
        ${p.text ? `<div class="post-text" dir="auto">${richText(p.text, userExists)}</div>` : ''}
        ${p.image ? `<div class="post-img"><img src="${esc(p.image)}" alt="Attached image" loading="lazy"></div>` : ''}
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
  if (!q) return `<div class="quote-embed gone">This post was deleted 🫥</div>`;
  if (!S.canView(q, vid)) return `<div class="quote-embed gone">${I.lock} This post isn’t available to you</div>`;
  const a = S.getUser(q.author);
  return `<div class="quote-embed" data-open="#/post/${q.id}" style="--vibe:${esc(a.color)}">
    <div class="qe-head">${avatar(a, 'xs', false)}<b dir="auto">${esc(a.name)}</b><span class="phandle">@${esc(a.handle)}</span><span class="dot">·</span><span>${timeAgo(q.createdAt)}</span></div>
    ${q.text ? `<div class="post-text" dir="auto">${richText(q.text, userExists)}</div>` : ''}
    ${q.image ? `<div class="post-img sm"><img src="${esc(q.image)}" alt="" loading="lazy"></div>` : ''}
  </div>`;
}

function pollHTML(p, vid) {
  const tally = S.pollTally(p);
  const total = tally.reduce((s, n) => s + n, 0);
  const myVote = vid ? (p.poll.votes || {})[vid] : undefined;
  const ended = Date.now() > p.poll.endsAt;
  const show = myVote !== undefined || ended || !vid || vid === p.author;
  const left = p.poll.endsAt - Date.now();
  const leftTxt = ended ? 'Final results' : left > 36e5 ? `${Math.ceil(left / 36e5)}h left` : `${Math.ceil(left / 6e4)}m left`;
  return `<div class="poll">${p.poll.options.map((t, i) => {
    const pct = total ? Math.round((tally[i] / total) * 100) : 0;
    const mine = myVote === i;
    return show
      ? `<div class="poll-res ${mine ? 'mine' : ''}"><span class="bar" style="width:${pct}%"></span><span class="lbl" dir="auto">${esc(t)} ${mine ? I.check : ''}</span><b>${pct}%</b></div>`
      : `<button class="poll-opt" data-act="vote" data-id="${p.id}" data-i="${i}" dir="auto">${esc(t)}</button>`;
  }).join('')}<small class="muted">${plural(total, 'vote')} · ${leftTxt}</small></div>`;
}

function userRow(u, meU, extra = '') {
  const vid = meU?.id;
  let btn = '';
  if (vid && u.id !== vid) {
    btn = S.hasBlocked(vid, u.id)
      ? `<button class="btn btn-danger btn-sm" data-act="unblock" data-uid="${u.id}">Unblock</button>`
      : S.isFollowing(vid, u.id)
        ? `<button class="btn btn-ghost btn-sm following" data-act="unfollow" data-uid="${u.id}"><span class="t1">Following</span><span class="t2">Unfollow</span></button>`
        : `<button class="btn btn-ink btn-sm" data-act="follow" data-uid="${u.id}">Follow</button>`;
  } else if (!vid) btn = `<a class="btn btn-ink btn-sm" href="#/login">Follow</a>`;
  const followsYou = vid && u.id !== vid && S.isFollowing(u.id, vid) ? '<span class="chip">Follows you</span>' : '';
  return `<div class="user-row" data-open="#/u/${esc(u.handle)}">
    ${avatar(u)}
    <div class="ur-names"><a href="#/u/${esc(u.handle)}"><b dir="auto">${esc(u.name)}</b></a>${u.verified ? I.verified : ''}<small>@${esc(u.handle)}</small>${followsYou}${u.bio ? `<p dir="auto">${esc(u.bio)}</p>` : ''}</div>
    <div class="ur-btns">${extra}${btn}</div>
  </div>`;
}

const feedList = (items, meU, empty) =>
  items.length ? items.map(it => postCard(it, meU)).join('') : `<div class="empty">${empty}</div>`;

const header = (title, sub = '', back = false) =>
  `<header class="page-head">${back ? `<button class="icon-btn" data-act="back" aria-label="Back">${I.back}</button>` : ''}<div><h2 dir="auto">${title}</h2>${sub ? `<small>${sub}</small>` : ''}</div></header>`;

const tabs = (list, active) =>
  `<div class="tabs" role="tablist">${list.map(([k, label, href]) => `<a role="tab" href="${href}" class="${k === active ? 'on' : ''}" aria-selected="${k === active}">${label}</a>`).join('')}</div>`;

/* ====================== views ====================== */
const VIEWS = {
  home(r, meU) {
    const mode = meU && r.q.get('tab') === 'following' ? 'following' : 'all';
    const items = S.timeline(meU?.id || null, mode);
    const tr = S.trends(meU?.id || null, 8);
    document.title = 'Home · بقولك ايه';
    return `
      <header class="page-head home-head"><a href="#/home" class="mobile-brand" aria-label="Home">${LOGO}</a><h2 class="wordmark" lang="ar">بقولك ايه</h2>
        ${meU ? `<a href="#/u/${esc(meU.handle)}" class="mobile-me" aria-label="Your profile">${avatar(meU, 'sm', false)}</a>` : ''}</header>
      ${tr.length ? `<div class="ticker" aria-label="Trending"><div class="ticker-track">${[...tr, ...tr].map(t => `<a href="#/explore?q=${encodeURIComponent('#' + t.tag)}" dir="auto">#${esc(t.tag)}</a>`).join('<span>✦</span>')}</div></div>` : ''}
      ${meU ? tabs([['all', 'For you', '#/home'], ['following', 'Following', '#/home?tab=following']], mode) : ''}
      ${meU ? `<div class="inline-composer">${composerHTML({})}</div>` : ''}
      <div class="feed">${feedList(items, meU, mode === 'following'
        ? 'Not following anyone yet? Head to <a href="#/explore">Explore</a> and find your people 👀'
        : 'It’s quiet here… be the first to say something ✨')}</div>`;
  },

  explore(r, meU) {
    const q = r.q.get('q') || '';
    const t = r.q.get('t') || 'posts';
    const vid = meU?.id || null;
    document.title = (q ? q + ' · ' : '') + 'Explore · بقولك ايه';
    let body;
    if (q) {
      const res = S.search(q, vid);
      const enc = encodeURIComponent(q);
      body = tabs([['posts', `Posts (${num(res.posts.length)})`, `#/explore?q=${enc}`], ['people', `People (${num(res.users.length)})`, `#/explore?q=${enc}&t=people`]], t) +
        (t === 'people'
          ? (res.users.map(u => userRow(u, meU)).join('') || '<div class="empty">Nobody by that name</div>')
          : feedList(res.posts.map(post => ({ post })), meU, `No posts with “${esc(q)}”`));
    } else {
      const tr = S.trends(vid, 10);
      const people = S.allUsers().filter(u => u.id !== vid && !S.hasBlocked(u.id, vid)).sort((a, b) => b.joined - a.joined);
      body = (tr.length ? `<section class="explore-trends">${tr.map((x, i) => `<a class="trend-tile tt${i % 5}" href="#/explore?q=${encodeURIComponent('#' + x.tag)}"><small>${i + 1}</small><b dir="auto">#${esc(x.tag)}</b><span>${plural(x.count, 'post')}</span></a>`).join('')}</section>` : '') +
        `<h3 class="section-title">People on <span lang="ar">بقولك ايه</span></h3>${people.map(u => userRow(u, meU)).join('') || '<div class="empty">No one else yet — invite your friends!</div>'}`;
    }
    return `${header('Explore')}
      <form class="search-box big" data-form="search"><span>${I.search}</span><input name="q" type="search" value="${esc(q)}" placeholder="Search #hashtags, @people or anything…" aria-label="Search"></form>
      ${body}`;
  },

  notifications(r, meU) {
    const list = S.notificationsOf();
    const html = list.map(n => {
      const from = S.getUser(n.from);
      const p = n.postId && S.getPost(n.postId);
      const map = {
        like: [I.heartFill, 'like', 'liked your post'], repost: [I.repost, 'repost', 'reposted your post'],
        reply: [I.reply, 'reply', 'replied to you'], quote: [I.quote, 'quote', 'quoted your post'],
        follow: [I.userPlus, 'follow', 'followed you'], mention: [I.at, 'mention', 'mentioned you'],
      }[n.type];
      if (!map) return '';
      const href = n.type === 'follow' || !p ? `#/u/${from.handle}` : `#/post/${p.id}`;
      return `<div class="notif ${n.read ? '' : 'unread'}" data-open="${href}">
        <span class="n-ico n-${map[1]}">${map[0]}</span>
        <div>${avatar(from, 'sm')}<p><a href="#/u/${esc(from.handle)}"><b dir="auto">${esc(from.name)}</b></a> ${map[2]} <small class="muted">· ${timeAgo(n.at)}</small></p>
        ${p?.text ? `<p class="muted clamp" dir="auto">${esc(p.text)}</p>` : ''}</div></div>`;
    }).join('');
    if (list.some(n => !n.read)) setTimeout(() => S.markAllRead(), 1500);
    document.title = 'Notifications · بقولك ايه';
    return `${header('Notifications')}${html || '<div class="empty">All quiet… post something and the people will come 🌱</div>'}`;
  },

  bookmarks(r, meU) {
    document.title = 'Bookmarks · بقولك ايه';
    const items = S.bookmarksOf().map(post => ({ post }));
    return `${header('Bookmarks', 'Only you can see these')}${feedList(items, meU, 'Save posts with ' + I.bookmark + ' and they’ll show up here')}`;
  },

  u(r, meU) {
    const u = S.userByHandle(r.parts[1] || '');
    if (!u) return notFound('This account doesn’t exist');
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
    if (isMe) btns = `<a class="btn btn-ghost" href="#/settings">${I.pen} Edit profile</a>`;
    else if (vid) {
      btns = `<button class="icon-btn bordered" data-act="userMenu" data-uid="${u.id}" aria-label="More options">${I.more}</button>` +
        (iBlocked ? `<button class="btn btn-danger" data-act="unblock" data-uid="${u.id}">Unblock</button>`
          : blockedMe ? '' : S.isFollowing(vid, u.id)
            ? `<button class="btn btn-ghost following" data-act="unfollow" data-uid="${u.id}"><span class="t1">Following</span><span class="t2">Unfollow</span></button>`
            : `<button class="btn btn-ink" data-act="follow" data-uid="${u.id}">${I.userPlus} Follow</button>`);
    } else btns = `<a class="btn btn-ink" href="#/login">Follow</a>`;

    let body;
    if (blockedMe) body = `<div class="empty">${I.block}<br>@${esc(u.handle)} blocked you. You can’t see their posts.</div>`;
    else if (iBlocked) body = `<div class="empty">${I.block}<br>You blocked @${esc(u.handle)}.<br><small>Unblock to see their posts.</small></div>`;
    else {
      const items = S.userFeed(u.id, tab, vid);
      const h = esc(u.handle);
      body = tabs([['posts', 'Posts', `#/u/${h}`], ['replies', 'Replies', `#/u/${h}?tab=replies`], ['media', 'Media', `#/u/${h}?tab=media`], ['likes', 'Likes', `#/u/${h}?tab=likes`]], tab) +
        (tab === 'media' && items.length
          ? `<div class="media-grid">${items.map(it => `<a href="#/post/${it.post.id}"><img src="${esc(it.post.image)}" alt="" loading="lazy"></a>`).join('')}</div>`
          : feedList(items, meU, isMe ? 'Nothing here yet ✨' : 'Nothing to see here yet'));
    }
    const postCount = S.userFeed(u.id, 'posts', vid).filter(i => i.kind !== 'repost').length;
    return `${header(esc(u.name), plural(postCount, 'post'), true)}
      <section class="profile" style="--vibe:${esc(u.color)}">
        <div class="banner"><span class="b1"></span><span class="b2"></span><span class="b3"></span></div>
        <div class="profile-top">${avatar(u, 'xl', false)}<div class="row">${btns}</div></div>
        <h1 class="pname-big" dir="auto">${esc(u.name)} ${u.verified ? I.verified : ''}</h1>
        <div class="phandle">@${esc(u.handle)} ${followsMe ? '<span class="chip">Follows you</span>' : ''} ${muted ? '<span class="chip warn">Muted</span>' : ''}</div>
        ${u.bio ? `<p class="bio" dir="auto">${richText(u.bio, userExists)}</p>` : ''}
        <div class="meta">
          ${u.location ? `<span dir="auto">${I.location}${esc(u.location)}</span>` : ''}
          ${u.website ? `<a href="${esc(/^https?:/.test(u.website) ? u.website : 'https://' + u.website)}" target="_blank" rel="noopener noreferrer">${I.link}${esc(u.website.replace(/^https?:\/\//, ''))}</a>` : ''}
          <span>${I.calendar}Joined ${monthYear(u.joined)}</span>
        </div>
        <div class="counts"><a href="#/u/${esc(u.handle)}/following"><b>${num(fing)}</b> Following</a><a href="#/u/${esc(u.handle)}/followers"><b>${num(fers)}</b> ${fers === 1 ? 'Follower' : 'Followers'}</a></div>
      </section>
      ${body}`;
  },

  post(r, meU) {
    const p = S.getPost(r.parts[1]);
    const vid = meU?.id || null;
    if (!p) return `${header('Post', '', true)}<div class="empty">This post was deleted or doesn’t exist 🫥${!meU ? '<br><small>If it’s followers-only, <a href="#/login">log in</a> to see it.</small>' : ''}</div>`;
    if (!S.canView(p, vid)) {
      const a = S.getUser(p.author);
      const why = S.hasBlocked(vid, p.author) ? 'You blocked the author of this post.'
        : S.hasBlocked(p.author, vid) ? 'The author of this post blocked you.'
          : `This post is for followers only. Follow @${esc(a?.handle || '')} to see it.`;
      return `${header('Post', '', true)}<div class="empty">${I.lock}<br>${why}</div>`;
    }
    const a = S.getUser(p.author);
    document.title = `${a.name}: “${[...p.text].slice(0, 40).join('')}” · بقولك ايه`;
    const chain = [];
    let cur = p.replyTo && S.getPost(p.replyTo);
    while (cur && chain.length < 10) { chain.unshift(cur); cur = cur.replyTo && S.getPost(cur.replyTo); }
    const parentsHTML = chain.map(x => S.canView(x, vid) ? postCard({ post: x }, meU, { thread: true }) : `<div class="quote-embed gone">${I.lock} Post unavailable</div>`).join('');
    const missingRoot = p.replyTo && !S.getPost(p.replyTo) ? `<div class="quote-embed gone">The original post was deleted 🫥</div>` : '';

    const tab = r.parts[2] || 'replies';
    let list;
    if (tab === 'quotes') list = feedList(S.quotesOf(p.id, vid).map(post => ({ post })), meU, 'No quotes yet');
    else if (tab === 'likes') list = S.likersOf(p.id).map(id => userRow(S.getUser(id), meU)).join('') || '<div class="empty">No likes yet</div>';
    else if (tab === 'reposts') list = S.repostersOf(p.id).map(id => userRow(S.getUser(id), meU)).join('') || '<div class="empty">No reposts yet</div>';
    else list = (meU ? `<div class="inline-composer reply-composer">${composerHTML({ replyTo: p.id, compact: true })}</div>` : '') +
      feedList(S.repliesTo(p.id, vid).map(post => ({ post })), meU, 'No replies yet — be the first 💬');

    return `${header('Post', '', true)}${missingRoot}${parentsHTML}
      ${postCard({ post: p }, meU, { big: true, hideReplyLine: chain.length > 0 })}
      ${tabs([['replies', 'Replies', `#/post/${p.id}`], ['quotes', 'Quotes', `#/post/${p.id}/quotes`], ['reposts', 'Reposts', `#/post/${p.id}/reposts`], ['likes', 'Likes', `#/post/${p.id}/likes`]], tab)}
      ${list}`;
  },

  settings(r, meU) {
    document.title = 'Settings · بقولك ايه';
    const theme = localStorage.getItem('bk_theme') || 'auto';
    const muted = S.mutedList().map(S.getUser);
    const blocked = S.blockedList(meU.id).map(S.getUser);
    return `${header('Settings', esc(S.authEmail()))}
    <section class="card settings-card">
      <h3>${I.user} Profile</h3>
      <form data-form="profile" class="stack">
        <div class="av-edit">${avatar(meU, 'xl', false)}
          <div class="stack"><label class="btn btn-ghost btn-sm">${I.image} Change photo<input type="file" accept="image/*" hidden data-avatar></label>
          ${meU.avatar ? `<button type="button" class="btn btn-ghost btn-sm" data-act="removeAvatar">Remove photo</button>` : ''}</div></div>
        <label class="field"><span>Name</span><input name="name" maxlength="40" value="${esc(meU.name)}" required dir="auto"></label>
        <label class="field"><span>Bio</span><textarea name="bio" maxlength="160" rows="3" dir="auto">${esc(meU.bio)}</textarea></label>
        <div class="grid2">
          <label class="field"><span>Location</span><input name="location" maxlength="30" value="${esc(meU.location)}" dir="auto"></label>
          <label class="field"><span>Website</span><input name="website" maxlength="60" value="${esc(meU.website)}" placeholder="example.com"></label>
        </div>
        <fieldset class="field"><legend>Your vibe color</legend><div class="swatches">
          ${S.COLORS.map(c => `<label class="sw" style="--c:${c}"><input type="radio" name="color" value="${c}" ${c === meU.color ? 'checked' : ''} aria-label="${c}"><span></span></label>`).join('')}
        </div></fieldset>
        <button class="btn btn-primary" type="submit">Save</button>
      </form>
    </section>
    <section class="card settings-card"><h3>${I.sun} Appearance</h3>
      <div class="seg wide">${[['light', 'Light'], ['dark', 'Dark'], ['auto', 'System']].map(([k, l]) => `<button data-act="theme" data-v="${k}" class="${theme === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    </section>
    <section class="card settings-card"><h3>${I.mute} Muted <small class="muted">(${num(muted.length)})</small></h3>
      <p class="muted small">Their posts won’t show in your timeline. They won’t know.</p>
      ${muted.map(u => userRow(u, meU, `<button class="btn btn-ghost btn-sm" data-act="unmute" data-uid="${u.id}">Unmute</button>`)).join('') || '<p class="muted">Nobody</p>'}
    </section>
    <section class="card settings-card"><h3>${I.block} Blocked <small class="muted">(${num(blocked.length)})</small></h3>
      <p class="muted small">They can’t see your posts or follow you.</p>
      ${blocked.map(u => userRow(u, meU)).join('') || '<p class="muted">Nobody</p>'}
    </section>
    <section class="card settings-card"><h3>${I.download} App</h3>
      <p class="muted small"><span lang="ar">بقولك ايه</span> is a PWA — install it on your phone or computer like a real app.</p>
      <div class="row wrap">
        <button class="btn btn-lime" data-act="install" ${installEvt ? '' : 'hidden'}>${I.download} Install app</button>
        <button class="btn btn-ghost" data-act="share" data-id="">${I.share} Invite friends</button>
        <button class="btn btn-danger" data-act="logout">${I.logout} Log out</button>
      </div>
    </section>`;
  },
};

function followList(u, which, meU) {
  const vid = meU?.id;
  const ids = which === 'followers' ? S.followersOf(u.id) : S.followingOf(u.id);
  const isMine = vid === u.id && which === 'followers';
  document.title = `${which === 'followers' ? 'Followers' : 'Following'} · ${u.name} · بقولك ايه`;
  return `${header(esc(u.name), '@' + esc(u.handle), true)}
    ${tabs([['followers', 'Followers', `#/u/${u.handle}/followers`], ['following', 'Following', `#/u/${u.handle}/following`]], which)}
    ${ids.map(id => userRow(S.getUser(id), meU, isMine ? `<button class="btn btn-ghost btn-sm" data-act="removeFollower" data-uid="${id}" title="Remove this follower">${I.userMinus} Remove</button>` : '')).join('')
      || `<div class="empty">${which === 'followers' ? 'No followers yet' : 'Not following anyone yet'}</div>`}`;
}

function notFound(msg = 'This page doesn’t exist') {
  return `${header('Nothing here', '', true)}<div class="empty big-empty">${LOGO}<p>${msg}</p><a class="btn btn-primary" href="#/home">Back home</a></div>`;
}

/* ====================== composer ====================== */
function composerHTML({ replyTo = null, quoteOf = null, compact = false }) {
  const meU = S.me();
  const ph = replyTo ? 'Post your reply…' : quoteOf ? 'Add your take…' : pick(PLACEHOLDERS);
  return `<form class="composer ${compact ? 'compact' : ''}" data-form="compose" data-reply="${replyTo || ''}" data-quote="${quoteOf || ''}" data-aud="public">
    <div class="composer-row">${avatar(meU, 'md', false)}
      <div class="composer-main">
        <textarea name="text" rows="${compact ? 1 : 2}" placeholder="${ph}" aria-label="Write your post" dir="auto"></textarea>
        <div class="composer-media"></div>
        <div class="composer-poll" hidden>
          ${[0, 1, 2, 3].map(i => `<input name="opt${i}" maxlength="25" placeholder="Choice ${i + 1}${i > 1 ? ' (optional)' : ''}" dir="auto">`).join('')}
          <small class="muted">Polls stay open for 24 hours</small>
        </div>
        ${quoteOf ? quoteEmbed(quoteOf, meU.id) : ''}
        <div class="composer-bar">
          <div class="tools">
            <label class="tool" title="Image" aria-label="Add image">${I.image}<input type="file" accept="image/*" hidden data-img></label>
            ${replyTo ? '' : `<button type="button" class="tool" data-act="togglePoll" title="Poll" aria-label="Add poll">${I.poll}</button>`}
            ${replyTo ? '' : `<button type="button" class="aud" data-act="audience">${I.globe}<span>Everyone</span></button>`}
          </div>
          <div class="send">
            <svg class="ring" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" class="ring-bg"/><circle cx="12" cy="12" r="10" class="ring-fg" stroke-dasharray="62.83" stroke-dashoffset="62.83"/></svg>
            <span class="left" aria-live="polite"></span>
            <button class="btn btn-primary" type="submit" disabled>${replyTo ? 'Reply' : 'Post'}</button>
          </div>
        </div>
      </div>
    </div></form>`;
}

function openComposer({ replyTo = null, quoteOf = null }) {
  if (!S.me()) return askLogin();
  const meU = S.me();
  const ctx = replyTo ? postCard({ post: S.getPost(replyTo) }, meU, { noActions: true, thread: true, noQuote: true }) : '';
  openModal(`<div class="modal-head"><button class="icon-btn" data-act="closeModal" aria-label="Close">${I.close}</button><b>${replyTo ? 'Reply' : quoteOf ? 'Quote' : 'New post'}</b></div>
    ${ctx}${composerHTML({ replyTo, quoteOf })}`, 'modal-compose');
}

function updateComposer(form) {
  const ta = form.querySelector('textarea');
  const len = [...ta.value].length;
  const left = S.MAX_LEN - len;
  form.querySelector('.ring-fg').setAttribute('stroke-dashoffset', String(62.83 * (1 - Math.min(len / S.MAX_LEN, 1))));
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
  const pollOn = !form.querySelector('.composer-poll').hidden;
  const poll = pollOn ? [...form.querySelectorAll('.composer-poll input')].map(i => i.value.trim()).filter(Boolean) : null;
  try {
    const p = S.createPost({
      text: form.text.value, image: form._img || null,
      audience: form.dataset.aud, replyTo: form.dataset.reply || null, quoteOf: form.dataset.quote || null,
      poll: poll && poll.length >= 2 ? poll : null,
    });
    form.reset(); form._img = null;
    document.activeElement?.blur();
    closeModal();
    toast(p.replyTo ? 'Reply sent 💬' : 'Posted! 🎉', 'ok');
    if (route().q.get('compose')) go('#/home'); else refresh();
  } catch (e) { toast(e.message, 'err'); }
}

/* ====================== actions ====================== */
function askLogin() {
  openModal(`<div class="confirm center">${LOGO}<h3>Join the conversation 👋</h3><p>You need an account to post and interact. Takes a few seconds.</p>
    <div class="stack"><a class="btn btn-primary" href="#/signup">Create account</a><a class="btn btn-ghost" href="#/login">I have an account</a></div></div>`, 'modal-sm');
}
const need = () => { if (!S.me()) { askLogin(); return false; } return true; };

function updatePostButtons(pid) {
  const vid = S.meId();
  const c = S.counts(pid, vid);
  const liked = S.hasLiked(pid, vid), rep = S.hasReposted(pid, vid), bm = S.hasBookmarked(pid, vid);
  $$(`[data-act=like][data-id="${pid}"]`).forEach(b => { b.classList.toggle('on', liked); b.setAttribute('aria-pressed', liked); b.innerHTML = (liked ? I.heartFill : I.heart) + `<span>${c.likes ? num(c.likes) : ''}</span>`; });
  $$(`[data-act=repostMenu][data-id="${pid}"]`).forEach(b => { b.classList.toggle('on', rep); b.querySelector('span').textContent = c.reposts + c.quotes ? num(c.reposts + c.quotes) : ''; });
  $$(`[data-act=bookmark][data-id="${pid}"]`).forEach(b => { b.classList.toggle('on', bm); b.innerHTML = bm ? I.bookmarkFill : I.bookmark; });
}

const baseURL = () => location.href.split('#')[0];
const postURL = pid => baseURL() + '#/post/' + pid;
async function shareLink(url, title = 'بقولك ايه') {
  if (navigator.share) { try { await navigator.share({ title, url }); } catch { /* cancelled */ } return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied 🔗'); } catch { toast(url); }
}

const ACTIONS = {
  compose: () => openComposer({}),
  closeModal: () => closeModal(),
  back: () => (history.length > 1 ? history.back() : go('#/home')),
  reply: el => need() && openComposer({ replyTo: el.dataset.id }),
  like: el => {
    if (!need()) return;
    const on = S.toggleLike(el.dataset.id);
    updatePostButtons(el.dataset.id);
    if (on) $$(`[data-act=like][data-id="${el.dataset.id}"]`).forEach(b => b.classList.add('pop'));
  },
  bookmark: el => {
    if (!need()) return;
    const on = S.toggleBookmark(el.dataset.id);
    updatePostButtons(el.dataset.id);
    toast(on ? 'Saved to bookmarks 📌' : 'Removed from bookmarks');
  },
  repostMenu: el => {
    if (!need()) return;
    const pid = el.dataset.id, rep = S.hasReposted(pid, S.meId());
    menu(el, [
      { icon: I.repost, label: rep ? 'Undo repost' : 'Repost', fn: () => { const on = S.toggleRepost(pid); updatePostButtons(pid); toast(on ? 'Reposted 🔁' : 'Repost removed'); } },
      { icon: I.quote, label: 'Quote', fn: () => openComposer({ quoteOf: pid }) },
    ]);
  },
  share: el => (el.dataset.id ? shareLink(postURL(el.dataset.id)) : shareLink(baseURL(), 'Join me on بقولك ايه')),
  vote: el => { if (!need()) return; S.vote(el.dataset.id, +el.dataset.i); refresh(); },
  postMenu: el => {
    const pid = el.dataset.id, p = S.getPost(pid), vid = S.meId();
    const a = S.getUser(p.author);
    const items = [{ icon: I.link, label: 'Copy link', fn: async () => { try { await navigator.clipboard.writeText(postURL(pid)); toast('Link copied 🔗'); } catch { toast(postURL(pid)); } } }];
    if (vid === p.author) {
      if (!p.replyTo) items.unshift({ icon: I.pin, label: S.me().pinned === pid ? 'Unpin from profile' : 'Pin to profile', fn: () => { const on = S.togglePin(pid); toast(on ? 'Pinned 📌' : 'Unpinned'); } });
      items.push({ icon: I.trash, label: 'Delete post', danger: true, fn: async () => {
        if (await confirmBox({ title: 'Delete post?', body: 'This can’t be undone, and it’ll disappear for everyone.', ok: 'Delete', danger: true })) {
          S.deletePost(pid); toast('Deleted 🗑️');
          if (route().parts[0] === 'post' && route().parts[1] === pid) go('#/home'); else refresh();
        }
      } });
    } else if (vid) items.push(...userMenuItems(a));
    menu(el, items);
  },
  userMenu: el => menu(el, userMenuItems(S.getUser(el.dataset.uid))),
  follow: el => { if (!need()) return; S.follow(el.dataset.uid); toast(`Following ${S.getUser(el.dataset.uid).name} ✨`); },
  unfollow: el => { S.unfollow(el.dataset.uid); },
  unmute: el => { S.unmute(el.dataset.uid); toast('Unmuted 🔊'); },
  unblock: el => { S.unblock(el.dataset.uid); toast('Unblocked'); },
  removeFollower: async el => {
    const u = S.getUser(el.dataset.uid);
    if (await confirmBox({ title: `Remove @${u.handle}?`, body: 'They won’t be notified, and they can follow you again later.', ok: 'Remove' })) {
      S.removeFollower(u.id); toast('Follower removed');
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
    el.innerHTML = pub ? `${I.globe}<span>Everyone</span>` : `${I.lock}<span>Followers only</span>`;
    el.classList.toggle('on', !pub);
  },
  removeImg: el => { const f = el.closest('form'); f._img = null; f.querySelector('.composer-media').innerHTML = ''; updateComposer(f); },
  theme: el => { localStorage.setItem('bk_theme', el.dataset.v); applyTheme(); refresh(); },
  install: async () => {
    if (!installEvt) return toast('Use your browser menu → “Add to Home screen” 📲');
    installEvt.prompt();
    await installEvt.userChoice;
    installEvt = null;
    $$('[data-act=install]').forEach(b => (b.hidden = true));
  },
  logout: async () => { await S.logout(); sessionStorage.removeItem(GUEST_KEY); toast('See you soon 👋'); go('#/login'); render(); },
  removeAvatar: () => S.updateProfile({ avatar: null }),
  meMenu: el => menu(el, [
    { icon: I.user, label: 'Profile', fn: () => go('#/u/' + S.me().handle) },
    { icon: I.settings, label: 'Settings', fn: () => go('#/settings') },
    { icon: I.logout, label: `Log out @${S.me().handle}`, danger: true, fn: ACTIONS.logout },
  ]),
  guest: () => { sessionStorage.setItem(GUEST_KEY, '1'); go('#/home'); render(); },
};

function userMenuItems(u) {
  const vid = S.meId();
  if (!vid || !u || u.id === vid) return [];
  const items = [];
  if (S.isFollowing(u.id, vid)) items.push({ icon: I.userMinus, label: `Remove @${u.handle} as follower`, fn: () => ACTIONS.removeFollower({ dataset: { uid: u.id } }) });
  items.push(S.hasMuted(vid, u.id)
    ? { icon: I.mute, label: `Unmute @${u.handle}`, fn: () => { S.unmute(u.id); toast('Unmuted 🔊'); } }
    : { icon: I.mute, label: `Mute @${u.handle}`, fn: () => { S.mute(u.id); toast(`Muted @${u.handle} 🔇`); } });
  items.push(S.hasBlocked(vid, u.id)
    ? { icon: I.block, label: `Unblock @${u.handle}`, fn: () => { S.unblock(u.id); toast('Unblocked'); } }
    : { icon: I.block, label: `Block @${u.handle}`, danger: true, fn: async () => {
      if (await confirmBox({ title: `Block @${u.handle}?`, body: 'They won’t be able to see your posts or follow you, and you’ll unfollow each other.', ok: 'Block', danger: true })) {
        S.block(u.id); toast(`Blocked @${u.handle} 🚫`);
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
      f.querySelector('.composer-media').innerHTML = `<div class="media-prev"><img src="${f._img}" alt="Preview"><button type="button" class="icon-btn" data-act="removeImg" aria-label="Remove image">${I.close}</button></div>`;
      updateComposer(f);
    } catch (err) { toast(err.message, 'err'); }
    t.value = '';
  }
  if (t.matches('[data-avatar]') && t.files[0]) {
    try { await S.updateProfile({ avatar: await readImage(t.files[0], 320) }); toast('Photo updated 📸'); }
    catch (err) { toast(err.message, 'err'); }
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
    if (!d.name.trim()) return toast('Name can’t be empty', 'err');
    document.activeElement?.blur();
    await S.updateProfile({ name: d.name.trim(), bio: d.bio.trim(), location: d.location.trim(), website: d.website.trim(), color: d.color });
    return toast('Saved ✅', 'ok');
  }
  const err = f.querySelector('.form-err');
  const btn = f.querySelector('[type=submit]');
  btn.disabled = true; err.textContent = '';
  const d = Object.fromEntries(new FormData(f));
  authBusy = true;
  try {
    if (kind === 'reset') {
      await S.resetPassword(d.email);
      err.textContent = ''; toast('Check your inbox for a reset link 📬', 'ok'); go('#/login'); return;
    }
    if (kind === 'signup') await S.signup(d);
    else if (kind === 'onboard') await S.createProfile(d);
    else if (kind === 'login') await S.login(d.email, d.password);
    sessionStorage.removeItem(GUEST_KEY);
    await waitFor(() => S.me());
    toast(kind === 'login' ? `Welcome back, ${S.me().name} 👋` : `Welcome, ${S.me().name} 🎉`, 'ok');
    document.activeElement?.blur();
    go('#/home'); render();
    if (kind !== 'login') setTimeout(() => openComposer({}), 500);
  } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
  finally { authBusy = false; }
});

const waitFor = (fn, ms = 8000) => new Promise(res => {
  const t0 = Date.now();
  (function check() { if (fn() || Date.now() - t0 > ms) res(); else setTimeout(check, 80); })();
});

/* ====================== boot ====================== */
let booted = false;
S.whenReady().then(() => { booted = true; render(); });
setTimeout(() => { if (!booted) { booted = true; render(); } }, 6000); // offline fallback
