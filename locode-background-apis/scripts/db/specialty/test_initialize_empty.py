from pathlib import Path
import json
import subprocess
import tempfile
import unittest
import uuid

from initialize_empty import initialize


class Database:
    """Represent the native empty-table guard; the release-scale suite uses real InnoDB."""
    def __init__(self):
        self.catalog = None
        self.occupied = set()
        self.inserts = 0

    def query(self, sql):
        if "SELECT CONTROL_VALUE" in sql:
            return json.dumps(self.catalog) if self.catalog else ""
        return "1" if any("F_SPECIALTY_" + name + " LIMIT" in sql for name in self.occupied) else ""

    def insert_control(self, control):
        assert self.catalog is None
        self.catalog = control
        self.inserts += 1


class EmptyInstallTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        p = Path(self.temp.name)
        self.db, self.archive, self.repo = Database(), p / "private", p / "bare.git"
        self.id = str(uuid.uuid4())

    def initialize(self):
        return initialize(self.db, self.archive, self.repo, "main", self.id)

    def test_retry_preserves_control_and_archive_identity(self):
        self.assertEqual(self.id, self.initialize())
        self.assertEqual(self.id, self.initialize())
        self.assertEqual(1, self.db.inserts)
        self.assertEqual(self.id, self.db.catalog["archiveId"])
        self.assertTrue((self.repo / "HEAD").is_file())
        self.id = str(uuid.uuid4())
        with self.assertRaises(ValueError):
            self.initialize()

    def test_unreachable_git_object_is_not_a_new_repository(self):
        subprocess.run(["git", "init", "--bare", "--initial-branch=main", self.repo], check=True, capture_output=True)
        subprocess.run(["git", "--git-dir=" + str(self.repo), "hash-object", "-w", "--stdin"], input=b"history",
                       check=True, capture_output=True)
        with self.assertRaises(ValueError):
            self.initialize()
        self.assertIsNone(self.db.catalog)
        self.assertFalse(self.archive.exists())

    def test_existing_private_contents_or_business_rows_are_never_overwritten(self):
        self.db.occupied.add("OPERATION")
        with self.assertRaises(ValueError):
            self.initialize()
        self.assertFalse(self.archive.exists())
        self.db.occupied.clear()
        self.archive.mkdir(mode=0o700)
        (self.archive / "private-material").write_text("preserve")
        with self.assertRaises(ValueError):
            self.initialize()
        self.assertEqual("preserve", (self.archive / "private-material").read_text())
        self.assertIsNone(self.db.catalog)

    def test_joint_or_missing_previously_bound_storage_is_rejected(self):
        with self.assertRaises(ValueError):
            initialize(self.db, self.archive, self.archive / "bare.git", "main", self.id)
        self.initialize()
        (self.archive / "catalog-archive.json").unlink()
        with self.assertRaises((ValueError, FileNotFoundError)):
            self.initialize()
        self.assertEqual(1, self.db.inserts)
