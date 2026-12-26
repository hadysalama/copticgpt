"""Publish private, text-free reports from the last matching Pinecone ID check."""
import argparse
import csv
import hashlib
import json
import os
import re
import sqlite3
import tempfile
from contextlib import closing
from datetime import datetime, timezone
from textwrap import wrap

import xlsxwriter
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / ".local"
OUT = ROOT / "manifest"
COPTIC_READER = "https://www.copticreader.org/index.html"
TADROS, FEKRY, LAMEI = "Fr. Tadros Y. Malaty", "Fr. Antonios Fekry", "Fr. Dawood Lamei"
MODERN = (TADROS, FEKRY, LAMEI)
ECF = "ECF · Commentaries and biblical homilies"
PATRISTICS = "ECF · Other early Christian texts"
POPE = "Pope Shenouda III"
SPIRITUAL = "Spiritual books"

# The first shelf is the sole direct Coptic Reader extract. Several independently
# published editions cover related subjects. A rite inside a book has no separate ID.
REFERENCES = {
    "Sunday Midnight Praises · Coptic Reader": ("Coptic Reader", "Coptic Reader v3.9", "English column assembled for 20 September 2026. Includes selected psalies."),
    "The Divine Liturgy of St. Basil": ("Liturgies", "CopticChurch.net", "Fr. Abraam D. Sleman, reference book with commentary."),
    "The Divine Liturgy of St. Gregory": ("Liturgies", "Sydney, 1999", "Pope Shenouda III Coptic Orthodox Theological College."),
    "The Divine Liturgy of St. Cyril": ("Liturgies", "St. Mark’s, Jersey City", "Liturgy of St. Mark, commonly called the Liturgy of St. Cyril."),
    "Holy Psalmody · St. Takla": ("Psalmody", "St. Takla", "English selections from the Midnight Praise."),
    "The Holy Psalmody · St. Mary, Lynnwood, 1997 (English and Arabic OCR)": ("Psalmody", "", ""),
    "The Agpeya · Book of Hours": ("Agbeya / Agpeya", "St. Mary’s, Kitchener", "First preliminary printing, September 2008."),
    "Hymns Book": ("Melodies and hymns", "", "St. Mary and St. Mark, Edmonton."),
    "Praise and Worship Songs": ("Melodies and hymns", "CopticGPT references", "Songbook extracted from slides. Mostly English with some Arabic."),
    "The Service of the Deacon · Diocese of Sydney": ("Clergy and ceremonies", "", "Incense pp. 9–108, Communion hymns 237–286, betrothal 356–364, matrimony 365–391, glorification 470–503."),
    "Coptic Synaxarium": ("Synaxarion", "CopticGPT references", "Lives of the saints and commemorations."),
    "The Orthodox Study Bible · English": ("Orthodox Study Bible", "St. Athanasius Academy, 2008", "OSB text and notes, indexed as one source. Verify print page numbers separately."),
}
SHELVES = list(dict.fromkeys(r[0] for r in REFERENCES.values())) + list(MODERN) + [ECF, PATRISTICS, POPE, SPIRITUAL, "Other sources"]

