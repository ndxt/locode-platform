import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location(
    'workspace_doc_type_maintenance',
    Path(__file__).with_name('20261029_migrate_workspace_doc_type.py'),
)
maintenance = importlib.util.module_from_spec(spec)
spec.loader.exec_module(maintenance)
convert_workspace, migrate = maintenance.convert_workspace, maintenance.migrate


class Connection:
    """An isolated transaction fixture: no database driver or network is used."""
    def __init__(self, content, fail_update=False):
        self.record = {'DOC_ID': 'workspace', 'APPLICATION_ID': 'test', 'DOC_TYPE': 'workspace',
                       'DOC_CONTENT': content, 'LAST_UPDATE_TIME': 'unchanged-time'}
        self.fail_update = fail_update
        self.calls = []
        self.pending = []
        self.commits = 0
        self.backup = None

    def cursor(self):
        return Cursor(self)

    def commit(self):
        self.commits += 1
        self.record['DOC_CONTENT'] = self.pending[-1][0]
        self.pending.clear()

    def rollback(self):
        self.pending.clear()


class Cursor:
    def __init__(self, connection):
        self.connection = connection
        self.rowcount = 0
        self.result = []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def execute(self, sql, args=()):
        self.connection.calls.append((sql, args))
        if sql.startswith('SELECT *'):
            self.result = [copy.deepcopy(self.connection.record)]
        elif sql.startswith('SELECT DOC_ID,DOC_TYPE'):
            self.result = [{'DOC_ID': 'plan-body', 'DOC_TYPE': 'plan'}]
        elif sql.startswith('UPDATE'):
            assert self.connection.backup.exists(), 'backup must exist before any UPDATE'
            self.connection.pending.append(args)
            self.rowcount = 0 if self.connection.fail_update else 1

    def fetchall(self):
        return self.result


class WorkspaceDocTypeMaintenanceTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.backup = Path(self.temp.name) / 'original.json'
        self.content = json.dumps({'fileTree': {'nodes': [
            {'id': 'plan', 'remoteId': 'plan-body', 'fileType': 'md', 'parentId': None,
             'updatedAt': 12, 'nodeRevision': '7', 'contentRevision': '6'}]},
            'workspaceSync': {'revision': '7', 'generation': '2'}}, indent=2)

    def connection(self, fail_update=False):
        result = Connection(self.content, fail_update)
        result.backup = self.backup
        return result

    def test_conversion_only_touches_metadata_and_retains_evidence(self):
        body = {'fileType': 'user-property', 'value': None}
        request = {'operations': [{'fileType': 'api', 'draft': body}]}
        source = json.loads(self.content)
        source['fileTree']['tombstones'] = [{'id': 'retired', 'fileType': 'document', 'docType': 'removedPlugin'}]
        source['fileTree']['nodes'].append({'id': 'design', 'fileType': 'db', 'draft': body})
        source['workspaceSync'].update(
            changes=['opaque-evidence', {'operations': [{'nodeId': 'plan', 'fileType': 'md'}]}],
            recentOperations=[{'operationId': 'receipt', 'fingerprint': 'same', 'result': {
                'nodes': [{'id': 'design', 'fileType': 'db'}]}}],
            resolvedOperations=[{'originalRequest': request, 'originalPayload': request}])
        source['docTypeSchema'] = 1
        before = copy.deepcopy(source)
        result = convert_workspace(source, {'plan-body': 'plan'})
        self.assertEqual(source, before)
        self.assertEqual(result['fileTree']['nodes'][0]['docType'], 'plan')
        self.assertEqual(result['fileTree']['nodes'][0]['parentId'], None)
        self.assertEqual(result['fileTree']['nodes'][1]['draft'], body)
        self.assertEqual(result['fileTree']['tombstones'][0]['docType'], 'removedPlugin')
        self.assertEqual(result['workspaceSync']['changes'][1]['operations'][0]['docType'], 'plan')
        self.assertEqual(result['workspaceSync']['resolvedOperations'], source['workspaceSync']['resolvedOperations'])
        self.assertEqual(result['workspaceSync']['recentOperations'][0]['fingerprint'], 'same')
        self.assertEqual(result['workspaceSync']['revision'], '7')
        self.assertEqual(result['workspaceSync']['generation'], '2')
        self.assertEqual(convert_workspace(result), result)

    def test_dry_run_does_not_write_backup_or_database(self):
        connection = self.connection()
        result = migrate(connection, self.backup)
        self.assertEqual(result['changedRows'], 1)
        self.assertFalse(result['applied'])
        self.assertFalse(self.backup.exists())
        self.assertFalse(any(sql.startswith('UPDATE') for sql, _ in connection.calls))
        self.assertEqual(connection.record['DOC_CONTENT'], self.content)

    def test_apply_backs_up_exact_original_then_updates_only_content(self):
        connection = self.connection()
        original = copy.deepcopy(connection.record)
        result = migrate(connection, self.backup, True)
        backup = json.loads(self.backup.read_text(encoding='utf-8'))['records'][0]
        self.assertEqual(backup['record'], original)
        self.assertEqual(backup['docContentSha256'], hashlib.sha256(self.content.encode()).hexdigest())
        self.assertTrue(result['applied'])
        self.assertEqual(connection.commits, 1)
        self.assertEqual(connection.record['LAST_UPDATE_TIME'], 'unchanged-time')
        update = next(sql for sql, _ in connection.calls if sql.startswith('UPDATE'))
        self.assertEqual(update.split(' SET ')[1].split(' WHERE ')[0], 'DOC_CONTENT=%s')
        self.assertEqual(json.loads(connection.record['DOC_CONTENT'])['fileTree']['nodes'][0]['docType'], 'plan')
        self.assertEqual(migrate(connection)['changedRows'], 0)

    def test_failed_compare_and_swap_rolls_back_and_keeps_original_backup(self):
        connection = self.connection(True)
        with self.assertRaisesRegex(ValueError, 'transaction rolled back'):
            migrate(connection, self.backup, True)
        self.assertEqual(connection.commits, 0)
        self.assertEqual(connection.record['DOC_CONTENT'], self.content)
        self.assertEqual(json.loads(self.backup.read_text(encoding='utf-8'))['records'][0]['record']['DOC_CONTENT'], self.content)

    def test_refuses_to_overwrite_backup_or_apply_without_one(self):
        connection = self.connection()
        with self.assertRaisesRegex(ValueError, 'requires --backup'):
            migrate(connection, apply=True)
        self.backup.write_text('keep-existing', encoding='utf-8')
        with self.assertRaises(FileExistsError):
            migrate(connection, self.backup, True)
        self.assertFalse(any(sql.startswith('UPDATE') for sql, _ in connection.calls))
        self.assertEqual(self.backup.read_text(encoding='utf-8'), 'keep-existing')


if __name__ == '__main__':
    unittest.main()
