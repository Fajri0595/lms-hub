/**
 * LMS HUB — Auth.gs
 * Login HANYA lewat Google (ID token) + email harus terdaftar di sheet Profiles.
 * Tidak ada pendaftaran mandiri, kata sandi pengguna, atau reset sandi.
 * Sesi = token HMAC-SHA256 stateless (payload.sig). Peran SELALU dibaca ulang dari Profiles.
 */
var Auth = {
  sign: function (payload) {
    var p = b64u_(JSON.stringify(payload));
    return p + '.' + hmac_(p, needProp_('SESSION_SECRET'));
  },
  verify: function (token) {
    if (!token || typeof token !== 'string' || token.indexOf('.') < 0) throw new Err('UNAUTHENTICATED', 'Sesi tidak valid. Silakan masuk kembali.');
    var parts = token.split('.');
    if (parts.length !== 2 || !safeEq_(hmac_(parts[0], needProp_('SESSION_SECRET')), parts[1])) throw new Err('UNAUTHENTICATED', 'Sesi tidak valid. Silakan masuk kembali.');
    var pl; try { pl = JSON.parse(unb64u_(parts[0])); } catch (e) { throw new Err('UNAUTHENTICATED', 'Sesi tidak valid.'); }
    if (!pl.exp || Date.now() > pl.exp) throw new Err('UNAUTHENTICATED', 'Sesi berakhir. Silakan masuk kembali.');
    var rev = Number(prop_('REV_' + sha256_(pl.email).slice(0, 16), 0));
    if (rev && pl.iat <= rev) throw new Err('UNAUTHENTICATED', 'Sesi dicabut. Silakan masuk kembali.');
    return pl;
  },
  fromToken: function (token) {
    var pl = this.verify(token);
    var u = Repo.find('Profiles', function (r) { return lc_(r.email) === pl.email; });
    if (!u) { Repo.fresh('Profiles'); u = Repo.find('Profiles', function (r) { return lc_(r.email) === pl.email; }); }
    if (!u || !isActiveStatus_(u.status)) throw new Err('UNAUTHENTICATED', 'Akun tidak aktif atau tidak terdaftar.');
    return this.publicUser(repairProfile_(u));
  },
  publicUser: function (u) {
    return { id: u.id, name: u.name, email: lc_(u.email), role: normRole_(u.role), subject: u.subject, class_name: u.class_name, teacher_id: u.teacher_id, phone: u.phone, whatsapp: u.whatsapp, status: isActiveStatus_(u.status) ? 'Aktif' : 'Nonaktif' };
  },
  issue: function (u) {
    var iat = Date.now();
    return this.sign({ email: lc_(u.email), role: u.role, iat: iat, exp: iat + APP.sessionHours * 3600 * 1000 });
  },
  revoke: function (email) {
    setProp_('REV_' + sha256_(lc_(email)).slice(0, 16), Date.now());
  },
  /** Verifikasi ID token Google lewat tokeninfo; hasil di-cache 5 menit */
  googleVerify: function (credential) {
    must_(credential && String(credential).length > 100 && String(credential).length < 4000, 'Kredensial Google tidak valid.');
    var ck = 'gv_' + sha256_(credential).slice(0, 32);
    var hit = CacheX.get(ck);
    var info = hit;
    if (!info) {
      var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential), { muteHttpExceptions: true });
      if (res.getResponseCode() !== 200) throw new Err('UNAUTHENTICATED', 'Token Google ditolak. Coba masuk lagi.');
      info = JSON.parse(res.getContentText());
      CacheX.put(ck, info, 300);
    }
    var cid = needProp_('GOOGLE_CLIENT_ID');
    if (info.aud !== cid) throw new Err('UNAUTHENTICATED', 'Token bukan untuk aplikasi ini.');
    if (['accounts.google.com', 'https://accounts.google.com'].indexOf(info.iss) < 0) throw new Err('UNAUTHENTICATED', 'Penerbit token tidak sah.');
    if (String(info.email_verified) !== 'true') throw new Err('UNAUTHENTICATED', 'Email Google belum terverifikasi.');
    if (Number(info.exp) * 1000 < Date.now()) throw new Err('UNAUTHENTICATED', 'Token Google kedaluwarsa.');
    return { email: lc_(info.email), name: info.name || '' };
  },
  rateLimit: function (key, max, ttl) {
    var k = 'rl_' + sha256_(key).slice(0, 24), n = Number(CacheX.get(k) || 0);
    if (n >= max) throw new Err('LOCKED', 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.');
    return function () { CacheX.put(k, n + 1, ttl || 900); };
  }
};