# References are zero-based positions in REFERENCES. Missing headings are kept
# outside the verified source list. The published Index is a navigation feature.
COVERAGE = [
    ("Liturgies", "Basil, Gregory, Cyril", "Other editions", [1,2,3,9], "Three individual books plus the Sydney deacon’s service book."),
    ("Liturgies", "Offering of incense", "Within a book", [9], "PDF pp. 9–108 include doxologies."),
    ("Psalmody", "Holy Psalmody", "Partial", [0,4,5], "English Sunday Midnight Praises from Coptic Reader. Two additional editions cover other selections."),
    ("Psalmody", "Praises and psalies", "Within a book", [0], "Sunday sequence only. Includes Adam and Watos psalies."),
    ("Agbeya", "Book of Hours and selected prayers", "Other edition", [6,9], "Kitchener translation. The Sydney book includes the Third and Sixth Hours on pp. 109–129."),
    ("Melodies", "Distribution melodies", "Related material", [9,7,8], "Holy Communion hymns on pp. 237–286 and two songbooks. No dedicated Coptic Reader Melodies edition verified."),
    ("Clergy", "Clergy services", "Related material", [9], "Service of the Deacon. No separate clergy manual or ordination service verified."),
    ("Special ceremonies", "Baptism", "No service verified", [], "Books discussing baptism are separate from a baptismal service."),
    ("Special ceremonies", "Betrothal and crowning", "Within a book", [9], "Rite of Betrothal on pp. 356–364 and Rite of Matrimony on pp. 365–391."),
    ("Special ceremonies", "Unction", "No service verified", [], ""),
    ("Special ceremonies", "Veneration", "Within a book", [9], "Glorification on pp. 470–503 includes venerations on pp. 487–497."),
    ("Special ceremonies", "Funerals", "No service verified", [], ""),
    ("Special ceremonies", "Consecrations", "No service verified", [], ""),
    ("Special ceremonies", "Prostration prayers", "No service verified", [], ""),
    ("Special ceremonies", "Holy Pascha", "Related material", ["Fr. Antonios Fekry · Holy Pascha Readings (Arabic) · St. Mina"], "Commentary collection. Full service book unverified."),
    ("Special ceremonies", "Liturgy of the Waters (Lakkan)", "No service verified", [], ""),
    ("Readings", "Katameros", "Related material", ["Fr. Antonios Fekry · Sunday Readings (Arabic) · St. Mina", "Fr. Antonios Fekry · Weekday Readings (Arabic) · St. Mina"], "Reading commentaries. No complete lectionary verified."),
    ("Readings", "Synaxarion", "Other edition", [10], "Coptic Synaxarium in English."),
    ("Readings", "Antiphonary", "No book verified", [], ""),
    ("Bible", "Scripture and Deuterocanon", "Other edition", [11], "English OSB with study notes."),
    ("Bible", "Coptic New Testament", "No book verified", [], "No dedicated Coptic New Testament edition verified."),
    ("Index", "Coptic Reader index", "Navigation", [], "The app’s navigation index is outside the book count."),
]

# A title-level subject guide, not a claim of chapter or verse completeness.
BIBLE = ("Genesis|Exodus|Leviticus|Numbers|Deuteronomy|Joshua|Judges|Ruth|1 Samuel|2 Samuel|1 Kings|2 Kings|"
         "1 Chronicles|2 Chronicles|Ezra|Nehemiah|Tobit|Judith|Esther|1 Maccabees|2 Maccabees|Job|Psalms|"
         "Proverbs|Ecclesiastes|Song of Songs|Wisdom of Solomon|Sirach|Isaiah|Jeremiah|Lamentations|Baruch|"
         "Ezekiel|Daniel|Hosea|Joel|Amos|Obadiah|Jonah|Micah|Nahum|Habakkuk|Zephaniah|Haggai|Zechariah|"
         "Malachi|Matthew|Mark|Luke|John|Acts|Romans|1 Corinthians|2 Corinthians|Galatians|Ephesians|"
         "Philippians|Colossians|1 Thessalonians|2 Thessalonians|1 Timothy|2 Timothy|Titus|Philemon|Hebrews|"
         "James|1 Peter|2 Peter|1 John|2 John|3 John|Jude|Revelation").split("|")

def subject(title, collection):
    if collection in MODERN:
        work = title.split(" · ")[1].replace(" (Arabic)", "")
        if work == "1 John 2 John 3 John":
            return "1 John, 2 John, 3 John"
        work = re.sub(r" (?:p(?:art )?|v)\d+$| Intro$", "", work)
        return {"Zachariah":"Zechariah", "Wisdom":"Wisdom of Solomon",
                "Christ in the Book of Jonah":"Jonah"}.get(work, work)
    if collection != "Church Fathers" and not title.startswith("St. John Chrysostom · Commentary"):
        return ""
    work = title.split(" · ")[1]
    # Include biblical expositions, homilies and fragments, keeping apologetics,
    # ecclesiastical histories and letters on a separate shelf.
    topics = {
        "Genesis": ("Hexæmeron", "On the Creation of the World", "On the Making of Man"),
        "Ecclesiastes": ("Metaphrase of the Book of Ecclesiastes",),
        "Psalms": ("Expositions on the Book of Psalms", "Homilies on Psalms"),
        "Matthew": ("Matthew", "Matt. xxvi", "Sermon on the Mount"),
        "Luke": ("Commentary on Luke", "On Luke x.", "The Rich Man and Lazarus", "The Unjust Steward"),
        "1 John": ("First Epistle of John",),
        "Revelation": ("Commentary on the Apocalypse",),
        "John": ("Commentary on John", "Commentary on Saint John", "Gospel of John", "Gospel of St. John", "Gospel According to St. John"),
        "Acts": ("Commentary on the Acts of the Apostles",),
        "Romans": ("Paul's Epistle to the Romans", "Rom. xii."),
        "1 Corinthians": ("Homilies on First Corinthians",),
        "2 Corinthians": ("Homilies on Second Corinthians",),
        "1 Thessalonians": ("Homilies on First Thessalonians",),
        "Hebrews": ("Epistle to the Hebrews",),
        "Gospels": ("Harmony of the Gospels", "Homily on the Paralytic"),
        "New Testament": ("Sermons on Selected Lessons",),
        "Various": ("Exegetical Fragments",),
    }
    for topic, markers in topics.items():
        if any(marker in work for marker in markers):
            return topic
    for book in BIBLE:
        if work in ("Homilies on " + book, "Commentary on " + book):
            return book
    return ""


