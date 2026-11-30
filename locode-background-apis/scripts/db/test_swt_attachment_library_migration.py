"""Verify the scoped attachment SQL on isolated fixtures; MySQL syntax was dry-run separately."""
import sqlite3
import unittest
from pathlib import Path

OLD = "d952359fd49f4489a137b3090ff7a8f9"
APP = "P5r46zx8"
ATTACHMENTS = "tlwtDiApSHSmo81MdlknNA"
ADMIN = "409ec3744b0b4bfb980c19"
KEPT = "d70c0323aaea7a5448c3f27edbfe327f"
SQL = (Path(__file__).resolve().parents[2] / "deploy/sql/20261116_swt_attachment_library.sql").read_text(encoding="utf-8")
SQL = SQL.replace("START TRANSACTION;", "BEGIN;").replace(" FOR UPDATE", "")


class AttachmentLibraryMigrationTest(unittest.TestCase):
    def test_preserves_file_identity_and_unrelated_library_without_granting_development(self):
        with sqlite3.connect(":memory:") as db:
            db.executescript("""
                CREATE TABLE f_application_info (APPLICATION_ID TEXT PRIMARY KEY);
                CREATE TABLE f_file_library_info (library_id TEXT PRIMARY KEY, library_type TEXT);
                CREATE TABLE f_file_folder_info (folder_id TEXT PRIMARY KEY, library_id TEXT, parent_folder TEXT, folder_name TEXT, read_power TEXT, write_power TEXT);
                CREATE TABLE f_file_info (file_id TEXT PRIMARY KEY, library_id TEXT, application_id TEXT, top_unit TEXT, folder_id TEXT, file_md5 TEXT);
                CREATE TABLE f_work_group (group_id TEXT, user_code TEXT, role_code TEXT);
            """)
            db.execute("INSERT INTO f_application_info VALUES (?)", (APP,))
            db.executemany("INSERT INTO f_file_library_info VALUES (?,?)", [(APP, "I"), (OLD, "I"), (KEPT, "U")])
            folders = [(APP, APP, "/", "root", "W", "W"), (ATTACHMENTS, APP, APP, "attachments", "P", "T"),
                       (OLD, OLD, "/", "root", "P", "W"), (ADMIN, OLD, OLD, "行政审批", "P", "W"),
                       ("source-child", OLD, ADMIN, "节点附件", "P", "W"), (KEPT, KEPT, "/", "root", "W", "W")]
            db.executemany("INSERT INTO f_file_folder_info VALUES (?,?,?,?,?,?)", folders)
            files = [("source-file", OLD, APP, "Txuy9xgj", "source-child", "unchanged-content"),
                     ("project-file", APP, APP, "Txuy9xgj", ATTACHMENTS, "existing-content"),
                     ("kept-file", KEPT, "other-app", "Txuy9xgj", KEPT, "keep-content")]
            db.executemany("INSERT INTO f_file_info VALUES (?,?,?,?,?,?)", files)
            db.executemany("INSERT INTO f_work_group VALUES (?,?,?)", [(APP, "developer", "member"), (OLD, "business-user", "member")])
            db.commit()
            db.executescript(SQL)
            self.assertEqual(("source-file", APP, APP, "Txuy9xgj", "source-child", "unchanged-content"), db.execute("SELECT * FROM f_file_info WHERE file_id='source-file'").fetchone())
            self.assertEqual((APP, ATTACHMENTS, "P", "W"), db.execute("SELECT library_id,parent_folder,read_power,write_power FROM f_file_folder_info WHERE folder_id=?", (ADMIN,)).fetchone())
            self.assertEqual(files[1:], db.execute("SELECT * FROM f_file_info WHERE file_id<>'source-file' ORDER BY file_id DESC").fetchall())
            self.assertEqual([(APP, "developer", "member")], db.execute("SELECT * FROM f_work_group").fetchall())
            self.assertEqual((KEPT, "U"), db.execute("SELECT * FROM f_file_library_info WHERE library_id=?", (KEPT,)).fetchone())
            self.assertEqual(0, db.execute("SELECT COUNT(*) FROM f_file_library_info WHERE library_id=?", (OLD,)).fetchone()[0])
            before = list(db.iterdump())
            db.executescript(SQL)
            self.assertEqual(before, list(db.iterdump()))


if __name__ == "__main__":
    unittest.main()
