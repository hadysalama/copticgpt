"""Private, local Chroma builder, verification and semantic/lexical search.

See docs/OFFLINE-CHROMA.md. No hosted client, model download or network API.
"""
import argparse
from contextlib import closing, contextmanager, nullcontext
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import sys
import tempfile
import time

REVISION = '761b726dd34fb83930e26aab4e9ac3899aa1fa78'
CHECKSUMS = {
    'tokenizer.json': '0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39',
    'model_quantized.onnx': 'f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193',
}
COLLECTION = 'epignosis_e5_topics_v1'
DIM = 384
WINDOW = 128
HEADER_BYTES = 1024
VECTOR_FORMAT = 'epignosis-e5-v1'
PROBES = ['How is the Incarnation explained?', 'كيف شرح الآباء معنى القيامة؟', 'prayer and fasting']


def private_path(home):
    home = Path(home).resolve(strict=True)
    repo = Path(__file__).resolve().parents[1]
    if home.is_relative_to(repo) or home.stat().st_mode & 0o077:
        raise ValueError('Expected a private directory outside the project.')
    if hasattr(os, 'getuid') and home.stat().st_uid != os.getuid():
        raise ValueError('Wrong directory owner.')
    return home


def configure(home):
    home = private_path(home)
    os.umask(0o077)
    os.chdir(home)
    # Set these before importing any runtime. Only explicit, pinned files are used.
    os.environ.update(ANONYMIZED_TELEMETRY='False', OTEL_SDK_DISABLED='true', ORT_DISABLE_TELEMETRY='1',
                      TOKENIZERS_PARALLELISM='false', OPENBLAS_NUM_THREADS='1',
                      OMP_NUM_THREADS='1', RAYON_NUM_THREADS='1', TOKIO_WORKER_THREADS='1',
                      HF_HUB_OFFLINE='1', HF_HUB_DISABLE_TELEMETRY='1')
    return home


def check_file(file, digest):
    with file.open('rb') as f:
        if hashlib.file_digest(f, 'sha256').hexdigest() != digest:
            raise ValueError('Mismatched model file')


class E5:
    def __init__(self, home):
        model = home / 'model'
        for name, digest in CHECKSUMS.items():
            check_file(model / name, digest)
        import numpy as np
        import onnxruntime as ort
        from tokenizers import Tokenizer
        ort.disable_telemetry_events()
        config = ort.SessionOptions()
        config.intra_op_num_threads = 1
        config.inter_op_num_threads = 1
        config.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
        self.session = ort.InferenceSession(str(model / 'model_quantized.onnx'),
                                            sess_options=config, providers=['CPUExecutionProvider'])
        self.tokenizer = Tokenizer.from_file(str(model / 'tokenizer.json')).compile()
        self.np = np
        self.pad = self.tokenizer.token_to_id('<pad>')

    def encode(self, texts, *, query=False):
        np = self.np
        inputs = []
        prefix = 'query: ' if query else 'passage: '
        for text in texts:
            ids = self.tokenizer.encode(prefix + text).ids
            # Preserve the final special token when the representative topic is long.
            inputs.append(ids[:WINDOW - 1] + [ids[-1]] if len(ids) > WINDOW else ids)
        # Group similar lengths so one long passage does not pad every input.
        order = sorted(range(len(inputs)), key=lambda i: len(inputs[i]))
        vectors = np.empty((len(inputs), DIM), dtype=np.float32)
        for i in range(0, len(order), 8):
            indices = order[i:i + 8]
            ids = np.full((len(indices), len(inputs[indices[-1]])), self.pad, dtype=np.int64)
            mask = np.zeros_like(ids)
            for j, k in enumerate(indices):
                ids[j, :len(inputs[k])] = inputs[k]
                mask[j, :len(inputs[k])] = 1
            hidden = self.session.run(['last_hidden_state'], {
                'input_ids': ids, 'attention_mask': mask, 'token_type_ids': np.zeros_like(ids),
            })[0]
            pooled = (hidden * mask[..., None].astype(np.float32)).sum(1) / mask.sum(1, keepdims=True)
            vectors[indices] = pooled / np.linalg.norm(pooled, axis=1, keepdims=True)
        if not np.isfinite(vectors).all():
            raise ValueError('Non-finite embedding')
        return vectors