SOURCE_COLUMNS = {
    "title": "Title", "shelf": "Shelf", "language": "Language",
    "passages": "Passages", "records": "Records", "locations": "Locations",
    "subject": "Bible book or topic", "source": "Source", "extent": "Original extent",
    "collection": "Collection", "notes": "Edition and reading notes",
}
COMPARISON = ["Malaty EN", "Malaty AR", "Fekry AR", "Lamei AR", "ECF EN"]
BIBLE_COLUMNS = ["Book", *COMPARISON, "Notes"]
COVERAGE_COLUMNS = ["Heading", "Item", "Coverage", "Verified sources", "Scope and limitations"]
OUTSIDE_COLUMNS = ["Title", "Status", "Collection", "Language", "Source", "Extent", "Notes"]
OFFLINE_COLUMNS = ["Title", "Availability", "Shelf", "Passages", "Records", "Locations"]
GROUP_ORDER = [
    "No service verified", "No book verified", "Related material", "Partial",
    "Within a book", "Other edition", "Other editions", "Navigation",
]
NAVY, BLUE, GOLD, TEXT = "#0A2B60", "#0B4DA5", "#91620B", "#233755"
PALE, CREAM = "#F1F5FC", "#FFF4D8"


def verified_sources():
    receipt = json.loads((ROOT / "all.verified.json").read_text(encoding="utf-8"))
    with (ROOT / "library-inventory.csv").open(encoding="utf-8-sig") as stream:
        inventory = list(csv.DictReader(stream))
    catalog = {row["Title"]: row for row in inventory}
    if len(catalog) != len(inventory):
        raise ValueError("Ambiguous inventory. Expected one row per title.")
    if receipt["missing"] or receipt["unexpected"]:
        raise ValueError("Use a successful verification receipt.")
    entries = receipt.pop("entries")
    ids, titles = set(), set()
    sources = []
    for entry in entries:
        title = entry["title"]
        if title in titles or title not in catalog:
            raise ValueError("Missing or repeated verified title: " + title)
        titles.add(title)
        item = catalog[title]
        c = item["Collection"]
        topic = subject(title, c)
        source = item["Source"]
        language = item["Language"]
        notes = item["Notes"]
        if title in REFERENCES:
            shelf, publisher, note = REFERENCES[title]
            source = publisher or source
            notes = " ".join(filter(None, (note, notes)))
            # The reference editions have been checked separately where the
            # inventory omits language. Preserve explicit multilingual labels.
            if language == "Unspecified":
                language = "English + Arabic" if title == "Praise and Worship Songs" else "English"
        elif c == "Church Fathers" or title.startswith("St. John Chrysostom · Commentary"):
            shelf = ECF if topic else PATRISTICS
        else:
            shelf = c if c in SHELVES else "Other sources"

        groups = []
        locations = []
        for g in entry["groups"]:
            if not g["id"] or g["id"] in ids or not g["locations"]:
                raise ValueError("Duplicate or incomplete Pinecone record in " + title)
            ids.add(g["id"])
            locations.extend(g["locations"])
            groups.append({"id": g["id"], "locations": g["locations"]})
        if not groups:
            raise ValueError("Empty verified source: " + title)
        sources.append(dict(
            title=title, shelf=shelf, language=language, subject=topic,
            collection=c, source=source, extent=item["Extent"], notes=notes,
            records=len(groups), passages=len(locations), locations=len(set(locations)),
            groups=groups,
        ))
    actual = (len(titles), len(ids), sum(s["passages"] for s in sources))
    expected = (receipt["sources"], receipt["remote"], receipt["passages"])
    if actual != expected:
        raise ValueError(f"Verification mismatch. Found {actual}, expected {expected}.")
    sources.sort(key=lambda s: (SHELVES.index(s["shelf"]), s["title"].casefold()))
    outside = sorted((r for r in inventory if r["Title"] not in titles),
                     key=lambda r: (r["Status"], r["Title"].casefold()))
    return receipt, sources, outside


