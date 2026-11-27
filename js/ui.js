// UI helpers
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const nf = new Intl.NumberFormat('en-US');
const nfc = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const num = n => (n >= 10000 ? nfc.format(n) : nf.format(n));

export function timeAgo(t) {
  const sec = (Date.now() - t) / 1000;
  if (sec < 45) return 'now';
  const m = sec / 60; if (m < 60) return `${Math.round(m)}m`;
  const h = m / 60; if (h < 24) return `${Math.round(h)}h`;
  const d = h / 24; if (d < 7) return `${Math.round(d)}d`;
  return new Date(t).toLocaleDateString('en-US', { day: 'numeric', month: 'short' });
}
export const fullDate = t => new Date(t).toLocaleString('en-US', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'long', year: 'numeric' });
export const monthYear = t => new Date(t).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

const TOK = /(https?:\/\/[^\s]+)|#([\p{L}\p{N}_]+)|@([A-Za-z0-9_]{2,20})/gu;
export function richText(text, userExists) {
  let out = '', last = 0;
  for (const m of text.matchAll(TOK)) {
    out += esc(text.slice(last, m.index));
    if (m[1]) out += `<a class="lnk" href="${esc(m[1])}" target="_blank" rel="noopener noreferrer">${esc(m[1].replace(/^https?:\/\//, '').slice(0, 32))}${m[1].length > 40 ? '…' : ''}</a>`;
    else if (m[2]) out += `<a class="tag" href="#/explore?q=${encodeURIComponent('#' + m[2])}">#${esc(m[2])}</a>`;
    else if (m[3] && userExists(m[3])) out += `<a class="mention" href="#/u/${m[3]}">@${m[3]}</a>`;
    else out += esc(m[0]);
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

/* ---------- toast ---------- */
export function toast(msg, kind = '') {
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.setAttribute('role', 'status');
  t.textContent = msg;
  $('#toast-root').append(t);
  setTimeout(() => t.classList.add('out'), 2400);
  setTimeout(() => t.remove(), 2800);
}

/* ---------- modal ---------- */
let lastFocus = null;
export function openModal(html, cls = '') {
  lastFocus = document.activeElement;
  const root = $('#modal-root');
  root.innerHTML = `<div class="modal-backdrop" data-backdrop><div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.classList.add('modal-open');
  const m = $('.modal', root);
  setTimeout(() => ($('textarea, input:not([type=file]), button', m))?.focus(), 30);
  return m;
}
export function closeModal() {
  $('#modal-root').innerHTML = '';
  document.body.classList.remove('modal-open');
  lastFocus?.focus?.();
}
export const modalOpen = () => !!$('#modal-root .modal');

export function confirmBox({ title, body, ok = 'OK', danger = false }) {
  return new Promise(res => {
    const m = openModal(`<div class="confirm"><h3>${esc(title)}</h3><p>${esc(body)}</p>
      <div class="row-end"><button class="btn btn-ghost" data-c="0">Cancel</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-c="1">${esc(ok)}</button></div></div>`, 'modal-sm');
    m.addEventListener('click', e => {
      const b = e.target.closest('[data-c]');
      if (b) { e.stopPropagation(); closeModal(); res(b.dataset.c === '1'); }
    });
  });
}

/* ---------- popover menu ---------- */
let pop = null;
export function closeMenu() { pop?.remove(); pop = null; }
export function menu(anchor, items) {
  closeMenu();
  pop = document.createElement('div');
  pop.className = 'popover';
  pop.setAttribute('role', 'menu');
  items.forEach(it => {
    const b = document.createElement('button');
    b.className = 'pop-item' + (it.danger ? ' danger' : '');
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `${it.icon || ''}<span>${esc(it.label)}</span>`;
    b.addEventListener('click', e => { e.stopPropagation(); closeMenu(); it.fn(); });
    pop.append(b);
  });
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  const w = pop.offsetWidth, h = pop.offsetHeight;
  let left = r.left + r.width / 2 - w / 2;
  left = Math.max(8, Math.min(left, innerWidth - w - 8));
  let top = r.bottom + 6 + scrollY;
  if (r.bottom + h + 12 > innerHeight) top = r.top - h - 6 + scrollY;
  Object.assign(pop.style, { left: left + 'px', top: top + 'px' });
  pop.querySelector('button')?.focus();
}

/* ---------- images ---------- */
export function readImage(file, max = 1000) {
  return new Promise((res, rej) => {
    if (!file.type.startsWith('image/')) return rej(new Error('That is not an image'));
    const fr = new FileReader();
    fr.onload = () => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        let out = c.toDataURL('image/jpeg', 0.75);
        if (out.length > 650000) out = c.toDataURL('image/jpeg', 0.5);
        if (out.length > 650000) return rej(new Error('That image is too big — try a smaller one'));
        res(out);
      };
      img.onerror = () => rej(new Error("Couldn't read that image"));
      img.src = fr.result;
    };
    fr.onerror = () => rej(new Error("Couldn't read that image"));
    fr.readAsDataURL(file);
  });
}

/* ---------- avatar ---------- */
const DARK_TEXT = new Set(['#D4F53C', '#5CE1E6', '#FF8FC7', '#FFB938']);
export function avatar(u, size = 'md', link = true) {
  if (!u) return '';
  const inner = u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : esc(([...u.name.trim()][0] || '?').toUpperCase());
  const tag = link ? 'a' : 'span';
  const href = link ? ` href="#/u/${esc(u.handle)}" aria-label="${esc(u.name)}"` : '';
  return `<${tag}${href} class="av av-${size} ${DARK_TEXT.has(u.color) ? 'av-ink' : ''}" style="--vibe:${esc(u.color)}">${inner}</${tag}>`;
}
