# Epignosis library manifest

Open `.local/manifest/Library.html` for an offline catalog. Search by title, author or subject. Select a shelf or language to narrow the list. The **Coptic Reader** tab places missing items first. The **Bible** tab compares commentary titles across 73 books.

The reports describe the last successful Pinecone ID audit, with its time in UTC. They contain catalog metadata and record identifiers. They exclude book text, credentials and local file paths. Keep the reports private and outside the website and mobile bundles.

## Choose a format

| File in `.local/manifest/` | Contents |
| --- | --- |
| `Library.html` | Standalone, searchable views of the sources, Bible comparison, Coptic Reader coverage and items outside the audit. |
| `Library.xlsx` | Summary totals, a breakdown by shelf and language, and four filterable worksheets. |
| `Library.csv` | One row per verified title. The companion files are `Bible.csv`, `Coptic Reader.csv` and `Outside audit.csv`. |
| `Library.json` | Audit totals, all source metadata, commentary and worship comparisons, and a separate inventory of excluded items. Each verified entry retains its record IDs and ordered passage locations in `entries[].groups[]`. |

## Read the counts

- A **source** is one distinct title in the verified manifest. A volume, translation, surviving fragment or edition can have its own row. A single study Bible can cover many books.
- A **record** is one Pinecone document containing up to five passages. A **passage** is one extracted segment. A page split across three passages has three location entries and one distinct location within that source. Counts describe indexed material. They do not establish that every printed page was extracted.
- **Extent** comes from the catalog. Page labels may follow PDF pagination or a source edition. Check quotations, particularly OCR text, against the original.
- **Outside audit** lists every inventory title absent from the receipt, including queued scans, alternate editions, duplicates, missing editions and recently prepared sources. These rows are excluded from the verified counts. Their status reflects the inventory at report generation.

### Compare with a private offline library

Run `python3 -B scripts/manifest.py --offline-store "$STORE"` with the [desktop snapshot](OFFLINE-CHROMA.md) directory. The command writes a separate report under `.local/manifest-offline/`. Select **Offline** in the workbook or searchable HTML and filter **Availability** by **Offline only** to find personal editions. The offline total already includes the hosted titles.

The comparison reads group metadata from `library.sqlite` in read-only mode. It checks the snapshot fingerprint, totals and each hosted record ID and location against the receipt. Additional titles must match `.local/offline-additions.json`. This comparison does not verify the Chroma vectors or the mobile download. Use the separate verification commands in the offline guide for those checks.

### Commentary and worship

The 73-book list is a comparison aid. The columns count individually identifiable titles for each author and language. A combined commentary on the three letters of John contributes one match to each letter. Fr. Antonios Fekry’s four Gospel volumes remain searchable under their collective titles. The inventory does not establish a one-to-one mapping between each volume and an evangelist. **ECF** includes early Christian commentaries, expositions, sermons and identified fragments. Zero indicates that no title was mapped to that individual book.

The worship comparison follows the [Coptic Reader headings](https://www.copticreader.org/index.html). Only the Sunday Midnight Praises selection is directly attributed to Coptic Reader. Other editions, services inside larger books and related material have separate labels. A commentary on a sacrament does not count as its service book. The navigation index has no book count.

## Rebuild from a verified snapshot

From the repository root, use Python 3.10 or newer with XlsxWriter 3.x installed. Run `python3 -B scripts/manifest.py`. The generator runs offline and uses two inputs.

1. `.local/all.verified.json` is the receipt written by the importer after a complete ID match for the `all.json` manifest. Its entries determine the verified titles, group IDs and passage locations.
2. `.local/library-inventory.csv` supplies descriptive fields by exact title. Curated edition notes and subject mappings live in `scripts/manifest.py`.

The generator checks title and record uniqueness, compares the totals with the receipt and verifies the sources cited in the Coptic Reader table. It stages the reports privately before replacing the prior output. The **verified** timestamp stays the same when the inventory changes without a new successful audit. Run the importer’s verification again after changing the indexed collection, then rebuild the reports.

A successful ID audit confirms that the expected and listed identifiers matched at the recorded time. OCR quality, retrieval relevance, source permissions and the accuracy of individual citations require separate checks.