def offline_titles(store, sources):
    """Match the read-only desktop catalog to the receipt without selecting book text."""
    home = store.resolve(strict=True)
    file = home / "library.sqlite"
    if (not home.is_dir() or home.stat().st_mode & 0o077 or file.is_symlink() or
            not file.is_file() or (hasattr(os, "getuid") and home.stat().st_uid != os.getuid())):
        raise ValueError("Choose the private directory containing the offline snapshot.")
    cloud = {s["title"]: s for s in sources}
    seen, counts, passages, places = set(), Counter(), Counter(), {}
    fingerprint = hashlib.sha256()
    with closing(sqlite3.connect(file.as_uri() + "?mode=ro", uri=True)) as db:
        db.execute("PRAGMA trusted_schema=OFF")
        db.execute("BEGIN")
        header = db.execute("SELECT format,titles,records,passages,digest FROM snapshot").fetchall()
        for seq, key, title, raw in db.execute("SELECT seq,id,title,locations FROM docs ORDER BY seq"):
            loc = json.loads(raw)
            if (seq != len(seen) + 1 or not isinstance(key, str) or not key or key in seen or
                    not isinstance(title, str) or not title.strip() or len(title) > 450 or
                    not isinstance(loc, list) or not 1 <= len(loc) <= 5 or
                    not all(isinstance(label, str) and label for label in loc)):
                raise ValueError("Invalid offline group metadata.")
            if title in cloud:
                groups = cloud[title]["groups"]
                i = counts[title]
                if i >= len(groups) or groups[i] != {"id": key, "locations": loc}:
                    raise ValueError("Offline record or location differs from the Pinecone receipt.")
            seen.add(key)
            fingerprint.update((key + "\n").encode())
            counts[title] += 1
            passages[title] += len(loc)
            places.setdefault(title, set()).update(loc)
    if not counts or header != [("epignosis-library-v1", len(counts), len(seen),
                                  sum(passages.values()), fingerprint.hexdigest())]:
        raise ValueError("Offline totals or fingerprint changed.")
    if any(counts[s["title"]] != s["records"] for s in sources):
        raise ValueError("The offline snapshot does not include every verified group.")
    private = set(counts) - cloud.keys()
    if private:
        supplements = json.loads((ROOT / "offline-additions.json").read_text(encoding="utf-8"))
        if len(supplements) != len(private) or {e["title"] for e in supplements} != private:
            raise ValueError("Unexpected private titles. Check the offline additions manifest.")
    rows = []
    for name in [*sorted(private, key=str.casefold), *cloud]:
        location = "Offline only" if name in private else "Pinecone and offline"
        shelf = cloud[name]["shelf"] if name in cloud else "Private editions"
        rows.append([name, location, shelf, passages[name], counts[name], len(places[name])])
    return rows


def commentary(sources):
    hits = {b: Counter() for b in BIBLE}
    by_author = {(TADROS,"English"): 0, (TADROS,"Arabic"): 1, (FEKRY,"Arabic"): 2,
                 (LAMEI,"Arabic"): 3, (ECF,"English"): 4}
    for s in sources:
        key = (s["shelf"], s["language"])
        if key not in by_author:
            continue
        for book in s["subject"].split(", "):
            if book in hits:
                hits[book][COMPARISON[by_author[key]]] += 1
    rows = []
    for book in BIBLE:
        notes = []
        if book in ("Matthew", "Mark", "Luke", "John"):
            notes.append("Fekry’s four Gospel volumes are indexed together by topic. No individual Gospel assignment verified.")
        if book in ("1 John", "2 John", "3 John"):
            notes.append("Malaty’s combined volume covers the three letters. Count it once in source totals.")
        if book == "Jonah":
            notes.append("Malaty includes a separate study of Christ in Jonah.")
        if not hits[book][COMPARISON[0]]:
            notes.append("No English Malaty title verified.")
        rows.append([book, *(hits[book][k] for k in COMPARISON), " ".join(notes)])
    return rows


