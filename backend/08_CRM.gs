/**
 * LMS HUB — CRM.gs
 * CRM_Kontak = hasil sinkron dari Profiles (Nama · Email · WhatsApp) + data milik CRM
 * (tag, opt-out, status WA, riwayat). Sinkron tidak menimpa data milik CRM.
 */
var CRM = {
  idOf: function (p) { return 'profil:' + p.id; },
  fromProfile: function (p) { return { nama: p.name, email: lc_(p.email), wa: normPhone_(p.whatsapp || p.phone), sumber: 'Profiles', role: p.role }; },
  syncOne: function (p) {
    try {
      var id = this.idOf(p), ex = Repo.byId('CRM_Kontak', id), d = this.fromProfile(p); d.updated_at = now_();
      if (ex) { if (ex.wa !== d.wa) d.status_wa = ''; Repo.update('CRM_Kontak', id, d); }
      else Repo.insert('CRM_Kontak', Object.assign({ id: id, status_wa: '', optout: p.wa_optout === 'YA' ? 'YA' : '', tag: '' }, d));
    } catch (e) { log_('crm.syncOne ' + e); }
  },
  syncAll: function () {
    var ps = Repo.all('Profiles'), have = indexBy_(Repo.all('CRM_Kontak'), 'id'), add = [], n = 0;
    ps.forEach(function (p) {
      var id = CRM.idOf(p), ex = have[id], d = CRM.fromProfile(p);
      if (!ex) add.push(Object.assign({ id: id, status_wa: '', optout: p.wa_optout === 'YA' ? 'YA' : '', tag: '', updated_at: now_() }, d));
      else if (ex.nama !== d.nama || ex.email !== d.email || ex.wa !== d.wa || ex.role !== d.role) { Repo.update('CRM_Kontak', id, Object.assign({ updated_at: now_() }, d, ex.wa !== d.wa ? { status_wa: '' } : {})); n++; }
    });
    if (add.length) Repo.insertMany('CRM_Kontak', add);
    var pid = {}; ps.forEach(function (p) { pid['profil:' + p.id] = 1; });
    var gone = Repo.remove('CRM_Kontak', function (k) { return k.sumber === 'Profiles' && !pid[k.id]; });
    return { baru: add.length, diubah: n, dihapus: gone, total: ps.length };
  },
  dupKeys: function (rows) {
    var cnt = {}; rows.forEach(function (r) { [r.wa && 'w' + r.wa, r.email && 'e' + r.email].forEach(function (k) { if (k) cnt[k] = (cnt[k] || 0) + 1; }); });
    return function (r) { return (r.wa && cnt['w' + r.wa] > 1) || (r.email && cnt['e' + r.email] > 1); };
  },
  audience: function (f) {
    var rows = Repo.all('CRM_Kontak'), isDup = this.dupKeys(rows), q = lc_(f.q);
    return rows.filter(function (r) {
      if (f.role && r.role !== f.role) return false;
      if (f.tag && String(r.tag).split(',').map(function (x) { return x.trim(); }).indexOf(f.tag) < 0) return false;
      if (f.statusWA && r.status_wa !== f.statusWA) return false;
      if (q && (lc_(r.nama) + lc_(r.email) + r.wa).indexOf(q) < 0) return false;
      return true;
    }).map(function (r) { return { id: r.id, nama: r.nama, email: r.email, wa: r.wa, role: r.role, tag: r.tag, statusWA: r.status_wa, optOut: r.optout === 'YA', valid: !!r.wa, ganda: !!isDup(r) }; });
  },
  setStatusWA: function (reg, notReg) {
    var set = {}; reg.forEach(function (n) { set[normPhone_(n)] = 'Terdaftar'; }); notReg.forEach(function (n) { set[normPhone_(n)] = 'Tidak Terdaftar'; });
    Repo.where('CRM_Kontak', function (k) { return set[k.wa]; }).forEach(function (k) { Repo.update('CRM_Kontak', k.id, { status_wa: set[k.wa] }); });
  },
  noteSent: function (waList) {
    var set = {}; waList.forEach(function (w) { set[w] = 1; });
    var hit = Repo.where('CRM_Kontak', function (k) { return set[k.wa]; });
    if (hit.length) Repo.insertMany('CRM_Interaksi', hit.map(function (k) { return { id: uid_(), ts: now_(), kontak_id: k.id, tipe: 'WA', ringkas: 'Pesan WhatsApp terkirim', oleh: 'sistem' }; }));
  },
  autoDetect: function () {
    var last = Number(prop_('DETEKSI_WA_TERAKHIR', 0)); if (Date.now() - last < 600000 || !prop_('FONNTE_TOKEN')) return;
    setProp_('DETEKSI_WA_TERAKHIR', Date.now());
    var todo = Repo.where('CRM_Kontak', function (k) { return k.wa && !k.status_wa; }).slice(0, 50).map(function (k) { return k.wa; });
    if (!todo.length) return;
    var r = fonnte_('/validate', { target: todo.join(','), countryCode: '62' });
    if (r.status) this.setStatusWA(r.registered || [], r.not_registered || []);
  }
};

