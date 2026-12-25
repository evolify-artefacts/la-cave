/* La Cave : groupes privés, connexion et enregistrement.
   L'appli (index.html) demande ses services à window.claude.use(...) ; ce fichier les fournit avec Supabase. */
(() => {
const C = window.LA_CAVE || {}, on = !!(C.url && C.key), sb = on ? supabase.createClient(C.url, C.key) : null;
const q = new URLSearchParams(location.search), $ = s => document.querySelector(s);
let uid = null, G = null, release;
const entered = new Promise(r => release = r);
const COLL = ["players", "sessions", "payments", "proposals", "votes", "members", "photos", "resume"];
const cache = Object.fromEntries(COLL.map(c => [c, new Map()])), subs = [], urls = new Map();
let loaded = false;
const el = (t, p = {}, ...k) => { const e = Object.assign(document.createElement(t), p); e.append(...k.filter(x => x != null)); return e; };
const home = () => location.pathname;
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) {} return null; };

/* ---------- données ---------- */
const snap = c => ({ docs: [...cache[c]].map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: !loaded, hasPendingWrites: false } });
const emit = c => subs.forEach(s => s.c === c && s.f(snap(c)));
async function photoUrls() {
  const now = Date.now(), need = [...cache.photos.values()].map(p => p.a).filter(a => a && !(urls.get(a)?.until > now));
  for (let i = 0; i < need.length; i += 100) {
    const part = need.slice(i, i + 100), { data } = await sb.storage.from("photos").createSignedUrls(part.map(a => G.id + "/" + a + ".jpg"), 43200);
    data?.forEach((r, j) => r.signedUrl && urls.set(part[j], { url: r.signedUrl, until: now + 36e6 }));
  }
}
async function put(row) { cache[row.coll]?.set(row.id, row.data); if (row.coll === "photos") await photoUrls(); emit(row.coll); }
let pulling = null, again = false;
function pull() { // tout le groupe, par pages ; relancé à chaque reconnexion
  if (pulling) { again = true; return pulling; }
  return pulling = (async () => {
    const rows = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from("docs").select("coll,id,data").eq("group_id", G.id).order("coll").order("id").range(i, i + 999);
      if (error) return;
      rows.push(...data); if (data.length < 1000) break;
    }
    COLL.forEach(c => cache[c].clear()); rows.forEach(r => cache[r.coll]?.set(r.id, r.data));
    loaded = true; await photoUrls(); COLL.forEach(emit);
  })().finally(() => { pulling = null; if (again) { again = false; pull(); } });
}
const same = (a, b) => { const s = v => v && typeof v === "object" ? Array.isArray(v) ? "[" + v.map(s) + "]" : "{" + Object.keys(v).sort().map(k => k + ":" + s(v[k])) + "}" : JSON.stringify(v); return s(a) === s(b); };
const approved = (path, d) => [...cache.proposals].find(([, p]) => p.st === "wait" && p.path === path && same(p.patch, d))?.[0] || null;
async function write(path, d, part) {
  d = JSON.parse(JSON.stringify(d));
  const [c, i] = path.split("/"), send = via => sb.rpc("write_doc", { g: G.id, c, i, d, part, via });
  const via = part ? approved(path, d) : null;
  let { error } = await send(via);
  if (error) throw { code: /needs_votes|not_yours|bad_|name_taken/.test(error.message) ? "invalid_argument" : "unavailable", message: error.message };
  const { data } = await sb.from("docs").select("coll,id,data").eq("group_id", G.id).eq("coll", c).eq("id", i).maybeSingle();
  if (data) await put(data);
  if (via) pull();
}
const db = {
  collection: c => ({ onSnapshot(f) { subs.push({ c, f }); if (loaded) queueMicrotask(() => f(snap(c))); return () => {}; } }),
  doc: path => ({ set: d => write(path, d, false), update: d => write(path, d, true), acquire: async () => ({ acquired: true }),
    get: async () => { const [c, i] = path.split("/"), d = cache[c].get(i); return { exists: !!d, data: () => d }; } })
};
function live() {
  sb.channel("g-" + G.id).on("postgres_changes", { event: "*", schema: "public", table: "docs", filter: "group_id=eq." + G.id }, m => m.new?.id && put(m.new))
    .subscribe(s => s === "SUBSCRIBED" && pull());
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && pull());
  addEventListener("online", pull); setInterval(() => document.visibilityState === "visible" && pull(), 60000);
}
/* ---------- mode « un seul téléphone » : tout reste dans ce navigateur ---------- */
const LK = "cave-local"; let isLocal = false;
const mix = (a, b) => { const o = { ...a }; for (const k in b) o[k] = b[k] && typeof b[k] === "object" && !Array.isArray(b[k]) ? mix(o[k] && typeof o[k] === "object" ? o[k] : {}, b[k]) : b[k]; return o; };
const idb = (mode, f) => new Promise((ok, no) => { const o = indexedDB.open("cave-photos", 1); o.onupgradeneeded = () => o.result.createObjectStore("p"); o.onerror = () => no(o.error); o.onsuccess = () => { const t = o.result.transaction("p", mode), q = f(t.objectStore("p")); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); }; });
const readLocal = () => { try { return JSON.parse(localStorage.getItem(LK)) || {}; } catch (e) { return {}; } };
async function localUrls() { for (const p of cache.photos.values()) if (p.a && !urls.has(p.a)) try { const b = await idb("readonly", t => t.get(p.a)); if (b) urls.set(p.a, { url: URL.createObjectURL(b), until: Infinity }); } catch (e) {} }
function fillLocal() { const d = readLocal(); COLL.forEach(c => { cache[c].clear(); Object.entries(d[c] || {}).forEach(([i, x]) => cache[c].set(i, x)); }); }
const localDb = { collection: db.collection, doc: path => { const [c, i] = path.split("/"), save = async (x, part) => {
  const d = readLocal(); d[c] = d[c] || {}; if (part && !d[c][i]) throw { code: "invalid_argument" };
  x = JSON.parse(JSON.stringify(x)); d[c][i] = part ? mix(d[c][i], x) : x;
  localStorage.setItem(LK, JSON.stringify(d)); cache[c].set(i, d[c][i]); if (c === "photos") await localUrls(); emit(c); };
  return { ...db.doc(path), set: x => save(x, false), update: x => save(x, true) }; } };
