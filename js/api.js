/* api.js — klien REST ke GAS: timeout, retry, rid idempoten, dedupe in-flight, Batcher, epoch tulis, Perf */
const Perf = { log: [], add(a, ms, srv, hit) { this.log.push({ a, ms: Math.round(ms), srv, hit }); if (this.log.length > 200) this.log.shift(); }, table() { console.table(this.log.slice(-40)); } };
window.Perf = Perf;
const API = {
  token: '', epoch: 0, inflight: new Map(), queue: [], timer: null, onAuthLost: null, online: true,
  url() { return (window.LMS_CONFIG || {}).GAS_URL || ''; },
  configured() { const u = this.url(); return /^https:\/\/script\.google\.com\/.+\/exec$/.test(u) || /^https?:\/\/localhost/.test(u); },
  rid() { return (crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2)); },
  async raw(body, timeout = 30000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(this.url(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), signal: ctl.signal, redirect: 'follow' });
      return await r.json();
    } finally { clearTimeout(t); }
  },
  /** call(aksi, params, {write:bool, retry:n}) → data (melempar Error ber-.code) */
  async call(a, p = {}, o = {}) {
    const write = !!o.write, key = !write && a + JSON.stringify(p);
    if (key && this.inflight.has(key)) return this.inflight.get(key);
    const run = async () => {
      const t0 = performance.now(), rid = write ? this.rid() : undefined, max = o.retry ?? (write ? 2 : 1);
      if (write) this.epoch++;
      let last;
      for (let i = 0; i <= max; i++) {
        try {
          const res = await this.raw({ a, p, t: this.token, rid }, o.timeout || 30000);
          this.setOnline(true); Perf.add(a, performance.now() - t0, res.ms);
          if (res.ok) return res.data;
          const e = new Error(res.message || 'Gagal'); e.code = res.code;
          if (res.code === 'UNAUTHENTICATED' && this.token) { this.token = ''; this.onAuthLost && this.onAuthLost(res.message); }
          throw e;
        } catch (e) {
          if (e.code) throw e;                                   // galat bisnis: jangan diulang
          last = e; this.setOnline(false);
          if (i < max) await new Promise(r => setTimeout(r, 600 * (i + 1)));
        }
      }
      const err = new Error('Tidak dapat menghubungi server. Periksa koneksi internet Anda.'); err.code = 'NETWORK'; err.cause = last; throw err;
    };
    const pr = run().finally(() => key && this.inflight.delete(key));
    if (key) this.inflight.set(key, pr);
    return pr;
  },
  write(a, p) { return this.call(a, p, { write: true }); },
  /** Batcher: beberapa pembacaan dalam 10 ms digabung menjadi satu request */
  q(a, p = {}) {
    return new Promise((resolve, reject) => {
      this.queue.push({ a, p, resolve, reject });
      if (!this.timer) this.timer = setTimeout(() => this.flush(), 10);
    });
  },
  setOnline(v) { if (this.online !== v) { this.online = v; document.dispatchEvent(new CustomEvent('lms:online', { detail: v })); } }
};
/* batch sebenarnya: kirim items di level atas body */
API.flush = async function () {
  const items = this.queue.splice(0); this.timer = null; if (!items.length) return;
  if (items.length === 1) return this.call(items[0].a, items[0].p).then(items[0].resolve, items[0].reject);
  try {
    const t0 = performance.now();
    const res = await this.raw({ a: 'batch', t: this.token, items: items.map(i => ({ a: i.a, p: i.p })) });
    Perf.add('batch×' + items.length, performance.now() - t0, res.ms);
    if (!res.ok) throw Object.assign(new Error(res.message), { code: res.code });
    items.forEach((it, i) => { const r = res.data[i]; if (r && r.ok) it.resolve(r.data); else it.reject(Object.assign(new Error((r && r.message) || 'Gagal'), { code: r && r.code })); });
  } catch (e) { items.forEach(it => this.call(it.a, it.p).then(it.resolve, it.reject)); }
};

/* SWR sederhana: tampilkan cache lokal per-pengguna (aman untuk perangkat bersama), segarkan di latar */
const SWR = {
  _k(k) { const u = (window.S && S.user && S.user.email) ? S.user.email : 'anon'; return 'swr:v2:' + u + ':' + k; },
  get(k) { try { return JSON.parse(localStorage.getItem(this._k(k))); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(this._k(k), JSON.stringify(v)); } catch (e) {} },
  async load(k, fetcher, onData, ttl = 20000) {
    const c = this.get(k); let shown = false;
    if (c) { onData(c.v, true); shown = true; if (Date.now() - c.t < ttl) return c.v; }
    const ep = API.epoch;
    try {
      const v = await fetcher();
      if (ep !== API.epoch && shown) return c.v;                  // ada tulis di tengah jalan: jangan menimpa
      if (!c || JSON.stringify(c.v) !== JSON.stringify(v)) onData(v, false);
      this.set(k, { t: Date.now(), v }); return v;
    } catch (e) { if (!shown) throw e; return c.v; }
  },
  clear() { try { Object.keys(localStorage).filter(k => k.startsWith('swr_') || k.startsWith('swr:')).forEach(k => localStorage.removeItem(k)); } catch (e) {} }
};
