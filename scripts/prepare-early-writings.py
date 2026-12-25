"""Build the public reader from reviewed English editions, never from a private book export."""

import argparse
import gzip
import hashlib
import html
import json
from pathlib import Path
import re
from urllib.parse import quote, urlsplit

# SHA-256 of each independently transcribed print volume, plus the
# offset from the printed folio to the one-based leaf in its facsimile.
PRINTS = {
    "cu31924090834221": ("ff6e2c49b0d3d0709f1be049f4092567966ea81134d192c1b48633d8e540a762", 44),
    "antenicenefathers01robe": ("b50e358eebf85f06794c4dba16777eb6d27a35688a6c7a828b46c9d2190be8cc", 18),
    "antenicenefather06robeuoft": ("6b60642526bfd7df58aeacc34d913ac1828c7b9cc30d8a3c81645dd3537640b8", 14),
    "antenicenefather02robeuoft": ("2572cb9447a61eabb075deec11b362de158cda48967f2d3b7eb6fa792e6b056e", 14),
    "bishopsarapionsp00sera_0": ("98dc566cb3f75dcf5e536a1cd86ca8711819179e4066c2f31b46fe0e6ac3cdbf", 4),
    "SelectWorksOfSEphremTheSyrian": ("c7c5d0f0f414b0a668858504169780913bd6e3801047917c4a8144f6a0dec788", 27),
    "FiftySpiritualHomiliesOfStMacarius": ("b48de237b7526ca9774faf2da81da544d142604e9ae9d2d8e47bee841b2659b4", 57),
}


def check(condition, detail):
    if not condition:
        raise ValueError(detail)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def checked_file(root, name, digest):
    path = root / name
    check(path.resolve().is_relative_to(root.resolve()) and not path.is_symlink(), name)
    result = path.read_bytes()
    check(sha(result) == digest, f"Content mismatch in {name}")
    return result


def notice(source):
    text = re.sub(r"<[^>]+>", " ", source.decode("windows-1252", errors="replace"))
    plain = " ".join(html.unescape(text).lower().split())
    check("public domain" in plain, "Missing public-domain notice")


