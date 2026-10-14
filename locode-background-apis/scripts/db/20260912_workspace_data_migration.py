"""将开发库旧内部模块目录迁入 workspace，整理单例身份并登记全部草稿和普通文档。

python -X utf8 locode-background-apis/scripts/db/20260912_workspace_data_migration.py --connections PRIVATE_JSON --output PRIVATE_DIR [--apply]
不删除内部模块；模块关系迁移在内容迁出后单独执行。无运行时兼容分支。
"""
import argparse
import copy
import hashlib
import json
import re
import runpy
import uuid
from pathlib import Path

common = runpy.run_path(str(Path(__file__).with_name("20260912_common_module_migration.py")))
query, connect, encode = (common[name] for name in ("query", "connect", "encode"))
SINGLETONS = {"workspace", "applicationMap", "testStats"}
EXTENSIONS = {"page": ".page.json", "mobile": ".mobile.json", "react-page": ".page.tsx",
              "api": ".api.json", "flow": ".flow.json", "md": ".md", "db": ".db.json", "document": ".document.json"}
RESERVED = {".git", "application.json", "workspace.json", "modules.json", "artifact-index.json", "services.json",
            "checkrules.json", "roleformulas.json", "applicationmap.json", "flowcontexts.json", "teststats.json",
            "dictionaries", "tablestructs", "files", "回收站"}
STAMP = 1789171200000
DATE = "2026-09-12 00:00:00"


def stable_id(value):
    return uuid.uuid5(uuid.NAMESPACE_URL, "locode-workspace-migration/" + value).hex


def singleton_id(app, kind):
    return hashlib.md5((app + "/" + kind).encode("utf-8")).hexdigest()


def doc_file_type(kind):
    return {"requirement": "md", "tableDesign": "db"}.get(kind, "document")


def new_document(columns, app, kind, name, content, identity):
    row = {column["COLUMN_NAME"]: None for column in columns["f_application_document"]}
    row.update(DOC_ID=identity, APPLICATION_ID=app, DOC_TYPE=kind, DOC_NAME=name, DOC_CONTENT=encode(content),
               IS_DELETED="F", CREATE_TIME=DATE, LAST_UPDATE_TIME=DATE, CREATOR="migration", LAST_UPDATOR="migration")
    return row


