"""Run with python3 -B tests/manifest.py in the report generator environment."""
from contextlib import closing
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    "reports", Path(__file__).resolve().parents[1] / "scripts/manifest.py"
)
reports = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reports)


class OfflineReport(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.addCleanup(setattr, reports, "ROOT", reports.ROOT)
        reports.ROOT = self.home
        self.additions = self.home / "offline-additions.json"
        self.additions.write_text('[{"title":"Personal edition"}]', encoding="utf-8")
        self.hosted = [{"title": "Test book", "shelf": "Example", "records": 1,
                        "groups": [{"id": "a", "locations": ["p. 1", "p. 1"]}]}]
        # Omit the body and topics columns entirely. Reporting uses metadata alone.
        with closing(sqlite3.connect(self.home / "library.sqlite")) as db:
            db.execute("CREATE TABLE docs(seq,id,title,locations)")
            db.execute("CREATE TABLE snapshot(format,titles,records,passages,digest)")
            db.executemany("INSERT INTO docs VALUES (?,?,?,?)", [
                (1, "a", "Test book", '["p. 1","p. 1"]'),
                (2, "b", "Personal edition", '["p. 10"]'),
            ])
            digest = hashlib.sha256(b"a\nb\n").hexdigest()
            db.execute("INSERT INTO snapshot VALUES ('epignosis-library-v1',2,2,3,?)", (digest,))
            db.commit()

    def test_groups_and_distinct_locations(self):
        self.assertEqual(reports.offline_titles(self.home, self.hosted), [
            ["Personal edition", "Offline only", "Private editions", 1, 1, 1],
            ["Test book", "Pinecone and offline", "Example", 2, 1, 1],
        ])

    def test_rejects_unlisted_titles(self):
        self.additions.write_text("[]", encoding="utf-8")
        with self.assertRaisesRegex(ValueError, "private titles"):
            reports.offline_titles(self.home, self.hosted)

    def test_rejects_incomplete_or_changed_snapshots(self):
        file = self.home / "library.sqlite"
        original = file.read_bytes()
        for sql in [
            "UPDATE docs SET id='c' WHERE seq=1",
            "UPDATE docs SET id='a' WHERE seq=2",
            "UPDATE docs SET id='c' WHERE seq=2",
            """UPDATE docs SET locations='["p. 1","p. 2"]' WHERE seq=1""",
            "UPDATE snapshot SET passages=1",
            "DELETE FROM docs WHERE seq=1",
        ]:
            with self.subTest(sql=sql):
                file.write_bytes(original)
                with closing(sqlite3.connect(file)) as db:
                    db.execute(sql)
                    db.commit()
                with self.assertRaises(ValueError):
                    reports.offline_titles(self.home, self.hosted)


if __name__ == "__main__":
    unittest.main()
