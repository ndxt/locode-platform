"""Explicit, one-time workspace metadata maintenance; never imported by the server.

Default: inspect only. --apply requires --backup and writes only DOC_CONTENT.
Credentials use the existing external JSON connection-file convention.
"""
import argparse
import copy
import datetime
import hashlib
import json
import os
from pathlib import Path


def convert_workspace(source, native_types=None):
    """Visit metadata envelopes only. Bodies and original requests remain opaque."""
    workspace = copy.deepcopy(source)
    types = dict(native_types or {})

    def metadata(entries):
        if not isinstance(entries, list):
            return
        for node in entries:
            if not isinstance(node, dict):
                continue
            previous = node.pop('fileType', None)
            if previous:
                doc_type = (node.get('docType') or types.get(node.get('id', node.get('nodeId')))
                            or types.get(node.get('remoteId'))
                            or {'db': 'tableDesign', 'md': 'requirement'}.get(previous, previous))
                node['docType'] = doc_type
            if node.get('id') and node.get('docType'):
                types[node['id']] = node['docType']

    def tree(value):
        if isinstance(value, dict):
            metadata(value.get('nodes'))
            metadata(value.get('tombstones'))

    tree(workspace.get('fileTree'))
    sync = workspace.get('workspaceSync')
    if isinstance(sync, dict):
        for change in sync.get('changes') or []:
            if isinstance(change, dict):
                tree(change)
                metadata(change.get('operations'))
        for receipt in sync.get('recentOperations') or []:
            result = receipt.get('result') if isinstance(receipt, dict) else None
            if isinstance(result, dict):
                metadata(result.get('nodes'))
                metadata(result.get('items'))
                tree(result.get('fileTree'))
        metadata(sync.get('resolvedOperations'))
    # The retired automatic upgrader's marker has no role in the current contract.
    workspace.pop('docTypeSchema', None)
    return workspace


def migrate(connection, backup_path=None, apply=False, application_id=None):
    if apply and backup_path is None:
        raise ValueError('--apply requires --backup')
    where = "DOC_TYPE='workspace'"
    parameters = ()
    if application_id:
        where += ' AND APPLICATION_ID=%s'
        parameters = (application_id,)
    try:
        with connection.cursor() as cursor:
            cursor.execute(f'SELECT * FROM F_APPLICATION_DOCUMENT WHERE {where} ORDER BY APPLICATION_ID,DOC_ID', parameters)
            rows = cursor.fetchall()
            updates = []
            originals = []
            for app in sorted({row['APPLICATION_ID'] for row in rows}):
                if apply:
                    # Match the server's application-before-workspace lock order.
                    cursor.execute('SELECT APPLICATION_ID FROM F_APPLICATION_INFO WHERE APPLICATION_ID=%s FOR UPDATE', (app,))
                    cursor.execute("SELECT * FROM F_APPLICATION_DOCUMENT WHERE APPLICATION_ID=%s AND DOC_TYPE='workspace' ORDER BY DOC_ID FOR UPDATE", (app,))
                    app_rows = cursor.fetchall()
                else:
                    app_rows = [row for row in rows if row['APPLICATION_ID'] == app]
                cursor.execute('SELECT DOC_ID,DOC_TYPE FROM F_APPLICATION_DOCUMENT WHERE APPLICATION_ID=%s', (app,))
                native_types = {row['DOC_ID']: row['DOC_TYPE'] for row in cursor.fetchall()}
                for row in app_rows:
                    original = row['DOC_CONTENT']
                    source = json.loads(original)
                    if not isinstance(source, dict):
                        raise ValueError(f"{row['DOC_ID']}: workspace must be a JSON object")
                    converted = convert_workspace(source, native_types)
                    if source == converted:
                        continue
                    updates.append((json.dumps(converted, ensure_ascii=False, separators=(',', ':'), allow_nan=False), row['DOC_ID'], original))
                    originals.append({'record': row, 'docContentSha256': hashlib.sha256(original.encode('utf-8')).hexdigest()})
            if apply and updates:
                backup_path = Path(backup_path)
                backup_path.parent.mkdir(parents=True, exist_ok=True)
                with backup_path.open('x', encoding='utf-8', newline='\n') as backup:
                    json.dump({'format': 'workspace-doc-type-backup-v1',
                               'createdAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
                               'records': originals}, backup, ensure_ascii=False, indent=2, default=str)
                    backup.flush()
                    os.fsync(backup.fileno())
                for content, doc_id, original in updates:
                    cursor.execute("UPDATE F_APPLICATION_DOCUMENT SET DOC_CONTENT=%s WHERE DOC_ID=%s AND DOC_TYPE='workspace' AND BINARY DOC_CONTENT=BINARY %s", (content, doc_id, original))
                    if cursor.rowcount != 1:
                        raise ValueError(f'{doc_id}: workspace changed; transaction rolled back')
                connection.commit()
            else:
                connection.rollback()
            return {'workspaceRows': len(rows), 'changedRows': len(updates), 'applied': bool(apply and updates),
                    'documentIds': [row['record']['DOC_ID'] for row in originals],
                    'backup': str(backup_path) if apply and updates else None}
    except Exception:
        connection.rollback()
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--connections', type=Path, required=True)
    parser.add_argument('--connection', default='dev')
    parser.add_argument('--backup', type=Path)
    parser.add_argument('--application-id')
    parser.add_argument('--apply', action='store_true')
    args = parser.parse_args()
    if args.apply and args.backup is None:
        parser.error('--apply requires --backup')
    import pymysql
    configuration = json.loads(args.connections.read_text(encoding='utf-8-sig'))[args.connection]
    configuration.update(autocommit=False, cursorclass=pymysql.cursors.DictCursor)
    configuration.setdefault('connect_timeout', 8)
    configuration.setdefault('read_timeout', 30)
    configuration.setdefault('charset', 'utf8mb4')
    with pymysql.connect(**configuration) as connection:
        print(json.dumps(migrate(connection, args.backup, args.apply, args.application_id), ensure_ascii=False))


if __name__ == '__main__':
    main()
