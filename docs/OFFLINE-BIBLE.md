# Offline Bible reader

The PWA includes two independent public domain editions. The combined download is 2,991,820 bytes (2.85 MiB) before HTTP overhead. Each edition opens on demand from its own compressed file. No model, account or remote Bible API is required.

| Edition                                                    | Book entries | Chapters | Nonempty verses |     Bytes |
| ---------------------------------------------------------- | -----------: | -------: | --------------: | --------: |
| [World English Bible Classic](https://ebible.org/eng-web/) |           81 |    1,402 |          38,029 | 1,509,782 |
| [Arabic Van Dyck](https://ebible.org/arb-vd/)              |           66 |    1,189 |          31,104 | 1,482,038 |

## Editions and redistribution

- [eBible.org’s WEB notice](https://ebible.org/eng-web/copyright.htm) dedicates the translation to the public domain. World English Bible is a trademark of eBible.org. Keep the verse text unchanged when using that name. The Classic edition includes the Deuterocanon and other books in the publisher’s ecumenical set. The 81 entries count Greek Esther, Greek Daniel and Psalm 151 separately.
- [eBible.org’s Arabic Van Dyck notice](https://ebible.org/arb-vd/copyright.htm) identifies the Syrian Mission translation and credits the American Bible Society as contributor. It marks this text as public domain. Requests for books absent from that edition return no matches.

The packs contain the publisher’s plain verse text. Book labels and search aliases are app navigation aids. Publisher numbering is preserved, including empty or missing verses. An empty verse has no result. Arabic vowel marks stay visible. Only the search index omits them. The packs contain no study notes or commentary. The book counts describe these particular editions and do not define the Coptic Orthodox canon.

## Reproduce the packs

Run `node scripts/prepare-bible.mjs` from the repository root with Node 24 and dependencies installed. The script downloads the [English VPL archive](https://ebible.org/Scriptures/eng-web_vpl.zip) and the [Arabic VPL archive](https://ebible.org/Scriptures/arb-vd_vpl.zip). To use previously downloaded archives, run `node scripts/prepare-bible.mjs /path/to/archives` with both original ZIP filenames in that directory.

The script verifies the SHA-256 of each uncompressed VPL text file before replacing either pack. If the publisher updates the text, review the new text and redistribution terms before changing a pin. Compressed sizes can vary slightly between zlib versions. Run `node --test tests/offline-bible.test.ts` to check every chapter and edition totals, numbered books, ranges, gaps, bilingual search and retry behavior.

## Offline behavior

Vite copies `web/public/bible/{en,ar}.json.gz` into the app. The existing precache script includes both assets and the optional decompressor chunk in the service worker’s versioned snapshot. Allow one successful installation online before disconnecting. Clearing or evicting the site’s storage requires another installation. Development mode and an uncontrolled first visit can request the two same-origin files directly.

The helpers in `web/src/offlineBible.ts` read only the selected edition, reuse it in memory, and build a search index as chapters are searched. Browser decompression uses DecompressionStream with a lazy fflate fallback for older web views. Queries stay on the device.

- `bibleBooks('ar')` lists Arabic book labels and chapter counts.
- `lookupBible('1 Jn 5:16–17')` reads a range within one chapter. `lookupBible('John 5')` reads a whole chapter. Numbered letters and the Gospel have distinct aliases. `lookupBible('١ يو ٥:١٦', 'ar')` returns Arabic text.
- `searchBible('God loved world')` returns up to 20 matches in edition order. All terms must occur in a single verse. English matches words and Arabic allows attached particles. This is lexical search and does not translate queries.