def readings(text, size=2200):
    """Preserve unpaginated text with reading numbers, without inventing print pages."""
    while len(text) > size:
        space = text[:size]
        end = next((k for sep in ("\n\n", "\n", ". ", "? ", "! ", " ")
                    if (k := space.rfind(sep)) > size // 2), -1)
        check(end > 0, "No word boundary")
        if text[end] in ".?!":
            end += 1
        yield text[:end].strip()
        text = text[end:].lstrip()
    if text:
        yield text


def catalog(root, raw):
    for row in json.loads((root / "sources.json").read_bytes()):
        title, url = row["title"], row["url"]
        if re.fullmatch(r"https://ccel\.org/ccel/schaff/[\w-]+/[\w.-]+\.html", url):
            yield title, url, [], ""
            continue
        check(re.fullmatch(r"https://www\.tertullian\.org/fathers/[\w.-]+\.htm", url), url)
        check(row["rights"] == "Public Domain" and
              row["rightsEvidence"] == "Tertullian.org public-domain notice on source page", title)
        check(re.fullmatch(r"parsed/[\w.-]+\.txt", row["path"]), title)
        notice(checked_file(raw, url.split("/")[-1], row["volumeSHA256"]))
        text = checked_file(root, row["path"], row["sha256"]).decode("utf-8")
        if row["firstPage"] is None:
            parts = [(f"Reading {n}", value) for n, value in enumerate(readings(text.strip()), 1)]
            note = "Reading numbers divide unpaginated text into short sections."
        else:
            parts = [(f"p. {n}", value.strip()) for n, value in enumerate(text.split("\f"), 1) if value.strip()]
            check(len(parts) == row["pagesWithText"] and parts[0][0] == f'p. {row["firstPage"]}' and
                  parts[-1][0] == f'p. {row["lastPage"]}', title)
            note = ""
        check(parts, title)
        yield title, url, parts, note


def additional(root, locations):
    checked = set()
    for item in json.loads((root / "metadata.json").read_bytes())["entries"]:
        key, title, url = item["id"], item["title"], item["source_urls"][0]
        review = item["edition_check"]
        check(re.fullmatch(r"[\w.-]+", key) and item["language"] == "English", key)
        offset = None
        if re.fullmatch(r"https://(?:www\.)?tertullian\.org/fathers/[\w.-]+\.htm", url):
            check(url == review["rights_url"] == review["edition_source"], key)
            check("public domain" in review["rights_notice_excerpt"].lower(), key)
            source = "raw/" + urlsplit(url).path.split("/")[-1]
            check(review["source_artifact"] == source, key)
            notice(checked_file(root, source, review["source_sha256"]))
        else:
            identifier = Path(review["source_artifact"]).stem
            check(identifier in PRINTS, "Review this edition first: " + identifier)
            digest, offset = PRINTS[identifier]
            check(review["source_artifact"] == f"raw/{identifier}.pdf" and
                  review["source_sha256"] == digest, key)
            if digest not in checked:
                checked_file(root, review["source_artifact"], digest)
                checked.add(digest)
            rights = review["rights_url"]
            # Commons describes the Mason scan as a DjVu. The checked PDF and
            # page numbers are those of the matching Internet Archive file.
            if (rights == "https://commons.ptsem.edu/id/" + identifier or
                    (identifier == "FiftySpiritualHomiliesOfStMacarius" and
                     rights == f"https://commons.wikimedia.org/wiki/File:{identifier}.djvu")):
                url = f"https://archive.org/download/{identifier}/{identifier}.pdf"
                check(url == review["edition_source"], key)
            else:
                check(rights.startswith("https://commons.wikimedia.org/wiki/File:") and
                      identifier in rights and rights.endswith(".pdf"), key)
                url = "https://commons.wikimedia.org/w/index.php?title=" + quote(rights.split("/wiki/")[1])
        data = checked_file(root, f"texts/{key}.txt", item["sha256"])
        units = data.decode("utf-8").split("\f")
        record = json.loads((root / "evidence" / (key + ".json")).read_bytes())
        check(record["file_sha256"] == item["sha256"] and record["title"] == title, key)
        check(len(units) == len(record["units"]) == item["unit_count"] > 0, key)
        parts, leaves = [], []
        for i, (value, evidence) in enumerate(zip(units, record["units"]), 1):
            check(i == evidence["ordinal"] and sha(value.encode()) == evidence["sha256"], key)
            label, pages = evidence["label"], evidence["print_pages"]
            if pages and re.fullmatch(r"\d+(?:–\d+)?", pages) and "p. " not in label:
                label += (" · pp. " if "–" in pages else " · p. ") + pages
            if offset is not None:
                check(re.fullmatch(r"\d+(?:–\d+)?", pages), key)
                leaves.append(int(pages.split("–")[0]) + offset)
            parts.append((label, value))
        locations[sha(title.encode())[:16]] = [[p[0] for p in parts], leaves]
        yield title, url, parts, item["coverage"]


def compact(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--catalog", type=Path, default=Path(".local/fathers"))
    parser.add_argument("--originals", type=Path, required=True)
    parser.add_argument("--reviewed", type=Path, required=True)
    args = parser.parse_args()
    bundles = [{} for _ in range(8)]
    rows, ids = [], set()
    locations = {}
    records = [*catalog(args.catalog, args.originals), *additional(args.reviewed, locations)]
    for title, url, parts, note in sorted(records, key=lambda row: row[0].casefold()):
        key = sha(title.encode())[:16]
        check(key not in ids and len(title.split(" · ")) == 3, title)
        ids.add(key)
        row = [key, title, url, len(parts)]
        if note:
            row.append(note)
        rows.append(row)
        if parts:
            check(all(label.strip() and text.strip() for label, text in parts), title)
            bundles[int(key[0], 16) % 8][key] = parts
    source = "// Generated by scripts/prepare-early-writings.py\n"
    source += "export const earlyData: readonly [string, string, string, number, string?][] = [\n"
    source += "".join("  " + compact(row) + ",\n" for row in rows) + "]\n"
    source += "export const earlyLabels: Record<string, [string[], number[]]> = {\n"
    source += "".join("  " + compact(k) + ": " + compact(v) + ",\n"
                      for k, v in sorted(locations.items())) + "}\n"
    Path("web/src/earlyData.ts").write_text(source, encoding="utf-8")
    for n, bundle in enumerate(bundles):
        with open(f"web/public/bible/early-{n}.json.gz", "wb") as output:
            with gzip.GzipFile(filename="", fileobj=output, mode="wb", mtime=0) as stream:
                stream.write(compact(bundle).encode())
    print(len(rows), "titles,", sum(len(b) for b in bundles), "readable offline,",
          sum(row[3] for row in rows), "readings")


if __name__ == "__main__":
    main()