def reader_coverage(sources):
    titles = {s["title"] for s in sources}
    refs = list(REFERENCES)
    rows = []
    for heading, item, status, links, note in COVERAGE:
        names = [refs[i] if isinstance(i, int) else i for i in links]
        missing = set(names) - titles
        if missing:
            raise ValueError(f"Review Coptic Reader coverage. Missing evidence for {item}: {missing}")
        rows.append([heading, item, status, "\n".join(names), note])
    return sorted(rows, key=lambda r: GROUP_ORDER.index(r[2]))


def summarize(sources, key):
    for label in dict.fromkeys(s[key] for s in sources):
        matches = [s for s in sources if s[key] == label]
        yield [label, len(matches), sum(r["passages"] for r in matches),
               sum(r["records"] for r in matches)]


def workbook(path, audit, sources, outside, books, coverage, timestamp, offline=None):
    wb = xlsxwriter.Workbook(str(path), {"strings_to_urls": False, "strings_to_formulas": False})
    wb.set_properties({"title": "Epignosis library manifest", "author": "Epignosis"})
    def fmt(bg, fg=TEXT, size=11, bold=False, **kw):
        return wb.add_format({"font_name":"Calibri", "font_size":size,
                              "font_color":fg, "bg_color":bg, "bold":bold,
                              "valign":"vcenter", **kw})
    title = fmt(NAVY, "#FFFFFF", 21, True, indent=1)
    label = fmt(CREAM, GOLD, 11, True, indent=1, text_wrap=True)
    head = fmt(BLUE, "#FFFFFF", 11, True, indent=1)
    small = fmt(PALE, TEXT, 11, text_wrap=True, indent=1)
    link = fmt(PALE, BLUE, 11, True, underline=1, indent=1)
    alert = fmt(CREAM, GOLD, 11, True, indent=1, text_wrap=True)
    value = fmt(NAVY, "#FFDA86", 19, True, num_format="#,##0", indent=1)
    body = {}
    for stripe, color in enumerate(("#FFFFFF", PALE)):
        body[stripe, "text"] = fmt(color, indent=1, text_wrap=True)
        body[stripe, "key"] = fmt(color, NAVY, 11, True, indent=1, text_wrap=True)
        body[stripe, "n"] = fmt(color, BLUE, 11, True, indent=1, num_format="#,##0")
    def sheet(name, width, description, widths, accent=BLUE):
        ws = wb.add_worksheet(name)
        ws.hide_gridlines(2)
        ws.set_tab_color(accent)
        ws.set_zoom(85)
        ws.set_landscape()
        ws.fit_to_pages(1, 0)
        ws.set_paper(8)
        ws.set_margins(.32,.32,.55,.55)
        ws.set_footer("&LEpignosis    /    Private library&R&A    ·    &P of &N")
        for i,w in enumerate(widths):
            ws.set_column(i,i,w)
        ws.merge_range(0,0,0,len(widths)-1, width, title)
        ws.set_row(0,43)
        ws.merge_range(1,0,1,len(widths)-1,description,label)
        ws.set_row(1,38)
        return ws

    def table(name, caption, desc, headers, rows, widths, warning=None):
        ws = sheet(name, caption, desc, widths, GOLD if warning else BLUE)
        ws.write_row(2,0,headers,head)
        ws.set_row(2,28)
        ws.freeze_panes(3,1)
        ws.repeat_rows(0,2)
        ws.repeat_columns(0)
        if rows:
            ws.autofilter(2,0,len(rows)+2,len(headers)-1)
        for i,row in enumerate(rows):
            lines = 1
            for j,cell in enumerate(row):
                numeric = isinstance(cell,int)
                style = body[i%2, "n" if numeric else "text" if j else "key"]
                if warning and warning(j, cell):
                    style = alert
                ws.write(i+3,j,cell,style)
                if not numeric:
                    lines = max(lines,sum(max(1,len(wrap(t, int(widths[j]*.85)-4)))
                                          for t in str(cell).split("\n")))
            ws.set_row(i+3,min(405, 17*lines+10))
        return ws

    summary = sheet("Overview", "Epignosis   /   Library manifest",
                    f"PRIVATE     •     Verified {timestamp}     •     Pinecone    {audit['index']}    /    {audit['namespace']}",
                    [49,19,19,19,21,23], NAVY)
    summary.set_zoom(95)
    summary.fit_to_pages(1,1)
    summary.set_portrait()
    labels = ["Verified sources", "Passages", "Pinecone records", "Missing IDs", "Extra IDs", "Outside audit"]
    summary.write_row(3,0,labels,head)
    summary.set_row(3,27)
    summary.write_row(4,0,[len(sources),audit["passages"],audit["remote"],
                           audit["missing"],audit["unexpected"],len(outside)], value)
    summary.set_row(4,37)
    links = [("Sources","Browse verified sources"),("Bible","73 books"),("Coptic Reader","Rites and gaps"),("Outside audit","Other titles")]
    for i, (tab,text) in enumerate(links):
        summary.write_url(6,i,f"internal:'{tab}'!A1",link,text)
    summary.merge_range(6,4,6,5,"",link)
    summary.write_url(6,4,COPTIC_READER,link,"Coptic Reader headings ↗")
    summary.set_row(6,27)
    row = 8
    if offline:
        summary.write_row(row, 0, ["Library", "Sources", "Passages", "Records"], head)
        summary.merge_range(row, 4, row, 5, "Availability", head)
        summary.set_row(row, 25)
        row += 1
        for caption, subset, note in [
            ("Full offline library", offline, "Includes all hosted titles"),
            ("Offline only", [r for r in offline if r[1] == "Offline only"], "Excluded from Pinecone"),
        ]:
            summary.write_url(row, 0, "internal:'Offline'!A1", link, caption)
            totals = [len(subset), sum(r[3] for r in subset), sum(r[4] for r in subset)]
            summary.write_row(row, 1, totals, body[row%2, "n"])
            summary.merge_range(row, 4, row, 5, note, small)
            summary.set_row(row, 24)
            row += 1
        row += 1
    for group,caption in [("shelf","Shelf"), ("language","Language")]:
        summary.write_row(row,0,[caption, "Sources", "Passages", "Records"],head)
        summary.merge_range(row,4,row,5,"Share of records",head)
        summary.set_row(row,24)
        row += 1
        start = row
        pct = fmt("#FFFFFF",NAVY,11,True,num_format="0.0%",indent=1)
        for name,n,total,records in summarize(sources,group):
            summary.write(row,0,name,body[row%2,"key"])
            summary.write_row(row,1,[n,total,records],body[row%2,"n"])
            summary.merge_range(row,4,row,5,records/audit["remote"],pct)
            summary.set_row(row,22)
            row += 1
        summary.conditional_format(start,4,row-1,4,{"type":"data_bar","bar_color":"#F0BF5D",
            "min_type":"num","min_value":0,"max_type":"num","max_value":1})
        row += 1
    for text in [
        "One source is one distinct verified title. Separate volumes or editions may count individually. A Pinecone record contains up to five passages.",
        "The audit compares unique record IDs. It does not test OCR quality, chapter completeness or publication rights. The outside audit sheet lists separate inventory items.",
        "ECF means early Christian writings. The Bible comparison includes commentary, homilies and fragments. It counts a combined volume against each book named.",
    ]:
        summary.merge_range(row,0,row,5,text,small)
        summary.set_row(row,33)
        row += 1
    table("Sources", "Verified sources", f"Verified {timestamp}. Filter by shelf or language. Locations count distinct page or section labels within each source.",
          list(SOURCE_COLUMNS.values()), [[s[k] for k in SOURCE_COLUMNS] for s in sources],
          [56,34,23,16,15,16,27,33,22,26,58])
    table("Bible", "Bible commentary   /   73 books",
          "Cells count verified titles, including volumes and fragments. EN = English. AR = Arabic. ECF = early Christian writings. Zero means no title mapped individually to that book.",
          BIBLE_COLUMNS,books,[25,17,17,17,17,17,61],lambda i,v: i in (1,2) and v==0)
    table("Coptic Reader","Coptic Reader   /   Coverage and gaps",
          "Unverified services and books appear first. Only the Sunday Midnight Praises extract comes directly from Coptic Reader. Other editions can differ.",
          COVERAGE_COLUMNS,coverage,[23,34,28,54,61],lambda i,v:i==2 and str(v).startswith("No "))
    table("Outside audit","Outside the verified snapshot",
          "Inventory only. Excluded from all verified counts. Prepared titles may be awaiting the next ID check. Gaps refer to a missing edition.",
          OUTSIDE_COLUMNS,[[item[k] for k in OUTSIDE_COLUMNS] for item in outside],
          [54,18,27,21,35,18,53],lambda i,v:i==1)
    if offline:
        table("Offline", "Private offline library",
              "The offline copy includes the hosted sources. Filter Availability to see the additional personal editions. These count only toward the offline totals.",
              OFFLINE_COLUMNS, offline, [67, 29, 37, 16, 16, 16])
    wb.close()


