#!/usr/bin/env python3
"""Initialize a new, empty catalog after installing the five platform tables."""
import argparse
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import tempfile
import uuid


BUSINESS_TABLES = ("RELEASE", "ENTRY", "CANDIDATE", "OPERATION")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def create_archive_marker(archive, marker, identity):
    if not archive.exists():
        archive.mkdir(mode=0o700)
        sync_directory(archive.parent)
    with tempfile.NamedTemporaryFile(dir=archive, delete=False) as temporary:
        try:
            temporary.write(json.dumps(identity).encode())
            temporary.flush()
            os.fsync(temporary.fileno())
            try:
                os.link(temporary.name, marker)
                sync_directory(archive)
            except FileExistsError:
                pass
        finally:
            Path(temporary.name).unlink(missing_ok=True)


class CatalogDatabase:
    def __init__(self, mysql, defaults, socket, schema):
        require(re.fullmatch(r"[a-zA-Z0-9_]+", schema), "Invalid platform database name")
        transport = ["--protocol=SOCKET", "--socket=" + str(socket)] if socket else []
        self.command = [mysql, "--defaults-file=" + str(defaults), *transport, "--database=" + schema,
                        "--batch", "--raw", "--skip-column-names", "--binary-mode"]

    def query(self, sql):
        response = subprocess.run(self.command, input=sql.encode(), capture_output=True)
        require(response.returncode == 0, "MySQL catalog query failed")
        return response.stdout.decode()

    def insert_control(self, control):
        # A competing initialisation or a write in the five-table database must leave existing rows intact.
        checks = "".join("INSERT INTO empty_guard SELECT COUNT(*) FROM F_SPECIALTY_" + table + ";\n"
                         for table in ("CONTROL", *BUSINESS_TABLES))
        encoded = json.dumps(control).encode().hex()
        self.query("SET SESSION TRANSACTION ISOLATION LEVEL SERIALIZABLE;\n"
                   "CREATE TEMPORARY TABLE empty_guard (n BIGINT CHECK (n=0));\n"
                   "START TRANSACTION;\n" + checks + "INSERT INTO F_SPECIALTY_CONTROL (CONTROL_KEY,CONTROL_VALUE) "
                   + "VALUES ('catalog', CONVERT(X'" + encoded + "' USING utf8mb4));\nCOMMIT;")


def git(path, *args):
    # Use only the explicit repository even if the caller's shell exports Git repository overrides.
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    result = subprocess.run(["git", "--git-dir=" + str(path), *args], env=env, capture_output=True)
    require(result.returncode == 0, "Expected an accessible, dedicated empty bare Git repository")
    return result.stdout.decode().strip()


def validate_repository(path, branch, initialized):
    require(not path.is_symlink(), "Repository cannot be a symbolic link")
    if path.is_dir() and any(path.iterdir()):
        bare_files = {"HEAD", "config", "description", "hooks", "info", "objects", "refs", "branches", "packed-refs", "reftable"}
        require(all(item.name in bare_files and not item.is_symlink() for item in path.iterdir()),
                "Expected a dedicated empty bare Git directory")
        require(git(path, "rev-parse", "--is-bare-repository") == "true", "Repository must be bare")
        require(git(path, "symbolic-ref", "HEAD") == "refs/heads/" + branch, "Unexpected default branch")
        require(not git(path, "for-each-ref", "--count=1", "--format=%(objectname)"), "Repository already contains refs")
        counts = dict(line.split(": ", 1) for line in git(path, "count-objects", "-v").splitlines())
        require(all(counts.get(key) == "0" for key in ("count", "in-pack", "packs", "garbage"))
                and "alternate" not in counts and not (path / "objects/info/alternates").exists(),
                "Repository already contains object history")
        return
    require(not initialized and (not path.exists() or path.is_dir()), "Expected the original initialized repository")
    path.mkdir(mode=0o700, parents=False, exist_ok=True)
    git(path, "init", "--bare", "--template=", "--initial-branch=" + branch, str(path))


def catalog_state(db, archive_id):
    require(all(not db.query("SELECT 1 FROM F_SPECIALTY_" + name + " LIMIT 1").strip()
                for name in BUSINESS_TABLES), "Catalog already contains business data")
    value = db.query("SELECT CONTROL_VALUE FROM F_SPECIALTY_CONTROL WHERE CONTROL_KEY='catalog'").strip()
    if not value:
        require(not db.query("SELECT 1 FROM F_SPECIALTY_CONTROL LIMIT 1").strip(), "Unexpected control state")
        return False
    state = json.loads(value)
    require(state.get("schemaVersion") == 1 and state.get("archiveId") == archive_id and state.get("confirmedSeq") == 0
            and state.get("semanticSeq") == 0
            and state.get("activeReleaseId") is None and state.get("confirmedReleaseId") is None,
            "Existing control does not describe this empty installation")
    return True


def initialize(db, archive, repo, branch, archive_id):
    require(str(uuid.UUID(archive_id)) == archive_id, "Expected a canonical archive UUID")
    a, r = archive.resolve(), repo.resolve()
    require(a != r and a not in r.parents and r not in a.parents, "Archive and bare repository must be separate")
    require(not archive.is_symlink() and not repo.is_symlink(), "Storage path cannot be a symbolic link")
    require(subprocess.run(["git", "check-ref-format", "--branch", branch], capture_output=True).returncode == 0,
            "Invalid Git branch")
    existing = catalog_state(db, archive_id)
    marker = archive / "catalog-archive.json"
    identity = {"schemaVersion": 1, "archiveId": archive_id}
    if archive.exists():
        require(archive.is_dir() and archive.stat().st_mode & 0o077 == 0, "Expected an owner-only private archive")
        require(not marker.is_symlink() and all(p == marker for p in archive.iterdir()), "Expected an empty private archive")
    if existing or marker.exists():
        require(marker.is_file() and json.loads(marker.read_bytes()) == identity, "Private archive identity mismatch")
    validate_repository(repo, branch, existing)
    if not marker.exists():
        create_archive_marker(archive, marker, identity)
        require(json.loads(marker.read_bytes()) == identity, "Private archive identity mismatch")
    if not existing:
        control = dict(schemaVersion=1, archiveId=archive_id, confirmedSeq=0, semanticSeq=0,
                       confirmedReleaseId=None, activeReleaseId=None, workerEpoch=0, leaseUntil=None)
        try:
            db.insert_control(control)
        except ValueError:
            # Concurrent identical initializations or a lost commit response can use the completed control.
            if not catalog_state(db, archive_id):
                raise
    require(catalog_state(db, archive_id), "Empty catalog guard failed")
    return archive_id


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--platform-schema", required=True)
    parser.add_argument("--mysql", default="mysql")
    parser.add_argument("--socket", type=Path)
    parser.add_argument("--defaults-file", required=True, type=Path)
    parser.add_argument("--archive", required=True, type=Path)
    parser.add_argument("--git-dir", required=True, type=Path)
    parser.add_argument("--branch", default="main")
    parser.add_argument("--archive-id", required=True, help="One stable, lowercase UUID for this installation and retries")
    args = parser.parse_args()
    os.umask(0o077)
    require(args.defaults_file.is_file() and not args.defaults_file.is_symlink()
            and args.defaults_file.stat().st_mode & 0o077 == 0, "MySQL defaults file must be private")
    db = CatalogDatabase(args.mysql, args.defaults_file, args.socket, args.platform_schema)
    initialize(db, args.archive, args.git_dir, args.branch, args.archive_id)
    print("Empty catalog verified. Confirmed sequence 0. Archive ID", args.archive_id)


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError) as problem:
        sys.exit(str(problem))
