"""Baut ../wertpapiere.js aus der FinanceDatabase (MIT, https://github.com/JerBouma/FinanceDatabase).
Aufruf: python3 verzeichnis.py <Pfad zum geklonten Repo>
Enthalten sind Aktien und ETFs, die an einer deutschen Börse gelistet sind."""
import collections, csv, glob, json, os, re, sys

csv.field_size_limit(10**9)
QUELLE = sys.argv[1]
DEUTSCH = ["GER", "FRA", "STU", "MUN", "BER", "DUS", "HAM", "HAN"]
HEIMAT = ["NMS", "NYQ", "NGM", "NCM", "ASE", "PCX", "PAR", "AMS", "MCE", "EBS", "LSE", "VIE", "STO", "CPH", "HEL", "OSL", "TOR", "JPX", "HKG"]
SEKTOR = {"Industrials": "Industrie", "Materials": "Grundstoffe", "Financials": "Finanzen", "Information Technology": "Technologie", "Health Care": "Gesundheit",
          "Consumer Discretionary": "Zyklischer Konsum", "Consumer Staples": "Basiskonsum", "Communication Services": "Kommunikation", "Real Estate": "Immobilien", "Energy": "Energie", "Utilities": "Versorger"}
LAND = {"United States": "USA", "Canada": "Kanada", "United Kingdom": "Großbritannien", "Japan": "Japan", "Germany": "Deutschland", "China": "China", "Australia": "Australien", "Hong Kong": "Hongkong", "France": "Frankreich",
        "Sweden": "Schweden", "Italy": "Italien", "Norway": "Norwegen", "Poland": "Polen", "Indonesia": "Indonesien", "Spain": "Spanien", "Netherlands": "Niederlande", "Singapore": "Singapur", "Switzerland": "Schweiz", "Finland": "Finnland",
        "Thailand": "Thailand", "Denmark": "Dänemark", "South Africa": "Südafrika", "Belgium": "Belgien", "Ireland": "Irland", "Austria": "Österreich", "Luxembourg": "Luxemburg", "Israel": "Israel", "Greece": "Griechenland", "Brazil": "Brasilien",
        "Mexico": "Mexiko", "Portugal": "Portugal", "New Zealand": "Neuseeland", "India": "Indien", "Taiwan": "Taiwan", "Argentina": "Argentinien", "South Korea": "Südkorea", "Turkey": "Türkei", "Chile": "Chile", "Hungary": "Ungarn", "Czech Republic": "Tschechien"}

# Region eines ETF steht nicht in den Daten und wird am Namen erkannt; ohne klaren Hinweis bleibt sie leer
REGION = [(r"\bex[- ](usa?|europe|japan|emu)\b", ""), (r"emerging|schwellenl|\bEM\b|\bBRIC", "Schwellenländer"), (r"€ govt|euro government|euro ?stoxx|eurozone|\bEMU\b|euro area", "Eurozone"),
          (r"\bDAX|\bMDAX|\bTecDAX|\bSDAX|germany|deutschland", "Deutschland"), (r"china|\bCSI ?\d|\bA50\b|hang seng tech", "China"), (r"japan|nikkei|topix", "Japan"), (r"\bindia|nifty", "Indien"),
          (r"korea", "Südkorea"), (r"taiwan", "Taiwan"), (r"brazil", "Brasilien"), (r"switzerland|swiss|\bSMI\b|\bSLI\b|\bSPI\b", "Schweiz"), (r"france|\bCAC\b", "Frankreich"), (r"\bitaly|FTSE MIB", "Italien"), (r"spain|\bIBEX", "Spanien"),
          (r"austria|\bATX\b", "Österreich"), (r"canada", "Kanada"), (r"australia", "Australien"), (r"FTSE 100\b|FTSE 250|united kingdom|\bMSCI UK\b|\bUK (gilt|equit|divid)", "Großbritannien"),
          (r"latin america", "Lateinamerika"), (r"asia|pacific", "Asien-Pazifik"), (r"north america", "Nordamerika"), (r"europe|stoxx 600|nordic", "Europa"),
          (r"s&p ?(500|400|600|midcap|smallcap)|nasdaq[- ]?(100|composite)|\bUSA?\b|dow jones ind|russell|treasury", "USA"), (r"\bACWI\b|\bAC world\b|all country|all[- ]?world|\bworld\b|global|international", "Welt")]


def isin_ok(s):
    if not re.fullmatch(r"[A-Z]{2}[A-Z0-9]{9}\d", s):
        return False
    z = "".join(str(int(c, 36)) for c in s)
    return sum(int(d) if i % 2 == 0 else sum(divmod(2 * int(d), 10)) for i, d in enumerate(reversed(z))) % 10 == 0


