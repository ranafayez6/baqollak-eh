// Data layer — Firebase Auth + Cloud Firestore with a live in-memory cache.
// Reads are synchronous from the cache; writes go to Firestore and come back through snapshots.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import {
  getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, sendPasswordResetEmail, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache,
  collection, doc, onSnapshot, query, where, setDoc, updateDoc, deleteDoc, getDoc, writeBatch,
  arrayUnion, arrayRemove, deleteField, connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';

export const MAX_LEN = 280;
export const COLORS = ['#FF5B3A', '#7B5CFF', '#D4F53C', '#5CE1E6', '#FF8FC7', '#FFB938'];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
// Local testing against the Firebase emulators: open http://localhost:5173/?emu
const EMU = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).has('emu');
let fs;
if (EMU) fs = initializeFirestore(app, { localCache: memoryLocalCache() });
else {
  try { fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
  catch { fs = initializeFirestore(app, { localCache: memoryLocalCache() }); }
}
if (EMU) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(fs, '127.0.0.1', 8080);
}

const db = { users: {}, posts: {}, notifications: [], priv: { mutes: [], bookmarks: [] } };
let uid = null;
let usersLoaded = false, authKnown = false, postsLoaded = false;

/* ---------- change + error hooks ---------- */
const changeFns = [];
let errorFn = e => console.error(e);
export const onChange = fn => changeFns.push(fn);
export const onError = fn => { errorFn = fn; };
let emitT = null;
const emit = () => { clearTimeout(emitT); emitT = setTimeout(() => changeFns.forEach(f => f()), 40); };
const write = p => p.catch(e => errorFn(friendly(e)));

export function friendly(e) {
  const code = e?.code || '';
  const map = {
    'auth/email-already-in-use': 'That email already has an account — try logging in.',
    'auth/invalid-email': "That email doesn't look right.",
    'auth/weak-password': 'Password needs at least 6 characters.',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'No account with that email.',
    'auth/too-many-requests': 'Too many tries. Wait a minute and try again.',
    'auth/network-request-failed': "You're offline. Check your connection.",
    'permission-denied': "You're not allowed to do that.",
    'unavailable': "You're offline — it'll sync when you're back.",
  };
  return new Error(map[code] || e?.message || 'Something went wrong');
}

/* ---------- ready ---------- */
let readyResolve;
const readyP = new Promise(r => (readyResolve = r));
const checkReady = () => { if (usersLoaded && authKnown && postsLoaded) readyResolve(); };
export const whenReady = () => readyP;

/* ---------- live subscriptions ---------- */
onSnapshot(collection(fs, 'users'), snap => {
  for (const ch of snap.docChanges()) {
    if (ch.type === 'removed') delete db.users[ch.doc.id];
    else db.users[ch.doc.id] = { id: ch.doc.id, following: [], blocks: [], ...ch.doc.data() };
  }
  usersLoaded = true; checkReady();
  syncFollowerFeeds();
  emit();
}, e => { console.error(e); usersLoaded = true; checkReady(); });

function applyPosts(snap) {
  for (const ch of snap.docChanges()) {
    if (ch.type === 'removed') delete db.posts[ch.doc.id];
    else db.posts[ch.doc.id] = { id: ch.doc.id, likes: [], reposts: {}, ...ch.doc.data() };
  }
  emit();
}
onSnapshot(query(collection(fs, 'posts'), where('audience', '==', 'public')), snap => {
  applyPosts(snap); postsLoaded = true; checkReady();
}, e => { console.error(e); postsLoaded = true; checkReady(); });

