// طبقة البيانات — كل حاجة متخزنة في localStorage (ديمو من غير سيرفر)
const KEY = 'bk_db_v1';
const SKEY = 'bk_session';
export const MAX_LEN = 280;
export const COLORS = ['#FF5B3A', '#7B5CFF', '#D4F53C', '#5CE1E6', '#FF8FC7', '#FFB938'];

let db = null;

export const newId = (p = 'id') =>
  p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function load() {
  try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
  if (!db || db.v !== 1) { db = seed(); save(); }
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { load(); throw new Error('QUOTA'); }
}

export function resetAll() {
  localStorage.removeItem(KEY);
  localStorage.removeItem(SKEY);
  load();
}

/* ---------- auth ---------- */
async function hash(handle, pass) {
  const str = handle.toLowerCase() + ':' + pass + ':baqollak';
  if (crypto?.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  }
  let h = 0; for (const c of str) h = (h * 31 + c.charCodeAt(0)) | 0; return 'x' + h;
}

export const meId = () => {
  const id = localStorage.getItem(SKEY);
  return id && db.users[id] ? id : null;
};
export const me = () => db.users[meId()] || null;
export const logout = () => localStorage.removeItem(SKEY);
const setSession = id => localStorage.setItem(SKEY, id);

export async function signup({ name, handle, password }) {
  handle = handle.trim().replace(/^@/, '');
  name = name.trim();
  if (!/^[A-Za-z0-9_]{3,15}$/.test(handle)) throw new Error('اليوزر لازم يكون من ٣ لـ ١٥ حرف إنجليزي أو أرقام أو _');
  if (!name) throw new Error('اكتب اسمك');
  if (password.length < 6) throw new Error('الباسورد لازم ٦ حروف على الأقل');
  if (userByHandle(handle)) throw new Error('اليوزر ده متاخد، جرب غيره');
  const id = newId('u');
  db.users[id] = {
    id, handle, name: name.slice(0, 40), bio: '', location: '', website: '',
    color: COLORS[Math.floor(Math.random() * COLORS.length)], avatar: null,
    joined: Date.now(), pass: await hash(handle, password), pinned: null,
  };
  db.following[id] = [userByHandle('baqollak')?.id].filter(Boolean);
  save(); setSession(id);
  return db.users[id];
}

export async function login(handle, password) {
  const u = userByHandle(handle.trim().replace(/^@/, ''));
  if (!u) throw new Error('مفيش حساب باليوزر ده');
  const ok = u.demo ? password === '123456' : u.pass === await hash(u.handle, password);
  if (!ok) throw new Error('الباسورد غلط');
  setSession(u.id);
  return u;
}

export function demoLogin() { const u = userByHandle('nour_draws'); setSession(u.id); return u; }

/* ---------- users ---------- */
export const getUser = id => db.users[id] || null;
export const userByHandle = h => Object.values(db.users).find(u => u.handle.toLowerCase() === String(h).toLowerCase()) || null;
export const allUsers = () => Object.values(db.users);

export function updateProfile(id, patch) {
  const u = db.users[id];
  for (const k of ['name', 'bio', 'location', 'website', 'color', 'avatar']) if (k in patch) u[k] = patch[k];
  save();
}

/* ---------- graph: follow / block / mute ---------- */
const list = (obj, id) => (obj[id] ||= []);
export const isFollowing = (a, b) => !!a && (db.following[a] || []).includes(b);
export const followingOf = id => (db.following[id] || []).filter(x => db.users[x]);
export const followersOf = id => Object.keys(db.following).filter(x => db.users[x] && db.following[x].includes(id));
export const hasBlocked = (a, b) => !!a && (db.blocks[a] || []).includes(b);
export const hasMuted = (a, b) => !!a && (db.mutes[a] || []).includes(b);
export const blockedList = id => (db.blocks[id] || []).filter(x => db.users[x]);
export const mutedList = id => (db.mutes[id] || []).filter(x => db.users[x]);

export function follow(a, b) {
  if (a === b || isFollowing(a, b) || hasBlocked(a, b) || hasBlocked(b, a)) return;
  list(db.following, a).push(b);
  notify(b, a, 'follow');
  save();
}
export function unfollow(a, b) {
  db.following[a] = (db.following[a] || []).filter(x => x !== b);
  save();
}
export function removeFollower(me, other) { unfollow(other, me); }