def rang(liste, r):
    return liste.index(r["exchange"]) if r["exchange"] in liste else 99


out = {}
for art in ("equities", "etfs"):
    je = collections.defaultdict(list)
    for f in sorted(glob.glob(os.path.join(QUELLE, "database", art, "*.csv"))):
        with open(f, encoding="utf-8", newline="") as fh:
            for r in csv.DictReader(fh):
                if r["delisted"] != "True" and r["name"] and isin_ok(r["isin"]):
                    je[r["isin"]].append(r)
    for isin, rs in je.items():
        d = sorted((r for r in rs if r["exchange"] in DEUTSCH), key=lambda r: rang(DEUTSCH, r))
        if not d or isin in out:
            continue
        name = re.sub(r"\s+", " ", re.sub(r"\s*\(publ\)", "", d[0]["name"])).strip()[:120]
        h = sorted((r for r in rs if r["exchange"] in HEIMAT), key=lambda r: rang(HEIMAT, r))
        # Erst das deutsche Kürzel (oder "-"), dann das der Heimatbörse
        kurz = lambda r: r["symbol"].split(".")[0]
        kuerzel = [next((kurz(r) for r in d if len(kurz(r)) < 8), "-")]
        kuerzel += [kurz(r) for r in h[:1] if len(kurz(r)) < 8 and kurz(r) not in kuerzel]
        if art == "equities":
            cls, region = "Aktie", LAND.get(d[0]["country"], "")
            rg = {"Mega Cap": 9, "Large Cap": 7, "Mid Cap": 4, "Small Cap": 2}.get(d[0]["market_cap"], 0)
            if isin[:2] == "US" and region not in ("USA", "") and d[0]["country"] != "United States":
                name, rg = f"{name} (ADR)", 0
            sektor = next((SEKTOR[r["sector"]] for r in d + rs if r["sector"] in SEKTOR), "")
        else:
            g, rg = d[0]["category_group"], min(9, len(rs) // 2)
            cls = "Rohstoff" if g == "Commodities" or re.search(r"\bETC\b", name) else "ETF"
            sektor = {"Equities": "Gemischt", "Fixed Income": "Anleihen", "Commodities": "Rohstoffe", "Cash": "Geldmarkt"}.get(g, SEKTOR.get(g, ""))
            if cls == "Rohstoff":
                sektor = "Rohstoffe"
            if g in SEKTOR and re.search(r"nasdaq[- ]?100|s&p 500(?! \w+ sector)", name, re.I) and not re.search(r"sector|biotech|health|energy|financ|util", name, re.I):
                sektor = "Gemischt"
            region = "" if cls == "Rohstoff" else next((v for p, v in REGION if re.search(p, name, re.I if not p.startswith(r"\bEM\b") else 0)), "")
        out[isin] = [isin, name, " ".join(kuerzel), cls, sektor, region, rg]

S = sorted({v[4] for v in out.values()}); R = sorted({v[5] for v in out.values()}); K = ["Aktie", "ETF", "Rohstoff"]
zeilen = ["\t".join([v[0], v[1].replace("\t", " "), v[2], str(K.index(v[3])), str(S.index(v[4])), str(R.index(v[5])), str(v[6])]) for v in sorted(out.values(), key=lambda v: v[1].lower())]
ziel = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "wertpapiere.js")
with open(ziel, "w", encoding="utf-8") as fh:
    fh.write("/* Wertpapierverzeichnis aus der FinanceDatabase, Copyright (c) 2023 Jeroen Bouma, MIT-Lizenz: siehe vendor/financedatabase-LICENSE.txt.\n   Erzeugt mit kurse/verzeichnis.py, nicht von Hand ändern. */\n")
    fh.write("window.WERTPAPIERE = " + json.dumps({"klassen": K, "sektoren": S, "regionen": R, "zeilen": "\n".join(zeilen)}, ensure_ascii=False, separators=(",", ":")) + ";\n")
c = collections.Counter(v[3] for v in out.values())
print(dict(c), "ohne Sektor", sum(not v[4] for v in out.values()), "ohne Region", collections.Counter(v[3] for v in out.values() if not v[5]))
if len(sys.argv) > 2:
    import random; random.seed(3)
    for v in random.sample([x for x in out.values() if x[3] == "ETF"], 45): print(v[1], "|", v[2], "|", v[4], "|", v[5])
    for i in ("US0378331005", "DE0007164600", "IE00B4L5Y983", "IE00BK5BQT80", "CH0038863350", "IE00B5BMR087", "DE000A0S9GB0", "KYG9830T1067", "US02079K3059"): print(out.get(i))