// followers-only posts: one listener per author I'm allowed to see (me + people I follow)
const followerSubs = new Map();
function syncFollowerFeeds() {
  const want = new Set(uid ? [uid, ...(db.users[uid]?.following || [])] : []);
  for (const [a, unsub] of followerSubs) {
    if (!want.has(a)) {
      unsub(); followerSubs.delete(a);
      for (const p of Object.values(db.posts)) if (p.author === a && p.audience === 'followers') delete db.posts[p.id];
      emit();
    }
  }
  for (const a of want) {
    if (followerSubs.has(a)) continue;
    followerSubs.set(a, onSnapshot(
      query(collection(fs, 'posts'), where('audience', '==', 'followers'), where('author', '==', a)),
      applyPosts, e => console.warn('followers feed', a, e.code),
    ));
  }
}

let unsubNotif = null, unsubPriv = null;
onAuthStateChanged(auth, user => {
  uid = user?.uid || null;
  unsubNotif?.(); unsubPriv?.(); unsubNotif = unsubPriv = null;
  db.notifications = []; db.priv = { mutes: [], bookmarks: [] };
  if (uid) {
    unsubNotif = onSnapshot(query(collection(fs, 'notifications'), where('to', '==', uid)), snap => {
      db.notifications = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.at - a.at);
      emit();
    }, e => console.warn('notifications', e.code));
    unsubPriv = onSnapshot(doc(fs, 'private', uid), d => {
      db.priv = { mutes: [], bookmarks: [], ...(d.data() || {}) };
      emit();
    }, e => console.warn('private', e.code));
  }
  syncFollowerFeeds();
  authKnown = true; checkReady();
  emit();
});

/* ---------- auth ---------- */
export const meId = () => (uid && db.users[uid] ? uid : null);
export const me = () => db.users[meId()] || null;
export const signedInNoProfile = () => !!uid && usersLoaded && !db.users[uid];
export const authEmail = () => auth.currentUser?.email || '';
export const logout = () => signOut(auth);
export const resetPassword = email => sendPasswordResetEmail(auth, email.trim()).catch(e => { throw friendly(e); });

function validateProfile(name, handle) {
  if (!/^[A-Za-z0-9_]{3,15}$/.test(handle)) throw new Error('Username: 3–15 letters, numbers or _');
  if (!name) throw new Error("What's your name?");
}

export async function signup({ name, handle, email, password }) {
  handle = handle.trim().replace(/^@/, ''); name = name.trim();
  validateProfile(name, handle);
  if (password.length < 6) throw new Error('Password needs at least 6 characters.');
  if ((await getDoc(doc(fs, 'handles', handle.toLowerCase()))).exists()) throw new Error('That username is taken — try another.');
  try { await createUserWithEmailAndPassword(auth, email.trim(), password); }
  catch (e) { throw friendly(e); }
  await createProfile({ name, handle });
}

export async function createProfile({ name, handle }) {
  handle = handle.trim().replace(/^@/, ''); name = name.trim();
  validateProfile(name, handle);
  const id = auth.currentUser.uid;
  const b = writeBatch(fs);
  b.set(doc(fs, 'handles', handle.toLowerCase()), { uid: id });
  b.set(doc(fs, 'users', id), {
    handle, handleLower: handle.toLowerCase(), name: name.slice(0, 40), bio: '', location: '', website: '',
    color: COLORS[Math.floor(Math.random() * COLORS.length)], avatar: null, joined: Date.now(),
    pinned: null, following: [], blocks: [],
  });
  b.set(doc(fs, 'private', id), { mutes: [], bookmarks: [] });
  try { await b.commit(); }
  catch (e) { throw e.code === 'permission-denied' ? new Error('That username is taken — try another.') : friendly(e); }
}

export async function login(email, password) {
  try { await signInWithEmailAndPassword(auth, email.trim(), password); }
  catch (e) { throw friendly(e); }
}

/* ---------- users ---------- */
export const getUser = id => db.users[id] || null;
export const userByHandle = h => Object.values(db.users).find(u => u.handleLower === String(h).toLowerCase()) || null;
export const allUsers = () => Object.values(db.users);

export function updateProfile(patch) {
  const clean = {};
  for (const k of ['name', 'bio', 'location', 'website', 'color', 'avatar']) if (k in patch) clean[k] = patch[k];
  return write(updateDoc(doc(fs, 'users', uid), clean));
}

