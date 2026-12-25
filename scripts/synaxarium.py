"""Build the Synaxarium day index locally. Only record IDs and offsets leave this script."""
import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEXT = ROOT / 'skills/copticgpt/references/coptic-synexarium.txt'
RECEIPT = ROOT / '.local/all.verified.json'
OUT = ROOT / 'epignosis/synaxarium.json'
# The OCR drops "Day" on 29 Baramhat and attaches footnote 33 to 6 El-Nasi.
HEADING = re.compile(
    r'^\s*The (?:first day\s*$|(?:[a-z]+[- ]?){1,2} (?:Day(?:33)? of (?:the )?Bles|Of The Blessed Month))',
    re.I,
)
ORDINALS = ('first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth '
            'thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth twentieth').split()
ORDINALS += ['twenty ' + s for s in ORDINALS[:9]] + ['thirtieth']


def normalize(s):
    s = unicodedata.normalize('NFKC', s).replace('ی', 'ي').replace('ک', 'ك')
    return ' '.join(s.split())


def sections(pages):
    starts = []
    for page, text in enumerate(pages):
        for line in text.splitlines():
            if not HEADING.match(line):
                continue
            pos = normalize(text).index(normalize(line))
            if line.strip() == 'The First Day':
                pos = normalize(text).lower().rindex('the blessed month', 0, pos)
            ordinal = re.split(r' day| of the blessed', line.lower().strip()[4:], maxsplit=1)[0]
            ordinal = ordinal.replace('-', ' ').replace('forth', 'fourth')
            if ordinal == 'twenty six':
                ordinal += 'th'
            starts.append((page, pos, ordinal))
    # The edition repeats Babah 21-30 on pages 70-80. End the first copy
    # at the repeated heading and start the next month on page 81.
    assert len(starts) == 376 and starts[60][0] == 70 and starts[70][0] == 81, len(starts)
    starts.append((503, 0, 'end'))
    days = []
    for i, (page, start, ordinal) in enumerate(starts[:-1]):
        if 60 <= i < 70:
            continue
        assert ordinal == ORDINALS[len(days) % 30], (page, ordinal, len(days))
        last, stop, _ = starts[i + 1]
        days.append((page, start, last, stop))
    assert len(days) == 366
    return days


def chunks(text):
    # Match scripts/documents.ts. The current edition contains only BMP characters.
    assert all(ord(ch) <= 65535 for ch in text)
    start = 0
    while start < len(text):
        end = min(start + 1100, len(text))
        if end < len(text):
            space = text.rfind(' ', start, end + 1)
            if space - start > 700:
                end = space
        segment = text[start:end]
        yield end - len(segment.lstrip()), start + len(segment.rstrip())
        if end == len(text):
            break
        start = end - 100
        space = text.find(' ', start)
        if start < space < end:
            start = space + 1


def main():
    receipt = json.loads(RECEIPT.read_text())
    assert not receipt['missing'] and not receipt['unexpected']
    groups = next(e['groups'] for e in receipt['entries'] if e['title'] == 'Coptic Synaxarium')
    pages = [''] + TEXT.read_text().split('\f')
    days = sections(pages)
    cursor = iter((i, j, loc) for i, g in enumerate(groups) for j, loc in enumerate(g['locations']))
    locations = []
    for page, raw in enumerate(pages):
        text = normalize(raw)
        pages[page] = text
        spans = []
        for start, end in chunks(text):
            group, part, loc = next(cursor)
            assert loc == f'p. {page}', (loc, page)
            spans.append((group, part, start, end))
        locations.append(spans)
    assert next(cursor, None) is None
    result = []
    for page, start, last, stop in days:
        slices = []
        for p in range(page, last + 1):
            text = pages[p]
            pos = start if p == page else 0
            # Remove the PDF footer and any invocation prefacing the next month.
            limit = min(stop if p == last else len(text), len(re.sub(r' \d+$', '', text)))
            invocation = text.lower().rfind('in the name of the father and the son and the holy spirit')
            if invocation >= pos and invocation > len(text) - 110:
                limit = min(limit, invocation)
            for group, part, a, b in locations[p]:
                end = min(b, limit)
                if pos < end and a < limit:
                    left = max(pos, a)
                    if text[left:end].strip():
                        slices.append([group, part, p, left - a, end - a])
                    pos = end
        assert slices
        result.append(slices)
    OUT.write_text(json.dumps(dict(ids=[g['id'] for g in groups], days=result), separators=(',', ':')) + '\n')
    print(len(result), 'days and', sum(map(len, result)), 'passage slices')


if __name__ == '__main__':
    main()
