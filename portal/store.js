/* ============================================================
   ODERO PRODUCTIONS PORTAL — store.js (the data layer)

   THE ONLY FILE THAT KNOWS WHERE DATA LIVES. Every page goes through
   PortalStore. This is the same store the Jolero portal runs on its
   database, with the database swapped for a stand-in that keeps the
   records in this browser (see LOCAL DATABASE below). So for now:
     · changes are saved in this browser only, per device
     · "Reset demo" in the admin header puts the demo data back
     · data.js holds the dropdown lists AND the demo records
   ============================================================ */

(function () {
  "use strict";

  var seed = window.ODERO_SEED || {};

  /* Tables that make up a full snapshot. */
  var TABLES = [
    "clients", "projects", "invoices", "contracts", "briefs",
    "testimonials", "activity", "transactions", "events", "tasks",
    "posts", "notifications"
  ];

  /* ---------- naming ----------
     Postgres columns are snake_case, the app has always used camelCase.
     Convert generically rather than maintaining a field map, which
     would drift the moment a column is added. */

  function camel(s) { return s.replace(/_([a-z])/g, function (_, c) { return c.toUpperCase(); }); }
  function snake(s) { return s.replace(/[A-Z]/g, function (c) { return "_" + c.toLowerCase(); }); }

  function toApp(row) {
    if (!row || typeof row !== "object") return row;
    var out = {};
    Object.keys(row).forEach(function (k) {
      // null becomes "" so the UI's truthiness checks behave exactly as
      // they did when this came out of localStorage
      out[camel(k)] = row[k] === null ? "" : row[k];
    });
    return out;
  }

  function toDb(obj) {
    var out = {};
    Object.keys(obj).forEach(function (k) {
      if (k === "id" || k === "createdAt") return;         // never write these
      var v = obj[k];
      out[snake(k)] = v === "" ? null : v;                 // "" is not a valid date or uuid
    });
    return out;
  }

  /* ---------- LOCAL DATABASE (demo) ----------
     Stands in for the Supabase REST API, so everything above and below
     this block is the same code the live Jolero portal runs. Rows are
     kept in this browser's localStorage, in the same snake_case shape
     the database uses, and the four database functions a client can
     call are re-created at the bottom of this block.

     To go live later: put the original REST helpers back here (rest,
     selectAll, insert, update, remove, rpc) and point them at a real
     database. Nothing else in the portal needs to change. */

  var DB_KEY = "odero_portal_demo_v1";
  var ALL_TABLES = TABLES.concat(["contacts"]);
  var DEFAULTS = {
    projects: { status: "Booked" },
    invoices: { status: "unpaid", amount: 0 },
    contracts: { status: "sent" },
    briefs: { status: "requested" },
    testimonials: { allow_public: false, date: "@today" },
    activity: { date: "@today" },
    notifications: { date: "@today", read: false },
    tasks: { done: false },
    posts: { status: "Idea" },
    contacts: { relationship: "New", status: "To contact" }
  };

  function newUuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 3 | 8)).toString(16);
    });
  }

  function seedDb() {
    var demo = window.ODERO_DEMO || {};
    var db = { version: demo.version || 1, tables: {}, settings: { google_account: "" } };
    ALL_TABLES.forEach(function (t) {
      db.tables[t] = (demo[t] || []).map(function (row) {
        var out = toDb(row);
        out.id = row.id || newUuid();
        out.created_at = new Date().toISOString();
        return out;
      });
    });
    return db;
  }

  var memoryDb = null;            // used when the browser blocks storage
  function loadDb() {
    if (memoryDb) return memoryDb;
    try {
      var raw = localStorage.getItem(DB_KEY);
      if (raw) {
        var db = JSON.parse(raw);
        if (db && db.tables && db.version === ((window.ODERO_DEMO || {}).version || 1)) return db;
      }
    } catch (e) { /* corrupted or blocked: start again from the demo */ }
    var fresh = seedDb();
    saveDb(fresh);
    return fresh;
  }
  function saveDb(db) {
    try { localStorage.setItem(DB_KEY, JSON.stringify(db)); memoryDb = null; }
    catch (e) { memoryDb = db; }   // private mode or full: keep it for this visit
  }

  function withDefaults(table, row) {
    var d = DEFAULTS[table] || {};
    Object.keys(d).forEach(function (k) {
      if (row[k] === undefined || row[k] === null) row[k] = d[k] === "@today" ? todayISO() : d[k];
    });
    return row;
  }

  /* Reads just enough of a PostgREST path: /table?select=*,
     /table?id=eq.X, /table?read=eq.false, /table?id=not.is.null */
  function parsePath(path) {
    var q = path.indexOf("?");
    var table = path.slice(1, q === -1 ? undefined : q);
    var filter = null;
    if (q !== -1) {
      new URLSearchParams(path.slice(q + 1)).forEach(function (v, k) {
        if (k === "select") return;
        filter = { field: k, op: v };
      });
    }
    return { table: decodeURIComponent(table), filter: filter };
  }
  function matches(row, filter) {
    if (!filter) return true;
    var v = filter.op;
    if (v === "not.is.null") return row[filter.field] != null;
    if (v.indexOf("eq.") === 0) return String(row[filter.field]) === decodeURIComponent(v.slice(3));
    return false;
  }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }

  async function rest(path, options) {
    options = options || {};
    var method = options.method || "GET";
    var db = loadDb();
    var p = parsePath(path);

    if (p.table.indexOf("rpc/") === 0) return localRpc(db, p.table.slice(4), options.body || {});

    if (p.table === "settings") {
      if (method === "GET") {
        return Object.keys(db.settings || {}).map(function (k) { return { key: k, value: db.settings[k] }; });
      }
      db.settings = db.settings || {};
      db.settings[options.body.key] = options.body.value;
      saveDb(db);
      return [options.body];
    }

    var rows = db.tables[p.table];
    if (!rows) throw new Error("Unknown table: " + p.table);

    if (method === "GET") return copy(rows.filter(function (r) { return matches(r, p.filter); }));

    if (method === "POST") {
      var incoming = Array.isArray(options.body) ? options.body : [options.body];
      var made = incoming.map(function (r) {
        var row = withDefaults(p.table, Object.assign({}, r));
        row.id = newUuid();
        row.created_at = new Date().toISOString();
        rows.push(row);
        return row;
      });
      saveDb(db);
      return copy(made);
    }

    if (method === "PATCH") {
      var changed = [];
      rows.forEach(function (r) {
        if (!matches(r, p.filter)) return;
        Object.keys(options.body || {}).forEach(function (k) { r[k] = options.body[k]; });
        changed.push(r);
      });
      saveDb(db);
      return copy(changed);
    }

    if (method === "DELETE") {
      var gone = rows.filter(function (r) { return matches(r, p.filter); }).map(function (r) { return r.id; });
      db.tables[p.table] = rows.filter(function (r) { return !matches(r, p.filter); });
      // what the database's foreign keys would do: clear links to deleted rows,
      // and remove rows that can't exist without their client
      if (gone.length) cascade(db, p.table, gone);
      saveDb(db);
      return null;
    }
    throw new Error("Unsupported request: " + method + " " + path);
  }

  function cascade(db, table, ids) {
    var key = table === "clients" ? "client_id" : table === "projects" ? "project_id" : null;
    if (!key) return;
    var mustGo = table === "clients"
      ? ["projects", "invoices", "contracts", "briefs", "testimonials", "activity"] : [];
    ALL_TABLES.forEach(function (t) {
      var list = db.tables[t] || [];
      if (mustGo.indexOf(t) !== -1) {
        var removed = list.filter(function (r) { return ids.indexOf(r[key]) !== -1; }).map(function (r) { return r.id; });
        db.tables[t] = list.filter(function (r) { return ids.indexOf(r[key]) === -1; });
        if (t === "projects" && removed.length) cascade(db, "projects", removed);
      } else {
        list.forEach(function (r) { if (ids.indexOf(r[key]) !== -1) r[key] = null; });
      }
    });
  }

  /* The database functions a client calls (schema.sql section 5). In the
     demo there's no signed-in client, so "theirs" means the client the
     record already belongs to. */
  function localRpc(db, fn, a) {
    var t = db.tables;
    function note(text) { t.notifications.push(withDefaults("notifications", { id: newUuid(), text: text, created_at: new Date().toISOString() })); }
    function feed(clientId, text) { t.activity.push(withDefaults("activity", { id: newUuid(), client_id: clientId, text: text, created_at: new Date().toISOString() })); }

    if (fn === "sign_contract" || fn === "sign_contract_drawn") {
      var name = String(a.p_signer_name || "").trim();
      if (!name) throw new Error("Please type your full name.");
      if (fn === "sign_contract_drawn" && !(a.p_signature && a.p_signature.strokes && a.p_signature.strokes.length)) {
        throw new Error("Please draw your signature.");
      }
      var c = t.contracts.find(function (x) { return x.id === a.p_contract_id && x.status === "sent"; });
      if (!c) throw new Error("contract not found or already signed");
      c.status = "signed"; c.signed_date = todayISO(); c.signed_at = new Date().toISOString();
      c.signer_name = name;
      if (a.p_signature) c.signature = a.p_signature;
      note("Contract signed: " + c.title);
      feed(c.client_id, "You signed " + c.title);
      saveDb(db);
      return copy(c);
    }
    if (fn === "submit_brief") {
      var b = t.briefs.find(function (x) { return x.id === a.p_brief_id; });
      if (!b) throw new Error("brief not found");
      b.answers = a.p_answers; b.status = "submitted"; b.submitted_date = todayISO();
      note("Pre-shoot brief submitted");
      saveDb(db);
      return copy(b);
    }
    if (fn === "leave_testimonial") {
      var rating = Number(a.p_rating);
      if (!(rating >= 1 && rating <= 5)) throw new Error("rating must be 1-5");
      var proj = t.projects.find(function (x) { return x.id === a.p_project_id; });
      if (!proj) throw new Error("project not found");
      var row = withDefaults("testimonials", {
        id: newUuid(), client_id: proj.client_id, project_id: proj.id, rating: rating,
        quote: a.p_quote || "", allow_public: !!a.p_allow_public, created_at: new Date().toISOString()
      });
      t.testimonials.push(row);
      note("New review left by a client");
      saveDb(db);
      return copy(row);
    }
    throw new Error("Unknown function: " + fn);
  }

  /* Puts the demo back exactly as it started (the admin "Reset demo"). */
  function resetDemo() {
    try { localStorage.removeItem(DB_KEY); } catch (e) {}
    memoryDb = null;
    return loadDb();
  }

  function selectAll(table) { return rest("/" + table + "?select=*"); }

  async function insert(table, row) {
    var out = await rest("/" + table, { method: "POST", body: toDb(row) });
    return toApp(out && out[0]);
  }

  async function update(table, id, patch) {
    var out = await rest("/" + table + "?id=eq." + encodeURIComponent(id), { method: "PATCH", body: toDb(patch) });
    return toApp(out && out[0]);
  }

  function remove(table, id) {
    return rest("/" + table + "?id=eq." + encodeURIComponent(id), { method: "DELETE" });
  }

  function rpc(fn, args) {
    return rest("/rpc/" + fn, { method: "POST", body: args });
  }

  /* ---------- snapshot ---------- */

  var cache = null;
  var inFlight = null;

  async function fetchAll() {
    var results = await Promise.all(TABLES.map(selectAll));
    var state = {
      statuses: seed.statuses || [],
      projectTypes: seed.projectTypes || [],
      taskTypes: seed.taskTypes || [],
      eventTypes: seed.eventTypes || [],
      postPlatforms: seed.postPlatforms || [],
      postStatuses: seed.postStatuses || [],
      txCategories: seed.txCategories || { income: [], expense: [] }
    };
    TABLES.forEach(function (t, i) {
      state[t] = (results[i] || []).map(toApp);
    });
    // Feeds read newest-first.
    state.activity.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    state.notifications.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    return state;
  }

  /* Concurrent callers share one fetch rather than each firing twelve
     requests — several panels render at once on the dashboard. */
  function ready() {
    if (cache) return Promise.resolve(cache);
    if (!inFlight) {
      inFlight = fetchAll().then(function (s) {
        cache = s; inFlight = null; return s;
      }, function (e) {
        inFlight = null; throw e;
      });
    }
    return inFlight;
  }

  function invalidate() { cache = null; }

  function todayISO() { return new Date().toISOString().slice(0, 10); }

  async function notify(text) {
    // a missing notification must never fail the real action
    try { await insert("notifications", { date: todayISO(), text: text, read: false }); } catch (e) {}
  }

  async function logActivity(clientId, text) {
    if (!clientId) return;
    try { await insert("activity", { clientId: clientId, date: todayISO(), text: text }); } catch (e) {}
  }

  /* ============================================================
     Public API — identical to the local-storage version, which is
     why no page needed editing.
     ============================================================ */

  window.PortalStore = {

    STATUSES: seed.statuses || [],
    PROJECT_TYPES: seed.projectTypes || [],
    TASK_TYPES: seed.taskTypes || [],
    EVENT_TYPES: seed.eventTypes || [],
    TEAM: seed.team || [],
    POST_PLATFORMS: seed.postPlatforms || [],
    POST_STATUSES: seed.postStatuses || [],
    TX_CATEGORIES: seed.txCategories || { income: [], expense: [] },

    refresh: function () { invalidate(); return ready(); },

    getData: function () { return ready(); },

    getClients: async function () {
      return (await ready()).clients;
    },

    getClientBundle: async function (clientId) {
      var s = await ready();
      function mine(x) { return x.clientId === clientId; }
      return {
        client: s.clients.find(function (c) { return c.id === clientId; }) || null,
        projects: s.projects.filter(mine),
        invoices: s.invoices.filter(mine),
        contracts: s.contracts.filter(mine),
        briefs: s.briefs.filter(mine),
        testimonials: s.testimonials.filter(mine),
        activity: s.activity
          .filter(mine)
          .sort(function (a, b) { return b.date < a.date ? -1 : 1; })
      };
    },

    /* ---------- projects ---------- */

    updateProject: async function (projectId, patch) {
      var s = await ready();
      var before = s.projects.find(function (x) { return x.id === projectId; });
      if (!before) return null;

      var row = await update("projects", projectId, patch);

      // A status change posts an update to that client's feed
      if (patch.status && patch.status !== before.status) {
        var text =
          patch.status === "Delivered" ? "Your delivery is ready: " + before.title :
          patch.status === "Review" ? "An edit is ready for your review: " + before.title :
          before.title + " moved to " + patch.status;
        await logActivity(before.clientId, text);
      }

      invalidate();
      return row;
    },

    addProject: async function (p) {
      var row = await insert("projects", p);
      invalidate();
      return row;
    },

    addClient: async function (c) {
      var row = await insert("clients", c);
      invalidate();
      return row;
    },

    /* ---------- contracts ---------- */

    addContract: async function (ct) {
      var row = await insert("contracts", Object.assign({ status: "sent", sentDate: todayISO() }, ct));
      invalidate();
      return row;
    },

    // Client action: the database function re-checks the contract is
    // theirs and unsigned, then records it.
    // Typed name plus a drawn signature (pen strokes). Falls back to the
    // typed-name signing if the database hasn't had the drawn-signature
    // update yet (supabase/run-2026-11-08.sql), so a client is never stuck.
    signContractDrawn: async function (contractId, signerName, signature) {
      var row;
      try {
        row = await rpc("sign_contract_drawn", { p_contract_id: contractId, p_signer_name: signerName, p_signature: signature });
      } catch (e) {
        if (!/sign_contract_drawn|function|schema cache|404/i.test(String(e && e.message))) throw e;
        row = await rpc("sign_contract", { p_contract_id: contractId, p_signer_name: signerName });
      }
      invalidate();
      return toApp(row);
    },

    signContract: async function (contractId, signerName) {
      var row = await rpc("sign_contract", { p_contract_id: contractId, p_signer_name: signerName });
      invalidate();
      return toApp(row);
    },

    /* ---------- briefs ---------- */

    requestBrief: async function (clientId, projectId) {
      var row = await insert("briefs", {
        clientId: clientId,
        projectId: projectId || "",
        status: "requested",
        requestedDate: todayISO()
      });
      invalidate();
      return row;
    },

    submitBrief: async function (briefId, answers) {
      var row = await rpc("submit_brief", { p_brief_id: briefId, p_answers: answers });
      invalidate();
      return toApp(row);
    },

    /* ---------- testimonials ---------- */

    addTestimonial: async function (t) {
      var row = await rpc("leave_testimonial", {
        p_project_id: t.projectId,
        p_rating: Number(t.rating),
        p_quote: t.quote || "",
        p_allow_public: !!t.allowPublic
      });
      invalidate();
      return toApp(row);
    },

    /* ---------- invoices ---------- */

    addInvoice: async function (inv) {
      var row = await insert("invoices", Object.assign({ status: "unpaid" }, inv));
      invalidate();
      return row;
    },

    toggleInvoice: async function (invoiceId) {
      var s = await ready();
      var inv = s.invoices.find(function (x) { return x.id === invoiceId; });
      if (!inv) return null;
      var nowPaid = inv.status !== "paid";
      var row = await update("invoices", invoiceId, {
        status: nowPaid ? "paid" : "unpaid",
        paidDate: nowPaid ? todayISO() : ""
      });
      invalidate();
      return row;
    },

    /* ---------- accounting ---------- */

    getLedger: async function () {
      var s = await ready();
      var clientName = {};
      s.clients.forEach(function (c) { clientName[c.id] = c.name; });

      var rows = [];

      s.invoices.forEach(function (inv) {
        if (inv.status !== "paid") return;
        rows.push({
          id: "inv:" + inv.id,
          source: "invoice",
          kind: "income",
          date: inv.paidDate || inv.due || inv.issued,
          description: "Invoice " + inv.number,
          category: "Shoots & retainers",
          client: clientName[inv.clientId] || "",
          amount: Number(inv.amount)
        });
      });

      s.transactions.forEach(function (tx) {
        rows.push({
          id: tx.id,
          source: "manual",
          kind: tx.kind,
          date: tx.date,
          description: tx.description,
          category: tx.category,
          client: clientName[tx.clientId] || "",
          amount: Number(tx.amount)
        });
      });

      return rows.sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    },

    getTransaction: async function (id) {
      var s = await ready();
      return s.transactions.find(function (t) { return t.id === id; }) || null;
    },

    addTransaction: async function (tx) {
      var row = await insert("transactions", tx);
      invalidate();
      return row;
    },

    updateTransaction: async function (id, patch) {
      var row = await update("transactions", id, patch);
      invalidate();
      return row;
    },

    deleteTransaction: async function (id) {
      await remove("transactions", id);
      invalidate();
    },

    /* Spreadsheet import. Same duplicate rule as before — same date,
       description, amount and direction counts as already there, so
       re-importing an overlapping statement is safe. */
    importTransactions: async function (rows) {
      var s = await ready();
      var seen = {};
      s.transactions.forEach(function (t) {
        seen[t.date + "|" + String(t.description).toLowerCase() + "|" + Number(t.amount) + "|" + t.kind] = true;
      });

      var fresh = [];
      var duplicates = 0;
      rows.forEach(function (r) {
        var amount = Math.abs(Number(r.amount)) || 0;
        var key = r.date + "|" + String(r.description).toLowerCase() + "|" + amount + "|" + r.kind;
        if (seen[key]) { duplicates++; return; }
        seen[key] = true;
        fresh.push({
          kind: r.kind,
          date: r.date,
          description: r.description,
          category: r.category || "Other",
          amount: amount,
          clientId: ""
        });
      });

      if (fresh.length) {
        // one request for the batch rather than one per row
        await rest("/transactions", { method: "POST", body: fresh.map(toDb) });
        await notify("Imported " + fresh.length + " transaction(s) from spreadsheet");
      }
      invalidate();
      return { added: fresh.length, duplicates: duplicates };
    },

    /* ---------- calendar ---------- */

    getEvent: async function (id) {
      var s = await ready();
      return s.events.find(function (e) { return e.id === id; }) || null;
    },

    addEvent: async function (e) {
      var row = await insert("events", e);
      invalidate();
      return row;
    },

    updateEvent: async function (id, patch) {
      var row = await update("events", id, patch);
      invalidate();
      return row;
    },

    deleteEvent: async function (id) {
      await remove("events", id);
      invalidate();
    },

    /* ---------- content planner ---------- */

    getPost: async function (id) {
      var s = await ready();
      return s.posts.find(function (p) { return p.id === id; }) || null;
    },

    addPost: async function (p) {
      var row = await insert("posts", p);
      invalidate();
      return row;
    },

    updatePost: async function (id, patch) {
      var row = await update("posts", id, patch);
      invalidate();
      return row;
    },

    deletePost: async function (id) {
      await remove("posts", id);
      invalidate();
    },

    /* ---------- tasks ---------- */

    getTasks: async function () {
      return (await ready()).tasks;
    },

    getTask: async function (id) {
      var s = await ready();
      return s.tasks.find(function (t) { return t.id === id; }) || null;
    },

    addTask: async function (t) {
      var row = await insert("tasks", t);
      invalidate();
      return row;
    },

    updateTask: async function (id, patch) {
      var row = await update("tasks", id, patch);
      invalidate();
      return row;
    },

    toggleTask: async function (id) {
      var s = await ready();
      var t = s.tasks.find(function (x) { return x.id === id; });
      if (!t) return null;
      var row = await update("tasks", id, { done: !t.done });
      invalidate();
      return row;
    },

    deleteTask: async function (id) {
      await remove("tasks", id);
      invalidate();
    },

    /* ---------- CRM ----------
       Fetched on its own rather than in the snapshot: only the CRM page
       needs it, and no other page should depend on this table. */

    getContacts: async function () {
      var rows = await selectAll("contacts");
      return (rows || []).map(toApp);
    },

    addContact: function (c) { return insert("contacts", c); },

    updateContact: function (id, patch) { return update("contacts", id, patch); },

    deleteContact: function (id) { return remove("contacts", id); },

    /* ---------- the calendar's combined view ---------- */

    getScheduleEvents: async function () {
      var s = await ready();
      var clientName = {};
      s.clients.forEach(function (c) { clientName[c.id] = c.name; });

      var events = [];

      s.events.forEach(function (e) {
        events.push({
          kind: "event", date: e.date, endDate: e.endDate || "",
          time: e.time || "", endTime: e.endTime || "",
          title: e.title, label: e.type,
          sub: e.notes || (clientName[e.clientId] || ""),
          eventId: e.id, away: e.type === "Away", who: e.who || ""
        });
      });

      // Content planner: planned posts land on the calendar too
      s.posts.forEach(function (po) {
        if (!po.date) return;
        events.push({
          kind: "post", date: po.date,
          time: po.time || "",
          title: po.title, label: po.platform,
          sub: po.status,
          postId: po.id,
          done: po.status === "Posted"
        });
      });

      s.projects.forEach(function (p) {
        if (p.shootDate) events.push({
          kind: "shoot", date: p.shootDate,
          title: p.title, label: "Shoot",
          sub: clientName[p.clientId] || "", projectId: p.id
        });
        if (p.deadline) events.push({
          kind: "deadline", date: p.deadline,
          title: p.title, label: "Delivery due",
          sub: clientName[p.clientId] || "", projectId: p.id
        });
      });

      s.tasks.forEach(function (t) {
        if (!t.due) return;
        events.push({
          kind: "task", date: t.due,
          title: t.title, label: t.type,
          sub: t.projectId ? (function () {
            var p = s.projects.find(function (x) { return x.id === t.projectId; });
            return p ? p.title : "";
          })() : "",
          taskId: t.id, done: t.done, who: t.who || ""
        });
      });

      s.invoices.forEach(function (i) {
        if (i.status !== "unpaid" || !i.due) return;
        events.push({
          kind: "invoice", date: i.due,
          title: i.number, label: "Invoice due",
          sub: clientName[i.clientId] || ""
        });
      });

      // Date first, then timed entries in clock order ahead of all-day ones
      return events.sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return (a.time || "99:99") < (b.time || "99:99") ? -1 : 1;
      });
    },

    /* ---------- notifications ---------- */

    getNotifications: async function () {
      return (await ready()).notifications;
    },

    markNotificationsRead: async function () {
      var s = await ready();
      if (!s.notifications.some(function (n) { return !n.read; })) return;
      await rest("/notifications?read=eq.false", { method: "PATCH", body: { read: true } });
      invalidate();
    },

    /* ---------- settings ----------
       Admin-only table, so a client gets a 401 here. That is expected
       rather than broken: fall back to the default instead of letting
       one denied request take a page down. */

    getSettings: async function () {
      try {
        var rows = await rest("/settings?select=key,value");
        var out = {};
        (rows || []).forEach(function (r) { out[camel(r.key)] = r.value; });
        return Object.assign({ googleAccount: "" }, out);
      } catch (e) {
        return { googleAccount: "" };
      }
    },

    updateSettings: async function (patch) {
      var keys = Object.keys(patch);
      for (var i = 0; i < keys.length; i++) {
        await rest("/settings", {
          method: "POST",
          headers: { "Prefer": "resolution=merge-duplicates" },
          body: {
            key: snake(keys[i]),
            value: String(patch[keys[i]]),
            updated_at: new Date().toISOString()
          }
        });
      }
      return this.getSettings();
    },

    /* ---------- backup ----------
       Supabase keeps the real backups now, but an export is still worth
       having: it is readable, it is yours, and it doubles as the way to
       lift data out of the old browser-storage version into here. */

    exportAll: async function () {
      var all = Object.assign({}, await ready());
      try { all.contacts = await selectAll("contacts"); } catch (e) { /* no CRM table yet */ }
      return JSON.stringify(all, null, 2);
    },

    /* Restores an export. Old browser-storage backups used ids like
       "c1"/"p3" which are not valid uuids, so rows are re-inserted and
       the new ids mapped as we go — parents first, so children can
       point at them. */
    importAll: async function (json) {
      var incoming = JSON.parse(json);
      if (!incoming || typeof incoming !== "object" || !Array.isArray(incoming.clients)) {
        throw new Error("That doesn't look like an Odero portal backup.");
      }

      var map = {};            // old id -> new id
      var counts = {};

      async function restore(table, rows, links) {
        counts[table] = 0;
        for (var i = 0; i < (rows || []).length; i++) {
          var row = Object.assign({}, rows[i]);
          var oldId = row.id;
          (links || []).forEach(function (field) {
            if (row[field]) row[field] = map[row[field]] || "";
          });
          delete row.id;
          delete row.createdAt;
          var made = await insert(table, row);
          if (oldId && made && made.id) map[oldId] = made.id;
          counts[table]++;
        }
      }

      await restore("clients", incoming.clients, []);
      await restore("projects", incoming.projects, ["clientId"]);
      await restore("invoices", incoming.invoices, ["clientId"]);
      await restore("contracts", incoming.contracts, ["clientId", "projectId"]);
      await restore("briefs", incoming.briefs, ["clientId", "projectId"]);
      await restore("testimonials", incoming.testimonials, ["clientId", "projectId"]);
      await restore("activity", incoming.activity, ["clientId"]);
      await restore("transactions", incoming.transactions, ["clientId"]);
      if (incoming.contacts) await restore("contacts", incoming.contacts.map(toApp), []);
      await restore("events", incoming.events, ["clientId"]);
      await restore("tasks", incoming.tasks, ["projectId"]);
      await restore("posts", incoming.posts, ["projectId"]);
      await restore("notifications", incoming.notifications, []);

      invalidate();
      return counts;
    },

    /* Deletes every record. The admin pages already make this hard to
       hit by accident (typing ERASE); this just carries it out. */
    /* Puts the demo data back as it started. */
    resetAll: async function () {
      resetDemo();
      invalidate();
      return ready();
    }
  };

  /* ---------- shared formatting helpers ---------- */

  window.PortalUtil = {
    esc: function (str) {
      return String(str == null ? "" : str)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    },

    fmtDate: function (iso) {
      if (!iso) return "Not set";
      var d = new Date(iso + "T00:00:00");
      if (isNaN(d)) return iso;
      var opts = { day: "numeric", month: "short" };
      if (d.getFullYear() !== new Date().getFullYear()) opts.year = "numeric";
      return d.toLocaleDateString("en-GB", opts);
    },

    fmtMoney: function (n) {
      return "£" + Number(n || 0).toLocaleString("en-GB");
    },

    // Who an event or task is for: the <option>s for a picker, and the
    // initials shown on calendar chips ("C", "J", "C+J")
    whoOptions: function (blankLabel) {
      var esc = window.PortalUtil.esc;
      return '<option value="">' + esc(blankLabel || "Anyone") + "</option>" +
        (seed.team || []).concat(["Both"]).map(function (n) {
          return '<option value="' + esc(n) + '">' + esc(n) + "</option>";
        }).join("");
    },
    whoInitials: function (who) {
      if (!who) return "";
      if (who === "Both") return (seed.team || []).map(function (n) { return n.charAt(0); }).join("+");
      return who.charAt(0);
    },

    safeUrl: function (url) {
      /* esc() stops HTML injection but NOT javascript: hrefs — any
         stored link goes through this before it becomes an <a href>.
         Web URLs only; anything else renders as no-link. */
      var s = String(url == null ? "" : url).trim();
      return /^https?:\/\//i.test(s) ? s : "";
    }
  };
})();
