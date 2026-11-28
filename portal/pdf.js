/* ============================================================
   ODERO PRODUCTIONS PORTAL — pdf.js

   Builds real, self-contained PDFs in the browser — no libraries,
   no server. Files are assembled byte by byte to the PDF 1.4 spec:
   Helvetica for headings, Courier where column alignment matters,
   A4 pages with automatic pagination.

   Two templates share one document assembler:
     window.ContractPDF.download(contract, clientName)  — signed contracts
     window.InvoicePDF.download(invoice, client)        — branded invoices
   ============================================================ */

(function () {
  "use strict";

  var W = 595, H = 842;          // A4 in points
  var M = 56;                    // margin
  var BOTTOM = 72;               // pagination limit

  /* ---- text handling (PDF strings are Latin-1) ---- */

  function sanitize(s) {
    return String(s == null ? "" : s)
      .replace(/[‘’‚]/g, "'")
      .replace(/[“”„]/g, '"')
      .replace(/[–—]/g, "-")
      .replace(/•/g, "-")
      .replace(/…/g, "...")
      .replace(/[^\x00-\xFF]/g, "?");
  }

  function escText(s) {
    return s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  }

  // Word-wrap for monospaced/approximate layouts; hard-breaks long words
  function rebuild(text, maxChars) {
    var words = text.split(/\s+/).filter(Boolean);
    var lines = [], line = "";
    words.forEach(function (w) {
      while (w.length > maxChars) {
        if (line) { lines.push(line); line = ""; }
        lines.push(w.slice(0, maxChars));
        w = w.slice(maxChars);
      }
      var next = line ? line + " " + w : w;
      if (next.length <= maxChars) line = next;
      else { lines.push(line); line = w; }
    });
    if (line) lines.push(line);
    return lines.length ? lines : [""];
  }

  function fmt(iso) {
    if (!iso) return "-";
    var p = String(iso).split("-");
    var MN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return Number(p[2]) + " " + (MN[Number(p[1]) - 1] || "?") + " " + p[0];
  }

  // "£450.00" — 0xA3 is £ in WinAnsiEncoding, which all three fonts declare
  function money(n) {
    var s = Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return "\xA3" + s;
  }

  /* ---- shared document assembler ----
     A doc is a cursor-based command builder: pages of raw content-
     stream commands plus a y cursor that text/gap/rule move down,
     paginating automatically past BOTTOM. */

  function makeDoc() {
    var pages = [[]];             // array of command-string arrays
    var y = H - M - 6;

    function page() { return pages[pages.length - 1]; }
    function need(h) {
      if (y - h < BOTTOM) { pages.push([]); y = H - M - 6; }
    }
    function text(font, size, rgb, str, leading) {
      need(leading || size + 4);
      page().push(rgb + " rg BT /" + font + " " + size + " Tf " + M + " " + y.toFixed(1) + " Td (" + escText(str) + ") Tj ET");
      y -= (leading || size + 4);
    }
    // Absolute placement — does not move the cursor
    function textAt(font, size, rgb, str, x, yPos) {
      page().push(rgb + " rg BT /" + font + " " + size + " Tf " + Number(x).toFixed(1) + " " + Number(yPos).toFixed(1) + " Td (" + escText(str) + ") Tj ET");
    }
    function gap(h) { y -= h; }
    function rule() {
      need(14);
      page().push("0.62 0.62 0.62 RG 0.5 w " + M + " " + y.toFixed(1) + " m " + (W - M) + " " + y.toFixed(1) + " l S");
      y -= 14;
    }

    return {
      pages: pages,
      push: function (cmd) { page().push(cmd); },
      need: need,
      text: text,
      textAt: textAt,
      gap: gap,
      rule: rule,
      y: function () { return y; }
    };
  }

  // A circle as four Bezier curves, centred on (cx, cy)
  function circlePath(cx, cy, r) {
    var c = r * 0.5523;
    function p(x, y) { return x.toFixed(2) + " " + y.toFixed(2); }
    return p(cx + r, cy) + " m " +
      p(cx + r, cy + c) + " " + p(cx + c, cy + r) + " " + p(cx, cy + r) + " c " +
      p(cx - c, cy + r) + " " + p(cx - r, cy + c) + " " + p(cx - r, cy) + " c " +
      p(cx - r, cy - c) + " " + p(cx - c, cy - r) + " " + p(cx, cy - r) + " c " +
      p(cx + c, cy - r) + " " + p(cx + r, cy - c) + " " + p(cx + r, cy) + " c";
  }

  // The Odero mark: a lens ring with one warm light caught in it, as in
  // assets/brand (drawn on a 100 grid, outer diameter 87). `size` points
  // tall, top left corner at (x, top).
  function logo(doc, x, top, size) {
    var k = size / 87;
    var cx = x + size / 2, cy = top - size / 2;
    doc.push("0.07 0.07 0.07 RG " + (7 * k).toFixed(2) + " w " + circlePath(cx, cy, 40 * k) + " S");
    doc.push("0.910 0.635 0.227 rg " + circlePath(cx + 13 * k, cy + 13 * k, 11 * k) + " f");
  }

  // Courier, right aligned to xRight (every Courier glyph is 0.6 em wide)
  function rightAt(doc, font, size, rgb, str, xRight) {
    doc.textAt(font, size, rgb, str, xRight - sanitize(str).length * 0.6 * size, doc.y());
  }

  // Brand row: the mark and wordmark, the address on the right (both templates)
  function brandRow(doc) {
    var top = doc.y() + 10;
    logo(doc, M, top, 30);
    doc.textAt("F2", 13, "0 0 0", "ODERO PRODUCTIONS", M + 38, top - 19);
    var ry = top - 9;
    ["info@oderoproductions.com", "oderoproductions.com", "Worthing, West Sussex, UK"].forEach(function (l) {
      doc.textAt("F3", 7.5, "0.45 0.45 0.45", l, W - M - l.length * 0.6 * 7.5, ry);
      ry -= 10;
    });
    doc.gap(58);
  }

  /* ---- serialise pages of commands to PDF bytes ---- */

  function serialize(pages) {
    var objects = [];             // 1-indexed object bodies (without "N 0 obj")
    var pageObjIds = [];
    var fontIds = { F1: 0, F2: 0, F3: 0, F4: 0 };

    objects.push("<< /Type /Catalog /Pages 2 0 R >>");                       // 1
    objects.push("PAGES_PLACEHOLDER");                                       // 2
    ["Helvetica", "Helvetica-Bold", "Courier", "Courier-Bold"].forEach(function (base, i) {
      objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /" + base + " /Encoding /WinAnsiEncoding >>");
      fontIds[["F1", "F2", "F3", "F4"][i]] = objects.length;
    });

    pages.forEach(function (cmds) {
      var stream = cmds.join("\n");
      objects.push("<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream");
      var contentId = objects.length;
      objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] " +
        "/Resources << /Font << /F1 " + fontIds.F1 + " 0 R /F2 " + fontIds.F2 + " 0 R /F3 " + fontIds.F3 + " 0 R /F4 " + fontIds.F4 + " 0 R >> >> " +
        "/Contents " + contentId + " 0 R >>");
      pageObjIds.push(objects.length);
    });

    objects[1] = "<< /Type /Pages /Kids [" +
      pageObjIds.map(function (id) { return id + " 0 R"; }).join(" ") +
      "] /Count " + pageObjIds.length + " >>";

    var head = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    var out = head;
    var offsets = [];
    objects.forEach(function (bodyStr, i) {
      offsets.push(out.length);
      out += (i + 1) + " 0 obj\n" + bodyStr + "\nendobj\n";
    });
    var xrefStart = out.length;
    out += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n";
    offsets.forEach(function (o) {
      out += ("0000000000" + o).slice(-10) + " 00000 n \n";
    });
    out += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xrefStart + "\n%%EOF";

    var bytes = new Uint8Array(out.length);
    for (var i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xFF;
    return bytes;
  }

  /* ================= CONTRACT TEMPLATE ================= */

  function buildContract(contract, clientName) {
    var doc = makeDoc();
    var text = doc.text, gap = doc.gap, rule = doc.rule;

    var title = sanitize(contract.title);
    var body = sanitize(contract.body || "");
    var signer = sanitize(contract.signerName || "");
    var client = sanitize(clientName || "");

    brandRow(doc);

    rebuild(title.toUpperCase(), 52).forEach(function (l) { text("F2", 16, "0 0 0", l, 20); });
    gap(2);
    text("F1", 9.5, "0.4 0.4 0.4", "Between Odero Productions and " + client, 13);
    text("F1", 9.5, "0.4 0.4 0.4", "Sent " + fmt(contract.sentDate) + "  -  Signed " + fmt(contract.signedDate), 13);
    gap(4);
    rule();
    gap(6);

    body.split(/\n/).forEach(function (para) {
      if (!para.trim()) { gap(7); return; }
      rebuild(para.trim(), 88).forEach(function (l) { text("F3", 9, "0.1 0.1 0.1", l, 12.5); });
      gap(2);
    });

    gap(10);
    var sig = contract.signature;
    var hasSig = sig && Array.isArray(sig.strokes) && sig.strokes.length;
    doc.need(hasSig ? 150 : 90);
    rule();
    text("F2", 11, "0 0 0", "Signed", 17);
    if (hasSig) {
      // the drawn signature, fitted into a 220 x 64 pt box on a line
      var bw = 220, bh = 64, top = doc.y() + 4;
      var sw = Number(sig.w) || 1000, sh = Number(sig.h) || 300;
      var k = Math.min(bw / sw, bh / sh);
      var cmds = ["q 0.08 0.08 0.2 RG 1.4 w 1 J 1 j"];
      sig.strokes.forEach(function (st) {
        if (!Array.isArray(st) || st.length < 2) return;
        var px = function (i) { return (M + Number(st[i]) * k).toFixed(2) + " " + (top - Number(st[i + 1]) * k).toFixed(2); };
        var d = px(0) + " m ";
        if (st.length === 2) d += (M + Number(st[0]) * k + 0.3).toFixed(2) + " " + (top - Number(st[1]) * k).toFixed(2) + " l ";
        for (var i = 2; i + 1 < st.length; i += 2) d += px(i) + " l ";
        cmds.push(d + "S");
      });
      cmds.push("Q");
      doc.push(cmds.join("\n"));
      doc.push("0.62 0.62 0.62 RG 0.5 w " + M + " " + (top - bh - 2).toFixed(1) + " m " + (M + bw) + " " + (top - bh - 2).toFixed(1) + " l S");
      gap(bh + 16);
    }
    text("F1", 10, "0 0 0", "Name:  " + signer, 15);
    var when = fmt(contract.signedDate);
    if (contract.signedAt) {
      var t = new Date(contract.signedAt);
      if (!isNaN(t)) when += ", " + t.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" }) + " UK time";
    }
    text("F1", 10, "0 0 0", "Date:  " + when, 15);
    text("F1", 10, "0 0 0", "For:   " + client, 15);
    gap(6);
    text("F1", 8, "0.45 0.45 0.45", "Signed electronically through the Odero Productions client portal" + (hasSig ? ", by drawing the signature above." : ", by typing the name above."), 11);

    // Footer with page numbers
    var total = doc.pages.length;
    var footTitle = title.length > 58 ? title.slice(0, 55) + "..." : title;
    doc.pages.forEach(function (cmds, i) {
      cmds.push("0.55 0.55 0.55 rg BT /F1 8 Tf " + M + " 44 Td (" +
        escText("Odero Productions  -  " + footTitle + "  -  Page " + (i + 1) + " of " + total) + ") Tj ET");
    });

    return serialize(doc.pages);
  }

  /* ================= INVOICE TEMPLATE ================= */

  var ACCENT = "0.70 0.43 0.09";   // deep amber: reads on white paper
  var GRAY = "0.4 0.4 0.4";
  var INKC = "0.1 0.1 0.1";

  // Right-align via Courier: width is computable (charW = 0.6 * size)
  function amountRight(doc, size, rgb, str, yPos) {
    var x = W - M - str.length * (0.6 * size);
    doc.textAt("F3", size, rgb, str, x, yPos);
  }

  // The short terms printed on every invoice. The full terms and usage
  // licence live in the contract each client signs.
  var INVOICE_TERMS = [
    "Payment is due by the date above. Please use the invoice number as your payment reference.",
    "Content is licensed for your own promotion and social channels once this invoice is paid in full.",
    "Resale, sublicensing or paid advertising use needs our written agreement first.",
    "Late payments by businesses may incur interest under the Late Payment of Commercial Debts Act 1998."
  ];

  // Older invoices have one amount and no items: show them as one line
  function invoiceItems(invoice) {
    var items = Array.isArray(invoice.items) ? invoice.items.filter(function (it) {
      return it && (it.description || Number(it.price));
    }) : [];
    if (!items.length) return [{ description: "Video production services", qty: 1, price: Number(invoice.amount) || 0 }];
    return items.map(function (it) {
      return { description: String(it.description || ""), qty: Number(it.qty) || 1, price: Number(it.price) || 0 };
    });
  }

  function buildInvoice(invoice, client) {
    invoice = invoice || {};
    client = client || {};
    var doc = makeDoc();
    var number = sanitize(invoice.number || "");
    var paid = invoice.status === "paid";
    var items = invoiceItems(invoice);
    var total = items.reduce(function (t, it) { return t + it.qty * it.price; }, 0);

    brandRow(doc);

    // PAID stamp, top right under the address
    if (paid) {
      var psz = 13, pw = 4 * 0.55 * psz, rw = pw + 20, rh = 26;
      var rx = W - M - rw, ry = doc.y() - 30;
      doc.push(ACCENT + " RG 1.2 w " + rx.toFixed(1) + " " + ry.toFixed(1) + " " + rw.toFixed(1) + " " + rh + " re S");
      doc.textAt("F2", psz, ACCENT, "PAID", rx + (rw - pw) / 2, ry + 8.3);
    }

    doc.text("F2", 24, "0 0 0", "INVOICE", 28);
    doc.text("F1", 10, GRAY, number, 14);
    doc.gap(18);

    // three columns: from, billed to, details
    function clamp(str, n) {
      str = sanitize(str);
      return str.length > n ? str.slice(0, n - 1) + "\x85" : str;
    }
    var cols = [
      { x: M, lines: [["F2", 8, GRAY, "FROM"], ["F1", 9.5, INKC, "Odero Productions"], ["F1", 9.5, INKC, "Worthing, West Sussex, UK"], ["F1", 9.5, INKC, "info@oderoproductions.com"]] },
      { x: M + 170, lines: [["F2", 8, GRAY, "BILLED TO"]] },
      { x: M + 340, lines: [["F2", 8, GRAY, "DETAILS"], ["F1", 9.5, INKC, "Invoice " + number],
        ["F1", 9.5, INKC, "Issued " + fmt(invoice.issued)], ["F1", 9.5, INKC, "Due " + fmt(invoice.due)]] }
    ];
    if (client.name) cols[1].lines.push(["F1", 9.5, INKC, clamp(client.name, 30)]);
    if (client.contactName) cols[1].lines.push(["F1", 9.5, INKC, clamp(client.contactName, 30)]);
    if (client.email) cols[1].lines.push(["F1", 9.5, INKC, clamp(client.email, 30)]);
    if (paid) cols[2].lines.push(["F1", 9.5, INKC, "Paid " + fmt(invoice.paidDate)]);
    var rows = Math.max(cols[0].lines.length, cols[1].lines.length, cols[2].lines.length);
    var top = doc.y();
    cols.forEach(function (c) {
      c.lines.forEach(function (l, i) { doc.textAt(l[0], l[1], l[2], l[3], c.x, top - i * 14); });
    });
    doc.gap(rows * 14 + 16);

    // items table
    var QX = M + 318, UX = M + 404, AX = W - M;
    doc.need(30);
    doc.push("0.94 0.94 0.94 rg " + M + " " + (doc.y() - 7).toFixed(1) + " " + (W - 2 * M) + " 20 re f");
    doc.textAt("F2", 8, GRAY, "DESCRIPTION", M + 8, doc.y());
    rightAt(doc, "F2", 8, GRAY, "QTY", QX);
    rightAt(doc, "F2", 8, GRAY, "UNIT", UX);
    rightAt(doc, "F2", 8, GRAY, "AMOUNT", AX - 8);
    doc.gap(26);

    items.forEach(function (it) {
      var lines = rebuild(sanitize(it.description), 50);
      doc.need(lines.length * 13 + 12);
      lines.forEach(function (l, i) {
        doc.textAt("F1", 10, INKC, l, M + 8, doc.y() - i * 13);
      });
      rightAt(doc, "F3", 9.5, INKC, String(it.qty), QX);
      rightAt(doc, "F3", 9.5, INKC, money(it.price), UX);
      rightAt(doc, "F3", 9.5, INKC, money(it.qty * it.price), AX - 8);
      doc.gap(lines.length * 13 + 4);
      doc.push("0.85 0.85 0.85 RG 0.5 w " + M + " " + (doc.y() + 4).toFixed(1) + " m " + (W - M) + " " + (doc.y() + 4).toFixed(1) + " l S");
      doc.gap(10);
    });

    // total
    doc.gap(4);
    doc.need(40);
    doc.textAt("F1", 9, GRAY, "No VAT charged", M + 8, doc.y());
    doc.textAt("F2", 12, "0 0 0", "TOTAL DUE", UX - 90, doc.y());
    rightAt(doc, "F4", 12, "0 0 0", paid ? money(0) : money(total), AX - 8);
    if (paid) { doc.gap(16); doc.textAt("F1", 9, GRAY, "Paid in full, " + money(total) + ", thank you.", UX - 90, doc.y()); }
    doc.gap(30);

    if (invoice.notes) {
      doc.text("F2", 8, GRAY, "NOTES", 13);
      sanitize(invoice.notes).split(/\n/).forEach(function (para) {
        rebuild(para, 95).forEach(function (l) { doc.text("F1", 9.5, INKC, l, 13); });
      });
      doc.gap(12);
    }

    // how to pay
    if (!paid) {
      var pay = sanitize(invoice.payment || "").split(/\n/).filter(function (l) { return l.trim(); });
      if (!pay.length) pay = ["Bank details to follow. Please get in touch before paying."];
      doc.need(pay.length * 13 + 40);
      var boxTop = doc.y() + 12, boxH = pay.length * 13 + 34;
      doc.push("0.97 0.97 0.97 rg " + M + " " + (boxTop - boxH).toFixed(1) + " " + (W - 2 * M) + " " + boxH + " re f");
      doc.push(ACCENT + " rg " + M + " " + (boxTop - boxH).toFixed(1) + " 2.5 " + boxH + " re f");
      doc.textAt("F2", 8, GRAY, "HOW TO PAY", M + 14, doc.y());
      doc.gap(15);
      pay.forEach(function (l) { doc.textAt("F1", 9.5, INKC, l, M + 14, doc.y()); doc.gap(13); });
      doc.textAt("F1", 9.5, INKC, "Reference: " + number, M + 14, doc.y());
      doc.gap(30);
    }

    doc.text("F2", 8, GRAY, "TERMS", 13);
    INVOICE_TERMS.forEach(function (t) {
      rebuild(t, 100).forEach(function (l) { doc.text("F1", 8.5, "0.3 0.3 0.3", l, 11.5); });
      doc.gap(2);
    });

    doc.pages.forEach(function (cmds, i) {
      cmds.push("0.55 0.55 0.55 rg BT /F1 8 Tf " + M + " 40 Td (" +
        escText("Odero Productions  -  Video production, Worthing, Sussex  -  Thank you for working with us" +
          (doc.pages.length > 1 ? "  -  Page " + (i + 1) + " of " + doc.pages.length : "")) + ") Tj ET");
    });

    return serialize(doc.pages);
  }

  /* ---- public API ---- */

  function slug(s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "contract";
  }

  function save(bytes, filename) {
    var blob = new Blob([bytes], { type: "application/pdf" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  window.ContractPDF = {
    build: buildContract,
    download: function (contract, clientName) {
      save(buildContract(contract, clientName), slug(contract.title) + "-signed.pdf");
    }
  };

  window.InvoicePDF = {
    build: buildInvoice,
    total: function (invoice) {
      return invoiceItems(invoice || {}).reduce(function (t, it) { return t + it.qty * it.price; }, 0);
    },
    download: function (invoice, client) {
      save(buildInvoice(invoice, client), slug("invoice-" + ((invoice && invoice.number) || "")) + ".pdf");
    }
  };
})();
