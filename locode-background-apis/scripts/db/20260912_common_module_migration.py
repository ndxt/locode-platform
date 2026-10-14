"""一次性开发库通用模块迁移；生成私有备份和 SQL，在 test 会话临时表演练后才能提交。

python -X utf8 locode-background-apis/scripts/db/20260912_common_module_migration.py --connections PRIVATE_JSON --output PRIVATE_DIR [--apply]
连接文件包含 dev/test 两组 PyMySQL 参数。输出包含业务数据，不应提交到 Git。
仅整理通用模块身份及其引用；保留旧内部模块，待其目录和设计内容迁出后再清理。
"""
import argparse
import copy
import datetime
import hashlib
import json
from pathlib import Path

import pymysql
from pymysql.constants import CLIENT


def encode(value):
    return json.dumps(value, ensure_ascii=False, default=str, sort_keys=True, separators=(",", ":"))


def connect(config):
    return pymysql.connect(**config, charset="utf8mb4", connect_timeout=30, read_timeout=60,
                           write_timeout=60, client_flag=CLIENT.MULTI_STATEMENTS,
                           cursorclass=pymysql.cursors.DictCursor)


def query(conn, sql):
    with conn.cursor() as cur:
        cur.execute(sql)
        return cur.fetchall()


def execute(conn, statements):
    # 合并网络往返，不改变事务边界；每条语句仍由 MySQL 独立解析。
    chunk = []
    size = 0
    with conn.cursor() as cur:
        for statement in statements:
            chunk.append(statement)
            size += len(statement.encode("utf-8"))
            if size > 512_000:
                cur.execute(";\n".join(chunk))
                while cur.nextset():
                    pass
                chunk, size = [], 0
        if chunk:
            cur.execute(";\n".join(chunk))
            while cur.nextset():
                pass


def snapshot(conn, filters, lock=False, projections=None):
    rows = {}
    for table, condition in filters.items():
        rows[table] = query(conn, f"SELECT {(projections or {}).get(table, chr(42))} FROM `{table}` WHERE {condition}" + (" FOR UPDATE" if lock else ""))
        print(f"Snapshot {table}: {len(rows[table])} rows", flush=True)
    return rows


def digest(rows):
    return hashlib.sha256("\n".join(sorted(encode(row) for row in rows)).encode()).hexdigest()


def rewrite_json(value, mapping):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in ("moduleId", "module_id", "MODULE_ID", "preModuleId") and isinstance(item, str):
                value[key] = mapping.get(item, item)
            else:
                rewrite_json(item, mapping)
    elif isinstance(value, list):
        for item in value:
            rewrite_json(item, mapping)


def migrate(data, columns):
    result = copy.deepcopy(data)
    modules = result["f_module_info"]
    apps = {row["APPLICATION_ID"]: row for row in result["f_application_info"]}
    by_id = {row["MODULE_ID"]: row for row in modules}
    mapping = {}
    additions = []
    for app_id, app in apps.items():
        target = app_id + "_common"
        assert len(target) <= 32, "通用模块 ID 超过数据库列长度"
        candidates = [row for row in modules if row["APPLICATION_ID"] == app_id and row["MODULE_TYPE"] == "C"
                      and (row["MODULE_ID"] == target or row["MODULE_NAME"] == "通用模块")]
        for row in candidates:
            old_id = row["MODULE_ID"]
            if old_id != target:
                mapping[old_id] = target
        if target in by_id:
            assert by_id[target]["APPLICATION_ID"] == app_id and by_id[target]["MODULE_TYPE"] == "C", "固定 ID 被其他模块占用"
        else:
            common = [row for row in candidates if row["MODULE_NAME"] == "通用模块"]
            assert len(common) <= 1, "应用存在多个通用模块"
            row = copy.deepcopy(common[0]) if common else {column["COLUMN_NAME"]: None for column in columns["f_module_info"]}
            row.update(MODULE_ID=target, APPLICATION_ID=app_id, MODULE_NAME="通用模块", MODULE_TYPE="C", IS_IN_TOOLBAR="F")
            row["PRE_MODULE_ID"] = None
            additions.append(row)
    modules.extend(additions)
    for table, rows in result.items():
        for row in rows:
            for key, value in list(row.items()):
                if key.lower() in ("module_id", "pre_module_id"):
                    if table != "f_module_info" or key != "MODULE_ID":
                        row[key] = mapping.get(value, value)
                elif table == "f_role_power" and key == "OPT_API_ID" and row["POWER_TYPE"] == "M":
                    row[key] = mapping.get(value, value)
                elif isinstance(value, str) and value.lstrip().startswith(("{", "[")):
                    # 只重写声明的模块引用键；正文、脚本、路径、对象 ID 不做字符串替换。
                    try:
                        parsed = json.loads(value)
                    except ValueError:
                        continue
                    original = encode(parsed)
                    rewrite_json(parsed, mapping)
                    if encode(parsed) != original:
                        row[key] = encode(parsed)
    result["f_module_info"] = [row for row in modules if row["MODULE_ID"] not in mapping]
    for app_id in apps:
        assert sum(row["APPLICATION_ID"] == app_id and row["MODULE_ID"] == app_id + "_common"
                   for row in result["f_module_info"]) == 1
    return result, mapping