/* ---------- graph ---------- */
export const isFollowing = (a, b) => !!a && (db.users[a]?.following || []).includes(b);
export const followingOf = id => (db.users[id]?.following || []).filter(x => db.users[x]);
export const followersOf = id => Object.values(db.users).filter(u => (u.following || []).includes(id)).map(u => u.id);
export const hasBlocked = (a, b) => !!a && !!b && (db.users[a]?.blocks || []).includes(b);
export const hasMuted = (a, b) => !!a && a === uid && db.priv.mutes.includes(b);
export const blockedList = id => (db.users[id]?.blocks || []).filter(x => db.users[x]);
export const mutedList = () => db.priv.mutes.filter(x => db.users[x]);

const meRef = () => doc(fs, 'users', uid);
export function follow(b) {
  if (!uid || b === uid || isFollowing(uid, b) || hasBlocked(uid, b) || hasBlocked(b, uid)) return;
  write(updateDoc(meRef(), { following: arrayUnion(b) }));
  notify(b, 'follow');
}
export const unfollow = b => write(updateDoc(meRef(), { following: arrayRemove(b) }));
export const removeFollower = other => write(updateDoc(doc(fs, 'users', other), { following: arrayRemove(uid) }));
export function block(b) {
  const batch = writeBatch(fs);
  batch.update(meRef(), { blocks: arrayUnion(b), following: arrayRemove(b) });
  if (isFollowing(b, uid)) batch.update(doc(fs, 'users', b), { following: arrayRemove(uid) });
  return write(batch.commit());
}
export const unblock = b => write(updateDoc(meRef(), { blocks: arrayRemove(b) }));
const privRef = () => doc(fs, 'private', uid);
export const mute = b => write(setDoc(privRef(), { mutes: arrayUnion(b) }, { merge: true }));
export const unmute = b => write(setDoc(privRef(), { mutes: arrayRemove(b) }, { merge: true }));

/* ---------- visibility ---------- */
export function canView(p, viewer) {
  if (!p || !db.users[p.author]) return false;
  if (viewer && (hasBlocked(p.author, viewer) || hasBlocked(viewer, p.author))) return false;
  if (p.audience === 'followers' && viewer !== p.author && !isFollowing(viewer, p.author)) return false;
  return true;
}
const hiddenFor = (author, viewer) =>
  !!viewer && author !== viewer && (hasMuted(viewer, author) || hasBlocked(viewer, author) || hasBlocked(author, viewer));

/* ---------- posts ---------- */
export const getPost = id => db.posts[id] || null;
const HANDLE_RE = /@([A-Za-z0-9_]{2,20})/g;
const TAG_RE = /#([\p{L}\p{N}_]+)/gu;

export function createPost({ text = '', image = null, audience = 'public', replyTo = null, quoteOf = null, poll = null }) {
  text = text.trim();
  if (!text && !image && !poll && !quoteOf) throw new Error('Your post is empty!');
  if ([...text].length > MAX_LEN) throw new Error('Over 280 characters');
  const ref = doc(collection(fs, 'posts'));
  const p = { author: uid, text, image, audience, replyTo, quoteOf, createdAt: Date.now(), likes: [], reposts: {} };
  if (poll) p.poll = { options: poll.map(t => t.slice(0, 25)), votes: {}, endsAt: Date.now() + 864e5 };
  db.posts[ref.id] = { id: ref.id, ...p }; // optimistic
  write(setDoc(ref, p));
  if (replyTo && db.posts[replyTo]) notify(db.posts[replyTo].author, 'reply', ref.id);
  if (quoteOf && db.posts[quoteOf]) notify(db.posts[quoteOf].author, 'quote', ref.id);
  const seen = new Set();
  for (const [, h] of text.matchAll(HANDLE_RE)) {
    const u = userByHandle(h);
    if (u && !seen.has(u.id)) { seen.add(u.id); notify(u.id, 'mention', ref.id); }
  }
  emit();
  return { id: ref.id, ...p };
}

