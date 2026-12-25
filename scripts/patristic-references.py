"""Build a private verse-to-record map from the local CCEL corpus and ingest receipt.

Run with python3 scripts/patristic-references.py. No network access, secrets or
third-party packages are needed. Only identifiers and locators are written.
"""
from collections import Counter, defaultdict
from hashlib import sha256
from pathlib import Path
import argparse
import json
import os
import re
import unicodedata
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
VOLUME = re.compile(r'(?:anf0[1-9]|npnf[12](?:0[1-9]|1[0-4]))')
SECTION = re.compile(r'[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*')
RECORD = re.compile(r'[0-9a-f]{24}-\d+-\d+-[0-9a-f]{24}')
VERSE = re.compile(r'Bible(?:\.\w+)?:([1-4]?[A-Za-z]+)\.(\d+)\.(\d+)(?:-([1-4]?[A-Za-z]+)\.(\d+)\.(\d+))?')
BOOK_ALIASES = {'Jon': 'Jonah', '1Kings': '1Kgs'}
SPACE = re.compile(r'\s+')
BLOCKS = {'p', 'td', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'br', 'hr',
          'blockquote', 'pre', 'table', 'l', 'lg', 'argument'}
DISCARD = {'index', 'sync', 'script', 'style', 'img', 'generated'}


def verses(ref):
    """Use explicit verse links only. Avoid manufacturing cross-chapter spans."""
    for token in ref.split():
        match = VERSE.fullmatch(token)
        if not match:
            continue
        book, chapter, first, other, last_chapter, last = match.groups()
        book = BOOK_ALIASES.get(book, book)
        chapter, first = int(chapter), int(first)
        if other and (other != match[1] or int(last_chapter) != chapter):
            continue
        last = int(last or first)
        if 1 <= chapter <= 151 and 1 <= first <= last <= 176:
            for n in range(first, last + 1):
                yield f'{book}.{chapter}.{n}', last - first + 1


def normalize(s):
    s = s.replace('\u200b', '').replace('\ufeff', '').replace('\xad', '')
    return SPACE.sub(' ', unicodedata.normalize('NFKC', s)).strip()


def intervals(text):
    # Mirror scripts/documents.ts. Positions in that function count UTF-16 units.
    start = 0
    while start < len(text):
        end = min(start + 1100, len(text))
        if end < len(text):
            space = text.rfind(' ', start, end + 1)
            if space - start > 700:
                end = space
        yield start, end
        if end == len(text):
            return
        start = end - 100
        space = text.find(' ', start)
        if start < space < end:
            start = space + 1


def page_map(groups):
    result = defaultdict(list)
    for group in groups:
        rid = group['id']
        if not RECORD.fullmatch(rid):
            raise ValueError('Unexpected record ID format')
        for label in group['locations']:
            match = re.fullmatch(r'p\. (\d+)', label)
            if not match:
                raise ValueError('Expected printed page numbers in the CCEL receipt')
            result[int(match[1])].append(rid)
    return result


def projected_pages(root, first_page, excluded):
    """Keep reference markers at their in-body positions, even inside footnotes.

    The text of a note is absent from the ingested passage. Capture the reference
    at the point where the note was attached and match nearby words later.
    """
    pages = defaultdict(list)
    page = first_page

    def visit(node, section, divtype):
        nonlocal page
        tag = node.tag
        if tag == 'pb':
            if node.get('n', '').isdigit():
                page = int(node.get('n'))
            return
        if tag in DISCARD or node.get('class') in ('editorial', 'runninghead'):
            return
        if tag.startswith('div') and node.get('id'):
            section = node.get('id')
            if section in excluded:
                for pb in node.iter('pb'):
                    if pb.get('n', '').isdigit():
                        page = int(pb.get('n'))
                return
            divtype = node.get('type', '')
        if tag == 'note' or node.get('class') in ('endnote', 'footnote'):
            refs = list(node.iter('scripRef'))
            if refs:
                # A lengthy editorial essay containing a citation is weak evidence.
                note_length = sum(map(len, node.itertext()))
                for ref in refs:
                    pages[page].append((ref.get('osisRef', ''), section, 'note', note_length, divtype))
            return
        if tag in ('scripCom', 'scripRef'):
            pages[page].append((node.get('osisRef', ''), section, tag, 0, divtype))
        if tag in BLOCKS:
            pages[page].append(' ')
        if node.text:
            pages[page].append(node.text)
        for child in node:
            visit(child, section, divtype)
            if child.tail:
                pages[page].append(child.tail)
        if tag in BLOCKS:
            pages[page].append(' ')

    visit(root, root.get('id'), '')
    return pages