export function block(a, b) {
  if (!hasBlocked(a, b)) list(db.blocks, a).push(b);
  db.following[a] = (db.following[a] || []).filter(x => x !== b);
  db.following[b] = (db.following[b] || []).filter(x => x !== a);
  save();
}
export function unblock(a, b) { db.blocks[a] = (db.blocks[a] || []).filter(x => x !== b); save(); }
export function mute(a, b) { if (!hasMuted(a, b)) list(db.mutes, a).push(b); save(); }
export function unmute(a, b) { db.mutes[a] = (db.mutes[a] || []).filter(x => x !== b); save(); }

/* ---------- visibility ---------- */
export function canView(p, viewer) {
  if (!p || !db.users[p.author]) return false;
  if (viewer && (hasBlocked(p.author, viewer) || hasBlocked(viewer, p.author))) return false;
  if (p.audience === 'followers' && viewer !== p.author && !isFollowing(viewer, p.author)) return false;
  return true;
}
// مخفي من التايم لاين (ميوت/بلوك) بس لسه ممكن تشوفه في البروفايل
const hiddenFor = (author, viewer) =>
  !!viewer && author !== viewer && (hasMuted(viewer, author) || hasBlocked(viewer, author) || hasBlocked(author, viewer));

/* ---------- posts ---------- */
export const getPost = id => db.posts[id] || null;
const HANDLE_RE = /@([A-Za-z0-9_]{2,20})/g;
const TAG_RE = /#([\p{L}\p{N}_]+)/gu;

export function createPost({ author, text = '', image = null, audience = 'public', replyTo = null, quoteOf = null, poll = null }) {
  text = text.trim();
  if (!text && !image && !poll && !quoteOf) throw new Error('القولة فاضية!');
  if ([...text].length > MAX_LEN) throw new Error('القولة أطول من ٢٨٠ حرف');
  const id = newId('p');
  const p = { id, author, text, image, audience, replyTo, quoteOf, createdAt: Date.now() };
  if (poll) p.poll = { options: poll.map(t => ({ t: t.slice(0, 25), votes: [] })), endsAt: Date.now() + 864e5 };
  db.posts[id] = p;
  if (replyTo && db.posts[replyTo]) notify(db.posts[replyTo].author, author, 'reply', id);
  if (quoteOf && db.posts[quoteOf]) notify(db.posts[quoteOf].author, author, 'quote', id);
  for (const [, h] of text.matchAll(HANDLE_RE)) {
    const u = userByHandle(h);
    if (u) notify(u.id, author, 'mention', id);
  }
  try { save(); } catch (e) { throw new Error('المساحة على الجهاز خلصت — جرب صورة أصغر'); }
  return p;
}

export function deletePost(id) {
  delete db.posts[id];
  delete db.likes[id];
  delete db.reposts[id];
  for (const u of Object.values(db.users)) if (u.pinned === id) u.pinned = null;
  for (const k in db.bookmarks) db.bookmarks[k] = db.bookmarks[k].filter(x => x !== id);
  db.notifications = db.notifications.filter(n => n.postId !== id);
  save();
}

export function togglePin(uid, pid) {
  const u = db.users[uid];
  u.pinned = u.pinned === pid ? null : pid;
  save();
  return u.pinned === pid;
}

export const hasLiked = (pid, uid) => !!uid && (db.likes[pid] || []).includes(uid);
export const hasReposted = (pid, uid) => !!uid && (db.reposts[pid] || []).some(r => r.uid === uid);
export const hasBookmarked = (pid, uid) => !!uid && (db.bookmarks[uid] || []).includes(pid);

export function toggleLike(pid, uid) {
  const arr = list(db.likes, pid);
  const i = arr.indexOf(uid);
  if (i >= 0) arr.splice(i, 1); else { arr.push(uid); notify(db.posts[pid].author, uid, 'like', pid); }
  save();
  return i < 0;
}
export function toggleRepost(pid, uid) {
  const arr = list(db.reposts, pid);
  const i = arr.findIndex(r => r.uid === uid);
  if (i >= 0) arr.splice(i, 1); else { arr.push({ uid, at: Date.now() }); notify(db.posts[pid].author, uid, 'repost', pid); }
  save();
  return i < 0;
}
export function toggleBookmark(pid, uid) {
  const arr = list(db.bookmarks, uid);
  const i = arr.indexOf(pid);
  if (i >= 0) arr.splice(i, 1); else arr.unshift(pid);
  save();
  return i < 0;
}
export function vote(pid, idx, uid) {
  const p = db.posts[pid];
  if (!p?.poll || Date.now() > p.poll.endsAt) return;
  if (p.poll.options.some(o => o.votes.includes(uid))) return;
  p.poll.options[idx]?.votes.push(uid);
  save();
}

