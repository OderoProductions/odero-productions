/* ============================================================
   ODERO PRODUCTIONS — gallery-demo-sw.js

   A stand-in for the gallery server, running inside the browser.

   The Jolero galleries talk to a Cloudflare worker that stores files in
   R2. Odero doesn't have one yet, so this service worker answers the
   same requests at <site>/demo-gallery-api/… and keeps everything in
   this browser's Cache Storage. The portal pages and the gallery page
   run the same code as Jolero's; only the address they call changed.

   What that means in practice:
     · galleries you make are saved in THIS browser only; a client
       opening the link on their own phone won't see them
     · one sample gallery is set up from photos already on the site
     · Download all builds a real zip on the fly, like the worker does

   Going live: build the real worker, point ODERO_GALLERY_API at it
   (portal/preview.js) and delete this file.
   ============================================================ */

"use strict";

const STORE = "odero-demo-gallery-v1";
const SCOPE = new URL(self.registration.scope);
const API_PATH = SCOPE.pathname + "demo-gallery-api";
const KEY_RE = /^[tpov]\/[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/;
const ID_RE = /^[A-Za-z0-9_-]{12,64}$/;
const GRACE_DAYS = 90;
const SAMPLE_ID = "oderoSample01";      // 13 characters, passes ID_RE

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== SCOPE.origin || !url.pathname.startsWith(API_PATH + "/")) return;
  e.respondWith(handle(e.request, url).catch((err) => json({ error: String(err && err.message || err) }, 500)));
});

/* ---------- storage: one cache, keyed by object path ---------- */

const objUrl = (key) => SCOPE.origin + API_PATH + "/__store/" + key;

async function store() { return caches.open(STORE); }

async function putObject(key, body, type, meta) {
  const c = await store();
  const blob = body instanceof Blob ? body : new Blob([body], { type: type || "application/octet-stream" });
  await c.put(objUrl(key), new Response(blob, {
    headers: {
      "content-type": type || blob.type || "application/octet-stream",
      "x-custom-metadata": JSON.stringify(meta || {}),
      "x-size": String(blob.size),
    },
  }));
}

async function getObject(key) {
  const c = await store();
  const res = await c.match(objUrl(key));
  if (!res) return null;
  let meta = {};
  try { meta = JSON.parse(res.headers.get("x-custom-metadata") || "{}"); } catch (e) {}
  // the sample gallery points at files already on the site instead of copying them
  if (meta.alias) {
    const real = await fetch(new URL(meta.alias, SCOPE).href);
    if (!real.ok) return null;
    return { blob: await real.blob(), type: real.headers.get("content-type") || "application/octet-stream", meta };
  }
  return { blob: await res.blob(), type: res.headers.get("content-type") || "application/octet-stream", meta };
}

async function deleteObject(key) { (await store()).delete(objUrl(key)); }

async function keysUnder(prefix) {
  const c = await store();
  const reqs = await c.keys();
  const base = objUrl("");
  return reqs.map((r) => decodeURIComponent(r.url.slice(base.length))).filter((k) => k.startsWith(prefix));
}

async function readJson(key, fallback) {
  const o = await getObject(key);
  if (!o) return fallback;
  try { return JSON.parse(await o.blob.text()); } catch (e) { return fallback; }
}
const writeJson = (key, value) => putObject(key, JSON.stringify(value), "application/json");

/* ---------- the sample gallery, made once ---------- */

/* Checked on every request rather than remembered, so "Reset demo" in the
   portal (which empties the store) brings the sample straight back. */
let seeding = null;
async function ensureSample() {
  if ((await readJson("_state.json", {})).seeded) return;
  if (!seeding) seeding = makeSample().finally(() => { seeding = null; });
  return seeding;
}