def batches(db, size=128, limit=None):
    cur = db.execute('SELECT id, topics FROM docs ORDER BY seq LIMIT ?', (-1 if limit is None else limit,))
    while rows := cur.fetchmany(size):
        yield rows


def metadata(db):
    fmt, titles, records, passages, digest = db.execute('SELECT * FROM snapshot').fetchone()
    if fmt != 'epignosis-library-v1' or db.execute('SELECT count(*) FROM docs').fetchone()[0] != records:
        raise ValueError('Incomplete snapshot')
    return dict(format=fmt, titles=titles, records=records, passages=passages), digest


def verify_pack(db, home):
    expected, digest = metadata(db)
    ids = hashlib.sha256()
    records, passages = 0, 0
    with gzip.open(home / 'library.jsonl.gz', 'rt', encoding='utf-8') as stream:
        if json.loads(next(stream)) != expected:
            raise ValueError('Mismatched archive header')
        for key, title, body, loc, topics in db.execute('SELECT id,title,body,locations,topics FROM docs ORDER BY seq'):
            row = json.loads(next(stream))
            locations = json.loads(loc)
            if row != dict(title=title, body=body, locations=locations, topics=topics):
                raise ValueError('Mismatched archive content')
            if len(locations) != len(body.split('\n')):
                raise ValueError('Mismatched locations')
            ids.update((key + '\n').encode())
            records += 1
            passages += len(locations)
        if stream.read(1) or records != expected['records'] or passages != expected['passages'] or ids.hexdigest() != digest:
            raise ValueError('Mismatched archive totals')
    return expected


def verify_ids(collection, db, total):
    if collection.count() != total:
        raise ValueError('Incomplete Chroma collection')
    for batch in batches(db, size=2048):
        ids = [key for key, _ in batch]
        if set(collection.get(ids=ids, include=[])['ids']) != set(ids):
            raise ValueError('Missing Chroma IDs')


def vector_blocks(collection, db):
    """Yield float vectors and their signed-byte encodings in archive order."""
    import numpy as np
    for batch in batches(db, size=512):
        keys = [key for key, _ in batch]
        rows = collection.get(ids=keys, include=['embeddings'])
        # Chroma can return records in a different order from its input IDs.
        order = {key: i for i, key in enumerate(rows['ids'])}
        if len(rows['ids']) != len(keys) or set(order) != set(keys):
            raise ValueError('Mismatched vector IDs')
        matrix = np.asarray(rows['embeddings'], dtype=np.float32)[[order[key] for key in keys]]
        if matrix.shape != (len(keys), DIM) or not np.isfinite(matrix).all():
            raise ValueError('Invalid vector dimensions or numbers')
        peak = np.max(np.abs(matrix), axis=1, keepdims=True)
        if (peak == 0).any():
            raise ValueError('Empty vector')
        yield matrix, np.rint(matrix / peak * 127).astype(np.int8)


def vector_header(records, digest):
    data = dict(format=VECTOR_FORMAT, model='multilingual-e5-small', dimensions=DIM,
                records=records, sha256=digest)
    return json.dumps(data, separators=(',', ':')).encode('utf-8').ljust(HEADER_BYTES, b' ')