route_('crm.list', { roles: ADM }, function (ctx, p) {
  var rows = CRM.audience(p || {}), all = Repo.all('CRM_Kontak');
  return { rows: rows.slice(0, 1000), total: all.length, ringkas: { adaWA: all.filter(function (r) { return r.wa; }).length, tanpaWA: all.filter(function (r) { return !r.wa; }).length, optOut: all.filter(function (r) { return r.optout === 'YA'; }).length, terdaftar: all.filter(function (r) { return r.status_wa === 'Terdaftar'; }).length } };
});
route_('crm.sync', { roles: ADM }, function (ctx) { var r = CRM.syncAll(); audit_(ctx, 'crm.sync', '-', JSON.stringify(r)); return r; });
route_('crm.save', { roles: ADM }, function (ctx, p) {       // hanya data milik CRM
  var k = Repo.byId('CRM_Kontak', p.id); must_(k, 'Kontak tidak ditemukan.');
  var patch = {}; if (p.tag !== undefined) patch.tag = str_(p.tag, 120); if (p.optout !== undefined) patch.optout = p.optout ? 'YA' : '';
  var up = Repo.update('CRM_Kontak', k.id, patch);
  if (patch.optout !== undefined && k.id.indexOf('profil:') === 0) { var pr = Repo.byId('Profiles', k.id.slice(7)); if (pr) Repo.update('Profiles', pr.id, { wa_optout: patch.optout }); }
  audit_(ctx, 'crm.save', k.id, JSON.stringify(patch));
  return { id: up.id, tag: up.tag, optOut: up.optout === 'YA' };
});
route_('crm.bulk', { roles: ADM }, function (ctx, p) {       // ids[], optout / tag
  var n = 0; (p.ids || []).slice(0, 500).forEach(function (id) { var k = Repo.byId('CRM_Kontak', id); if (!k) return; var patch = {}; if (p.optout !== undefined) patch.optout = p.optout ? 'YA' : ''; if (p.tag !== undefined) patch.tag = str_(p.tag, 120); Repo.update('CRM_Kontak', id, patch); n++; });
  audit_(ctx, 'crm.bulk', '-', n + ' kontak'); return { diubah: n };
});
route_('crm.log', { roles: ADM }, function (ctx, p) {
  must_(Repo.byId('CRM_Kontak', p.kontak_id), 'Kontak tidak ditemukan.');
  var r = Repo.insert('CRM_Interaksi', { id: uid_(), ts: now_(), kontak_id: p.kontak_id, tipe: str_(p.tipe, 20) || 'Catatan', ringkas: str_(p.ringkas, 500), oleh: ctx.user.email });
  return pick_(r, ['id', 'ts', 'tipe', 'ringkas', 'oleh']);
});
route_('crm.interaksi', { roles: ADM }, function (ctx, p) {
  return Repo.where('CRM_Interaksi', function (r) { return r.kontak_id === p.kontak_id; }).slice(-100).reverse().map(function (r) { return pick_(r, ['id', 'ts', 'tipe', 'ringkas', 'oleh']); });
});