async function makeSample() {
  {
    const photos = [
      ["west-pier.jpg", 2400, 1600, "West Pier"],
      ["portrait.jpg", 1200, 1800, "Seafront portrait"],
      ["seafront.jpg", 900, 1350, "Seafront"],
      ["the-lanes.jpg", 900, 1350, "The Lanes"],
      ["pavilion.jpg", 900, 1126, "Royal Pavilion"],
      ["studio.jpg", 1200, 1800, "Studio"],
      ["on-set.jpg", 900, 1350, "On set"],
    ];
    const items = [];
    let n = 1;
    for (const [file, w, h, name] of photos) {
      const num = String(n++).padStart(4, "0");
      const src = "assets/about/" + file;
      const item = { type: "photo", name: name + ".jpg", w, h, t: `t/${num}.jpg`, p: `p/${num}.jpg`, o: `o/${num}-${file}`, f: "f1" };
      for (const k of [item.t, item.p, item.o]) await putObject(`g/${SAMPLE_ID}/${k}`, "", "image/jpeg", { alias: src, filename: item.name });
      items.push(item);
    }
    // a film, using the intro video already on the About page
    const vnum = String(n++).padStart(4, "0");
    const video = { type: "video", name: "Intro film.mp4", w: 720, h: 1280, dur: 111.24, t: `t/${vnum}.jpg`, o: `v/${vnum}-intro-film.mp4`, f: "f2" };
    video.p = video.o;
    await putObject(`g/${SAMPLE_ID}/${video.t}`, "", "image/jpeg", { alias: "assets/about/intro-poster.jpg" });
    await putObject(`g/${SAMPLE_ID}/${video.o}`, "", "video/mp4", { alias: "assets/about/intro.mp4", filename: video.name });
    items.push(video);
    // byte sizes and CRCs, so the gallery shows sizes and Download all works
    for (const it of items) {
      const o = await getObject(`g/${SAMPLE_ID}/${it.o}`);
      if (!o) continue;
      it.bytes = o.blob.size;
      it.crc = crc32(new Uint8Array(await o.blob.arrayBuffer()));
    }
    const man = {
      v: 2, id: SAMPLE_ID, title: "Sample gallery",
      client: "Harbour & Vale Solicitors", clientId: "11111111-0000-4000-8000-000000000001",
      message: "A sample made from Odero's own photos and intro film, to show how a client gallery looks. Galleries you make in the portal are saved in this browser.",
      created: new Date().toISOString(),
      expires: new Date(Date.now() + 120 * 86400000).toISOString(),
      locked: false, keep: true, notes: true, zip: null,
      folders: [
        { id: "f1", name: "Photos", cover: items[0].t, zip: null },
        { id: "f2", name: "Films", cover: video.t, zip: null },
      ],
      items,
    };
    await putManifest(SAMPLE_ID, man);
    await writeJson("_state.json", { seeded: true });
  }
}

async function putManifest(id, man) {
  await putObject(`g/${id}/manifest.json`, JSON.stringify(man), "application/json", {
    expires: man.expires || "", locked: man.locked ? "1" : "0", keep: man.keep ? "1" : "0", title: man.title || "",
  });
}

/* ---------- helpers ---------- */

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

const expired = (man) => man.expires && Date.parse(man.expires) <= Date.now();

async function allManifests() {
  const keys = await keysUnder("g/");
  const ids = new Set(keys.map((k) => k.split("/")[1]));
  const out = [];
  for (const id of ids) {
    const man = await readJson(`g/${id}/manifest.json`, null);
    out.push(man ? man : { id, incomplete: true });
  }
  return out;
}

function counts(man) {
  const items = man.items || [];
  return {
    photos: items.filter((i) => i.type === "photo").length,
    videos: items.filter((i) => i.type === "video").length,
    files: items.filter((i) => i.type === "file").length,
    bytes: items.reduce((s, i) => s + (i.bytes || 0), 0),
  };
}

function coverOf(man) {
  if (man.cover && KEY_RE.test(man.cover)) return man.cover;
  const it = (man.items || []).find((i) => i.t && KEY_RE.test(i.t));
  return it ? it.t : "";
}