def verify_e5(path, db, collection, archive, queries):
    """Check every byte, then compare exact cosines with the Chroma float vectors."""
    import numpy as np
    total = metadata(db)[0]['records']
    expected_size = HEADER_BYTES + total * DIM + archive.stat().st_size
    if collection.count() != total or path.stat().st_size != expected_size:
        raise ValueError('Incomplete vector pack')
    original = np.empty((total, len(queries)), dtype=np.float32)
    portable = np.empty_like(original)
    digest = hashlib.sha256()
    with path.open('rb') as stream:
        header = stream.read(HEADER_BYTES)
        start = 0
        for matrix, encoded in vector_blocks(collection, db):
            payload = stream.read(encoded.nbytes)
            if payload != encoded.tobytes():
                raise ValueError('Mismatched vector')
            digest.update(payload)
            decoded = np.frombuffer(payload, dtype=np.int8).reshape(matrix.shape).astype(np.float32)
            end = start + len(matrix)
            original[start:end] = (matrix @ queries.T) / np.linalg.norm(matrix, axis=1, keepdims=True)
            portable[start:end] = (decoded @ queries.T) / np.linalg.norm(decoded, axis=1, keepdims=True)
            start = end
        if start != total:
            raise ValueError('Mismatched vector count')
        with archive.open('rb') as source:
            while block := source.read(1 << 20):
                if block != stream.read(len(block)):
                    raise ValueError('Mismatched archive bytes')
                digest.update(block)
        if stream.read(1) or header != vector_header(total, digest.hexdigest()):
            raise ValueError('Mismatched vector header or payload checksum')
    top = min(10, total)
    left = np.argsort(-original, axis=0)[:top].T
    right = np.argsort(-portable, axis=0)[:top].T
    matches = [len(set(a).intersection(b)) for a, b in zip(left, right)]
    return dict(records=total, bytes=expected_size, sha256=digest.hexdigest(),
                max_cosine_error=float(np.abs(original - portable).max()), top_k=top, matches=matches,
                first_match=(left[:, 0] == right[:, 0]).tolist())


def export_e5(home, db, collection, encoder, *, verify_only=False):
    total = verify_pack(db, home)['records']
    verify_ids(collection, db, total)
    archive = home / 'library.jsonl.gz'
    target = home / 'library.e5pack'
    queries = encoder.encode(PROBES, query=True)
    if verify_only:
        return verify_e5(target, db, collection, archive, queries)
    # Publish by an atomic rename only after complete readback and verification.
    with tempfile.TemporaryDirectory(dir=home) as directory:
        path = Path(directory) / target.name
        digest = hashlib.sha256()
        with path.open('xb') as output:
            output.write(b' ' * HEADER_BYTES)
            for _, encoded in vector_blocks(collection, db):
                payload = encoded.tobytes()
                output.write(payload)
                digest.update(payload)
            with archive.open('rb') as source:
                while block := source.read(1 << 20):
                    output.write(block)
                    digest.update(block)
            output.seek(0)
            output.write(vector_header(total, digest.hexdigest()))
            output.flush()
            os.fsync(output.fileno())
        report = verify_e5(path, db, collection, archive, queries)
        path.replace(target)
        return report


@contextmanager
def prior_snapshot(previous, home):
    """Open a verified, complete earlier collection without migrating the original."""
    import chromadb
    from chromadb.config import Settings
    if previous == home or not (previous / 'chroma').is_dir():
        raise ValueError('Use a separate completed snapshot as the vector source')
    for name in ('library.sqlite', 'library.jsonl.gz', 'chroma'):
        if (previous / name).is_symlink():
            raise ValueError('Expected a local snapshot')
    if any(f.is_symlink() for f in (previous / 'chroma').rglob('*')):
        raise ValueError('Unexpected link in Chroma data')
    with closing(sqlite3.connect((previous / 'library.sqlite').as_uri() + '?mode=ro', uri=True)) as old:
        info, digest = metadata(old)
        verify_pack(old, previous)
        # Even opening a Chroma client can migrate internal data in place.
        with tempfile.TemporaryDirectory(dir=home) as tmp:
            target = shutil.copytree(previous / 'chroma', Path(tmp) / 'chroma')
            with chromadb.PersistentClient(path=str(target), settings=Settings(anonymized_telemetry=False)) as client:
                collection = client.get_collection(name=COLLECTION, embedding_function=None)
                if collection.metadata != dict(snapshot=digest, model=REVISION, dimensions=DIM, window=WINDOW):
                    raise ValueError('Previous Chroma revision or fingerprint mismatch')
                verify_ids(collection, old, info['records'])
                yield old, collection