export function deletePost(id) {
  delete db.posts[id];
  if (me()?.pinned === id) write(updateDoc(meRef(), { pinned: null }));
  emit();
  return write(deleteDoc(doc(fs, 'posts', id)));
}

export function togglePin(pid) {
  const on = me().pinned !== pid;
  write(updateDoc(meRef(), { pinned: on ? pid : null }));
  return on;
}

export const hasLiked = (pid, u) => !!u && (db.posts[pid]?.likes || []).includes(u);
export const hasReposted = (pid, u) => !!u && !!(db.posts[pid]?.reposts || {})[u];
export const hasBookmarked = (pid, u) => !!u && u === uid && db.priv.bookmarks.includes(pid);

export function toggleLike(pid) {
  const p = db.posts[pid]; const on = !hasLiked(pid, uid);
  p.likes = on ? [...p.likes, uid] : p.likes.filter(x => x !== uid);
  write(updateDoc(doc(fs, 'posts', pid), { likes: on ? arrayUnion(uid) : arrayRemove(uid) }));
  if (on) notify(p.author, 'like', pid);
  return on;
}
export function toggleRepost(pid) {
  const p = db.posts[pid]; const on = !hasReposted(pid, uid);
  p.reposts = { ...p.reposts }; if (on) p.reposts[uid] = Date.now(); else delete p.reposts[uid];
  write(updateDoc(doc(fs, 'posts', pid), { [`reposts.${uid}`]: on ? Date.now() : deleteField() }));
  if (on) notify(p.author, 'repost', pid);
  return on;
}
export function toggleBookmark(pid) {
  const on = !hasBookmarked(pid, uid);
  db.priv.bookmarks = on ? [pid, ...db.priv.bookmarks] : db.priv.bookmarks.filter(x => x !== pid);
  write(setDoc(privRef(), { bookmarks: on ? arrayUnion(pid) : arrayRemove(pid) }, { merge: true }));
  return on;
}
export function vote(pid, idx) {
  const p = db.posts[pid];
  if (!p?.poll || Date.now() > p.poll.endsAt || uid in (p.poll.votes || {})) return;
  p.poll = { ...p.poll, votes: { ...p.poll.votes, [uid]: idx } };
  write(updateDoc(doc(fs, 'posts', pid), { [`poll.votes.${uid}`]: idx }));
}
export function pollTally(p) {
  const counts = p.poll.options.map(() => 0);
  for (const i of Object.values(p.poll.votes || {})) if (counts[i] !== undefined) counts[i]++;
  return counts;
}

export function counts(pid, viewer) {
  const posts = Object.values(db.posts);
  const p = db.posts[pid] || {};
  return {
    replies: posts.filter(x => x.replyTo === pid && canView(x, viewer)).length,
    quotes: posts.filter(x => x.quoteOf === pid && canView(x, viewer)).length,
    reposts: Object.keys(p.reposts || {}).filter(u => db.users[u]).length,
    likes: (p.likes || []).filter(u => db.users[u]).length,
  };
}
export const likersOf = pid => (db.posts[pid]?.likes || []).filter(u => db.users[u]);
export const repostersOf = pid => Object.keys(db.posts[pid]?.reposts || {}).filter(u => db.users[u]);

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
    if (!canView(p, viewer) || hiddenFor(p.author, viewer)) continue;
    if (!p.replyTo && (mode !== 'following' || fol.has(p.author))) items.push({ kind: 'post', post: p, at: p.createdAt });
    for (const [r, at] of Object.entries(p.reposts || {})) {
      if (r === p.author || !db.users[r] || hiddenFor(r, viewer)) continue;
      if (mode === 'following' && !fol.has(r)) continue;
      items.push({ kind: 'repost', post: p, by: r, at });
    }
  }
  return dedupeSort(items);
}

