# Private offline study library

The same verified library can be used in two ways. A browser can import a private gzip archive for on-device text search or a portable E5 pack with vectors and the same archive for semantic search. The desktop tool uses a persistent [Chroma](https://docs.trychroma.com/docs/run-chroma/clients) collection for semantic search and SQLite FTS5 for word matching. The browser files contain no Python runtime or model weights.

For device setup and importing the finished pack, see the [offline library guide](./OFFLINE-LIBRARY.md).

Keep all output on a trusted device outside the repository and deployment directories. Both the archive and the database contain complete, readable documents. Gzip compression provides no encryption. Confirm that the intended device and user have access rights to the source material. Anyone with a copy of the archive can extract it. Use a private directory on an encrypted disk for long-term use. Temporary storage can disappear when a runner or computer restarts.

## Prepare

Run commands from the repository root with Node 24.20+ and the project dependencies installed. The verified inputs are `.local/all.json`, `.local/all.verified.json` and the corresponding local text files. The exporter recomputes every group ID and compares each passage location. A discrepancy stops publication. No Pinecone connection or credentials are needed.

Create a new directory for each revision of the library.

```sh
umask 077
STORE="$HOME/Private/Epignosis-01"
mkdir -p "$STORE/model"
node scripts/offline-chroma-export.ts "$STORE"
python3 -B scripts/offline-chroma.py "$STORE" verify-pack
```

### Optional private supplements

To keep personal editions separate from the hosted catalog, choose a fresh store and use
`node scripts/offline-chroma-export.ts "$STORE" --include-local` in place of the export command above.
This still verifies the hosted snapshot against the original receipt. It adds only the books listed
in the private `.local/offline-additions.json` array, without writing to Pinecone or changing its receipt.
Omit the flag to reproduce the original library.

Each entry needs a unique `title`, a `path` such as `offline-sources/commentary-01.txt` relative
to `.local`, and a lowercase `sha256` digest of the exact file bytes. Use plain UTF-8 with a form feed
between pages, including empty pages when page numbers matter. The exporter rejects links, changed
files, repeated supplement hashes, duplicate titles and paths outside that directory. Use only
personal copies you are entitled to keep. Keep this manifest, the texts and all resulting packs private.

The export and archive verification work without the embedding model. The commands create the following private artifacts.

| Path | Contents |
| --- | --- |
| `library.jsonl.gz` | Streaming browser import, one UTF-8 JSON object per line |
| `library.e5pack` | Optional portable vectors and the exact gzip archive, created after the full build |
| `library.sqlite` | Original grouped passages and page labels, representative topics, verified group IDs, FTS5 index and snapshot fingerprint |
| `chroma/` | Persistent vector collection created during the build below |
| `model/` | Pinned model and tokenizer required for building and querying |

The initial line in the gzip stream has `format` equal to `epignosis-library-v1` and integer counts `titles`, `records` and `passages`. Each subsequent line contains exactly `title`, `body`, `locations` and `topics`. Decode a line before splitting `body` on a newline. Each passage corresponds to the same index in the string array `locations`. The last group for a title may have fewer than five passages. Preserve the location label verbatim when citing. Group identifiers and filesystem paths are excluded from the browser archive.

## Install the local search runtime

Only this provisioning step needs downloads. Tested on Linux arm64 with Python 3.14. Use a trusted machine with access to PyPI and the public [quantized E5 distribution](https://huggingface.co/Xenova/multilingual-e5-small/tree/761b726dd34fb83930e26aab4e9ac3899aa1fa78). The script checks both model files against their pinned SHA-256 values before loading.

```sh
python3 -m venv "$STORE/venv"
PY="$STORE/venv/bin/python"
"$PY" -m pip install --no-cache-dir --only-binary=:all: -r scripts/offline-chroma-requirements.txt
BASE="https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78"
curl -fsSL --proto '=https' "$BASE/tokenizer.json" -o "$STORE/model/tokenizer.json"
curl -fsSL --proto '=https' "$BASE/onnx/model_quantized.onnx" -o "$STORE/model/model_quantized.onnx"
```

## Build and verify

```sh
"$PY" -B scripts/offline-chroma.py "$STORE" build --limit 128
"$PY" -B scripts/offline-chroma.py "$STORE" build
"$PY" -B scripts/offline-chroma.py "$STORE" verify
```

### Update an existing library

Export into a fresh private folder and give it the same pinned model files. Close the previous store before starting the update. For example, if `$PREVIOUS` contains the earlier verified snapshot, run

```sh
"$PY" -B scripts/offline-chroma.py "$STORE" build --reuse-from "$PREVIOUS"
"$PY" -B scripts/offline-chroma.py "$STORE" verify
"$PY" -B scripts/offline-chroma.py "$STORE" export-e5
"$PY" -B scripts/offline-chroma.py "$STORE" verify-e5
```

The builder verifies the old text archive, record IDs and model settings. It opens a temporary copy of the previous Chroma collection to avoid migrating the original. A record can reuse its vector only when its ID, title, text, topics and location labels all match. A changed record with the same ID stops the build. The final report separates reused vectors from newly encoded ones. Allow space for both snapshots and a temporary copy of the previous `chroma/` directory.

Run one process per store at a time. The first command builds a small resumable sample. The second adds any missing vectors. Each batch upserts up to 128 groups. Rerun the second command after an interruption. Verification reopens the collection and checks the exact set of IDs. A count alone cannot establish readiness. Use a fresh directory if the source receipt, embedding model or grouping scheme changes.

Each vector covers one representative topic from `scripts/groups.ts`. This is the title, an excerpt and prominent terms. The [multilingual E5 model](https://huggingface.co/intfloat/multilingual-e5-small) runs on one CPU inference thread. It receives the appropriate query or passage prefix, at most 128 tokens and attention-mask-aware mean pooling. Each output is a normalized 384-component vector searched with cosine distance. Exact wording and page labels come from the full SQLite copy. A topic can omit detail from a longer passage, so default search combines the two rankings using reciprocal rank fusion.

For the first 950-title snapshot, 266,004 passages yielded 53,583 groups. The gzip file occupied 92,841,467 bytes, the SQLite store 390,844,416 bytes and the portable E5 pack 113,418,363 bytes. Chroma occupied about 108 MiB, the model files about 130 MiB and the tested Python environment about 471 MiB. Reserve extra space while building. Runtime depends on CPU speed, group lengths and competing work.

## Export for offline semantic search

After the full collection passes verification, create and validate the browser file.

```sh
"$PY" -B scripts/offline-chroma.py "$STORE" export-e5
"$PY" -B scripts/offline-chroma.py "$STORE" verify-e5
```

The exporter validates the gzip rows and Chroma IDs against SQLite, orders vectors by archive position and writes a temporary file. It checks every encoded row, compares the embedded archive byte for byte and verifies the checksum before replacing `library.e5pack`. The separate `library.jsonl.gz` remains usable on its own. The integrity check detects corruption. Anyone who can modify the file can also recompute its checksum, so only import files from trusted sources.

| Range in bytes | Encoding |
| --- | --- |
| `[0,1024)` | Compact UTF-8 JSON padded on the right with ASCII spaces |
| `[1024,1024 + records × 384)` | Signed int8 vectors in archive row order, excluding the gzip metadata line |
| Remaining bytes | Original `library.jsonl.gz` |

The header fields are `format` (`epignosis-e5-v1`), `model` (`multilingual-e5-small`), `dimensions` (384), `records` and `sha256` (lowercase hexadecimal digest of all bytes after the header). Each row stores `round(v / max(abs(v)) * 127)`. Recover directions by normalizing each signed row to unit length. Queries require the same E5 tokenizer and weights, the `query: ` prefix, attention-mask-aware mean pooling and unit normalization. Keep these model resources locally available for offline use.

Both commands report the maximum cosine error, top-10 overlap counts and first-result agreement for three fixed English and Arabic probes. These compare exact scans over original Chroma vectors and the portable vectors. Approximate Chroma search and hybrid search with word matching can produce different rankings.

## Query and test

Questions are read from standard input. By default, results list only local record ordinals and cosine distances. The optional `--show` flag prints private excerpts and citations to the terminal. For a partial build, explicitly pass `--allow-partial` together with `--semantic-only` to test just the indexed material.

```sh
printf '%s\n' 'How is the incarnation explained?' | "$PY" -B scripts/offline-chroma.py "$STORE" query --top 3 --show
printf '%s\n' 'ما معنى التجسد؟' | "$PY" -B scripts/offline-chroma.py "$STORE" query --semantic-only --top 3
node --test tests/offline-chroma.test.ts
"$PY" -B tests/offline-chroma.py "$STORE"
```

The Node test checks a synthetic export, receipt mismatch handling and Arabic word matching. The Python test creates an isolated sample, reopens and resumes it, exercises cross-language queries, exports portable vectors and checks rejection of partial and damaged packs. Neither test needs a hosted database.

Add `--save-fixture` to the Python test to keep a tiny synthetic `fixture.e5pack` for browser testing. In vector search, “fasting and prayer in church” should rank the Arabic record first, and “عمل الخبز” should rank the English bread record first.
