#!/usr/bin/env python3
"""Run SpecialtyFullScaleTest with a new, loopback-only MySQL, Elasticsearch and Git corpus."""
import argparse
from contextlib import ExitStack, closing
import json
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request


def port():
    with closing(socket.socket()) as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def wait_for(label, proc, check, timeout=120):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        if proc.poll() is not None:
            raise RuntimeError(label + " exited; inspect its isolated log")
        try:
            if check():
                return
        except OSError:
            pass
        time.sleep(0.25)
    raise RuntimeError(label + " did not become ready; inspect its isolated log")


def stop(proc):
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=45)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait()


def record_capacity(root, mysql_home, options, sock, es_port):
    tables = ["F_SPECIALTY_" + key for key in ("CONTROL", "RELEASE", "ENTRY", "CANDIDATE", "OPERATION")]
    client = [str(mysql_home / "bin/mysql"), "--defaults-file=" + str(options), "--protocol=SOCKET",
              "--socket=" + str(sock), "--database=locode_specialty_100k_test", "--batch", "--skip-column-names"]
    subprocess.run(client, input=("ANALYZE TABLE " + ",".join(tables)).encode(), stdout=subprocess.DEVNULL, check=True)
    counts = " UNION ALL ".join("SELECT '" + table + "' AS name, COUNT(*) AS n FROM " + table for table in tables)
    sql = ("SELECT name,n,DATA_LENGTH,INDEX_LENGTH FROM (" + counts + ") AS counts JOIN information_schema.tables "
           "ON table_schema=DATABASE() AND table_name=counts.name ORDER BY name")
    rows = subprocess.check_output(client, input=sql.encode(), text=False).decode().splitlines()
    sql_report = {}
    for line in rows:
        name, count, data_bytes, index_bytes = line.split("\t")
        sql_report[name] = dict(rows=int(count), dataBytes=int(data_bytes), secondaryIndexBytes=int(index_bytes))
    if len(sql_report) != len(tables):
        raise RuntimeError("Incomplete fixture table statistics")
    with urllib.request.urlopen("http://127.0.0.1:" + str(es_port) + "/locode-specialty/_stats/store,docs", timeout=10) as response:
        es = json.load(response)["_all"]["primaries"]
    remote = root / "corpus/remote.git"
    git = ["git", "--git-dir=" + str(remote)]
    refs = subprocess.check_output([*git, "show-ref"])
    before = int(subprocess.check_output(["du", "-sk", str(remote)]).split()[0]) * 1024
    start = time.monotonic()
    subprocess.run([*git, "-c", "pack.threads=2", "repack", "-a", "-d", "-b"], check=True)
    pack_seconds = time.monotonic() - start
    if subprocess.check_output([*git, "show-ref"]) != refs:
        raise RuntimeError("Fixture Git refs changed during receiver maintenance")
    paths = ("corpus/writer.git", "corpus/remote.git", "corpus/private", "mysql-data", "es-data")
    allocated = {path: int(subprocess.check_output(["du", "-sk", str(root / path)]).split()[0]) * 1024 for path in paths}
    report = dict(mysql=sql_report, elasticsearch=dict(primariesBytes=es["store"]["size_in_bytes"],
                  luceneDocs=es["docs"]["count"]), allocatedBytes=allocated,
                  receiverMaintenance=dict(beforeBytes=before, afterBytes=allocated["corpus/remote.git"],
                                           seconds=round(pack_seconds, 3)))
    (root / "capacity.json").write_text(json.dumps(report, indent=2) + "\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mysql-home", required=True, type=Path, help="MySQL 8.0.16+ or 9 test distribution")
    parser.add_argument("--es-home", required=True, type=Path, help="Clean unpacked Elasticsearch 7.17 test distribution")
    parser.add_argument("--work-dir", required=True, type=Path, help="New private directory; retained after verification")
    parser.add_argument("--count", type=int, default=100000)
    args = parser.parse_args()
    if not 1000 <= args.count <= 10_000_000 or args.count % 1000:
        parser.error("--count must be a multiple of 1000 in [1000, 10000000]")
    os.umask(0o077)
    root = args.work_dir.resolve()
    root.mkdir(mode=0o700)
    project = Path(__file__).resolve().parents[4]
    mysql_home = args.mysql_home.resolve()
    data, options = root / "mysql-data", root / "mysql.cnf"
    mysql_port, es_port, transport = port(), port(), port()
    if len({mysql_port, es_port, transport}) != 3:
        raise RuntimeError("Retry with a new work directory to allocate distinct ports")
    # Short enough for Unix socket paths even if the retained workspace is deeply nested.
    with tempfile.TemporaryDirectory(prefix="spsock-") as short, ExitStack() as services:
        sock = Path(short) / "mysql.sock"
        server = [str(mysql_home / "bin/mysqld"), "--no-defaults", "--basedir=" + str(mysql_home),
                  "--datadir=" + str(data), "--log-error=" + str(root / "mysql.log")]
        subprocess.run([*server, "--initialize-insecure"], check=True)
        args_mysql = [*server, "--mysqlx=OFF", "--socket=" + str(sock), "--pid-file=" + str(root / "mysqld.pid")]
        client = [str(mysql_home / "bin/mysql"), "--no-defaults", "--protocol=SOCKET", "--socket=" + str(sock),
                  "--user=root", "--batch"]
        local = subprocess.Popen([*args_mysql, "--skip-networking"])
        services.callback(stop, local)
        wait_for("MySQL bootstrap", local, lambda: sock.exists() and subprocess.run(
            [*client, "-e", "SELECT 1"], capture_output=True).returncode == 0)
        pwd, admin = secrets.token_hex(24), secrets.token_hex(28)
        options.write_text("[client]\nuser=root\npassword=" + admin + "\n")
        ddl = (project / "locode-background-apis/src/main/resources/db/bootstrap/specialty-mysql.sql").read_text()
        bootstrap = ("CREATE DATABASE locode_specialty_100k_test; USE locode_specialty_100k_test;\n" + ddl
                     + "\nCREATE USER 'scale_fixture'@'127.0.0.1' IDENTIFIED BY '" + pwd + "';"
                     + "GRANT ALL ON locode_specialty_100k_test.* TO 'scale_fixture'@'127.0.0.1';"
                     + "ALTER USER 'root'@'localhost' IDENTIFIED BY '" + admin + "';")
        p = subprocess.run(client, input=bootstrap.encode(), capture_output=True)
        if p.returncode:
            raise RuntimeError("Failed to initialize the dedicated test database")
        stop(local)
        db = subprocess.Popen([*args_mysql, "--bind-address=127.0.0.1", "--port=" + str(mysql_port)])
        services.callback(stop, db)
        wait_for("MySQL TCP", db, lambda: socket.create_connection(("127.0.0.1",mysql_port),timeout=1).close() is None)
        # A clean copy keeps generated configuration, node locks, data, JVM logs and plugins isolated.
        es_home = root / "elasticsearch"
        shutil.copytree(args.es_home.resolve(), es_home, ignore=shutil.ignore_patterns("data","logs"))
        (es_home / "logs").mkdir()
        es_log = services.enter_context((root / "elasticsearch.log").open("wb"))
        es_env = {**os.environ,"ES_JAVA_OPTS":"-Xms384m -Xmx384m","ES_PATH_CONF":str(es_home / "config")}
        es = subprocess.Popen([str(es_home / "bin/elasticsearch"), "-Ediscovery.type=single-node",
                               "-Enetwork.host=127.0.0.1", "-Ehttp.port=" + str(es_port),
                               "-Etransport.port=" + str(transport), "-Ecluster.name=specialty-full-scale-isolated",
                               "-Epath.data=" + str(root / "es-data"), "-Epath.logs=" + str(root / "es-logs"),
                               "-Expack.security.enabled=false","-Eingest.geoip.downloader.enabled=false","-Expack.ml.enabled=false"],
                              cwd=es_home, env=es_env, stdout=es_log, stderr=subprocess.STDOUT)
        services.callback(stop, es)
        def ready():
            with urllib.request.urlopen("http://127.0.0.1:" + str(es_port), timeout=1) as response:
                return json.load(response)["cluster_name"] == "specialty-full-scale-isolated"
        wait_for("Elasticsearch", es, ready)
        env = {**os.environ, "SPECIALTY_SCALE_ROOT":str(root / "corpus"),"SPECIALTY_SCALE_COUNT":str(args.count),
               "SPECIALTY_SCALE_ES_PORT":str(es_port), "SPECIALTY_SCALE_JDBC_USER":"scale_fixture",
               "SPECIALTY_SCALE_JDBC_PASSWORD":pwd,"SPECIALTY_SCALE_JDBC_URL":"jdbc:mysql://127.0.0.1:"
                    + str(mysql_port) + "/locode_specialty_100k_test?rewriteBatchedStatements=true&useSSL=false&allowPublicKeyRetrieval=true&serverTimezone=UTC"}
        command = ["mvn","-pl","locode-platform-core","-am","-DskipTests=false","-Dmaven.test.skip=false",
                   "-Dtest=SpecialtyFullScaleTest","-Dsurefire.failIfNoSpecifiedTests=false","test","-B"]
        (root / "run.json").write_text(json.dumps({"target":args.count,"mysqlPort":mysql_port,"esPort":es_port}))
        subprocess.run(command,cwd=project,env=env,check=True)
        record_capacity(root, mysql_home, options, sock, es_port)
        print("Metrics:",root / "corpus/metrics.ndjson")


if __name__ == "__main__":
    main()