export function counts(pid, viewer) {
  const posts = Object.values(db.posts);
  return {
    replies: posts.filter(p => p.replyTo === pid && canView(p, viewer)).length,
    quotes: posts.filter(p => p.quoteOf === pid && canView(p, viewer)).length,
    reposts: (db.reposts[pid] || []).filter(r => db.users[r.uid]).length,
    likes: (db.likes[pid] || []).filter(u => db.users[u]).length,
  };
}
export const likersOf = pid => (db.likes[pid] || []).filter(u => db.users[u]);
export const repostersOf = pid => (db.reposts[pid] || []).map(r => r.uid).filter(u => db.users[u]);

/* ---------- feeds ---------- */
function dedupeSort(items) {
  items.sort((a, b) => b.at - a.at);
  const seen = new Set();
  return items.filter(it => (seen.has(it.post.id) ? false : seen.add(it.post.id)));
}

export function timeline(viewer, mode = 'all') {
  const fol = new Set([...(viewer ? followingOf(viewer) : []), viewer]);
  const items = [];
  for (const p of Object.values(db.posts)) {
    if (p.replyTo || !canView(p, viewer) || hiddenFor(p.author, viewer)) continue;
    if (mode === 'following' && !fol.has(p.author)) continue;
    items.push({ kind: 'post', post: p, at: p.createdAt });
  }
  for (const [pid, arr] of Object.entries(db.reposts)) {
    const p = db.posts[pid];
    if (!canView(p, viewer) || hiddenFor(p.author, viewer)) continue;
    for (const r of arr) {
      if (r.uid === p.author || !db.users[r.uid] || hiddenFor(r.uid, viewer)) continue;
      if (mode === 'following' && !fol.has(r.uid)) continue;
      items.push({ kind: 'repost', post: p, by: r.uid, at: r.at });
    }
  }
  return dedupeSort(items);
}

export function userFeed(uid, tab, viewer) {
  const mine = Object.values(db.posts).filter(p => p.author === uid && canView(p, viewer));
  if (tab === 'replies') return mine.filter(p => p.replyTo).sort((a, b) => b.createdAt - a.createdAt).map(post => ({ kind: 'post', post }));
  if (tab === 'media') return mine.filter(p => p.image).sort((a, b) => b.createdAt - a.createdAt).map(post => ({ kind: 'post', post }));
  if (tab === 'likes') {
    return Object.entries(db.likes).filter(([, a]) => a.includes(uid)).map(([pid]) => db.posts[pid])
      .filter(p => canView(p, viewer)).sort((a, b) => b.createdAt - a.createdAt).map(post => ({ kind: 'post', post }));
  }
  const items = mine.filter(p => !p.replyTo).map(p => ({ kind: 'post', post: p, at: p.createdAt }));
  for (const [pid, arr] of Object.entries(db.reposts)) {
    const r = arr.find(x => x.uid === uid);
    const p = db.posts[pid];
    if (r && p && p.author !== uid && canView(p, viewer)) items.push({ kind: 'repost', post: p, by: uid, at: r.at });
  }
  const out = dedupeSort(items);
  const pin = db.users[uid].pinned && db.posts[db.users[uid].pinned];
  if (pin && canView(pin, viewer)) return [{ kind: 'pinned', post: pin }, ...out.filter(i => i.post.id !== pin.id)];
  return out;
}

export const repliesTo = (pid, viewer) =>
  Object.values(db.posts).filter(p => p.replyTo === pid && canView(p, viewer) && !hiddenFor(p.author, viewer))
    .sort((a, b) => a.createdAt - b.createdAt);
export const quotesOf = (pid, viewer) =>
  Object.values(db.posts).filter(p => p.quoteOf === pid && canView(p, viewer) && !hiddenFor(p.author, viewer))
    .sort((a, b) => b.createdAt - a.createdAt);

export const bookmarksOf = uid => (db.bookmarks[uid] || []).map(id => db.posts[id]).filter(p => canView(p, uid));

export function search(q, viewer) {
  q = q.trim().toLowerCase();
  if (!q) return { users: [], posts: [] };
  const users = allUsers().filter(u => !hasBlocked(u.id, viewer) &&
    (u.name.toLowerCase().includes(q) || u.handle.toLowerCase().includes(q.replace(/^@/, '')) || u.bio.toLowerCase().includes(q)));
  const posts = Object.values(db.posts).filter(p => canView(p, viewer) && !hiddenFor(p.author, viewer) && p.text.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt - a.createdAt);
  return { users, posts };
}