route_('auth.config', { pub: true }, function () {
  var hasAdmin = hasActiveAdmin_();
  if (!hasAdmin) { try { hasAdmin = !!ensureFirstAdmin_(); } catch (e) {} }
  return {
    clientId: prop_('GOOGLE_CLIENT_ID'),
    app: Conf.get('nama_lembaga', 'LMS HUB'),
    tagline: Conf.get('tagline', 'Pusat pembelajaran terpadu'),
    emergency: !!prop_('EMERGENCY_HASH'),
    hasAdmin: hasAdmin,
    v: APP.version
  };
});

route_('auth.login', { pub: true }, function (ctx, p) {
  var bad = Auth.rateLimit('login', 60, 600);          // batas global kasar (GAS tidak memberi IP)
  var g;
  try { g = Auth.googleVerify(p.credential); } catch (e) { bad(); throw e; }
  var u = Repo.find('Profiles', function (r) { return lc_(r.email) === g.email; });
  if (!u) { Repo.fresh('Profiles'); u = Repo.find('Profiles', function (r) { return lc_(r.email) === g.email; }); }
  var bootstrapped = false;
  if (!u) {
    var own = ownerInfo_();
    if (own.email && own.email === g.email) {
      u = Repo.insert('Profiles', { name: g.name || own.name || 'Administrator', email: g.email, role: 'admin', subject: 'Umum', class_name: '', teacher_id: '', phone: '', whatsapp: '', status: 'Aktif', wa_optout: '' });
      CRM.syncOne(u);
      bootstrapped = true;
    } else if (!hasActiveAdmin_()) {
      bad();
      var hint = maskEmail_(own.email);
      throw new Err('FORBIDDEN', 'Belum ada Admin terdaftar. Masuk dengan akun Google pemilik Spreadsheet' + (hint ? ' (' + hint + ')' : '') + ' atau jalankan buatAdminPertama() di Apps Script.');
    } else {
      bad();
      throw new Err('FORBIDDEN', 'Email ' + g.email + ' belum terdaftar. Masuk sebagai Admin lalu tambahkan email ini di menu Kelola Pengguna.');
    }
  }
  u = repairProfile_(u, g.name);
  if (!isActiveStatus_(u.status)) throw new Err('FORBIDDEN', 'Akun Anda tidak aktif. Hubungi Admin.');
  if (!bootstrapped && p.role && p.role !== u.role && !(u.role === 'admin' && p.role === 'student') && !(u.role === 'educator' && !u.last_login && p.role === 'student')) {
    throw new Err('FORBIDDEN', 'Email ini terdaftar sebagai ' + roleLabel_(u.role) + ', bukan ' + roleLabel_(p.role) + '.');
  }
  u = Repo.update('Profiles', u.id, { last_login: now_(), name: u.name || g.name });
  var user = Auth.publicUser(u);
  ctx.user = user;
  if (bootstrapped) audit_(ctx, 'admin.bootstrap', u.id, user.email);
  Repo.insert('Sessions', { ts: now_(), email: user.email, role: user.role, event: 'login', ua: str_(p.ua, 120) });
  return { token: Auth.issue(u), user: user, boot: Boot.build(user) };
});

route_('auth.emergency', { pub: true }, function (ctx, p) {
  var h = prop_('EMERGENCY_HASH'), salt = prop_('EMERGENCY_SALT');
  if (!h) throw new Err('FORBIDDEN', 'Akses darurat tidak diaktifkan.');
  var email = lc_(p.email), bad = Auth.rateLimit('em_' + email, 5, 900);
  var u = Repo.find('Profiles', function (r) { return lc_(r.email) === email && normRole_(r.role) === 'admin' && isActiveStatus_(r.status); });
  if (!u || !safeEq_(sha256_(salt + String(p.pass || '')), h)) { bad(); throw new Err('UNAUTHENTICATED', 'Email atau kode darurat salah.'); }
  u = repairProfile_(u);
  var user = Auth.publicUser(u); ctx.user = user;
  Repo.insert('Sessions', { ts: now_(), email: user.email, role: user.role, event: 'emergency', ua: '' });
  return { token: Auth.issue(u), user: user, boot: Boot.build(user) };
});

