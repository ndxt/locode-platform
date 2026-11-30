"""Run the shipped role-data SQL against isolated project/library/tenant fixtures."""
import sqlite3
import unittest
from pathlib import Path


MIGRATION = (Path(__file__).resolve().parents[2] / "deploy/sql/20261116_work_group_roles.sql").read_text(
    encoding="utf-8"
)


class WorkGroupRolesMigrationTest(unittest.TestCase):
    def test_migrates_project_and_library_roles_without_changing_other_data(self):
        with sqlite3.connect(":memory:") as connection:
            connection.executescript("""
                CREATE TABLE f_work_group (
                    group_id TEXT, user_code TEXT, top_unit TEXT, role_code TEXT,
                    auth_params TEXT, auth_desc TEXT, creator TEXT, create_time TEXT,
                    PRIMARY KEY (group_id, user_code)
                );
                CREATE TABLE f_user_role (user_code TEXT, role_code TEXT);
                INSERT INTO f_user_role VALUES ('user-a', 'developer');
            """)
            before = [
                ("app-a", "user-a", "tenant-a", "developer", "scope", "研发", "admin", "2026-11-16"),
                ("app-a", "user-b", "tenant-a", "projectMember", None, "协作", "admin", "2026-11-16"),
                ("app-a", "user-c", "tenant-a", "manager", None, "负责人", "admin", "2026-11-16"),
                ("library-a", "user-a", "tenant-a", "projectMember", None, "文件", "admin", "2026-11-16"),
                ("library-g", "user-b", "tenant-a", "member", None, "文件", "admin", "2026-11-16"),
            ] + [
                ("tenant-a", role, "tenant-a", role, None, "租户", "admin", "2026-11-16")
                for role in ("tenantOwner", "tenantAdmin", "tenantMember", "orgAdmin", "resourceAdmin")
            ]
            connection.executemany("INSERT INTO f_work_group VALUES (?,?,?,?,?,?,?,?)", before)
            expected = sorted(
                row[:3] + ("member" if row[3] in ("developer", "projectMember") else row[3],) + row[4:]
                for row in before
            )
            connection.executescript(MIGRATION)
            self.assertEqual(expected, connection.execute(
                "SELECT * FROM f_work_group ORDER BY group_id,user_code"
            ).fetchall())
            self.assertEqual([("user-a", "developer")], connection.execute("SELECT * FROM f_user_role").fetchall())

            # A second deployment must not alter data or require old-role runtime fallbacks.
            connection.executescript(MIGRATION)
            self.assertEqual(expected, connection.execute(
                "SELECT * FROM f_work_group ORDER BY group_id,user_code"
            ).fetchall())


if __name__ == "__main__":
    unittest.main()