export function trends(viewer, n = 8) {
  const c = new Map();
  for (const p of Object.values(db.posts)) {
    if (!canView(p, viewer)) continue;
    for (const [, t] of p.text.matchAll(TAG_RE)) c.set(t, (c.get(t) || 0) + 1);
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([tag, count]) => ({ tag, count }));
}

export function suggestions(viewer, n = 3) {
  return allUsers().filter(u => u.id !== viewer && !isFollowing(viewer, u.id) && !hasBlocked(viewer, u.id) && !hasBlocked(u.id, viewer))
    .sort((a, b) => followersOf(b.id).length - followersOf(a.id).length).slice(0, n);
}

/* ---------- notifications ---------- */
function notify(to, from, type, postId = null) {
  if (!to || to === from) return;
  db.notifications.unshift({ id: newId('n'), to, from, type, postId, at: Date.now(), read: false });
  db.notifications.length = Math.min(db.notifications.length, 300);
}
export const notificationsOf = uid => db.notifications.filter(n => n.to === uid && db.users[n.from] && !hasBlocked(uid, n.from) && !hasMuted(uid, n.from));
export const unreadCount = uid => notificationsOf(uid).filter(n => !n.read).length;
export function markAllRead(uid) { let ch = false; for (const n of db.notifications) if (n.to === uid && !n.read) { n.read = true; ch = true; } if (ch) save(); }