def anchors(parts, text):
    # Seek exact context in the actual ingested page. This also handles omitted
    # recensions, editorial paragraphs and intervening markup in CCEL.
    fragments = []
    refs = []
    length = 0
    for part in parts:
        if isinstance(part, str):
            fragments.append(part)
            length += len(part)
        elif part[0]:
            refs.append((length, part))
    if not refs:
        return
    raw = ''.join(fragments)
    for pos, info in refs:
        left = normalize(raw[max(0, pos - 130):pos])
        right = normalize(raw[pos:pos + 130])
        kind = info[2]
        tests = [(left, True), (right, False)] if kind == 'note' else [(right, False), (left, True)]
        for sample, before in tests:
            if len(sample) < 12:
                continue
            sample = sample[-80:] if before else sample[:80]
            i = text.find(sample)
            if i < 0 or text.find(sample, i + 1) >= 0:
                continue
            offset = i + len(sample) if before else i
            yield offset, info
            break


def record_for(text, parts, offset, note):
    if len(set(parts)) == 1:
        return parts[0]
    # Imported text may contain astral characters. Preserve JS character counts.
    units = re.sub(r'[\U00010000-\U0010ffff]', 'xx', text)
    pos = len(text[:offset].encode('utf-16-le')) // 2
    spans = list(intervals(units))
    if len(spans) != len(parts):
        raise ValueError(f'Chunk boundaries differ from the verified receipt for {parts[0]}: {spans}, {parts}')
    # When a page straddles two records prefer the one containing more of the
    # preceding quotation for endnotes, or the following text for a heading.
    a, b = (pos - 240, pos + 90) if note else (pos - 60, pos + 290)
    lengths = Counter()
    for (start, end), rid in zip(spans, parts):
        if start <= pos <= end:
            lengths[rid] += max(0, min(end, b) - max(start, a))
    return max(lengths, key=lengths.get)


def relevance(text, offset, kind, note_length, divtype, width):
    # Direct sermon or commentary markers, sustained quotations and repeated
    # verse mentions outrank short allusions or references in editorial notes.
    before = text[max(0, offset - 440):offset]
    after = text[offset:offset + 620]
    quote = re.search(r'[“"]([^“”"]{20,420})[”"][.,;:!?]?\s*$', before)
    score = 4.0 / width
    if kind == 'scripCom':
        score += 24
    elif kind == 'scripRef':
        score += 6 if divtype != 'Extract' else 2
    elif note_length > 45:
        score -= min(16, note_length / 7.0)
    if quote:
        score += min(14, len(quote[1]) / 19)
        # A writer may break a long quotation to insert a few words.
        preceding = before[:quote.start()]
        prior = re.search(r'[“"]([^“”"]{40,300})[”"][^“”"]{1,28}$', preceding)
        if prior:
            score += min(6, len(prior[1]) / 22)
        terms = set(re.findall(r'[a-z]{4,}', quote[1].lower()))
        repeated = terms.intersection(re.findall(r'[a-z]{4,}', after.lower()))
        score += min(6, len(repeated))
        # Repetition of the quoted terms after a question frequently marks
        # sustained exposition rather than a passing citation.
        if '?' in after and len(repeated) >= 3:
            score += 2
    if divtype == 'Extract':
        score -= 3
    return score


