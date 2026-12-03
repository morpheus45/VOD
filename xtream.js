/* PIPSILY — réglage Xtream (admin) + pays des chaînes TV. Partagé par Xstream,
   Cosmos et l'admin. Écrit en ES5 : il doit tourner sur tous les moteurs.
   - Les identifiants (url, port, id, mot de passe) vivent dans Supabase
     (table app_config, clé "xtream"), copiés en local pour démarrer sans réseau.
   - fix() réécrit les URL Xtream des catalogues avec ces identifiants.
   - Pays : code tiré de la catégorie (« EU | FR | SPORTS » → FR). */
(function (w) {
  var SB = 'https://gwmuazostbbgroplnlql.supabase.co';
  var AK = 'sb_publishable_cNZ37Mjd57b_9nlyCvtkkA_wSIszOMR';
  var K = 'pf_xt', KC = 'pf_live_country', KR = 'pf_relay';
  var REGIONS = { EU: 1, AF: 1, AS: 1, AM: 1, LATAM: 1, INT: 1, AR: 1, VIP: 1 };
  var RE1 = /(https?:\/\/[^\/"\s]+)\/(live|movie|series)\/([^\/"\s]+)\/([^\/"\s]+)\//g;
  var RE2 = /(https?:\/\/[^\/"\s]+)\/(player_api|get|xmltv)\.php\?username=([^&"\s]+)&password=([^&"\s]+)/g;

  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) {}
    return null;
  }
  function cfg() {
    try { var c = JSON.parse(ls(K) || 'null'); return c && c.url && c.user && c.pass ? c : null; } catch (e) { return null; }
  }
  function base(c) {
    var u = String(c.url).trim().replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(u)) u = 'http://' + u;
    if (c.port) u = u.replace(/:\d+$/, '') + ':' + String(c.port).trim();
    return u;
  }
  function fixStr(s, c) {
    var b = base(c);
    return s.replace(RE1, function (m, h, t) { return /pluto/i.test(h) ? m : b + '/' + t + '/' + c.user + '/' + c.pass + '/'; })
            .replace(RE2, function (m, h, t) { return b + '/' + t + '.php?username=' + c.user + '&password=' + c.pass; });
  }
  function fix(o) {
    var c = cfg();
    if (!c || o == null) return o;
    if (typeof o === 'string') return fixStr(o, c);
    try { var s = JSON.stringify(o), f = fixStr(s, c); return f === s ? o : JSON.parse(f); } catch (e) { return o; }
  }
  // Relais HTTPS (clé app_config "relay", valeur {url}) : un worker qui va
  // chercher le flux HTTP et le ressert en HTTPS, avec CORS (relay/worker.js).
  // Sans lui, un navigateur refuse tout flux HTTP depuis la page HTTPS
  // (contenu mixte) : rien ne se lit sur PC sans logiciel externe.
  // L'URL enregistrée inclut le préfixe et la clé : https://x.workers.dev/p/CLE
  function relayBase() {
    try { var r = JSON.parse(ls(KR) || 'null'); return r && r.url ? String(r.url).trim().replace(/\/+$/, '') : ''; } catch (e) { return ''; }
  }
  // relay(url) → URL relayée si la page est en HTTPS, le flux en HTTP et un
  // relais configuré ; sinon l'URL inchangée.
  //   URL Xtream (…/live|movie|series/ID/MDP/…, player_api.php?username=…) :
  //     base/x/http/hôte/live/123.m3u8 — l'identifiant et le mot de passe sont
  //     RETIRÉS, le relais les ajoute lui-même (XT_USER / XT_PASS). Plus rien
  //     n'apparaît dans la barre d'adresse ni dans l'onglet Réseau.
  //   Autre URL : base/http/hôte/chemin?query
  var XT_RE  = /^(https?):\/\/([^\/?#]+)\/(live|movie|series)\/[^\/?#]+\/[^\/?#]+\/([^?#]+)(\?[^#]*)?$/i;
  var API_RE = /^(https?):\/\/([^\/?#]+)\/((?:player_api|get|xmltv)\.php)\?([^#]*)$/i;
  function relay(u) {
    var b = relayBase();
    if (!b || !u) return u;
    u = String(u);
    if (!/^http:\/\//i.test(u) || u.indexOf(b) === 0) return u;
    if (typeof location !== 'undefined' && location.protocol !== 'https:') return u;
    var x = XT_RE.exec(u);
    if (x) return b + '/x/' + x[1].toLowerCase() + '/' + x[2] + '/' + x[3].toLowerCase() + '/' + x[4] + (x[5] || '');
    var a = API_RE.exec(u);
    if (a) {
      var q = [], parts = a[4].split('&'), i;
      for (i = 0; i < parts.length; i++) if (parts[i] && !/^(username|password)=/i.test(parts[i])) q.push(parts[i]);
      return b + '/x/' + a[1].toLowerCase() + '/' + a[2] + '/' + a[3] + (q.length ? '?' + q.join('&') : '');
    }
    var m = /^(https?):\/\/([^\/?#]+)([^?#]*)(\?[^#]*)?/i.exec(u);
    if (!m) return u;
    return b + '/' + m[1].toLowerCase() + '/' + m[2] + (m[3] || '/') + (m[4] || '');
  }
  // Lit la config publiée par l'admin ; si elle a changé, recharge une fois
  // pour que les catalogues soient relus avec les nouveaux identifiants.
  function sync() {
    if (!w.fetch) return;
    w.fetch(SB + '/rest/v1/app_config?key=in.(xtream,relay)&select=key,value', { headers: { apikey: AK, Authorization: 'Bearer ' + AK } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (!rows) return;                       // erreur réseau / table absente : on garde l'existant
        var xt = null, rl = null, i;
        for (i = 0; i < rows.length; i++) { if (rows[i].key === 'xtream') xt = rows[i].value; else if (rows[i].key === 'relay') rl = rows[i].value; }
        ls(KR, rl && rl.url ? JSON.stringify({ url: rl.url }) : null);   // lu au moment de lire un flux, pas de rechargement
        var v = xt && xt.url ? JSON.stringify(xt) : null;
        if (v === ls(K)) return;
        ls(K, v);
        if (v === ls(K) && !w.PF_XT_NORELOAD) { try { if (sessionStorage.getItem('pf_xt_rl') === String(v)) return; sessionStorage.setItem('pf_xt_rl', String(v)); } catch (e) { return; } location.reload(); }
      })['catch'](function () {});
  }

  // Pays écrits en toutes lettres par les fournisseurs (« EU | ROMANIA », « AM | USA | ESPN »).
  var NAMES = { USA: 'US', ALB: 'AL', UAE: 'AE', BELGIUM: 'BE', IRELAND: 'IE', AUSTRIA: 'AT', SWISS: 'CH', SWITZERLAND: 'CH', CYPRUS: 'CY',
    MALTA: 'MT', ROMANIA: 'RO', BULGARIA: 'BG', ARMENIA: 'AM', HUNGARIA: 'HU', HUNGARY: 'HU', AZERBAIJAN: 'AZ', ESTONIA: 'EE', LATVIA: 'LV',
    SLOVAKIA: 'SK', CZECH: 'CZ', RUSSIAN: 'RU', RUSSIA: 'RU', UKRAIN: 'UA', UKRAINE: 'UA', LITHUANIA: 'LT', GEORGIA: 'GE', MOROCCO: 'MA',
    ALGERIA: 'DZ', TUNISIA: 'TN', MAURITANIA: 'MR', EGYPT: 'EG', BAHRAIN: 'BH', SAUDI: 'SA', JORDAN: 'JO', KUWAIT: 'KW', LIBYA: 'LY',
    IRAQ: 'IQ', SYRYA: 'SY', SYRIA: 'SY', YEMEN: 'YE', LEBANON: 'LB', QATAR: 'QA', PALESTINE: 'PS', SUDAN: 'SD', OMAN: 'OM', MEXICO: 'MX',
    SALVADOR: 'SV', 'SOUTH AFRICA': 'ZA', 'CZECH REPUBLIC': 'CZ', SENEGAL: 'SN', NIGERIA: 'NG', CAMEROON: 'CM', COTEDIVOIRE: 'CI', MALI: 'ML', UGANDA: 'UG',
    SOMALIA: 'SO', TURKISH: 'TR', TURKEY: 'TR', HEBREW: 'IL', ISRAEL: 'IL', AUSTRALIA: 'AU', 'KAYO+': 'AU', 'NEW ZEALAND': 'NZ', IRAN: 'IR',
    PAKISTAN: 'PK', MALAYSIA: 'MY', VIETNAM: 'VN', CAMBODIA: 'KH', KAZAHKSTAN: 'KZ', KAZAKHSTAN: 'KZ', INDONESIA: 'ID', SINGAPORE: 'SG',
    THAILAND: 'TH', PHILIPPINES: 'PH', FRANCE: 'FR', GERMANY: 'DE', SPAIN: 'ES', ITALY: 'IT', PORTUGAL: 'PT', POLAND: 'PL', NETHERLANDS: 'NL',
    GREECE: 'GR', SWEDEN: 'SE', NORWAY: 'NO', DENMARK: 'DK', FINLAND: 'FI', ICELAND: 'IS', CANADA: 'CA', BRAZIL: 'BR', INDIA: 'IN',
    CHINA: 'CN', JAPAN: 'JP', KOREA: 'KR', ARGENTINA: 'AR', COLOMBIA: 'CO', CHILE: 'CL', PERU: 'PE',
    // ensembles sans code ISO : pseudo-codes de 4 lettres et plus (jamais confondus avec un pays)
    EXYU: 'EXYU', LATINO: 'LATINO', CARIBBIEAN: 'CARIB', CARIBBEAN: 'CARIB', KURDISTAN: 'KURD' };
  // Bouquets rangés sous une région sans pays (« AR | BEIN SPORTS », « VIP | LIGUE 1 »).
  var GROUP = { AR: 'ARAB', VIP: 'VIP', AF: 'AFRIQUE', AS: 'ASIE', EU: 'EUROPE', AM: 'AMERIQUES', LATAM: 'LATINO', INT: 'INTER' };
  var LABELS = { ARAB: 'Monde arabe', VIP: 'VIP · Événements', AFRIQUE: 'Afrique (autres)', ASIE: 'Asie (autres)', EUROPE: 'Europe (autres)',
    AMERIQUES: 'Amériques (autres)', LATINO: 'Amérique latine', INTER: 'International', EXYU: 'Ex-Yougoslavie', CARIB: 'Caraïbes', KURD: 'Kurdistan' };
  function parts(cat) {
    var p = String(cat || '').split('|'), i, out = [];
    for (i = 0; i < p.length; i++) if (p[i].trim()) out.push(p[i].trim());
    return out;
  }
  // « BELGIUM DAZN PPV » → { c: 'BE', n: 1 } (n = nombre de mots qui désignent le pays)
  function tok(s) {
    s = String(s).toUpperCase();
    if (/^[A-Z]{2}$/.test(s)) return { c: s, n: 1 };
    var w = s.split(/\s+/);
    if (w.length > 1 && NAMES[w[0] + ' ' + w[1]]) return { c: NAMES[w[0] + ' ' + w[1]], n: 2 };
    return NAMES[w[0]] ? { c: NAMES[w[0]], n: 1 } : null;
  }
  // Code pays (ou pseudo-code d'ensemble) d'une catégorie, '' si aucun.
  //   « EU | FR | SPORTS » → FR      « EU | ROMANIA » → RO      « AM | USA | ESPN » → US
  //   « AR | BEIN SPORTS » → ARAB    « FR | SPORTS »  → FR      « For Adults »      → ''
  function country(cat) {
    var out = parts(cat), t;
    if (!out.length) return '';
    var r = out[0].toUpperCase();
    if (REGIONS[r]) { t = out.length > 1 ? tok(out[1]) : null; return t ? t.c : (GROUP[r] || ''); }
    if (out.length >= 2 && /^[A-Z]{2,3}$/.test(out[0])) return NAMES[out[0]] || out[0];
    return '';
  }
  // Catégorie sans son préfixe région/pays : « EU | DE | SPORTS » → « SPORTS »,
  // « EU | ROMANIA » → '', « AR | BEIN SPORTS » → « BEIN SPORTS ».
  function catRest(cat) {
    var out = parts(cat), t;
    if (out.length < 2) return String(cat || '');
    if (REGIONS[out[0].toUpperCase()]) {
      t = tok(out[1]);
      if (!t) return out.slice(1).join(' ');
      return out[1].split(/\s+/).slice(t.n).concat(out.slice(2)).join(' ');
    }
    return /^[A-Z]{2,3}$/.test(out[0]) ? out.slice(1).join(' ') : String(cat || '');
  }
  function name(code) {
    if (LABELS[code]) return LABELS[code];
    try { var n = new Intl.DisplayNames(['fr'], { type: 'region' }).of(code === 'UK' ? 'GB' : code); if (n && n !== code) return n; } catch (e) {}
    return code;
  }
  function label(code) { var n = name(code); return n === code || LABELS[code] ? n : n + ' (' + code + ')'; }
  // codeOf(item) → code pays de l'item ('' si aucun). Liste triée par nom affiché.
  function countries(items, codeOf) {
    var seen = {}, list = [], i, c;
    for (i = 0; i < items.length; i++) { c = codeOf(items[i]); if (c && !seen[c]) { seen[c] = 1; list.push(c); } }
    return list.sort(function (x, y) { return name(x).localeCompare(name(y), 'fr'); });
  }
  // Choix mémorisé ; par défaut FR s'il existe, sinon tous les pays ('').
  function getCountry(list) {
    var c = ls(KC);
    if (c === null) c = list.indexOf('FR') >= 0 ? 'FR' : '';
    return c && list.indexOf(c) < 0 ? '' : c;
  }
  function setCountry(c) { ls(KC, c || ''); }
  // Les chaînes sans code pays (ex. « For Adults ») ne sont jamais écartées.
  function filterLive(items, codeOf, sel) {
    if (!sel) return items;
    var out = [], i, c;
    for (i = 0; i < items.length; i++) { c = codeOf(items[i]); if (!c || c === sel) out.push(items[i]); }
    return out;
  }

  w.PF_XT = { cfg: cfg, base: base, fix: fix, sync: sync, KEY: K, country: country, catRest: catRest, countries: countries, label: label, name: name, getCountry: getCountry, setCountry: setCountry, filterLive: filterLive, relay: relay, relayBase: relayBase };
  sync();
})(window);
