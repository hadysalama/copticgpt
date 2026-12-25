# Fr. Tadros commentary import

The private Epignosis collection combines the [DPSK church downloads](https://www.dpskchurch.org/bible-commentaries) and [Saint Mina’s English and Arabic library](https://www.stminahamilton.ca/groups/servants/bible-commentary-books/). The December 2026 inventory has 155 links and 146 distinct PDFs by SHA-256. The source PDFs and processed text stay outside the public application.

| Collection | Readable PDFs | PDF pages | Searchable passages |
| --- | ---: | ---: | ---: |
| English | 51 | 10,093 | 26,447 |
| Arabic | 85 | 17,762 | 37,036 |
| Total | 136 | 27,855 | 63,483 |

Ten additional Arabic scans have no extractable text. Nine titles also have a text edition, and the combined 1–3 John scan has three individual text editions. Keep the scans in the archive. The text index omits empty pages. Sampled references use the PDF page position, which can differ from the printed number. This inventory describes the local material. Check the live namespace separately for upload progress.

## Additional commentaries

[The UK Midlands Diocese](https://ukmidcopts.org/resources/bookstore/bible-study/) and [My Orthodox Books](https://myorthodoxbooks.org/english/) supplied 20 more English Fr. Tadros volumes covering 19 additional books and 17,544 passages. Across the 73-book checklist, the English set represents 66 books and the Arabic set 69. Coverage can be partial. For example, the available English Jeremiah covers chapters 1–4. The four gaps across both Fr. Tadros sets are Tobit, Baruch and 1–2 Maccabees. English also lacks Judith, Wisdom and Sirach.

The other two [St. Mina collections](https://www.stminahamilton.ca/groups/servants/bible-commentary-books/) added 81 Arabic volumes under Fr. Antonios Fekry and 46 under Fr. Dawood Lamei. The latter folder includes parish encyclopedia material. Treat these as collection labels. Together they added 38,016 passages. Automatic text extraction can merge words and alter Arabic marks. Verify quotations against the PDF.

## Further reading in Arabic

On 25 December 2026 we checked both St-Takla indexes and all 65 Arabic chapter links. The web app shows related editions under **Further reading in Arabic**, separate from the numbered sources used for an answer. It builds links locally from the question and opens a site only when the reader selects a link. These links leave the indexed coverage and passage counts above unchanged.

| Public edition | Coverage | Credit |
| --- | --- | --- |
| [Tobit](https://st-takla.org/pub_Bible-Interpretations/Holy-Bible-Tafsir-01-Old-Testament/Father-Tadros-Yacoub-Malaty/17-Sefr-Tobit/Tafseer-Sefr-Tobia__00-index.html) | Chapters 1–14, 2017 preliminary edition | Fr. Tadros Yacoub Malaty and Deacon Bishoy Boshra Fayez |
| [Sirach](https://st-takla.org/pub_Bible-Interpretations/Holy-Bible-Tafsir-01-Old-Testament/Father-Tadros-Yacoub-Malaty/26-Sefr-Yashoue-Ebn-Sirakh/Tafseer-Sefr-Yasho3-Ibn-Sira5__00-index.html) | Chapters 1–51, expanded 2017 trial edition | Fr. Tadros Yacoub Malaty and Deacon Bishoy Boshra Fayez |
| [Third Maccabees](https://coptic-treasures.com/chapter/3maccabees-001-tadros-malaty/) | Introduction only, at the start of the chapter 1 page | Fr. Tadros Yacoub Malaty |

The expanded Sirach commentary is a separate edition from the 2015 outline in the private library. Third Maccabees falls outside the 73-book checklist. Its [2009 volume](https://library.awtar-alsama.com/70-156/) contains the introduction on PDF pages 3–13, followed by Scripture. First and Second Maccabees remain gaps.

## Single-index retrieval

Epignosis reads one named namespace, `library-v1`, in `epignosis`. It groups up to five adjacent passages from a single source, retains the wording in a full-text field, and embeds a short extract with recurring terms and the title using multilingual E5. This saves embedding tokens but can miss secondary topics. A single [Pinecone hybrid search](https://docs.pinecone.io/guides/search/hybrid-search) fuses lexical and semantic rankings. Epignosis scores each passage within a hit, recovers its own page, removes duplicates and sends at most five results to the model. A throttled embedding request can retry as full-text search in the same namespace. No second live index is needed.

## Prepare and check the private workspace

Use Node 24. Keep the book manifest, extracted texts and optional SQLite database in the ignored `.local/` directory. A manifest is an array of objects with unique `title` and `path` properties. Resolve paths relative to the manifest. For text files, use form feeds between PDF pages. Keep all secrets outside the manifest and supply credentials through `./save-keys.sh` or server environment variables.

```sh
npm run ingest -- .local/all.json
npm run ingest -- .local/all.json --local
node --env-file=.local/pc.env scripts/ingest.ts .local/all.json --verify
```

The first command counts passages without uploading. The second builds a local SQLite snapshot. The third compares content-derived IDs in Pinecone against every group in the full manifest. It reports missing and unexpected IDs and exits with status 2 for mismatches. Allow time for indexing after uploads. An ID check does not measure the accuracy of text extraction or the quality of citations.

The private `.local/pc.env` contains `PINECONE_INDEX` and `PINECONE_NAMESPACE`. For a new project, create the schema once with `node --env-file=.local/pc.env scripts/create-index.ts`. The script refuses to replace an existing index.

## Uploading

```sh
node --env-file=.local/pc.env scripts/ingest.ts .local/all.json --resume
```

Run one writer at a time. Resume checks actual remote IDs and only uploads missing records. It refuses to mix the collection with unexpected records. Use `--upload` for an append-only manifest of newly prepared sources, with a local checkpoint journal. Run `--verify` on the combined manifest after indexing. For revised editions or different grouping, prepare a new namespace, verify it and switch the server configuration. Keep existing documents safe during cutover.

The private catalog lists titles, edition labels, duplicates and OCR status. The background OCR job checks for readable pages and excludes suspected alternate editions from automatic publication. The local SQLite snapshot is independent of this background upload. It must be rebuilt to include later sources.