route_('auth.me', { roles: ['admin', 'educator', 'student'] }, function (ctx) {
  return { user: ctx.user, boot: Boot.build(ctx.user) };
});

route_('auth.logout', { roles: ['admin', 'educator', 'student'] }, function (ctx) {
  Repo.insert('Sessions', { ts: now_(), email: ctx.user.email, role: ctx.user.role, event: 'logout', ua: '' });
  return { bye: 1 };
});

function roleLabel_(r) { return { admin: 'Admin', educator: 'Tutor', student: 'Siswa' }[r] || r; }
function normRole_(r) {
  var x = lc_(r);
  if (x === 'admin' || x === 'administrator') return 'admin';
  if (x === 'educator' || x === 'tutor' || x === 'guru' || x === 'pengajar') return 'educator';
  return 'student';
}
function isActiveStatus_(s) { return lc_(s) !== 'nonaktif'; }
function hasActiveAdmin_() {
  return Repo.where('Profiles', function (r) { return normRole_(r.role) === 'admin' && isActiveStatus_(r.status); }).length > 0;
}
function maskEmail_(e) {
  e = lc_(e); var at = e.indexOf('@');
  if (at < 1) return '';
  var u = e.slice(0, at), d = e.slice(at);
  return (u.length <= 2 ? u.charAt(0) : u.slice(0, 2)) + '•••' + d;
}
function ownerInfo_() {
  var saved = lc_(prop_('ADMIN_EMAIL'));
  if (saved && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(saved)) return { email: saved, name: prop_('ADMIN_NAME') || 'Administrator' };
  try {
    var sid = prop_('SPREADSHEET_ID');
    if (sid && typeof ScriptApp !== 'undefined' && ScriptApp.getOAuthToken) {
      var res = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(sid) + '?fields=owners(emailAddress,displayName)', {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true
      });
      if (res.getResponseCode() === 200) {
        var j = JSON.parse(res.getContentText()), o = j && j.owners && j.owners[0];
        if (o && o.emailAddress) {
          var em = lc_(o.emailAddress), nm = str_(o.displayName, 120) || 'Administrator';
          setProp_('ADMIN_EMAIL', em);
          return { email: em, name: nm };
        }
      }
    }
  } catch (e) {}
  try {
    var ow = ss_().getOwner();
    if (ow && ow.getEmail && ow.getEmail()) {
      var em2 = lc_(ow.getEmail());
      setProp_('ADMIN_EMAIL', em2);
      return { email: em2, name: 'Administrator' };
    }
  } catch (e2) {}
  return { email: '', name: '' };
}
function ensureFirstAdmin_() {
  if (hasActiveAdmin_()) return true;
  Repo.fresh('Profiles');
  if (hasActiveAdmin_()) return true;
  var own = ownerInfo_();
  if (!own.email) return false;
  var ex = Repo.find('Profiles', function (r) { return lc_(r.email) === own.email; });
  if (ex) {
    ex = repairProfile_(ex, own.name);
    Repo.update('Profiles', ex.id, { role: 'admin', status: 'Aktif' });
    return true;
  }
  var row = Repo.insert('Profiles', { name: own.name || 'Administrator', email: own.email, role: 'admin', subject: 'Umum', class_name: '', teacher_id: '', phone: '', whatsapp: '', status: 'Aktif', wa_optout: '' });
  CRM.syncOne(row);
  return true;
}
function repairProfile_(u, fallbackName) {
  if (!u) return u;
  var role = normRole_(u.role), st = isActiveStatus_(u.status) ? 'Aktif' : 'Nonaktif', nm = u.name || fallbackName || lc_(u.email).split('@')[0] || 'Pengguna';
  if (!u.id) {
    var id = uid_(), merged = Object.assign({}, u, { id: id, name: nm, email: lc_(u.email), role: role, status: st, created_at: u.created_at || now_() });
    if (u._r) {
      withLock_(function () { Repo.sheet('Profiles').getRange(u._r, 1, 1, SCHEMA.Profiles.length).setValues([Repo._toRow('Profiles', merged)]); });
      Repo._touch('Profiles');
    }
    return merged;
  }
  if (u.role !== role || u.status !== st || !u.name) {
    return Repo.update('Profiles', u.id, { role: role, status: st, name: nm, email: lc_(u.email) });
  }
  return u;
}
