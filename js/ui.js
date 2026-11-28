/* ui.js — ikon SVG, helper DOM, toast, modal, format, sanitizer HTML */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.5 3-6 6.5-6s6.5 2.5 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2.2.6 3.5 2.6 3.5 6"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7"/>', checksq: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>', checkc: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  out: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', menu: '<path d="M3 6h18M3 12h18M3 18h18"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"/>',
  chevr: '<path d="m9 6 6 6-6 6"/>', chevd: '<path d="m6 9 6 6 6-6"/>', chevu: '<path d="m6 15 6-6 6 6"/>', chevl: '<path d="m15 6-6 6 6 6"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  video: '<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m22 8-6 4 6 4z"/>', file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>', award: '<circle cx="12" cy="9" r="6"/><path d="m8.5 14-1.5 8 5-3 5 3-1.5-8"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>', chat: '<path d="M21 12a8 8 0 0 1-11.5 7.2L3 21l1.8-5.5A8 8 0 1 1 21 12z"/>', down: '<path d="M12 3v12m-5-5 5 5 5-5M4 21h16"/>', print: '<path d="M6 9V3h12v6M6 18H4a1 1 0 0 1-1-1v-6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v6a1 1 0 0 1-1 1h-2M7 14h10v7H7z"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>', ext: '<path d="M14 4h6v6M10 14 20 4M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/>', warn: '<path d="M12 3 2 20h20zM12 10v5M12 18v.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4"/>', upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 20h16"/>', play: '<path d="M7 4v16l13-8z"/>', arl: '<path d="M19 12H5m6-6-6 6 6 6"/>', arr: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>', shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>', grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', max: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', send: '<path d="m22 2-11 11M22 2l-7 20-4-9-9-4z"/>', help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17v.5"/>',
  school: '<path d="m2 9 10-5 10 5-10 5zM6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5M22 9v6"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>', flag: '<path d="M5 21V4m0 0h12l-2 4 2 4H5"/>', tv: '<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>', db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>', phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>', copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>', up: '<path d="M12 19V5m-6 6 6-6 6 6"/>', dn: '<path d="M12 5v14m-6-6 6 6 6-6"/>', history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2"/>', star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'
};
const icon = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const AV = ['#d5e3ff', '#6df5e1', '#e1e0ff', '#ffdad6', '#fef3c7', '#d1fae5'];
const avatar = (n, sz) => { let h = 0; for (const ch of String(n)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return `<span class="avatar" style="background:${AV[h % AV.length]}${sz ? ';width:' + sz + 'px;height:' + sz + 'px' : ''}">${esc(initials(n))}</span>`; };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const fmtDate = i => { if (!i) return '-'; const d = new Date(i); return isNaN(d) ? '-' : `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
const fmtTime = i => { const d = new Date(i); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const fmtDT = i => i ? `${fmtDate(i)}, ${fmtTime(i)} WIB` : '-';
const ago = i => { const s = (Date.now() - new Date(i)) / 1000; if (isNaN(s)) return '-'; if (s < 60) return 'baru saja'; if (s < 3600) return Math.floor(s / 60) + ' menit lalu'; if (s < 86400) return Math.floor(s / 3600) + ' jam lalu'; if (s < 604800) return Math.floor(s / 86400) + ' hari lalu'; return fmtDate(i); };
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const roleLabel = r => ({ admin: 'Admin', educator: 'Tutor', student: 'Siswa' }[r] || r);
const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
const waLink = (num, text) => { const n = String(num || '').replace(/\D/g, '').replace(/^0/, '62'); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text || '')}` : ''; };
const csvEsc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
function download(name, text, type = 'text/csv') { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + text], { type: type + ';charset=utf-8' })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

