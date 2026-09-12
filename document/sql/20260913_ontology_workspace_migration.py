"""One-time ontology workspace migration. Credentials stay in an external JSON file.
Usage: python this.py --connections PRIVATE_JSON --connection dev --backup PRIVATE_BACKUP [--apply]
Stops on missing workspace membership or duplicate semantic scopes; never scans objects into new folders.
"""
import argparse
import datetime
import json
from pathlib import Path
import pymysql


def migrate(connection, backup_path, apply=False):
    with connection.cursor(pymysql.cursors.DictCursor) as cursor:
        cursor.execute("SELECT * FROM F_APPLICATION_DOCUMENT WHERE DOC_TYPE='ontology' ORDER BY APPLICATION_ID,DOC_ID")
        models = cursor.fetchall()
        snapshots = []
        updates = []
        for app in sorted({row['APPLICATION_ID'] for row in models}):
            cursor.execute("SELECT * FROM F_APPLICATION_DOCUMENT WHERE APPLICATION_ID=%s AND DOC_TYPE='workspace' FOR UPDATE", (app,))
            rows = cursor.fetchall()
            if len(rows) != 1:
                raise ValueError(f"{app}: expected exactly one workspace")
            row = rows[0]
            workspace = json.loads(row['DOC_CONTENT'])
            tree = workspace['fileTree']
            changed = False
            identities = set()
            for model in [item for item in models if item['APPLICATION_ID'] == app]:
                content = json.loads(model['DOC_CONTENT'])
                group = content.get('x-ontology-group', model['DOC_NAME'] or '')
                identity = (model['MODULE_ID'], group)
                if model['IS_DELETED'] != 'T':
                    if identity in identities:
                        raise ValueError(f"{app}: duplicate ontology scope/group")
                    identities.add(identity)
                entries = tree.get('tombstones' if model['IS_DELETED'] == 'T' else 'nodes', [])
                matches = [n for n in entries if n.get('remoteId') == model['DOC_ID']]
                if len(matches) != 1:
                    raise ValueError(f"{model['DOC_ID']}: missing or duplicate workspace node")
                node = matches[0]
                if node.get('docType') != 'ontology':
                    raise ValueError(f"{model['DOC_ID']}: wrong docType")
                if node.get('fileType') == 'ontology' and 'x-ontology-group' in content and model['DOC_NAME'] == node['name'] and 'baseVersion' in content.get('version', {}):
                    continue
                snapshots.append(model)
                content['x-ontology-group'] = group
                content.pop('x-publish-review', None)
                content.pop('x-design-review', None)
                version = content.setdefault('version', {})
                version['baseVersion'] = int(version.get('number', 0))
                version['number'] = version['baseVersion'] + 1
                version['state'] = 'draft'
                updates.append((json.dumps(content, ensure_ascii=False), node['name'], model['DOC_ID']))
                node['fileType'] = 'ontology'
                node['updatedAt'] = int(datetime.datetime.now(datetime.timezone.utc).timestamp() * 1000)
                changed = True
            if changed:
                snapshots.append(row)
                sync = workspace['workspaceSync']
                revision = str(int(sync.get('revision', 0)) + 1)
                sync.update(revision=revision, minRetainedRevision=revision, changes=[], recentOperations=[])
                for node in tree.get('nodes', []) + tree.get('tombstones', []):
                    if node.get('docType') == 'ontology':
                        node['nodeRevision'] = revision
                        node['contentRevision'] = revision
                tree['updatedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
                updates.append((json.dumps(workspace, ensure_ascii=False), row['DOC_NAME'], row['DOC_ID']))
        if apply and updates:
            backup_path.parent.mkdir(parents=True, exist_ok=True)
            with backup_path.open('x', encoding='utf-8') as backup:
                json.dump(snapshots, backup, ensure_ascii=False, indent=2, default=str)
            for content, name, doc_id in updates:
                cursor.execute("UPDATE F_APPLICATION_DOCUMENT SET DOC_CONTENT=%s,DOC_NAME=%s,LAST_UPDATE_TIME=CURRENT_TIMESTAMP WHERE DOC_ID=%s", (content, name, doc_id))
            connection.commit()
        else:
            connection.rollback()
        return {'ontologyDocuments': len(models), 'updatedRows': len(updates), 'applied': apply}


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--connections', type=Path, required=True)
    parser.add_argument('--connection', default='dev')
    parser.add_argument('--backup', type=Path, required=True)
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    configuration = json.loads(args.connections.read_text(encoding='utf-8-sig'))[args.connection]
    with pymysql.connect(**configuration, connect_timeout=8, read_timeout=30, charset='utf8mb4') as connection:
        print(json.dumps(migrate(connection, args.backup, args.apply)))