def sql_changes(conn, before, after, columns):
    statements = []
    counts = {}
    quote = lambda value: conn.escape(value)
    for table, old_rows in before.items():
        pk = [c["COLUMN_NAME"] for c in columns[table] if c["COLUMN_KEY"] == "PRI"]
        assert pk, f"{table} 缺少主键"
        identity = lambda row: tuple(row[key] for key in pk)
        old = {identity(row): row for row in old_rows}
        new = {identity(row): row for row in after[table]}
        assert len(new) == len(after[table]), f"{table} 合并产生主键重复，需核实业务定义"
        count = 0
        for key, row in new.items():
            if key not in old:
                statements.append(f"INSERT INTO `{table}` (" + ",".join(f"`{k}`" for k in row) + ") VALUES (" + ",".join(quote(v) for v in row.values()) + ")")
            else:
                changed = [k for k in row if row[k] != old[key][k]]
                if not changed:
                    continue
                statements.append(f"UPDATE `{table}` SET " + ",".join(f"`{k}`={quote(row[k])}" for k in changed) + " WHERE " + " AND ".join(f"`{k}`={quote(old[key][k])}" for k in pk))
            count += 1
        for key in old.keys() - new.keys():
            statements.append(f"DELETE FROM `{table}` WHERE " + " AND ".join(f"`{k}`={quote(old[key][k])}" for k in pk))
            count += 1
        if count:
            counts[table] = count
    return statements, counts