export function userFeed(id, tab, viewer) {
  const all = Object.values(db.posts);
  const mine = all.filter(p => p.author === id && canView(p, viewer));
  const byNew = (a, b) => b.createdAt - a.createdAt;
  if (tab === 'replies') return mine.filter(p => p.replyTo).sort(byNew).map(post => ({ kind: 'post', post }));
  if (tab === 'media') return mine.filter(p => p.image).sort(byNew).map(post => ({ kind: 'post', post }));
  if (tab === 'likes') return all.filter(p => (p.likes || []).includes(id) && canView(p, viewer)).sort(byNew).map(post => ({ kind: 'post', post }));
  const items = mine.filter(p => !p.replyTo).map(p => ({ kind: 'post', post: p, at: p.createdAt }));
  for (const p of all) {
    const at = (p.reposts || {})[id];
    if (at && p.author !== id && canView(p, viewer)) items.push({ kind: 'repost', post: p, by: id, at });
  }
  const out = dedupeSort(items);
  const pin = db.users[id]?.pinned && db.posts[db.users[id].pinned];
  if (pin && canView(pin, viewer)) return [{ kind: 'pinned', post: pin }, ...out.filter(i => i.post.id !== pin.id)];
  return out;
}

export const repliesTo = (pid, viewer) =>
  Object.values(db.posts).filter(p => p.replyTo === pid && canView(p, viewer) && !hiddenFor(p.author, viewer))
    .sort((a, b) => a.createdAt - b.createdAt);
export const quotesOf = (pid, viewer) =>
  Object.values(db.posts).filter(p => p.quoteOf === pid && canView(p, viewer) && !hiddenFor(p.author, viewer))
    .sort((a, b) => b.createdAt - a.createdAt);
export const bookmarksOf = () => db.priv.bookmarks.map(id => db.posts[id]).filter(p => canView(p, uid));

export function search(q, viewer) {
  q = q.trim().toLowerCase();
  if (!q) return { users: [], posts: [] };
  const users = allUsers().filter(u => !hasBlocked(u.id, viewer) &&
    (u.name.toLowerCase().includes(q) || u.handleLower.includes(q.replace(/^@/, '')) || (u.bio || '').toLowerCase().includes(q)));
  const posts = Object.values(db.posts).filter(p => canView(p, viewer) && !hiddenFor(p.author, viewer) && p.text.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt - a.createdAt);
  return { users, posts };
}

export function trends(viewer, n = 8) {
  const c = new Map();
  const weekAgo = Date.now() - 7 * 864e5;
  for (const p of Object.values(db.posts)) {
    if (!canView(p, viewer) || p.createdAt < weekAgo) continue;
    for (const [, t] of p.text.matchAll(TAG_RE)) c.set(t, (c.get(t) || 0) + 1);
  }
  return [...c.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([tag, count]) => ({ tag, count }));
}

export function suggestions(viewer, n = 3) {
  return allUsers().filter(u => u.id !== viewer && !isFollowing(viewer, u.id) && !hasBlocked(viewer, u.id) && !hasBlocked(u.id, viewer))
    .sort((a, b) => followersOf(b.id).length - followersOf(a.id).length).slice(0, n);
}

/* ---------- notifications ---------- */
function notify(to, type, postId = null) {
  if (!uid || !to || to === uid) return;
  write(setDoc(doc(collection(fs, 'notifications')), { to, from: uid, type, postId, at: Date.now(), read: false }));
}
export const notificationsOf = () => db.notifications.filter(n => db.users[n.from] && !hasBlocked(uid, n.from) && !hasMuted(uid, n.from));
export const unreadCount = () => notificationsOf().filter(n => !n.read).length;
export function markAllRead() {
  const unread = db.notifications.filter(n => !n.read);
  if (!unread.length) return;
  const b = writeBatch(fs);
  for (const n of unread.slice(0, 400)) { n.read = true; b.update(doc(fs, 'notifications', n.id), { read: true }); }
  write(b.commit());
}