function toast(msg, type = '', ms = 3800) {
  const box = $('#toasts'); if (!box) return; const t = document.createElement('div'); t.className = 'toast ' + type; t.setAttribute('role', 'status');
  t.innerHTML = `${icon(type === 'err' ? 'warn' : type === 'ok' ? 'checkc' : 'bell', 'sm')}<span>${esc(msg)}</span>`; box.appendChild(t); setTimeout(() => t.remove(), ms);
}
function modal({ title, body, actions = [], wide = false, onClose } = {}) {
  const opener = document.activeElement;
  const bg = document.createElement('div'); bg.className = 'modal-bg'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-modal', 'true');
  bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}"><header><h3>${esc(title)}</h3><button class="iconbtn" data-x aria-label="Tutup">${icon('x')}</button></header><div class="body">${body}</div>${actions.length ? '<footer></footer>' : ''}</div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); if (opener && opener.focus && document.contains(opener)) opener.focus(); onClose && onClose(); };
  const key = e => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Tab') {
      const f = $$('button:not([disabled]),[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])', bg);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  document.addEventListener('keydown', key);
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); }); $('[data-x]', bg).onclick = close;
  const foot = $('footer', bg), api = { el: bg, close, $: s => $(s, bg), $$: s => $$(s, bg) };
  actions.forEach(a => {
    const b = document.createElement('button'); b.className = 'btn ' + (a.cls || ''); b.innerHTML = a.label; if (a.id) b.dataset.id = a.id;
    b.onclick = async () => { if (a.close) return close(); b.classList.add('busy'); try { const r = await a.run(api); if (r !== false) close(); } catch (e) { toast(e.message, 'err'); } finally { b.classList.remove('busy'); } };
    foot.appendChild(b);
  });
  document.body.appendChild(bg); const f = $('input,select,textarea,button', bg); f && f.focus(); return api;
}
const confirmBox = (msg, ok = 'Ya, lanjutkan', danger = true) => new Promise(res => { let done = false; const m = modal({ title: 'Konfirmasi', body: `<p>${msg}</p>`, onClose: () => !done && res(false), actions: [{ label: 'Batal', close: 1 }, { label: ok, cls: danger ? 'danger' : 'primary', run: async () => { done = true; res(true); } }] }); });
/** tombol sibuk otomatis */
async function busy(btn, fn) { if (btn) btn.classList.add('busy'); try { return await fn(); } catch (e) { toast(e.message, 'err'); } finally { if (btn) btn.classList.remove('busy'); } }

/* Sanitizer HTML (whitelist) — isi materi ditulis Tutor tetapi dibaca Siswa: cegah XSS */
const SAFE_TAGS = new Set('p br b i u strong em h1 h2 h3 h4 h5 ul ol li blockquote pre code span div table thead tbody tr th td img a hr sub sup small mark figure figcaption video audio source iframe'.split(' '));
const SAFE_ATTR = new Set(['href', 'src', 'alt', 'title', 'dir', 'lang', 'colspan', 'rowspan', 'target', 'rel', 'width', 'height', 'controls', 'class', 'style', 'allowfullscreen', 'loading']);
const IFRAME_OK = /^https:\/\/(www\.youtube(-nocookie)?\.com\/embed\/|drive\.google\.com\/file\/d\/[^/]+\/preview|player\.vimeo\.com\/video\/|docs\.google\.com\/(presentation|document)\/)/;
function sanitize(html) {
  const doc = new DOMParser().parseFromString('<body>' + String(html || '') + '</body>', 'text/html');
  (function walk(n) {
    [...n.children].forEach(c => {
      const t = c.tagName.toLowerCase();
      if (!SAFE_TAGS.has(t)) { c.remove(); return; }
      [...c.attributes].forEach(a => {
        const nm = a.name.toLowerCase(), v = a.value;
        if (!SAFE_ATTR.has(nm) || nm.startsWith('on')) { c.removeAttribute(a.name); return; }
        if ((nm === 'href' || nm === 'src') && !/^(https?:|mailto:|data:image\/(png|jpe?g|gif|webp);|#)/i.test(v.trim())) c.removeAttribute(a.name);
        if (nm === 'style' && /expression|url\(|javascript|@import/i.test(v)) c.removeAttribute('style');
      });
      if (t === 'iframe' && !IFRAME_OK.test(c.getAttribute('src') || '')) { c.remove(); return; }
      if (t === 'a') { c.setAttribute('target', '_blank'); c.setAttribute('rel', 'noopener noreferrer'); }
      walk(c);
    });
  })(doc.body);
  return doc.body.innerHTML;
}
/** Ubah tautan YouTube/Drive biasa menjadi URL embed yang aman */
function embedUrl(u) {
  u = String(u || '').trim(); let m;
  if ((m = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/))) return 'https://www.youtube-nocookie.com/embed/' + m[1] + '?rel=0&modestbranding=1';
  if ((m = u.match(/drive\.google\.com\/file\/d\/([\w-]+)/))) return 'https://drive.google.com/file/d/' + m[1] + '/preview';
  if ((m = u.match(/vimeo\.com\/(\d+)/))) return 'https://player.vimeo.com/video/' + m[1];
  return /^https:\/\//.test(u) ? u : '';
}
