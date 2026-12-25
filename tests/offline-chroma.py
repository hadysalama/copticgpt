"""Opt-in local integration test. Pass the directory containing the pinned model."""
import argparse
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile

base = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('local_chroma', base / 'scripts/offline-chroma.py')
local = importlib.util.module_from_spec(spec)
spec.loader.exec_module(local)
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('home')
parser.add_argument('--save-fixture', action='store_true', help='Save the synthetic browser fixture in the private directory')
args = parser.parse_args()
home = local.configure(args.home)
import chromadb
from chromadb.config import Settings
import numpy as np

encoder = local.E5(home)
db = sqlite3.connect(':memory:')
db.executescript('''
    CREATE TABLE docs(seq INTEGER PRIMARY KEY,id TEXT,title TEXT,body TEXT,locations TEXT,topics TEXT);
    CREATE VIRTUAL TABLE search USING fts5(body,content='docs',content_rowid='seq',detail=none,columnsize=0);
    CREATE TABLE snapshot(format TEXT,titles INTEGER,records INTEGER,passages INTEGER,digest TEXT);
''')
texts = ['Where do airplanes land?', 'الصوم والصلاة في الكنيسة', 'How to bake bread.']
keys = ['c', 'a', 'b']
for n, text in enumerate(texts):
    db.execute('INSERT INTO docs VALUES(?,?,?,?,?,?)', (n+1, keys[n], 'fixture', text, '["p. 1"]', text))
db.execute("INSERT INTO search(search) VALUES ('rebuild')")
info = dict(format='epignosis-library-v1', titles=1, records=3, passages=3)
digest = hashlib.sha256(b'c\na\nb\n').hexdigest()
db.execute('INSERT INTO snapshot VALUES(?,?,?,?,?)', (*info.values(), digest))
settings = Settings(anonymized_telemetry=False)
with tempfile.TemporaryDirectory(dir=home) as folder:
    archive = Path(folder) / 'library.jsonl.gz'
    with gzip.open(archive, 'wt', encoding='utf-8') as output:
        print(json.dumps(info), file=output)
        for text in texts:
            print(json.dumps(dict(title='fixture', body=text, locations=['p. 1'], topics=text)), file=output)
    original_archive = archive.read_bytes()
    with chromadb.PersistentClient(path=folder, settings=settings) as client:
        collection = client.create_collection(
            local.COLLECTION, embedding_function=None,
            configuration={'hnsw': {'space': 'cosine', 'num_threads': 1}},
        )
        assert local.build(db, collection, 3, encoder, limit=1)['indexed'] == 1
        try:
            local.export_e5(Path(folder), db, collection, encoder)
        except ValueError:
            assert not (Path(folder) / 'library.e5pack').exists()
        else:
            raise AssertionError('Partial collection was accepted')
    with chromadb.PersistentClient(path=folder, settings=settings) as client:
        collection = client.get_collection(local.COLLECTION, embedding_function=None)
        assert local.build(db, collection, 3, encoder)['added'] == 2
        assert local.build(db, collection, 3, encoder)['added'] == 0
        assert local.search(db, collection, encoder, 'fasting and prayer in church', 1, True)[0]['record'] == 2
        assert local.search(db, collection, encoder, 'عمل الخبز', 1, True)[0]['record'] == 3
        assert local.search(db, collection, encoder, 'airplanes', 1)[0]['record'] == 1
        report = local.export_e5(Path(folder), db, collection, encoder)
        assert local.export_e5(Path(folder), db, collection, encoder, verify_only=True) == report
        assert report['max_cosine_error'] < .01
        path = Path(folder) / 'library.e5pack'
        raw = path.read_bytes()
        assert len(raw) == 1024 + 3 * 384 + len(original_archive)
        assert raw[1024 + 3 * 384:] == original_archive == archive.read_bytes()
        header = json.loads(raw[:1024])
        assert raw[:1024].rstrip(b' ').endswith(b'}')
        assert header == dict(format='epignosis-e5-v1', model='multilingual-e5-small', dimensions=384,
                              records=3, sha256=hashlib.sha256(raw[1024:]).hexdigest())
        vectors = np.frombuffer(raw, dtype=np.int8, count=3 * 384, offset=1024).reshape(3, 384)
        assert (vectors >= -127).all() and (np.max(np.abs(vectors), axis=1) == 127).all()
        class Reordered:
            def get(self, **kwargs):
                result = collection.get(**kwargs)
                return {key: result[key][::-1] for key in ('ids', 'embeddings')}
        assert next(local.vector_blocks(Reordered(), db))[1].tobytes() == vectors.tobytes()
        class OnlyNew:
            def encode(self, batch):
                assert batch == ['new topic']
                return encoder.encode(batch)
        mixed = [('a', texts[1]), ('new', 'new topic'), ('c', texts[0])]
        carried, reused = local.encode_batch(db, mixed, OnlyNew(), (db, Reordered()))
        assert reused == 2
        cached = collection.get(ids=['a', 'c'], include=['embeddings'])
        for i in (0, 2):
            before = cached['embeddings'][cached['ids'].index(mixed[i][0])]
            assert np.allclose(carried[i], before)
        assert np.allclose(carried[1], encoder.encode(['new topic'])[0])
        changed = sqlite3.connect(':memory:')
        db.commit()
        db.backup(changed)
        changed.execute("UPDATE docs SET body='a different reading' WHERE id='c'")
        try:
            local.encode_batch(changed, mixed, OnlyNew(), (db, Reordered()))
        except ValueError:
            pass
        else:
            raise AssertionError('Changed book content was assigned an old vector')
        changed.close()
        probes = encoder.encode(['fasting and prayer in church', 'عمل الخبز'], query=True)
        cosines = probes @ (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).T
        assert np.argmax(cosines, axis=1).tolist() == [1, 2]
        if args.save_fixture:
            (home / 'fixture.e5pack').write_bytes(raw)
        for i in [0, 1024, len(raw) - 1]:
            corrupt = bytearray(raw)
            corrupt[i] ^= 1
            path.write_bytes(corrupt)
            try:
                local.verify_e5(path, db, collection, archive, probes)
            except ValueError:
                continue
            raise AssertionError('Corrupt pack was accepted')
print('Persistent resume, English and Arabic search, vector pack export and corruption checks passed.')