def encode_batch(db, batch, encoder, previous=None):
    """Carry across only exact record matches. Preserve new archive order."""
    if previous is None:
        return encoder.encode([text for _, text in batch]), 0
    import numpy as np
    old, collection = previous
    keys = [key for key, _ in batch]
    placeholders = ','.join('?' for _ in keys)
    query = f'SELECT id,title,body,locations,topics FROM docs WHERE id IN ({placeholders})'
    known = {key: fields for key, *fields in old.execute(query, keys)}
    if not known:
        return encoder.encode([text for _, text in batch]), 0
    current = {key: fields for key, *fields in db.execute(query, keys)}
    if any(current.get(key) != fields for key, fields in known.items()):
        raise ValueError('Changed content under a reused record ID')
    rows = collection.get(ids=list(known), include=['embeddings'])
    order = {key: i for i, key in enumerate(rows['ids'])}
    values = np.asarray(rows['embeddings'], dtype=np.float32)
    if (set(order) != set(known) or values.shape != (len(known), DIM) or not np.isfinite(values).all()
            or (np.abs(np.linalg.norm(values, axis=1) - 1) > .001).any()):
        raise ValueError('Invalid prior embeddings')
    result = np.empty((len(batch), DIM), dtype=np.float32)
    new = []
    for i, key in enumerate(keys):
        if key in order:
            result[i] = values[order[key]]
        else:
            new.append(i)
    if new:
        result[new] = encoder.encode([batch[i][1] for i in new])
    return result, len(known)


def build(db, collection, total, encoder, *, limit=None, previous=None):
    started = time.monotonic()
    added = 0
    reused = 0
    existing = collection.count()
    if existing > total:
        raise ValueError('Unexpected existing vectors')
    for batch in batches(db, limit=limit):
        if existing:
            keys = [key for key, _ in batch]
            done = set(collection.get(ids=keys, include=[])['ids'])
            batch = [(k, text) for k, text in batch if k not in done]
        if not batch:
            continue
        vectors, matched = encode_batch(db, batch, encoder, previous)
        reused += matched
        collection.upsert(ids=[key for key, _ in batch], embeddings=vectors)
        added += len(batch)
        if added == len(batch) or added % 1024 < len(batch):
            print(json.dumps(dict(added=added, indexed=collection.count(), total=total,
                                  seconds=round(time.monotonic() - started, 1))), flush=True)
    if not limit or collection.count() == total:
        verify_ids(collection, db, total)
    return dict(indexed=collection.count(), total=total, added=added, reused=reused, encoded=added-reused,
                seconds=round(time.monotonic() - started, 1))


def terms(query):
    return list(dict.fromkeys(re.findall(r'[^\W_]+', query.casefold())))[:24]


def search(db, collection, encoder, query, limit, semantic_only=False):
    words = terms(query)
    if not words or len(query) > 1000 or not collection.count():
        raise ValueError('Expected a question or a phrase and a nonempty collection')
    scores = {}
    count = min(collection.count(), max(limit * 5, 20))
    vectors = collection.query(query_embeddings=encoder.encode([query], query=True),
                               n_results=count, include=['distances'])
    distances = dict(zip(vectors['ids'][0], vectors['distances'][0]))
    for rank, key in enumerate(distances):
        scores[key] = 1 / (30 + rank)
    if not semantic_only:
        expr = ' OR '.join('"' + w + '"' for w in words)
        for rank, (key,) in enumerate(db.execute(
            'SELECT docs.id FROM search JOIN docs ON docs.seq=search.rowid '
            'WHERE search MATCH ? ORDER BY rank LIMIT ?', (expr, count)
        )):
            scores[key] = scores.get(key, 0) + 1 / (30 + rank)
    rows = []
    for key in sorted(scores, key=scores.get, reverse=True)[:limit]:
        seq, title, body, loc, topics = db.execute(
            'SELECT seq,title,body,locations,topics FROM docs WHERE id=?', (key,)
        ).fetchone()
        parts = body.split('\n')
        # Cross-language semantic hits may have no matching words at all.
        # Prefer the chunk supplying the embedding excerpt when overlap is tied.
        excerpt = topics.partition(' — ')[2].partition(' — ')[0]
        def relevance(n):
            overlap = len(set(words).intersection(re.findall(r'[^\W_]+', parts[n].casefold())))
            return overlap, bool(excerpt and excerpt in parts[n])
        i = max(range(len(parts)), key=relevance)
        rows.append(dict(record=seq, source=title + ' · ' + json.loads(loc)[i],
                         text=parts[i], distance=distances.get(key)))
    return rows