def collect(row, root, start, corpus, by_title, hits):
    vol, key = row['volume'], row['section']
    if not SECTION.fullmatch(key):
        raise ValueError('Unexpected selection ID')
    file = corpus / 'parsed' / f'{vol}-{key}.txt'
    data = file.read_bytes()
    if sha256(data).hexdigest() != row['sha256']:
        raise ValueError(f'Changed selection {vol}.{key}')
    pages = data.decode('utf-8').split('\f')
    records = page_map(by_title[row['title']])
    author = row['author'].removesuffix(' and correspondents').removesuffix(' (attributed)')
    excluded = {entry[0] for entry in row['excludedSections']}
    for page, parts in projected_pages(root, start, excluded).items():
        if page not in records or page > len(pages):
            continue
        text = normalize(pages[page - 1])
        for offset, (osis, section, kind, length, divtype) in anchors(parts, text):
            if length > 220 or not SECTION.fullmatch(section):
                continue
            rid = record_for(text, records[page], offset, kind == 'note')
            for verse, width in verses(osis):
                value = relevance(text, offset, kind, length, divtype, width)
                # In a multi-verse footnote the nearest quotation often
                # belongs only to the last citation. Prefer an unambiguous match.
                if kind == 'note' and ' ' in osis:
                    value = min(5, value / len(osis.split()))
                hits[verse][(rid, page, vol + '.' + section, author)].append(value)


def best(candidates):
    def rank(key):
        values = candidates[key]
        return -(max(values) + min(10, (len(values) - 1) * 3))

    authors, records = set(), set()
    primary, others = [], []
    for rid, page, suffix, author in sorted(candidates, key=rank):
        if rid in records:
            continue
        records.add(rid)
        (others if author in authors else primary).append([rid, page, suffix])
        authors.add(author)
    return (primary + others)[:16]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--xml', type=Path, default=Path('/tmp/epignosis-thml'))
    parser.add_argument('--corpus', type=Path, default=ROOT / '.local/fathers')
    parser.add_argument('--receipt', type=Path, default=ROOT / '.local/all.verified.json')
    args = parser.parse_args()
    receipt = json.loads(args.receipt.read_text())
    if receipt['missing'] or receipt['unexpected']:
        raise ValueError('Expected a complete, verified receipt')
    by_title = {r['title']: r['groups'] for r in receipt['entries']}
    volumes = defaultdict(dict)
    for row in json.loads((args.corpus / 'sources.json').read_text()):
        if VOLUME.fullmatch(row['volume']):
            volumes[row['volume']][row['section']] = row
    hits = defaultdict(lambda: defaultdict(list))
    for vol, sections in sorted(volumes.items()):
        data = (args.xml / f'{vol}.xml').read_bytes()
        if {r['volumeSHA256'] for r in sections.values()} != {sha256(data).hexdigest()}:
            raise ValueError(f'Changed CCEL XML for {vol}')
        root = ET.fromstring(data)
        page = 1
        seen = set()
        for node in root.iter():
            if node.tag == 'pb' and node.get('n', '').isdigit():
                page = int(node.get('n'))
            key = node.get('id')
            if node.tag.startswith('div') and key in sections:
                collect(sections[key], node, page, args.corpus, by_title, hits)
                seen.add(key)
        if seen != set(sections):
            raise ValueError(f'Missing sections in {vol}')
    result = {verse: best(rows) for verse, rows in sorted(hits.items())}
    target = args.corpus / 'verse-map.json'
    with open(target, 'w', opener=lambda path, flags: os.open(path, flags, 0o600)) as f:
        json.dump(result, f, separators=(',', ':'))
        f.write('\n')
    print(len(result), 'verses,', sum(map(len, result.values())), 'references')
    print('Books:', ' '.join(sorted({k.split('.')[0] for k in result})))


if __name__ == '__main__':
    main()