async function enterLocal() {
  try { localStorage.setItem("cave-test", "1"); localStorage.removeItem("cave-test"); } catch (e) { return say("Ce navigateur bloque l’enregistrement. Quitte la navigation privée et réessaie."); }
  isLocal = true; uid = "local"; G = { id: "local", owner: "local", name: "Ce téléphone" }; store("cave-mode", "local");
  navigator.storage?.persist?.().catch(() => {}); fillLocal(); await localUrls(); loaded = true; $("#gate").hidden = true;
  addEventListener("storage", e => { if (e.key === LK) { fillLocal(); COLL.forEach(emit); } });
  release(true);
}
const API = {
  db: () => entered.then(ok => ok ? (isLocal ? localDb : db) : null),
  user: () => entered.then(ok => ok ? { id: async () => uid, can: async () => true, canEdit: async () => true, isOwner: async () => G.owner === uid } : null),
  assets: () => entered.then(ok => ok ? { async upload(b) { const id = crypto.randomUUID(); if (isLocal) { await idb("readwrite", t => t.put(b, id)); return { id }; } const { error } = await sb.storage.from("photos").upload(G.id + "/" + id + ".jpg", b, { contentType: "image/jpeg" }); if (error) throw { code: "upstream_error" }; return { id }; } } : null),
  downloads: async () => ({ async save({ filename, data }) { const u = URL.createObjectURL(data), a = el("a", { href: u, download: filename }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); } })
};
window.claude = { use: async n => API[n] ? API[n]() : null, blob: a => urls.get(a)?.url || "", isOwner: () => !!G && G.owner === uid,
  free: async u => { const { error } = await sb.rpc("free_member", { g: G.id, u }); if (!error) await pull(); return !error; } };