/* Serve a stored file, with byte ranges so videos can seek */
function serveBlob(req, blob, type, filename, download) {
  const headers = { "content-type": type, "accept-ranges": "bytes", "cache-control": "no-store" };
  if (download) headers["content-disposition"] = `attachment; filename="${String(filename || "download").replace(/["\\\r\n]/g, "")}"`;
  const range = req.headers.get("range");
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range);
  if (m) {
    const size = blob.size;
    let start = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
    let end = m[1] !== "" && m[2] !== "" ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    headers["content-range"] = `bytes ${start}-${end}/${size}`;
    headers["content-length"] = String(end - start + 1);
    return new Response(blob.slice(start, end + 1), { status: 206, headers });
  }
  headers["content-length"] = String(blob.size);
  return new Response(blob, { status: 200, headers });
}

async function bump(id, field) {
  const s = await readJson(`g/${id}/_stats.json`, {});
  s[field] = (s[field] || 0) + 1;
  await writeJson(`g/${id}/_stats.json`, s);
}

/* ---------- Download all: an uncompressed zip, made on the fly ---------- */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function buildZip(id, entries) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const used = new Set();
  for (const e of entries) {
    const obj = await getObject(`g/${id}/${e.key}`);
    if (!obj) continue;
    let name = e.name.replace(/[\\/:*?"<>|]+/g, "-");
    while (used.has(name)) name = name.replace(/(\.[^.]*)?$/, (x) => "-1" + (x || ""));
    used.add(name);
    const nameBytes = enc.encode(name);
    const size = obj.blob.size;
    const crc = Number.isInteger(e.crc) ? e.crc : crc32(new Uint8Array(await obj.blob.arrayBuffer()));
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true); local.setUint32(14, crc, true); local.setUint32(18, size, true);
    local.setUint32(22, size, true); local.setUint16(26, nameBytes.length, true);
    parts.push(local.buffer, nameBytes, obj.blob);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true); cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true); cen.setUint32(16, crc, true); cen.setUint32(20, size, true);
    cen.setUint32(24, size, true); cen.setUint16(28, nameBytes.length, true); cen.setUint32(42, offset, true);
    central.push(cen.buffer, nameBytes);
    offset += 30 + nameBytes.length + size;
  }
  const cdSize = central.reduce((s, p) => s + (p.byteLength || p.length), 0);
  const end = new DataView(new ArrayBuffer(22));
  const count = central.length / 2;
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, count, true); end.setUint16(10, count, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, end.buffer], { type: "application/zip" });
}

/* ---------- multipart uploads (files over 50 MB) ---------- */

async function mpu(req, url, key) {
  const q = url.searchParams;
  const action = q.get("action");
  if (req.method === "POST" && action === "create") {
    const uploadId = crypto.randomUUID();
    await writeJson(`_mpu/${uploadId}.json`, {
      key, type: req.headers.get("content-type") || "application/octet-stream", meta: metaFrom(req),
    });
    return json({ uploadId });
  }
  const uploadId = q.get("uploadId");
  if (!uploadId) return json({ error: "uploadId missing" }, 400);
  if (req.method === "PUT") {
    const part = Number(q.get("part"));
    await putObject(`_mpu/${uploadId}/${String(part).padStart(5, "0")}`, await req.blob());
    return json({ partNumber: part, etag: `${uploadId}-${part}` });
  }
  if (req.method === "POST" && action === "complete") {
    const info = await readJson(`_mpu/${uploadId}.json`, null);
    if (!info) return json({ error: "unknown upload" }, 404);
    const partKeys = (await keysUnder(`_mpu/${uploadId}/`)).sort();
    const blobs = [];
    for (const k of partKeys) blobs.push((await getObject(k)).blob);
    await putObject(info.key, new Blob(blobs, { type: info.type }), info.type, info.meta);
    for (const k of partKeys) await deleteObject(k);
    await deleteObject(`_mpu/${uploadId}.json`);
    return json({ ok: true });
  }
  if (req.method === "DELETE") {
    for (const k of await keysUnder(`_mpu/${uploadId}`)) await deleteObject(k);
    return json({ ok: true });
  }
  return json({ error: "bad request" }, 400);
}