def run(args):
    previous = private_path(args.reuse_from) if getattr(args, 'reuse_from', None) else None
    home = configure(args.home)
    with closing(sqlite3.connect((home / 'library.sqlite').as_uri() + '?mode=ro', uri=True)) as db:
        info, digest = metadata(db)
        if args.command == 'verify-pack':
            return verify_pack(db, home)
        import chromadb
        from chromadb.config import Settings
        total = info['records']
        schema = dict(snapshot=digest, model=REVISION, dimensions=DIM, window=WINDOW)
        with chromadb.PersistentClient(path=str(home / 'chroma'), settings=Settings(anonymized_telemetry=False)) as client:
            if args.command == 'build':
                collection = client.get_or_create_collection(
                    name=COLLECTION, embedding_function=None, metadata=schema,
                    configuration={'hnsw': {'space': 'cosine', 'num_threads': 1}},
                )
            else:
                collection = client.get_collection(name=COLLECTION, embedding_function=None)
            if collection.metadata != schema:
                raise ValueError('Snapshot fingerprint or model mismatch')
            if args.command == 'verify':
                verify_ids(collection, db, total)
                return dict(indexed=collection.count(), total=total, dimensions=DIM)
            encoder = E5(home)
            if args.command == 'build':
                with (prior_snapshot(previous, home) if previous else nullcontext()) as source:
                    return build(db, collection, total, encoder, limit=args.limit, previous=source)
            if args.command in ('export-e5', 'verify-e5'):
                return export_e5(home, db, collection, encoder, verify_only=args.command == 'verify-e5')
            if args.command == 'query':
                partial = collection.count() != total
                if partial and not args.allow_partial:
                    raise ValueError('Incomplete collection')
                question = sys.stdin.readline(1002).strip()
                # The SQLite index is complete even when the vector store is a sample.
                rows = search(db, collection, encoder, question, args.top, args.semantic_only or partial)
                return dict(indexed=collection.count(), total=total, results=rows if args.show else
                            [dict(record=r['record'], distance=r['distance']) for r in rows])


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('home', help='Owner-only snapshot directory outside the project')
    commands = cli.add_subparsers(dest='command', required=True)
    builder = commands.add_parser('build')
    builder.add_argument('--limit', type=int, help='Build the first N groups as a resumable sample')
    builder.add_argument('--reuse-from', help='Copy exact matches from a previous complete private snapshot')
    commands.add_parser('verify-pack')
    commands.add_parser('verify')
    commands.add_parser('export-e5', help='Create a verified portable library.e5pack')
    commands.add_parser('verify-e5', help='Check all vectors, archive bytes and search probes')
    q = commands.add_parser('query', help='Read one question from stdin')
    q.add_argument('--show', action='store_true', help='Print private passages and titles locally')
    q.add_argument('--allow-partial', action='store_true', help='Allow a sample index')
    q.add_argument('--semantic-only', action='store_true')
    q.add_argument('--top', type=int, choices=range(1, 21), default=5)
    args = cli.parse_args()
    if args.command == 'build' and args.limit is not None and args.limit < 1:
        cli.error('limit must be positive')
    try:
        print(json.dumps(run(args), ensure_ascii=False))
    except Exception as error:
        # Do not print exception messages containing private inputs.
        print(f'Offline {args.command} failed ({type(error).__name__}). Check the private directory, '
              'dependencies, snapshot, model files and requested command.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