/* ---------- accueil ---------- */
const btn = (t, f, c = "btn") => el("button", { className: c, textContent: t, onclick: f });
const field = (id, label, ph, max) => el("label", {}, label, el("input", { id, placeholder: ph, maxLength: max, autocomplete: "off" }));
const ERR = { bad_code: "Ce code ne correspond à aucun groupe.", group_full: "Ce groupe est complet.", too_many_groups: "Tu as déjà créé 10 groupes." };
const fail = e => { const m = String(e?.message || e), k = Object.keys(ERR).find(x => m.includes(x)); say(k ? ERR[k] : "Ça n’a pas marché. Vérifie ta connexion et réessaie."); };
const say = t => { const e = $("#gmsg"); if (e) e.textContent = t; };
async function sign() {
  const { data } = await sb.auth.getSession();
  if (data.session) return uid = data.session.user.id;
  const r = await sb.auth.signInAnonymously(); if (r.error) throw r.error; return uid = r.data.user.id;
}
const go = id => location.href = home() + "?g=" + id;
const busy = f => async e => { const b = e?.currentTarget; if (b) b.disabled = true; say(""); try { await f(); } catch (x) { fail(x); } if (b) b.disabled = false; };
const code4 = c => c.match(/.{1,4}/g).join("-");
async function gate(groups, joinCode) {
  const box = $("#gate"); box.hidden = false;
  const demo = btn("Voir un exemple", () => { box.hidden = true; release(false); setTimeout(() => $("[data-a=demo]")?.click(), 300); }, "btn alt");
  const kids = [el("div", { className: "gl", innerHTML: $("header .logo").outerHTML }), el("h2", { textContent: "La Cave" }), el("p", { className: "dim", textContent: "Caves, gains, comptes et photos de vos soirées poker." })];
  const solo = el("div", { className: "panel" }, el("h3", { textContent: "Un téléphone pour la table" }), el("p", { className: "dim", textContent: "Une personne note pour tout le monde. Les parties, les stats et les photos sont gardées sur ce téléphone." }), btn(store(LK) ? "Reprendre" : "Commencer", enterLocal, on ? "btn" : "btn hot"));
  if (!on) kids.push(solo);
  else {
    if (groups.length) kids.push(el("h3", { textContent: "Mes groupes" }), ...groups.map(g => btn(g.name, () => go(g.id))));
    const join = () => busy(async () => { const c = $("#gcode").value; if (!c.trim()) return say("Entre le code reçu."); await sign(); const { data, error } = await sb.rpc("join_group", { p_code: c }); if (error) throw error; go(data); });
    const make = () => busy(async () => { const n = $("#gname").value.trim(); if (!n) return say("Donne un nom à ton groupe."); await sign(); const { data, error } = await sb.rpc("create_group", { p_name: n }); if (error) throw error; go(data.id); });
    const J = el("form", { className: "panel", onsubmit: e => { e.preventDefault(); join()(); } }, el("h3", { textContent: joinCode ? "On t’a invité à une table" : "J’ai un code" }), field("gcode", "Code d’invitation", "ABCD-EFGH-JKMN", 20), el("button", { className: "btn" + (joinCode ? " hot" : ""), textContent: "Rejoindre" }));
    const M = el("form", { className: "panel", onsubmit: e => { e.preventDefault(); make()(); } }, el("h3", { textContent: "Créer mon groupe" }), field("gname", "Nom du groupe", "Poker du jeudi", 40), el("button", { className: "btn" + (joinCode ? "" : " hot"), textContent: "Créer" }));
    kids.push(...(joinCode ? [J, M] : [M, J]), solo);
  }
  kids.push(el("p", { id: "gmsg", role: "alert" }), demo, el("p", { className: "dim sm", textContent: on ? "Pas d’e-mail ni de mot de passe : ton accès reste dans ce navigateur. Si tu changes de téléphone, rouvre le lien d’invitation et demande au créateur de libérer ton nom." : "Ajoute La Cave à ton écran d’accueil avant de commencer (Partager, puis Sur l’écran d’accueil) : le téléphone garde mieux tes parties, et tu as l’icône." }));
  box.replaceChildren(el("div", { className: "gin" }, ...kids)); if (joinCode) $("#gcode").value = joinCode;
}
function groupPanel() {
  const d = $("#gdlg"), link = () => location.origin + home() + "?rejoindre=" + G.code;
  const paint = () => d.replaceChildren(el("div", { className: "gin" }, el("h2", { textContent: G.name }), el("p", { className: "dim", textContent: "Envoie ce lien à tes potes. Il donne accès à toutes les parties du groupe, ne le poste pas en public." }), el("p", { className: "gcode", textContent: code4(G.code) }),
    btn(navigator.share ? "Partager le lien" : "Copier le lien", async () => { try { if (navigator.share) await navigator.share({ title: "La Cave", text: "Rejoins notre table de poker : " + G.name, url: link() }); else { await navigator.clipboard.writeText(link()); say("Lien copié."); } } catch (e) { if (e.name !== "AbortError") say(link()); } }, "btn hot"),
    G.owner === uid ? btn("Changer le code", busy(async () => { const { data, error } = await sb.rpc("new_code", { g: G.id }); if (error) throw error; G.code = data; paint(); say("Nouveau code. L’ancien lien ne marche plus."); }), "btn alt") : null,
    btn("Mes autres groupes", () => location.href = home() + "?accueil", "btn alt"), el("p", { id: "gmsg", role: "status" }), btn("Fermer", () => d.close(), "btn alt")));
  paint(); d.showModal();
}
async function boot() {
  const code = q.get("rejoindre");
  if (store("cave-mode") === "local" && !q.has("accueil") && !code) return enterLocal();
  if (!on) return gate([], null);
  const { data } = await sb.auth.getSession(); uid = data.session?.user.id || null;
  let groups = [];
  if (uid) { const r = await sb.from("groups").select("id,name,code,owner").order("created_at"); if (r.error) { await gate([], code); return fail(r.error); } groups = r.data; }
  const want = q.get("g") || (q.has("accueil") || code ? null : store("cave-groupe"));
  G = groups.find(g => g.id === want) || (code && groups.find(g => g.code === code.toUpperCase())) || (!q.has("accueil") && !code && groups.length === 1 ? groups[0] : null);
  if (!G) return gate(groups, code);
  store("cave-groupe", G.id); history.replaceState(null, "", home() + "?g=" + G.id + location.hash);
  $("header claude-header").prepend(btn("Inviter", groupPanel, "btn alt mini")); live(); pull(); release(true);
}
addEventListener("DOMContentLoaded", () => boot().catch(async e => { await gate([], q.get("rejoindre")); fail(e); }));
})();