def write_csv(path, columns, rows):
    def safe(value):
        # Spreadsheet clients may interpret a title as a formula.
        if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
            return "'" + value
        return value
    with path.open("w", encoding="utf-8-sig", newline="") as stream:
        writer = csv.writer(stream)
        writer.writerow(columns)
        writer.writerows([safe(v) for v in row] for row in rows)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--offline-store", type=Path, help="Compare a private library.sqlite snapshot with the hosted receipt")
    args = parser.parse_args()
    audit, sources, outside = verified_sources()
    offline = offline_titles(args.offline_store, sources) if args.offline_store else None
    output = ROOT / "manifest-offline" if offline else OUT
    timestamp = datetime.fromisoformat(audit["verifiedAt"].replace("Z","+00:00")).astimezone(
        timezone.utc).strftime("%d %b %Y  %H:%M:%S UTC")
    books, coverage = commentary(sources), reader_coverage(sources)
    if len(set(BIBLE)) != 73 or len(books) != 73:
        raise ValueError("Expected a 73-book comparison.")
    catalog = [[s[k] for k in SOURCE_COLUMNS] for s in sources]
    extra = [[r[k] for k in OUTSIDE_COLUMNS] for r in outside]
    tables = {
        "Library": [list(SOURCE_COLUMNS.values()), catalog],
        "Bible": [BIBLE_COLUMNS, books],
        "Coptic Reader": [COVERAGE_COLUMNS, coverage],
        "Outside audit": [OUTSIDE_COLUMNS, extra],
    }
    if offline:
        tables["Offline"] = [OFFLINE_COLUMNS, offline]
    output.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.TemporaryDirectory(dir=output) as tmp:
        folder = Path(tmp)
        workbook(folder / "Library.xlsx", audit, sources, outside, books, coverage, timestamp, offline)
        for name,(headers,rows) in tables.items():
            write_csv(folder/(name+".csv"), headers, rows)
        data = dict(audit=audit, entries=sources, readerHeadings=COPTIC_READER,
                    readerCoverage=[dict(zip(COVERAGE_COLUMNS,row)) for row in coverage],
                    commentary=[dict(zip(BIBLE_COLUMNS,row)) for row in books],outsideAudit=outside)
        if offline:
            data["offline"] = [dict(zip(OFFLINE_COLUMNS, row)) for row in offline]
        (folder / "Library.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",",":")), encoding="utf-8")
        compact = json.dumps(dict(audit=audit,timestamp=timestamp,tables=tables), ensure_ascii=False).replace("<",r"\u003c")
        page = Path(__file__).with_suffix(".html").read_text(encoding="utf-8").replace("__METADATA__",compact)
        (folder / "Library.html").write_text(page, encoding="utf-8")
        for path in folder.iterdir():
            path.chmod(0o600)
            path.replace(output / path.name)
    print(f"{timestamp} · {len(sources):,} verified sources · {audit['passages']:,} passages · {audit['remote']:,} records")
    print("Outside audit", dict(Counter(r["Status"] for r in outside)))
    print("Language totals", dict(Counter(s["language"] for s in sources)))
    print("Books with title matches", {k:sum(row[i]>0 for row in books) for i,k in enumerate(COMPARISON,1)})
    print("Coptic Reader", dict(Counter(row[2] for row in coverage)))
    if offline:
        print("Offline", dict(Counter(row[1] for row in offline)))


if __name__ == "__main__":
    main()