def run_verified(dev, config, output, filters, columns, transform, apply, label="mapped_modules", projections=None, rehearsal_data=None):
    tables = list(filters)
    before = snapshot(dev, filters, projections=projections)
    ddl = {table: query(dev, f"SHOW CREATE TABLE `{table}`")[0]["Create Table"] for table in tables}
    (output / "backup.json").write_text(encode(before), encoding="utf-8")
    (output / "schema.json").write_text(encode(ddl), encoding="utf-8")
    after, mapping = transform(before, columns)
    statements, counts = sql_changes(dev, before, after, columns)
    (output / "migration.sql").write_text("-- 由同目录私有备份生成；请使用生成脚本执行以校验并发变化。\nSTART TRANSACTION;\n" + ";\n".join(statements) + ";\nCOMMIT;\n", encoding="utf-8")
    print(encode({label: len(mapping), "changed_rows": counts, "statements": len(statements)}), flush=True)
    dev.rollback()
    test_before, test_after = rehearsal_data(before, after, columns) if rehearsal_data else (before, after)
    assert sql_changes(dev, test_before, test_after, columns)[0] == statements, "演练必须执行完全相同的 SQL"
    test_filters = {table: "1" for table in tables}  # 临时表只含选定行，核验全部记录。
    with connect(config["test"]) as test:
        execute(test, [ddl[table].replace("CREATE TABLE", "CREATE TEMPORARY TABLE", 1) for table in tables])
        print("Temporary test schema ready", flush=True)
        for table in tables:
            with test.cursor() as cur:
                for start in range(0, len(test_before[table]), 100):
                    batch = test_before[table][start:start + 100]
                    keys = list(batch[0])
                    cur.executemany(f"INSERT INTO `{table}` (" + ",".join(f"`{k}`" for k in keys) + ") VALUES (" + ",".join("%s" for _ in keys) + ")", [tuple(row[k] for k in keys) for row in batch])
            print(f"Test fixture {table}: {len(before[table])} rows", flush=True)
        test.commit()
        print("Applying migration in test transaction", flush=True)
        execute(test, statements)
        actual = snapshot(test, test_filters, projections=projections)
        for table in tables:
            assert digest(actual[table]) == digest(test_after[table]), f"{table} 演练结果与计划不一致"
        repeated, _ = transform(actual, columns)
        assert not sql_changes(test, actual, repeated, columns)[0], "迁移不幂等"
        test.rollback()
        for table, rows in snapshot(test, test_filters, projections=projections).items():
            assert digest(rows) == digest(test_before[table]), f"{table} 事务回滚失败"
        print("MySQL rehearsal, idempotence and rollback passed", flush=True)
    if apply:
        print("Checking development snapshot under lock", flush=True)
        dev.begin()
        current = snapshot(dev, filters, lock=True, projections=projections)
        for table in tables:
            assert digest(current[table]) == digest(before[table]), f"{table} 在演练期间发生变化，请重新生成计划"
        execute(dev, statements)
        for table, rows in snapshot(dev, filters, projections=projections).items():
            assert digest(rows) == digest(after[table]), f"{table} 开发库结果不一致，回滚"
        dev.commit()
        print("Development migration committed", flush=True)
    (output / "result.json").write_text(encode({"applied": apply, label: len(mapping), "changed_rows": counts, "verified_at": str(datetime.datetime.now())}), encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--connections", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    config = json.loads(args.connections.read_text(encoding="utf-8"))
    assert config["test"]["database"] == "test", "演练只能使用专用 test 库"
    assert config["dev"]["database"] == "locodetest", "此脚本只用于已确认的开发库"
    args.output.mkdir(parents=True, exist_ok=False)
    with connect(config["dev"]) as dev:
        metadata = query(dev, "SELECT TABLE_NAME,COLUMN_NAME,COLUMN_KEY,DATA_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() ORDER BY ORDINAL_POSITION")
        tables = sorted({row["TABLE_NAME"] for row in metadata if row["COLUMN_NAME"].lower() in ("module_id", "pre_module_id")} | {"f_application_info", "f_role_power"})
        columns = {table: [row for row in metadata if row["TABLE_NAME"] == table] for table in tables}
        # 只复制可能受影响的行；不把无关页面正文或流程历史上传测试库。
        all_modules = query(dev, "SELECT MODULE_ID,APPLICATION_ID,MODULE_TYPE,MODULE_NAME FROM f_module_info")
        all_apps = query(dev, "SELECT * FROM f_application_info")
        ids = {row["MODULE_ID"] for row in all_modules if row["MODULE_TYPE"] == "C" and row["MODULE_NAME"] == "通用模块"}
        ids.update(row["APPLICATION_ID"] + "_common" for row in all_apps)
        values = ",".join(dev.escape(value) for value in sorted(ids))
        filters = {}
        for table in tables:
            conditions = []
            for col in columns[table]:
                name = col["COLUMN_NAME"]
                if name.lower() in ("module_id", "pre_module_id"):
                    conditions.append(f"`{name}` IN ({values})")
                elif col["DATA_TYPE"] in ("longtext", "mediumtext", "text", "json") or name.lower().endswith(("props", "config")):
                    conditions.extend(f"LOCATE({dev.escape(chr(34) + key + chr(34))}, `{name}`)>0"
                                      for key in ("moduleId", "module_id", "MODULE_ID", "preModuleId"))
            filters[table] = " OR ".join(conditions) or "0"
        for table in ("f_application_info", "f_role_power"):
            filters[table] = "1"
        run_verified(dev, config, args.output, filters, columns, migrate, args.apply)


if __name__ == "__main__":
    main()