def migrate(data, columns):
    result = copy.deepcopy(data)
    apps = {row["APPLICATION_ID"] for row in result["f_application_info"]}
    docs = result["f_application_document"]
    workspaces, contents, sources = {}, {}, {app: [] for app in apps}
    audit = {"removed_missing_files": [], "renamed_nodes": [], "created_documents": [], "registered_files": 0}
    for doc in docs:
        if doc["DOC_TYPE"] not in SINGLETONS:
            continue
        app, kind = doc["APPLICATION_ID"], doc["DOC_TYPE"]
        assert app in apps
        doc["DOC_ID"], doc["DOC_NAME"] = singleton_id(app, kind), None
        if kind == "workspace":
            assert app not in workspaces, "应用存在多份 workspace，需先核实内容"
            workspaces[app] = doc
    for app in sorted(apps):
        if app not in workspaces:
            doc = new_document(columns, app, "workspace", None, {}, singleton_id(app, "workspace"))
            docs.append(doc)
            workspaces[app] = doc
        contents[app] = json.loads(workspaces[app]["DOC_CONTENT"] or "{}")

    for module in result["f_module_info"]:
        app, module_id = module["APPLICATION_ID"], module["MODULE_ID"]
        assert app in apps
        assert not module.get("REQUIREMENT_DESC"), "内部模块仍有需求正文，需先迁为普通文档"
        for field in ("TABLE_DESIGN_JSON", "MODULE_CONFIG"):
            value = json.loads(module[field] or "{}")
            original = encode(value)
            legacy = value.pop("locodeIde", None)
            if legacy:
                sources[app].append(legacy.get("fileTree", {}))
            if field == "TABLE_DESIGN_JSON" and (value.get("tables") or value.get("relations")):
                doc_id = stable_id(module_id + "/tableDesign")
                assert not any(doc["DOC_ID"] == doc_id for doc in docs), "迁移设计文档已存在但源设计未清理"
                doc = new_document(columns, app, "tableDesign", module["MODULE_NAME"] + " 表设计", value, doc_id)
                # 保留已有模块关联；它不再决定文件位置。
                doc["MODULE_ID"] = module_id
                docs.append(doc)
                audit["created_documents"].append(doc_id)
                value = {}
            if encode(value) != original:
                module[field] = encode(value) if value else None

    objects = {}
    for table, id_key, name_key, deleted_key, kind in (
            ("f_page_draft", "page_id", "page_Name", "IS_DELETED", "page"),
            ("f_opt_api_draft", "OPT_API_ID", "OPT_NAME", "is_deleted", "api"),
            ("f_flow_define", "FLOW_CODE", "FLOW_NAME", "IS_DELETED", "flow")):
        for row in result[table]:
            if table == "f_flow_define" and row["flow_version"] != 0:
                continue
            assert row["APPLICATION_ID"] in apps
            identity = row[id_key]
            assert identity not in objects, "业务对象 ID 重复"
            file_type = kind
            if kind == "page":
                definition = json.loads(row.get("PAGE_DEFINITION") or "{}")
                if (definition.get("config") or {}).get("type") == "react-page":
                    file_type = "react-page"
                elif definition.get("surface") == "mobile" or (not definition and row.get("APP_PAGE_DEFINITION")):
                    file_type = "mobile"
            objects[identity] = {"app": row["APPLICATION_ID"], "name": row[name_key] or identity,
                                 "fileType": file_type, "deleted": row[deleted_key] == "T"}
    for doc in docs:
        if doc["DOC_TYPE"] in SINGLETONS:
            continue
        assert doc["APPLICATION_ID"] in apps and doc["DOC_ID"] not in objects
        objects[doc["DOC_ID"]] = {"app": doc["APPLICATION_ID"], "name": doc["DOC_NAME"] or doc["DOC_TYPE"],
                                  "fileType": doc_file_type(doc["DOC_TYPE"]), "docType": doc["DOC_TYPE"],
                                  "deleted": doc["IS_DELETED"] == "T"}

    for app in sorted(apps):
        content = contents[app]
        before = encode(content)
        tree = content.setdefault("fileTree", {})
        nodes, by_id, by_remote = [], {}, {}
        tombstones = {n.get("remoteId"): copy.deepcopy(n) for n in tree.get("tombstones", []) if n.get("remoteId")}
        # 新 workspace 的同一对象位置优先；旧模块只补入尚未迁入的节点。
        for source in [tree] + sources[app]:
            candidates = copy.deepcopy(source.get("nodes", []))
            identity_map = {}
            for node in candidates:
                identity = node["id"]
                existing = by_id.get(identity)
                if existing and (existing.get("remoteId"), existing.get("type")) != (node.get("remoteId"), node.get("type")):
                    identity_map[identity] = stable_id(app + "/node/" + identity + "/" + str(node.get("remoteId")))
            for node in candidates:
                node["id"] = identity_map.get(node["id"], node["id"])
                if node.get("parentId") in identity_map:
                    node["parentId"] = identity_map[node["parentId"]]
                if node["id"] in by_id:
                    continue
                if node.get("type") == "file":
                    identity = node.get("remoteId")
                    if identity not in objects:
                        audit["removed_missing_files"].append({"applicationId": app, "nodeId": node["id"], "remoteId": identity})
                        continue
                    assert objects[identity]["app"] == app, "目录跨应用引用对象"
                    if identity in by_remote:
                        continue
                    by_remote[identity] = node
                nodes.append(node)
                by_id[node["id"]] = node
            for node in source.get("tombstones", []):
                if node.get("remoteId"):
                    tombstones.setdefault(node["remoteId"], copy.deepcopy(node))

        active, deleted = [], []
        for identity, artifact in sorted(objects.items()):
            if artifact["app"] != app:
                continue
            node = by_remote.get(identity) or tombstones.get(identity)
            if node is None:
                node = {"id": stable_id(app + "/artifact/" + identity), "name": artifact["name"]}
                audit["registered_files"] += 1
            node.update(type="file", remoteId=identity)
            # 移动页面的目录分类保留；其他类型以实际领域类型为准。
            if artifact["fileType"] != "page" or node.get("fileType") not in ("page", "mobile"):
                node["fileType"] = artifact["fileType"]
            if "docType" in artifact:
                node["docType"] = artifact["docType"]
            if artifact["deleted"]:
                node.setdefault("deletedAt", "2026-09-12T00:00:00Z")
                node.setdefault("deletedBy", "migration")
                deleted.append(node)
            else:
                node.pop("deletedAt", None)
                node.pop("deletedBy", None)
                active.append(node)
        active = [node for node in nodes if node.get("type") == "directory"] + active
        directories = {node["id"] for node in active if node["type"] == "directory"}
        used = set()
        for node in active + deleted:
            node.pop("remoteModuleId", None)
            node.pop("path", None)
            if node.get("parentId") not in directories:
                node.pop("parentId", None)
            node.setdefault("createdAt", STAMP)
            node.setdefault("updatedAt", STAMP)
            name = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(node.get("name") or "文件夹")).strip().rstrip(". ") or "文件"
            if re.match(r"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)", name, re.I):
                name = "_" + name
            extension = EXTENSIONS[node["fileType"]] if node["type"] == "file" else ""
            if extension and name.lower().endswith(extension):
                name = name[:-len(extension)] or "文件"
            if not node.get("parentId") and (name + extension).lower() in RESERVED:
                name = "_" + name
            key = lambda candidate: (node.get("parentId"), (candidate + extension).lower())
            if node in active:
                candidate, index = name, 2
                while key(candidate) in used:
                    candidate = name + " (" + str(index) + ")"
                    index += 1
                name = candidate
                used.add(key(name))
            if name != node.get("name"):
                audit["renamed_nodes"].append({"applicationId": app, "nodeId": node["id"], "name": name})
                node["name"] = name
        parents = {node["id"]: node.get("parentId") for node in active}
        for identity in parents:
            seen, cursor = set(), identity
            while cursor:
                assert cursor not in seen, "目录存在环"
                seen.add(cursor)
                cursor = parents[cursor]
        assert len(parents) == len(active), "活动节点身份重复"
        tree.update(version=1, applicationId=app, nodes=active, tombstones=deleted)
        if encode(content) != before:
            sync = content.setdefault("workspaceSync", {})
            revision = str(int(sync.get("revision", "0")) + 1)
            sync.update(mode="v2", protocolVersion=2, revision=revision, minRetainedRevision=revision, changes=[], recentOperations=[])
            for node in active:
                node["nodeRevision"] = revision
                if node["type"] == "file":
                    node["contentRevision"] = revision
            workspaces[app]["DOC_CONTENT"] = encode(content)
            workspaces[app]["LAST_UPDATOR"] = "migration"
            workspaces[app]["LAST_UPDATE_TIME"] = DATE
    assert len({doc["DOC_ID"] for doc in docs}) == len(docs), "单例身份迁移产生重复主键"
    return result, audit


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
        filters = {"f_application_info": "1", "f_application_document": "1", "f_module_info": "MODULE_TYPE='C'",
                   "f_page_draft": "1", "f_opt_api_draft": "1", "f_flow_define": "flow_version=0"}
        metadata = query(dev, "SELECT TABLE_NAME,COLUMN_NAME,COLUMN_KEY,DATA_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() ORDER BY ORDINAL_POSITION")
        columns = {table: [row for row in metadata if row["TABLE_NAME"] == table] for table in filters}
        projections = {}
        for table in ("f_page_draft", "f_opt_api_draft", "f_flow_define"):
            parts = []
            for column in columns[table]:
                name = column["COLUMN_NAME"]
                if name == "PAGE_DEFINITION":
                    parts.append("IF(PAGE_DEFINITION IS NULL OR TRIM(PAGE_DEFINITION)='',NULL,JSON_OBJECT('surface',JSON_EXTRACT(PAGE_DEFINITION,'$.surface'),'config',JSON_OBJECT('type',JSON_EXTRACT(PAGE_DEFINITION,'$.config.type')))) AS PAGE_DEFINITION")
                elif name == "APP_PAGE_DEFINITION":
                    parts.append("IF(APP_PAGE_DEFINITION IS NULL,NULL,'{}') AS APP_PAGE_DEFINITION")
                elif column["DATA_TYPE"] in ("text", "longtext", "mediumtext", "json"):
                    parts.append(f"NULL AS `{name}`")
                else:
                    parts.append(f"`{name}`")
            projections[table] = ",".join(parts)
        def transform(data, schema):
            after, audit = migrate(data, schema)
            # 保留审计清单，不含正文；幂等演练不能覆盖第一次生成的计划。
            audit_path = args.output / "audit.json"
            if not audit_path.exists():
                audit_path.write_text(encode(audit), encoding="utf-8")
            return after, audit
        common["run_verified"](dev, config, args.output, filters, columns, transform, args.apply, "audit_categories", projections)


if __name__ == "__main__":
    main()
