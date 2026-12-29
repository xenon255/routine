/* Liest Wertpapierabrechnungen (Text aus PDF) anhand ihrer Beschriftungen. Reine Funktionen ohne DOM.
   Grundidee: Kurs in Euro wird aus dem Endbetrag zurückgerechnet und gegen Kurswert bzw. Stück × Kurs geprüft.
   Was sich nicht gegenprüfen lässt, bekommt einen Hinweis statt still übernommen zu werden. */
(function (root) {
  const NUM = "\\d{1,3}(?:[.']\\d{3})+(?:,\\d+)?|\\d+,\\d+|\\d{1,3}(?:,\\d{3})+\\.\\d+|\\d+(?:\\.\\d+)?";
  // 1.234,56 / 1,234.56 / 1.234 (mit de = true: Tausenderpunkt)
  function num(s, de = true) {
    s = s.replace(/[\s'+-]/g, "");
    const c = s.lastIndexOf(","), d = s.lastIndexOf(".");
    if (c >= 0 && d >= 0) return Number(c > d ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, ""));
    if (c >= 0) return Number(s.replace(",", "."));
    if (d >= 0 && de && /^\d{1,3}(\.\d{3})+$/.test(s)) return Number(s.replace(/\./g, ""));
    return Number(s);
  }
  function isinOk(s) {
    const t = [...s].map(c => parseInt(c, 36)).join(""); let sum = 0;
    [...t].reverse().forEach((c, i) => { const v = c * (i % 2 ? 2 : 1); sum += v > 9 ? v - 9 : v; });
    return sum % 10 === 0;
  }
  const CUR = "[A-Z]{3}";
  // Alle Beträge einer Zeile: [{v, cur, neg}]
  const mask = line => line.replace(/\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2}(?!\d))|\d{4}-\d\d-\d\d|\d\d:\d\d(?::\d\d)?|\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){3,}(?: ?\d{1,4})?\b/g, x => "#".repeat(x.length));
  function money(line) {
    line = mask(line);
    const out = [], re = new RegExp(`(?:\\b(${CUR})\\s*([+-]?)\\s*(${NUM})(?![\\d,.]*\\s*%)\\s?([+-](?![\\d]))?)|(?:([+-]?)\\s?(?<![\\d.,])(?!\\d+\\s(?:${CUR})\\s*\\d+[.,]\\d)(${NUM})\\s?([+-]?)\\s*(${CUR}|€)(?![A-Za-z]))`, "g");
    let m; while ((m = re.exec(line))) {
      const [, c1, s1, n1, t1, s2, n2, t2, c2] = m, cur = c1 || (c2 === "€" ? "EUR" : c2);
      if (!KNOWN.has(cur)) { re.lastIndex = m.index + 1; continue; }
      out.push({ v: num(n1 || n2, false), cur, neg: [s1, t1, s2, t2].includes("-"), i: m.index, dec: ((n1 || n2).match(/[.,](\d+)$/) || ["", ""])[1].length });
    }
    return out;
  }
  const KNOWN = new Set("EUR USD GBP CHF CAD AUD JPY SEK NOK DKK PLN CZK HUF HKD SGD NZD ZAR CNY TRY MXN BRL ILS KRW INR".split(" "));
  const FEE = /provision|entgelt|gebühr|geb.hr|courtage|spesen|fremdkosten|maklergeb|clearing|abwicklungskosten|handelsplatzkosten|b.rsenplatz|grundpreis|kundenbonität|orderkosten|bonifikation|transaction fee|commission|surcharge|mindermengenzuschlag|auslagen|pauschale|order fees|\bfees?\b/i;
  const TAX = /steuer|solidarit|kapst|\bsolz\b|\bkist\b|\bqust\b|withholding|finanztransaktion|\btax\b/i;
  const NOTAX = /fremdkostenzuschlag|umsatzsteuer|steuerpflicht|steuerlich|vor steuer|steuerrelevant|bemessung|berechnungsgrund|freistellung|anrechenbar|angerechnet|einbehalten:|steuertopf|verrechnungst|steuernummer|steuer-?id|steuerfrei|steuerbescheinigung|steuerberechnung|steuermitteilung|pauschbetrag|steuerausl|nach steuern|steuerbetrag|erstattbar|rückforderbar/i;
  const FEESUM = /summe entgelt|summe geb|summe der|enthalten|inkl|umsatzsteuer/i;
  const NET = /endbetrag|ausmachender betrag|gesamtbetrag|^\s*gesamt\b|^\s*total\b|zu ihren (lasten|gunsten)|zu (lasten|gunsten)\s+konto|^\s*wert\s+\d\d\.\d\d\.\d{4}|zu(lasten|gunsten)\s+konto|^(belastung|gutschrift|debit|credit)\s+[-+\d]|kontobelastung|belastung ihres|gutschrift ihres/i;
  const GROSS = /(^|\s)\**kurswert\b|marktwert|handelswert/i;

  /* Scalable Capital: festes Layout, deutsch oder englisch.
     Gibt null zurück, wenn der Beleg nicht diesem Aufbau folgt; dann übernimmt die allgemeine Erkennung. */
  function scalable(lines) {
    if (!lines.some(l => /scalable capital/i.test(l))) return null;
    const r2 = v => Math.round(v * 100) / 100, iso = d => d.split(".").reverse().join("-"), N = "([+-]?[\\d.,]+)", hints = [];
    const no = [[/^(vorabpauschale|preliminary lump.{0,12})$/i, "Vorabpauschalen sind keine Buchung im Depot und werden nicht übernommen."], [/^(steuerneuberechnung|steuererstattung|tax recalculation)/i, "Steuerkorrekturen werden nicht übernommen."],
      [/^(reklassifizierung|reclassification)/i, "Reklassifizierungen werden nicht übernommen. Bitte die ursprüngliche Dividende von Hand anpassen."], [/^(kontoauszug|cash account statement|rechnungsabschluss)/i, "Das ist ein Kontoauszug. Für viele Buchungen auf einmal eignet sich der CSV-Export der Transaktionen."]];
    for (const [re, why] of no) if (lines.slice(0, 25).some(l => re.test(l))) return { error: why };
    if (/storno|stornierung|cancellation/i.test(lines.slice(0, 25).join("\n"))) return { error: "Stornierungen werden nicht übernommen. Bitte die ursprüngliche Buchung löschen." };
    const stop = lines.findIndex(l => /^(ermittlung steuer|calculation of tax)/i.test(l)), body = stop < 0 ? lines : lines.slice(0, stop);
    const isinAt = body.findIndex(l => /\b[A-Z]{2}[A-Z0-9]{9}\d\b/.test(l) && isinOk(l.match(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/)[0])), isin = isinAt < 0 ? "" : body[isinAt].match(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/)[0];
    const val = l => { const m = l.match(new RegExp(N + "\\s*EUR\\s*$")); return m ? { v: num(m[1], false), neg: m[1][0] === "-" } : null; };
    const label = re => { const l = body.findLast(x => re.test(x) && val(x)); return l ? val(l) : null; };
    const net = label(/^(belastung|gutschrift|total|gesamtbetrag|debit|credit)\s+[+-]?[\d.,]+ EUR$/i);
    const taxes = body.filter(l => /^(steuern|ausländische quellensteuer|quellensteuer|finanztransaktions\S*|taxes|foreign withholding tax|withholding tax|financial transaction tax(es)?)\s+[+-]?[\d.,]+ EUR$/i.test(l)).map(val);
    let type, date, name, shares, gross, unitOk;

    const at = body.findIndex(l => /^(kauf|verkauf|buy|sell)\s.+\s[\d.,]+ (stk|pcs?)\.\s/i.test(l));
    if (at >= 0) {
      const m = body[at].match(/^(\S+)\s+(.+?)\s+([\d.,]+) (?:stk|pcs?)\.\s+([\d.,]+) ([A-Z]{3})\s+([\d.,]+) EUR$/i);
      if (!m) return null;
      type = /^(kauf|buy)$/i.test(m[1]) ? "buy" : "sell"; const en = /pcs?\./i.test(body[at]);
      const n = x => en ? Number(x.replace(/,/g, "")) : num(x);
      shares = n(m[3]); gross = n(m[6]); const price = n(m[4]);
      // Lange Namen laufen bis zur ISIN in der nächsten Zeile weiter
      name = [m[2], ...(isinAt > at && isinAt - at < 4 ? body.slice(at + 1, isinAt) : [])].join(" ");
      if (isinAt > at) { const pre = body[isinAt].slice(0, body[isinAt].indexOf(isin)).trim(); if (pre && !/isin/i.test(pre)) name += " " + pre; }
      unitOk = m[5] === "EUR" && Math.abs(shares * price - gross) <= shares * .5 * 10 ** -Math.max(2, (m[4].split(/[.,]/).pop() || "").length) + .011;
      const d = body.map(l => l.match(/^(?:ausführung|execution)\s+(\d\d\.\d\d\.\d{4})/i)).find(Boolean); date = d ? iso(d[1]) : "";
    } else {
      const title = lines.slice(0, 25).find(l => /^(dividende?|ausschüttung|distribution|zinszahlung|interest payment|kapitalrückzahlung|return of capital|laufzeitende|knock.?out|maturity)$/i.test(l));
      const g = l => body.map(x => x.match(l)).find(Boolean), nm = g(/^(?:berechtigtes ?wertpapier|entitled ?security)\s+(.+)/i) || g(/^(?:berechtigtes|entitled)\s+(?!anzahl|quantity)(.*[a-z].*)/i), en = !!g(/^entitled/i) && !g(/^berechtigte/i);
      const mv = g(/^(\d\d\.\d\d\.\d{4}) (\d\d\.\d\d\.\d{4}) (?:gutschrift|credit)\s+([\d.,]+) ([A-Z]{3})\s+([\d.,]+)\s+([\d.,]+) EUR$/i);
      if (!title || !nm || !mv) return null;
      const n = x => en ? Number(x.replace(/,/g, "")) : num(x);
      type = /laufzeitende|knock|maturity/i.test(title) ? "sell" : "dividend"; name = nm[1]; shares = n(mv[5]); gross = n(mv[6]); date = iso(mv[2]);
      if (type === "sell") date = iso([mv[1], mv[2]].sort((a, b) => iso(a) < iso(b) ? -1 : 1)[0]);
      const fx = g(/^(?:[A-Z]{3} ?\/ ?EUR|EUR ?\/ ?[A-Z]{3})\s+([\d.,]+)$/), rate = mv[4] === "EUR" ? 1 : fx ? Number(fx[1].replace(",", ".")) : 0;
      // Der Betrag je Stück ist gerundet, daher nur grobe Gegenprobe
      const per = n(mv[3]), dec = (mv[3].split(/[.,]/)[1] || "").length;
      unitOk = rate > 0 && Math.abs(shares * per / rate - gross) <= shares * .5 * 10 ** -dec / rate + .011 + gross * .001;
      if (/kapitalrück|return of capital/i.test(title)) hints.push("Kapitalrückzahlung, wird als Dividende gebucht");
      if (type === "sell") hints.push(`${title}, wird als Verkauf gebucht`);
    }
    if (!isin) hints.push("ISIN nicht gefunden");
    if (!date) hints.push("Datum nicht gefunden");
    if (!net) return { ...finish(), hints: [...hints, "Endbetrag nicht gefunden"] };
    // Beim Kauf erhöhen Abzüge den Betrag, sonst mindern sie ihn; Plus heißt dort Erstattung
    const tax = r2(taxes.reduce((t, x) => t + (type === "buy" ? (x.neg ? -x.v : x.v) : x.neg ? x.v : -x.v), 0)), fee = r2((type === "buy" ? net.v - gross : gross - net.v) - tax);
    const feeAt = body.findIndex(l => /ordergeb|order fee/i.test(l)), stated = feeAt < 0 ? 0 : [body[feeAt], body[feeAt - 1], body[feeAt + 1]].map(l => (l || "").match(/[+-]?\d+[.,]\d\d(?!\d)/)).filter(Boolean).map(m => Math.abs(num(m[0].replace(/^[+-]/, ""), false)))[0] || 0;
    if (Math.abs(fee - stated) > .011 || !unitOk) hints.push("Beträge passen nicht zusammen");
    return finish(tax, Math.max(0, fee));
    function finish(tax = 0, fee = 0) {
      const d = type === "dividend"; name = name.replace(/\s+/g, " ").trim();
      return { type, date, isin, name: name.slice(0, 120), shares: d ? 0 : shares, price: d ? 0 : +(gross / shares).toFixed(6), amount: d ? gross : 0, fee, tax, net: net ? net.v : null, cls: /\betf\b|ucits|\((acc|dist)\)|ishares|xtrackers|vanguard|amundi/i.test(name) ? "ETF" : "Aktie", hints, held: shares };
    }
  }

  function parseDoc(text) {
    const lines = text.replace(/\u00a0/g, " ").split(/\r?\n/).map(l => l.trim().replace(/\s+/g, " ")).filter(Boolean), all = lines.join("\n");
    const bad = error => ({ error });
    if (all.replace(/\s/g, "").length < 40) return bad("Kein Text enthalten. Vermutlich ist das PDF eingescannt.");
    const sc = scalable(lines); if (sc) return sc;
    if (/storno|stornierung/i.test(lines.slice(0, 60).filter(l => !/bei stornierung|stornogeb/i.test(l)).join("\n"))) return bad("Stornierungen werden nicht übernommen. Bitte die ursprüngliche Buchung löschen.");
    if (/kontoauszug|account statement|umsatz(ü|u)bersicht|depotauszug|jahressteuerbescheinigung\s*\d{4}|vorabpauschale/i.test(lines.slice(0, 25).filter(l => l.length < 60).join("\n"))) return bad("Das ist keine einzelne Abrechnung. Für viele Buchungen auf einmal eignet sich der CSV-Export deines Brokers.");
    const D = /dividende|dividenden|aussch(ü|.)ttung|ertragsgutschrift|ertragsabrechnung|ertr(ä|.)gnis|fondsertr|ertragsthesaur|\bdividend\b/i, V = /verkauf|r(ü|.)cknahme|\bsell\b/i, K = /kauf|ausgabe (von|investment)|gekauft|\bround ?up\b|saveback|sparplanausf|\bbuy\b|^zeichnung/i;
    if (/kapitalerh(ö|.)hung|aktiensplit|\bsplit\b|umtausch|fusion|spin-?off|bezugsrecht|ertragsthesaurierung|wahldividende|einl(ö|.)sung|tilgung|zinsgutschrift/i.test(lines.slice(0, 25).filter(l => l.length < 60).join("\n"))) return bad("Kapitalmaßnahmen, Zinsen und Einlösungen werden nicht unterstützt.");
    let type = null;
    for (const l of lines) { if (/kaufpreis|^limit(?!.*(kauf|buy|sell)\b)|limitkurs|verkaufsprospekt|kaufkraft/i.test(l) || l.length > 110) continue; type = V.test(l) ? "sell" : K.test(l) ? "buy" : D.test(l) ? "dividend" : null; if (type) break; }
    if (!type) return bad("Weder Kauf, Verkauf noch Dividende erkannt.");

    const isins = [...new Set((all.match(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/g) || []).filter(s => (s.slice(2, -1).match(/\d/g) || []).length > 1 && isinOk(s)))].filter(s => !new RegExp(`${s}\\d`).test(all));
    const isin = isins[0] || "", hints = [];
    if (!isin) hints.push("ISIN nicht gefunden"); else if (isins.length > 1) hints.push("mehrere Wertpapiere im Dokument");

    // Stückzahl
    let shares = 0, x;
    const S = [`^Summe\\s+St\\.?\\s*(${NUM})(?=\\s|$)`, `(?<![\\d.,])(${NUM})\\s*(?:Stk\\.?|Stücke?|St.ck|pc\\.|Pcs\\.?|Anteile)(?![a-zäöü])`, `(?:Nominale|Nennwert|Ausgef(?:ü|.)hrt|Anzahl|Umsatz|Depotbestand)?\\s*(?:Stk\\.?|St(?:ü|.)ck|St\\.|ST[K]?)\\s*:?\\s*(${NUM})(?!\\s*%)(?=\\s|$)`, `(?:Berechtigte Anzahl|Anzahl|Nominale|Bestand|Ausgef(?:ü|.)hrt)\\s*:?\\s*(${NUM})(?=\\s|$)`].map(p => new RegExp(p));
    for (const re of S) { for (const l of lines.map(mask)) { if (/pro st|je st|p\.\s?st|betrag \/ stk|limit|offen/i.test(l.slice(0, l.search(re) + 1)) || !(x = l.match(re))) continue; shares = num(x[1]); if (shares) break; } if (shares) break; }
    if (!shares && lines.some(l => /kurs|preis|nominale|\beur\b/i.test(l) && /\d,\d+ %/.test(l) && !/steuer|zuschlag|provision/i.test(l))) return bad("Anleihen mit Nennwert werden nicht unterstützt.");
    if (!shares && type !== "dividend") hints.push("Stückzahl nicht gefunden");

    // Datum: Beschriftung vor beliebigem Datum
    const DD = "(\\d{2}\\.\\d{2}\\.\\d{4}|\\d{4}-\\d{2}-\\d{2})", iso = s => s[4] === "-" ? s : s.split(".").reverse().join("-");
    const DL = type === "dividend" ? [`zahltag\\D{0,12}`, `zahlbarkeitstag\\D{0,12}`, `zahlbar ab\\s*`, `zahlungstag\\D{0,12}`, `valuta\\D{0,12}`, `^wert\\s*`, `^(?:[A-Z]{2}\\d{2}[A-Z0-9 ]+)\\s`, `\\d{2}\\.\\d{2}\\.\\d{4} (?=\\d{2}\\.\\d{2}\\.\\d{4} gutschrift)`, `wertstellung\\D{0,12}`, `datum:?\\s*`]
      : [`(?:kauf|verkauf|sparplanausführung|buy|sell)\\s*(?:am|on|vom)\\s*`, `ausf(?:ü|.)hrungstag[^\\d]{0,20}`, `schlusstag[^\\d]{0,20}`, `gesch(?:ä|.)ftstag\\D{0,12}`, `handelstag\\D{0,20}`, `ausf(?:ü|.)hrung(?:sdatum|szeit)?\\s*:?\\s*`, `execution\\s*(?:date)?\\s*:?\\s*`, `(?:ü|u)berschrift\\s*`, `\\bam\\s*`, `datum:?\\s*`];
    let date = "";
    if (type !== "dividend" && (x = all.match(new RegExp(DD + " \\d\\d:\\d\\d:\\d\\d:\\d{3}")))) date = iso(x[1]);
    if (!date) for (const p of DL) { if ((x = all.match(new RegExp(p + DD, "im")))) { date = iso(x[1]); break; } }
    if (!date && (x = all.match(new RegExp(DD)))) { date = iso(x[1]); hints.push("Datum unsicher"); }
    if (!date) hints.push("Datum nicht gefunden");

    // Wechselkurs: Fremdwährung je Euro
    let fx = 0, fc = "";
    for (const l of lines) {
      if (/limit/i.test(l)) continue;
      const pair = l.match(/\b([A-Z]{3})\s?\/\s?([A-Z]{3})\b/), k = /devisen|dev\.-kurs|wechselkurs|umrechnung|zwischensumme|exchange/i.test(l) || pair;
      if (!k || (pair && !(KNOWN.has(pair[1]) && KNOWN.has(pair[2])))) continue;
      const n = (l.match(/\d+[.,]\d{3,}/g) || []).map(s => Number(s.replace(",", "."))).filter(v => v > 0);
      if (n.length) { fx = n[0]; fc = pair ? (pair[1] === "EUR" ? pair[2] : pair[1]) : ""; break; }
    }
    const toEur = m => m.cur === "EUR" ? m.v : fx && (!fc || fc === m.cur) ? m.v / fx : NaN;

    // Beträge je Beschriftung; Endbetrag beendet den Abrechnungsteil
    let net = null, gross = null, fee = 0, tax = 0, open = false; const seen = new Set(), twice = { fee: 0, tax: 0 };
    const isNet = l => NET.test(l) && !/vorläufig|zwischensumme/i.test(l);
    // Endbetrag kann in der Zeile unter seiner Beschriftung stehen
    const eurOf = l => l === undefined ? undefined : money(l).filter(m => m.cur === "EUR").at(-1);
    const nets = lines.map((l, i) => !isNet(l) ? null : eurOf(l) || (/ihren|konto/i.test(l) && !money(l).length ? eurOf(lines[i + 1]) || eurOf(lines[i + 2]) : null));
    const last = nets.findLastIndex(Boolean);
    let end = lines.findIndex((l, i) => i <= last && /ermittlung steuer|steuerliche information|kapitalertr(ä|.)ge im sinne|nachrichtlich|jahressteuer/i.test(l));
    if (end >= 0 && !nets.slice(0, end).some(Boolean)) end = -1;
    lines.forEach((l, i) => {
      const ms = money(l), past = end >= 0 && i > end;
      if (nets[i] && !past) { net = nets[i].v; return; }
      if (!ms.length || isNet(l)) return;
      if (GROSS.test(l) && gross === null) { const e = ms.filter(m => m.cur === "EUR"); if (e.length) gross = e.at(-1).v; else if (Number.isFinite(toEur(ms.at(-1)))) gross = toEur(ms.at(-1)); return; }
      if (past || (last >= 0 && i > last) || /limit|kurswert|zwischensumme|je anteil|pro st/i.test(l)) return;
      const isTax = TAX.test(l) && !NOTAX.test(l), isFee = !isTax && FEE.test(l) && !FEESUM.test(l);
      if (!isTax && !isFee) return;
      const from = l.search(isTax ? TAX : FEE), after = ms.filter(m => m.i >= from); if (!after.length) return;
      const pick = ms.find((m, j) => j && m.cur === "EUR" && /\(/.test(l.slice(0, m.i + 1)) && ms.length > 1) || ms.find(m => m.cur === "EUR" && /\([^)]*$/.test(l.slice(0, m.i))) || after.at(-1), v = toEur(pick), key = l.toLowerCase();
      if (!pick.v) return;
      if (!Number.isFinite(v)) { open = true; return; }
      const signed = isTax && /optimierung|erstattung/i.test(l) && !pick.neg ? -v : v;
      if (seen.has(key)) { twice[isTax ? "tax" : "fee"] += signed; return; }
      seen.add(key);
      if (isTax) tax += signed; else fee += signed;
    });
    if (open) hints.push("Abzug in Fremdwährung ohne Wechselkurs");
    const r2 = v => Math.round(v * 100) / 100; fee = r2(fee); tax = r2(tax);

    let amount = 0, price = 0;
    if (net === null) {
      hints.push("Endbetrag nicht gefunden");
      if (gross !== null) net = r2(type === "buy" ? gross + fee + tax : gross - fee - tax);
    }
    if (net !== null) {
      // Gegenprobe über unabhängige Angaben: Kurswert auf den Cent, Stück × Kurs auf Rundungsgenauigkeit
      const cand = []; if (gross !== null) cand.push([gross, .021]);
      for (const l of lines) if (/kurs|stk|stück|pc\.|dividend|satz|ertr|ausschüttung|gutschrift|brutto|pro st|nominale|preis|price|^st\b/i.test(l) && !/limit/i.test(l)) for (const m of money(l)) {
        const v = toEur(m); if (!(v > 0)) continue;
        const conv = m.cur === "EUR" ? 0 : .0003, step = .5 * 10 ** -Math.max(2, m.dec);
        if (shares && v * shares < 1e9) cand.push([v * shares, shares * step * (conv ? 1 / fx : 1) + .021 + v * shares * conv]);
        if (type === "dividend" && /brutto/i.test(l)) cand.push([v, .021 + v * conv]);
      }
      const calc = (f, t) => r2(type === "buy" ? net - f - t : net + f + t), fits = g => cand.some(([c, tol]) => Math.abs(c - g) <= tol);
      let g = calc(fee, tax);
      if (!fits(g) && (twice.fee || twice.tax)) for (const [f, t] of [[fee, r2(tax + twice.tax)], [r2(fee + twice.fee), tax], [r2(fee + twice.fee), r2(tax + twice.tax)]]) if (fits(calc(f, t))) { fee = f; tax = t; g = calc(f, t); break; }
      if (!fits(g)) hints.push("Beträge passen nicht zusammen");
      amount = g; if (shares && type !== "dividend") price = +(g / shares).toFixed(6);
      if (type !== "buy" && /zu ihren gunsten vor steuern/i.test(all)) hints.push("Steuern stehen in einem separaten Dokument");
    }

    // Name: steht vor der ISIN in derselben Zeile, hinter einer Beschriftung oder in der Zeile darüber
    let name = "";
    const clean = s => s.replace(new RegExp(`^(?:kauf|verkauf|sparplan|st(ü|.)ck|stk\\.?|st\\.?)\\s+`, "i"), "").replace(new RegExp(`^(${NUM})\\s+(?=\\D)`), "").replace(new RegExp(`\\s+(?:${NUM})\\s*(?:Stk\\.?|Stück|Pcs\\.?).*$`), "").replace(/\s*\(?\b[A-Z]{2}[A-Z0-9]{9}\d\b.*$/, "").replace(/\s+(ISIN|WKN)\b.*$/i, "").replace(/\s+[A-Z0-9]{6}$/, m => /\d/.test(m) ? "" : m).trim();
    const generic = /^(isin|st(ü|.)cke?\s|fälligkeit|stk\b|wkn|nominale|ordernummer|position|einheit|gesamt|wertpapier|depot|seite|registered|inhaber|namens|reg\.)/i;
    if ((x = all.match(/^(?:wertpapierbezeichnung|berechtigtes wertpapier|bezeichnung|gattungsbezeichnung)\s*:?\s+(?!isin|wkn)(.{3,})$/im))) name = clean(x[1]);
    const at = isin ? lines.findIndex(l => l.includes(isin)) : -1;
    if (!name && at >= 0) { name = clean(lines[at].replace(/^.*isin[: ]+(?=[A-Z]{2}[A-Z0-9]{9}\d)/i, "")); for (let k = at - 1; (name.length < 3 || generic.test(name)) && k >= Math.max(0, at - 4); k--) if (new RegExp(`\\d\\s*(Stk|Stück|Pcs)|^(kauf|verkauf|st(ü|.)ck)\\s`, "i").test(lines[k])) name = clean(lines[k]); }
    if ((name.length < 3 || generic.test(name)) && at > 0 && !generic.test(clean(lines[at - 1])) && !/betrag|amount/i.test(lines[at - 1])) name = clean(lines[at - 1]);
    if (name.length < 3 || generic.test(name)) name = isin;
    const cls = /\betf\b|ucits|etc\b/i.test(name + " " + (lines[at - 1] || "")) ? "ETF" : /anleihe|bond/i.test(name) ? "Anleihe" : "Aktie";
    if (/^(EUR|USD)\s[\d.]+,\d\d\s/.test(lines[at] || "")) return bad("Anleihen mit Nennwert werden nicht unterstützt.");
    return { type, date, isin, name: name.slice(0, 120), shares: type === "dividend" ? 0 : shares, price, amount: type === "dividend" ? amount : 0, fee, tax, net, cls, hints, held: shares };
  }

  // PDF-Textstücke {str, x, y, w} zu Zeilen zusammensetzen
  function toLines(items) {
    const rows = [];
    for (const t of items.filter(t => t.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x)) { const r = rows.at(-1); if (r && Math.abs(r.y - t.y) < 3) r.t.push(t); else rows.push({ y: t.y, t: [t] }); }
    return rows.map(r => { let s = "", end = null; for (const t of r.t.sort((a, b) => a.x - b.x)) { if (end !== null && t.x - end > 1) s += " "; s += t.str; end = t.x + t.w; } return s; }).join("\n");
  }
  root.Broker = { parseDoc, toLines, money, num, isinOk };
  if (typeof module !== "undefined") module.exports = root.Broker;
})(typeof window !== "undefined" ? window : globalThis);
