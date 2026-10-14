"""菜单占位 API -> M 权限。复用通用模块迁移的备份、MySQL 演练、并发校验和事务执行。

python -X utf8 locode-background-apis/scripts/db/20260912_menu_permission_migration.py --connections PRIVATE_JSON --output PRIVATE_DIR [--apply]
"""
import argparse
import copy
import json
import runpy
from pathlib import Path

common = runpy.run_path(str(Path(__file__).with_name("20260912_common_module_migration.py")))
query, connect, encode = (common[name] for name in ("query", "connect", "encode"))


def remove_menu_nodes(workspace, menu_ids):
    tree = workspace.get("fileTree", {})
    nodes = tree.get("nodes", [])
    removed = {node.get("id") for node in nodes if node.get("remoteId") in menu_ids}
    tombstones = tree.get("tombstones", [])
    if not removed and not any(node.get("remoteId") in menu_ids for node in tombstones):
        return
    assert not any(node.get("parentId") in removed for node in nodes), "占位 API 节点不能有子节点"
    tree["nodes"] = [node for node in nodes if node.get("id") not in removed]
    tree["tombstones"] = [node for node in tree.get("tombstones", []) if node.get("remoteId") not in menu_ids]
    sync = workspace.setdefault("workspaceSync", {})
    revision = str(int(sync.get("revision", "0")) + 1)
    sync.update(revision=revision, minRetainedRevision=revision, changes=[], recentOperations=[])


def migrate(data, columns):
    result = copy.deepcopy(data)
    modules = {row["MODULE_ID"]: row for row in result["f_module_info"]}
    menus = {}
    for table in ("f_opt_api_info", "f_opt_api_draft"):
        for row in result[table]:
            api_id = row["OPT_API_ID"]
            assert api_id.endswith("show"), "占位接口缺少约定的身份后缀"
            module_id = api_id[:-4]
            graph = json.loads(row["data_opt_desc_json"] or "{}")
            schema = json.loads(row["schema_props"] or "{}")
            assert row["api_tag"] == "menu-permission" and (row["route_url"] or "").startswith("/__menu_permission/"), "占位标志不完整"
            # 少数占位接口曾被编辑器保存成空 Gateway 图，MODULE_ID 也被文件模块覆盖。
            # 菜单身份来自旧约定的 ID；必须同时保留占位路由、标签且没有执行节点。
            assert not graph.get("nodes") and not graph.get("edges"), "占位接口含执行逻辑，不能删除"
            assert graph.get("moduleId", module_id) == module_id and schema.get("moduleId", module_id) == module_id
            if module_id in modules:
                assert modules[module_id]["APPLICATION_ID"] == row["APPLICATION_ID"], "占位 API 跨应用引用模块"
            else:
                # 开发库删除模块后遗留的占位接口可以清理，但不能生成悬空的 M 授权。
                assert not any(power["OPT_API_ID"] == api_id for power in result["f_role_power"]), "缺失模块仍有菜单授权，需先修复模块"
            assert menus.get(api_id, module_id) == module_id
            menus[api_id] = module_id
        result[table] = []
    for row in result["f_role_power"]:
        if row["OPT_API_ID"] in menus:
            assert row["POWER_TYPE"] == "A" and not row["OPT_SCOPE_CODES"], "占位授权存在额外范围配置"
            row.update(OPT_API_ID=menus[row["OPT_API_ID"]], POWER_TYPE="M")
    for table, field in (("f_application_document", "DOC_CONTENT"), ("f_module_info", "TABLE_DESIGN_JSON")):
        for row in result[table]:
            if not row.get(field):
                continue
            content = json.loads(row[field])
            before = encode(content)
            remove_menu_nodes(content.get("locodeIde", content), menus)
            if encode(content) != before:
                row[field] = encode(content)
    return result, menus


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
        candidates = query(dev, "SELECT OPT_API_ID FROM f_opt_api_info WHERE api_tag='menu-permission' UNION SELECT OPT_API_ID FROM f_opt_api_draft WHERE api_tag='menu-permission'")
        ids = ",".join(dev.escape(row["OPT_API_ID"]) for row in candidates) or "NULL"
        documents = query(dev, "SELECT DOC_ID FROM f_application_document WHERE DOC_TYPE='workspace' AND LOCATE('show\"',DOC_CONTENT)>0")
        document_ids = ",".join(dev.escape(row["DOC_ID"]) for row in documents) or "NULL"
        filters = {"f_opt_api_info": f"OPT_API_ID IN ({ids})", "f_opt_api_draft": f"OPT_API_ID IN ({ids})",
                   "f_role_power": "1", "f_module_info": "1", "f_application_document": f"DOC_ID IN ({document_ids})"}
        # 模块仅校验归属，并整理 C 类型内部模块的旧目录；不复制无关业务模块设计正文。
        projections = {"f_module_info": "MODULE_ID,APPLICATION_ID,MODULE_NAME,MODULE_TYPE,CASE WHEN MODULE_TYPE='C' THEN TABLE_DESIGN_JSON ELSE NULL END AS TABLE_DESIGN_JSON"}
        metadata = query(dev, "SELECT TABLE_NAME,COLUMN_NAME,COLUMN_KEY FROM information_schema.columns WHERE table_schema=DATABASE() ORDER BY ORDINAL_POSITION")
        columns = {table: [row for row in metadata if row["TABLE_NAME"] == table] for table in filters}
        common["run_verified"](dev, config, args.output, filters, columns, migrate, args.apply, "menu_apis", projections)


if __name__ == "__main__":
    main()
