"""Produce synthetic E5 reference vectors for tests/semantic-qa.cjs only."""
from contextlib import closing
import base64
import gzip
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import sys

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('local_chroma', root / 'scripts/offline-chroma.py')
chroma = importlib.util.module_from_spec(spec)
spec.loader.exec_module(chroma)
model = chroma.E5(chroma.configure(sys.argv[1]))
examples = [
    'How do I learn the prayers of the hours?',
    'ما معنى التجسد؟',
    'الصوم والصلاة في الكنيسة',
    'Ⲡⲉⲛⲓⲱⲧ ⲉⲧ ϧⲉⲛ ⲛⲓⲫⲏⲟⲩⲓ',
    'Κύριε ἐλέησον',
    'Prière et jeûne • 1 Jean 5:16',
    'Where do airplanes land?',
    'How do we pray? ' * 60,
    'كيف نصلي؟ ' * 70,
    'fasting and prayer in church',
    'عمل الخبز',
]
topics = ['Where do airplanes land?', 'الصوم والصلاة في الكنيسة', 'How to bake bread.']


class SyntheticCollection:
    def get(self, *, ids, include):
        assert include == ['embeddings']
        return {'ids': ids, 'embeddings': model.encode(topics)}


# Exercise the actual signed-byte export without opening a user's collection.
with closing(sqlite3.connect(':memory:')) as db:
    db.execute('CREATE TABLE docs(seq INTEGER PRIMARY KEY, id TEXT, topics TEXT)')
    db.executemany('INSERT INTO docs VALUES(?,?,?)', [(i, str(i), text) for i, text in enumerate(topics)])
    _, vectors = next(chroma.vector_blocks(SyntheticCollection(), db))

records = [{'format': 'epignosis-library-v1', 'titles': len(topics),
            'records': len(topics), 'passages': len(topics)}]
records.extend({'title': 'Sample ' + str(i), 'body': body, 'topics': body,
                'locations': ['p. ' + str(i)]} for i, body in enumerate(topics, 1))
archive = gzip.compress(('\n'.join(map(json.dumps, records)) + '\n').encode())
payload = vectors.tobytes() + archive
pack = chroma.vector_header(len(topics), hashlib.sha256(payload).hexdigest()) + payload

print(json.dumps({
    'pack': base64.b64encode(pack).decode(),
    'queries': [{'text': text, 'vector': model.encode([text], query=True)[0].tolist()}
                for text in examples],
    'passages': vectors.flatten().tolist(),
}))
