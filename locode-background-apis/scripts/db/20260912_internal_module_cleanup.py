"""旧内部模块内容迁出后，将其模块引用映射到固定通用模块，再删除内部模块。

python -X utf8 locode-background-apis/scripts/db/20260912_internal_module_cleanup.py --connections PRIVATE_JSON --output PRIVATE_DIR [--apply]
"""
import argparse
import copy
import json
import runpy
from pathlib import Path

common = runpy.run_path(str(Path(__file__).with_name("20260912_common_module_migration.py")))
query, connect, encode = (common[name] for name in ("query", "connect", "encode"))


def migrate(data, columns):
    result = copy.deepcopy(data)
    modules = {row["MODULE_ID"]: row for row in result["f_module_info"]}
    mapping = {}
    for identity, module in modules.items():
        target = module["APPLICATION_ID"] + "_common"
        if module["MODULE_TYPE"] != "C" or identity == target:
            continue
        assert target in modules and modules[target]["MODULE_TYPE"] == "C", "固定通用模块缺失"
        assert not module.get("REQUIREMENT_DESC"), "内部模块仍有需求正文"
        design = json.loads(module.get("TABLE_DESIGN_JSON") or "{}")
        config = json.loads(module.get("MODULE_CONFIG") or "{}")
        assert not any(value for key, value in design.items() if key != "moduleId"), "内部模块仍有设计或目录内容"
        assert not config, "内部模块仍有配置内容"
        mapping[identity] = target
    for table, rows in result.items():
        for row in rows:
            for key, value in list(row.items()):
                if key.lower() in ("module_id", "pre_module_id"):
                    if table != "f_module_info" or key != "MODULE_ID":
                        row[key] = mapping.get(value, value)
                elif table == "f_role_power" and key == "OPT_API_ID" and row["POWER_TYPE"] == "M":
                    row[key] = mapping.get(value, value)
                elif isinstance(value, str) and value.lstrip().startswith(("{", "[")):
                    try:
                        parsed = json.loads(value)
                    except ValueError:
                        continue
                    before = encode(parsed)
                    common["rewrite_json"](parsed, mapping)
                    if encode(parsed) != before:
                        row[key] = encode(parsed)
    result["f_module_info"] = [row for row in result["f_module_info"] if row["MODULE_ID"] not in mapping]
    return result, mapping


def compact_rehearsal(before, after, columns):
    """只缩减测试副本中未修改的大正文，原始备份和开发库核验保持完整。"""
    small_before, small_after = copy.deepcopy(before), copy.deepcopy(after)
    for table, rows in small_before.items():
        keys = [column["COLUMN_NAME"] for column in columns[table] if column["COLUMN_KEY"] == "PRI"]
        targets = {tuple(row[key] for key in keys): row for row in small_after[table]}
        for row in rows:
            target = targets.get(tuple(row[key] for key in keys))
            if target is None:
                continue
            for key, value in row.items():
                if key not in keys and isinstance(value, str) and len(value) > 256 and target[key] == value:
                    row[key] = target[key] = "{}"
    print(f"Rehearsal fixture bytes: {len(encode(before).encode('utf-8'))} -> {len(encode(small_before).encode('utf-8'))}", flush=True)
    return small_before, small_after


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--connections", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    config = json.loads(args.connections.read_text(encoding="utf-8"))
    assert config["dev"]["database"] == "locodetest" and config["test"]["database"] == "test"
    args.output.mkdir(parents=True, exist_ok=False)
    with connect(config["dev"]) as dev:
        metadata = query(dev, "SELECT TABLE_NAME,COLUMN_NAME,COLUMN_KEY,DATA_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() ORDER BY ORDINAL_POSITION")
        tables = sorted({row["TABLE_NAME"] for row in metadata if row["COLUMN_NAME"].lower() in ("module_id", "pre_module_id")} | {"f_role_power"})
        columns = {table: [row for row in metadata if row["TABLE_NAME"] == table] for table in tables}
        modules = query(dev, "SELECT MODULE_ID,APPLICATION_ID FROM f_module_info WHERE MODULE_TYPE='C'")
        values = ",".join(dev.escape(row["MODULE_ID"]) for row in modules) or "NULL"
        filters = {}
        for table in tables:
            conditions = []
            for column in columns[table]:
                name = column["COLUMN_NAME"]
                if name.lower() in ("module_id", "pre_module_id"):
                    conditions.append(f"`{name}` IN ({values})")
                elif column["DATA_TYPE"] in ("longtext", "mediumtext", "text", "json") or name.lower().endswith(("props", "config")):
                    conditions.extend(f"LOCATE({dev.escape(chr(34) + key + chr(34))}, `{name}`)>0"
                                      for key in ("moduleId", "module_id", "MODULE_ID", "preModuleId"))
            filters[table] = " OR ".join(conditions) or "0"
        filters["f_role_power"] = "1"
        # 固定选定行的主键集合，避免迁移修改 MODULE_ID 后行从核验范围消失。
        for table in tables:
            if table == "f_role_power":
                continue
            keys = [row["COLUMN_NAME"] for row in columns[table] if row["COLUMN_KEY"] == "PRI"]
            assert keys
            rows = query(dev, "SELECT " + ",".join(f"`{key}`" for key in keys) + f" FROM `{table}` WHERE {filters[table]}")
            # 模块/上下文主键本身会改变，保留原条件并包含固定通用目标以验证冲突。
            # 其他表也保留已选择身份；JSON 中引用变化不会令核验遗漏。
            if not any(key.lower() == "module_id" for key in keys):
                identities = ["(" + ",".join(dev.escape(row[key]) for key in keys) + ")" for row in rows]
                filters[table] = "(" + ",".join(f"`{key}`" for key in keys) + ") IN (" + ",".join(identities) + ")" if identities else "0"
        common["run_verified"](dev, config, args.output, filters, columns, migrate, args.apply, "removed_internal_modules", rehearsal_data=compact_rehearsal)


if __name__ == "__main__":
    main()