/* ---------- seed ---------- */
function seed() {
  const now = Date.now(), m = 6e4;
  const U = (id, handle, name, color, bio, extra = {}) => ({
    id, handle, name, color, bio, location: extra.location || 'مصر', website: extra.website || '',
    avatar: null, joined: now - (extra.days || 200) * 864e5, demo: true, pinned: extra.pinned || null, verified: !!extra.verified,
  });
  const users = {
    u_bk: U('u_bk', 'baqollak', 'بقولك ايه', '#7B5CFF', 'الحساب الرسمي 💬 قول اللي في نفسك في ٢٨٠ حرف.', { verified: true, days: 400, pinned: 'p1' }),
    u_nour: U('u_nour', 'nour_draws', 'نور الرسامة', '#FF5B3A', 'برسم وشوش الناس في المترو ✏️ | معرض قريب', { location: 'القاهرة' }),
    u_kareem: U('u_kareem', 'kareem_dev', 'كريم', '#5CE1E6', 'مبرمج بيحب الشاي بالنعناع أكتر من الجافاسكريبت ☕', { location: 'المنصورة' }),
    u_salma: U('u_salma', 'salma_eats', 'سلمى بتاكل', '#FFB938', 'بجرب كل عربية فول في إسكندرية 🥙', { location: 'إسكندرية' }),
    u_hamada: U('u_hamada', 'hamada_fc', 'حمادة الكوراوي', '#D4F53C', 'محلل كورة على القهوة ⚽ مش هقولك بشجع مين', { location: 'طنطا' }),
    u_mariam: U('u_mariam', 'mariam_reads', 'مريم', '#FF8FC7', 'كتب، قهوة، وغروب على الكورنيش 📚', { location: 'أسوان' }),
  };
  const following = {
    u_bk: [],
    u_nour: ['u_bk', 'u_kareem', 'u_salma', 'u_mariam'],
    u_kareem: ['u_bk', 'u_nour', 'u_hamada'],
    u_salma: ['u_bk', 'u_nour'],
    u_hamada: ['u_bk', 'u_nour', 'u_kareem', 'u_salma', 'u_mariam'],
    u_mariam: ['u_bk', 'u_nour', 'u_salma'],
  };
  const art = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 500"><rect width="800" height="500" fill="#FFF6E9"/>` +
    `<rect x="40" y="300" width="720" height="150" rx="24" fill="#5CE1E6" stroke="#1B1530" stroke-width="10"/>` +
    `<circle cx="300" cy="230" r="130" fill="#FF5B3A" stroke="#1B1530" stroke-width="10"/>` +
    `<path d="M230 200 q20 -20 40 0 M330 200 q20 -20 40 0" stroke="#1B1530" stroke-width="12" fill="none" stroke-linecap="round"/>` +
    `<path d="M260 280 q40 25 80 0" stroke="#1B1530" stroke-width="10" fill="none" stroke-linecap="round"/>` +
    `<rect x="470" y="140" width="220" height="150" rx="16" fill="#FFF" stroke="#1B1530" stroke-width="10" transform="rotate(180 580 215)"/>` +
    `<path d="M500 180h160M500 215h160M500 250h100" stroke="#7B5CFF" stroke-width="12" stroke-linecap="round"/>` +
    `<text x="650" y="90" font-size="60">z</text><text x="700" y="50" font-size="44">z</text></svg>`);
  const P = (id, author, minsAgo, text, extra = {}) => ({
    id, author, text, image: null, audience: 'public', replyTo: null, quoteOf: null, createdAt: now - minsAgo * m, ...extra,
  });
  const posts = {};
  [
    P('p1', 'u_bk', 2880, 'أهلاً بيكم في بقولك ايه 👋\nالمكان اللي تقول فيه اللي في نفسك في ٢٨٠ حرف بس.\nاكتب أول قولة ليك واستخدم #أول_قولة'),
    P('p2', 'u_nour', 35, 'رسمت النهارده راجل نايم في المترو وماسك الجرنال بالمقلوب 😂 #رسم #مترو_القاهرة', { image: art }),
    P('p3', 'u_kareem', 70, 'حد يعرف ليه الكود بيشتغل على جهازي بس؟ 🤡 #برمجة'),
    P('p4', 'u_salma', 190, 'سؤال مصيري لأهل إسكندرية 🥙 #أكل', {
      poll: { endsAt: now + 20 * 60 * m, options: [
        { t: 'فول العربية', votes: ['u_hamada', 'u_mariam'] }, { t: 'فول البيت', votes: ['u_nour'] },
        { t: 'طعمية بس', votes: ['u_kareem'] }, { t: 'مش بفطر', votes: [] }] },
    }),
    P('p5', 'u_hamada', 300, 'الماتش النهارده هيبقى نار 🔥 اللي هيقول تعادل هعمله بلوك #كورة'),
    P('p6', 'u_mariam', 480, 'خلصت رواية امبارح الساعة ٣ الفجر ومش عارفة أنام من التفكير 📚 #قراية'),
    P('p7', 'u_nour', 50, '@kareem_dev جرب تمسح node_modules وتعيط شوية هيشتغل 😂', { replyTo: 'p3' }),
    P('p8', 'u_salma', 20, 'عايزة نسخة من الرسمة دي 😭❤️', { replyTo: 'p2' }),
    P('p9', 'u_hamada', 60, 'ده حالي في الشغل كل يوم', { quoteOf: 'p3' }),
    P('p10', 'u_nour', 720, 'للمتابعين بس 🤫 بحضّر معرض صغير الشهر الجاي في وسط البلد، هقولكم التفاصيل قريب', { audience: 'followers' }),
    P('p11', 'u_kareem', 1500, 'نصيحة اليوم: اشرب مية. الكود مش هيهرب. #نصايح'),
    P('p12', 'u_mariam', 2700, 'أخيراً مكان نتكلم فيه بالمصري براحتنا 💜 #أول_قولة', { quoteOf: 'p1' }),
    P('p13', 'u_kareem', 40, 'تمام هجرب، ولو معيطتش هعيط 🥲', { replyTo: 'p7' }),
    P('p14', 'u_hamada', 15, '@salma_eats فول العربية من غير نقاش ✋', { replyTo: 'p4' }),
  ].forEach(p => (posts[p.id] = p));
  return {
    v: 1, users, following, posts,
    blocks: {}, mutes: {}, bookmarks: {},
    likes: {
      p1: ['u_nour', 'u_kareem', 'u_salma', 'u_hamada', 'u_mariam'], p2: ['u_salma', 'u_mariam', 'u_kareem', 'u_hamada'],
      p3: ['u_nour', 'u_hamada'], p4: ['u_mariam'], p5: ['u_kareem'], p6: ['u_nour', 'u_salma'], p7: ['u_kareem', 'u_hamada'],
      p9: ['u_kareem', 'u_nour'], p11: ['u_mariam', 'u_nour', 'u_bk'], p12: ['u_bk'],
    },
    reposts: {
      p2: [{ uid: 'u_mariam', at: now - 25 * m }, { uid: 'u_bk', at: now - 10 * m }],
      p3: [{ uid: 'u_hamada', at: now - 65 * m }], p6: [{ uid: 'u_nour', at: now - 400 * m }],
      p11: [{ uid: 'u_hamada', at: now - 1400 * m }],
    },
    notifications: [
      ['u_salma', 'reply', 'p8', 20], ['u_bk', 'repost', 'p2', 10], ['u_mariam', 'repost', 'p2', 25],
      ['u_kareem', 'like', 'p2', 30], ['u_kareem', 'like', 'p7', 38], ['u_hamada', 'follow', null, 300],
    ].map(([from, type, postId, mins], i) => ({ id: 'n' + i, to: 'u_nour', from, type, postId, at: now - mins * m, read: false }))
      .sort((a, b) => b.at - a.at),
  };
}