function metaFrom(req) {
  const meta = {};
  req.headers.forEach((v, k) => {
    if (k.startsWith("x-meta-")) { try { meta[k.slice(7)] = decodeURIComponent(v); } catch (e) { meta[k.slice(7)] = v; } }
  });
  return meta;
}

/* ---------- routes ---------- */

async function handle(req, url) {
  await ensureSample();
  const path = url.pathname.slice(API_PATH.length);       // e.g. /g/<id>/manifest.json
  const parts = path.split("/").filter(Boolean).map(decodeURIComponent);
  const method = req.method;

  /* --- admin (the portal) --- */
  if (parts[0] === "admin") {
    if (req.headers.get("authorization") !== "Bearer demo") return json({ error: "not signed in" }, 401);

    if (parts[1] === "galleries" && method === "GET") {
      const out = [];
      for (const m of await allManifests()) {
        if (m.incomplete) { out.push({ id: m.id, incomplete: true }); continue; }
        const stats = await readJson(`g/${m.id}/_stats.json`, {});
        const reviews = await readJson(`g/${m.id}/_reviews.json`, []);
        out.push({
          id: m.id, title: m.title, client: m.client || "", clientId: m.clientId || "",
          created: m.created || "", expires: m.expires || "", locked: !!m.locked, keep: !!m.keep,
          cover: coverOf(m), downloads: stats.downloads || 0, reviews: reviews.length, ...counts(m),
        });
      }
      return json(out);
    }

    if (parts[1] === "reviews" && method === "GET") {
      const out = [];
      for (const m of await allManifests()) {
        if (m.incomplete) continue;
        for (const r of await readJson(`g/${m.id}/_reviews.json`, [])) out.push({ ...r, title: m.title, id: m.id });
      }
      return json(out.sort((a, b) => String(b.at).localeCompare(String(a.at))));
    }

    if (parts[1] === "o") {                     // raw objects: /admin/o/<key…>
      const key = parts.slice(2).join("/");
      if (method === "GET") {
        const o = await getObject(key);
        if (!o) return json({ error: "not found" }, 404);
        const res = serveBlob(req, o.blob, o.type, o.meta.filename, false);
        res.headers.set("x-custom-metadata", JSON.stringify(o.meta));
        return res;
      }
      if (method === "PUT") {
        const blob = await req.blob();
        const type = req.headers.get("content-type") || blob.type;
        if (/^g\/[^/]+\/manifest\.json$/.test(key)) {
          await putManifest(parts[3], JSON.parse(await blob.text()));
        } else {
          await putObject(key, blob, type, metaFrom(req));
        }
        return json({ ok: true });
      }
      if (method === "DELETE") { await deleteObject(key); return json({ ok: true }); }
    }

    if (parts[1] === "mpu") return mpu(req, url, parts.slice(2).join("/"));

    if (parts[1] === "g" && parts[2]) {
      const id = parts[2];
      if (method === "DELETE" && parts.length === 3) {
        for (const k of await keysUnder(`g/${id}/`)) await deleteObject(k);
        return json({ ok: true });
      }
      if (method === "POST" && parts[3] === "delete") {
        const body = await req.json().catch(() => ({}));
        for (const k of body.files || []) if (KEY_RE.test(k)) await deleteObject(`g/${id}/${k}`);
        return json({ ok: true });
      }
      if (method === "POST" && parts[3] === "crc") {
        const man = await readJson(`g/${id}/manifest.json`, null);
        if (!man) return json({ error: "not found" }, 404);
        for (const it of man.items || []) {
          if (Number.isInteger(it.crc) || !KEY_RE.test(it.o || "")) continue;
          const o = await getObject(`g/${id}/${it.o}`);
          if (o) it.crc = crc32(new Uint8Array(await o.blob.arrayBuffer()));
        }
        await putManifest(id, man);
        return json({ ok: true });
      }
      if (method === "POST" && parts[3] === "drop-zips") return json({ ok: true });
    }
    return json({ error: "not found" }, 404);
  }

  /* --- the client's portal: their galleries --- */
  if (parts[0] === "client" && parts[1] === "galleries") {
    if (req.headers.get("authorization") !== "Bearer demo") return json({ error: "not signed in" }, 401);
    const who = url.searchParams.get("client") || "";
    const out = [];
    for (const m of await allManifests()) {
      if (m.incomplete || m.clientId !== who || expired(m)) continue;
      out.push({ id: m.id, title: m.title, expires: m.expires || "", cover: coverOf(m), ...counts(m) });
    }
    return json(out);
  }

  /* --- the gallery page (public: whoever holds the link) --- */
  if (parts[0] === "g" && ID_RE.test(parts[1] || "")) {
    const id = parts[1];
    const man = await readJson(`g/${id}/manifest.json`, null);
    if (!man) return json({ error: "not found" }, 404);
    if (expired(man)) return json({ title: man.title }, 410);
    const rest = parts.slice(2).join("/");

    if (rest === "manifest.json") return json(man, 200, { "cache-control": "no-store" });

    if (rest === "notes" && method === "GET") return json(await readJson(`g/${id}/_notes.json`, []));
    if (rest === "note" && method === "POST") {
      const body = await req.json().catch(() => ({}));
      const text = String(body.text || "").trim().slice(0, 2000);
      if (!text) return json({ error: "empty" }, 400);
      const note = {
        id: crypto.randomUUID(), text, name: String(body.name || "").slice(0, 80),
        at: Number.isFinite(body.at) ? body.at : null, file: KEY_RE.test(body.file || "") ? body.file : "",
        title: String(body.title || "").slice(0, 200), created: new Date().toISOString(),
      };
      const all = await readJson(`g/${id}/_notes.json`, []);
      all.push(note);
      await writeJson(`g/${id}/_notes.json`, all);
      return json({ note });
    }
    if (rest === "review" && method === "POST") {
      const body = await req.json().catch(() => ({}));
      const stars = Math.round(Number(body.stars));
      if (!(stars >= 1 && stars <= 5)) return json({ error: "stars" }, 400);
      const all = await readJson(`g/${id}/_reviews.json`, []);
      all.push({ stars, text: String(body.text || "").slice(0, 2000), name: String(body.name || "").slice(0, 80), consent: !!body.consent, at: new Date().toISOString() });
      await writeJson(`g/${id}/_reviews.json`, all);
      return json({ ok: true });
    }

    const zip = /^zip\/([A-Za-z0-9_-]+)\.zip$/.exec(rest);
    if (zip) {
      if (man.locked) return json({ error: "locked" }, 403);
      const scope = zip[1];
      const items = (man.items || []).filter((it) => KEY_RE.test(it.o || "") && (scope === "all" || it.f === scope));
      if (!items.length) return json({ error: "nothing to zip" }, 404);
      const folder = (man.folders || []).find((f) => f.id === scope);
      const blob = await buildZip(id, items.map((it) => ({ key: it.o, name: it.name || it.o.split("/").pop(), crc: it.crc })));
      await bump(id, "downloads");
      const name = (man.title || "Gallery") + (folder ? " - " + folder.name : "") + ".zip";
      return serveBlob(req, blob, "application/zip", name, true);
    }

    if (KEY_RE.test(rest)) {
      if (rest.charAt(0) === "o" && man.locked) return json({ error: "locked" }, 403);
      const o = await getObject(`g/${id}/${rest}`);
      if (!o) return json({ error: "not found" }, 404);
      const download = url.searchParams.has("dl");
      if (download) await bump(id, "downloads");
      return serveBlob(req, o.blob, o.type, o.meta.filename || rest.split("/").pop(), download);
    }
  }

  return json({ error: "not found" }, 404);
}
