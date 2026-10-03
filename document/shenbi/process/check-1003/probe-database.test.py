"""Offline transactional driver fixture; no PyMySQL import, private files or DB sockets."""
import copy
import importlib.util
import json
import re
import unittest
from contextlib import redirect_stdout
from io import StringIO
from pathlib import Path

spec = importlib.util.spec_from_file_location('c01_probe', Path(__file__).with_name('probe-database.py'))
probe = importlib.util.module_from_spec(spec)
spec.loader.exec_module(probe)

MAP = dict(zip(probe.FIELDS, ('ID', 'REQUEST_NO', 'ITEM_NAME', 'QUANTITY', 'PURPOSE',
                             'APPLICANT_ID', 'CREATED_AT', 'STATUS', 'FLOW_INST_ID',
                             'DECISION', 'REVIEWED_AT')))


def inputs(identity=True):
    columns = []
    for logical, name in MAP.items():
        native = 'BIGINT' if logical == 'id' and identity else 'INT' if logical == 'quantity' \
            else 'DATETIME' if logical in ('createdAt', 'reviewedAt') \
            else 'LONGTEXT' if logical == 'purpose' else 'VARCHAR'
        length = 128 if logical == 'itemName' else 2147483647 if logical == 'purpose' else 64
        columns.append({'columnName': name, 'columnType': native, 'maxLength': length,
                        'mandatory': logical not in ('flowInstId', 'decision', 'reviewedAt'),
                        'autoIncrement': 'YES' if logical == 'id' and identity else 'NO'})
    physical = {'source': 'jdbc-verification', 'catalog': probe.SCHEMA, 'schema': None,
                'requestedTableName': probe.TABLE, 'tableName': probe.TABLE.lower(),
                'identityResolution': 'unquoted-case-fold', 'unquotedIdentifierCase': 'lower',
                'columns': columns, 'primaryKeys': [{'columnName': 'ID'}],
                'indexes': [{'name': 'UQ_REQUEST_NO', 'columnName': 'REQUEST_NO',
                             'unique': True, 'filter': None}],
                'importedKeys': [], 'exportedKeys': [], 'unverified': ['runtime behavior']}
    layers = {'draftTable': {'tableId': probe.DRAFT, 'serviceId': probe.RESOURCE,
                             'tableName': probe.TABLE},
              'metadataTable': {'tableId': probe.METADATA, 'serviceId': probe.RESOURCE,
                                'tableName': probe.TABLE.lower()},
              'draft': {'columns': copy.deepcopy(columns)},
              'metadataColumns': [dict(column, tableId=probe.METADATA,
                                       propertyName=next(logical for logical, name in MAP.items()
                                                         if name == column['columnName'])) for column in columns],
              'physical': physical}
    manifest = {'kind': 'local_acceptance_manifest', 'frozen': True, 'runId': probe.RUN_ID,
                'caseId': 'LOCAL-CHECK1003-6fb2',
                'dataPrefix': 'AI_TEST_6FB2',
                'resourceScope': {'applicationId': 'SC6FB2', 'resourceId': probe.RESOURCE,
                                  'actualBusinessDatabaseSchema': probe.SCHEMA},
                'artifacts': [{'targetId': 'T02', 'draftTableId': probe.DRAFT,
                               'metadataTableId': probe.METADATA}]}
    report = {'kind': 'independent_database_three_layer_readback', 'runId': probe.RUN_ID,
              'resourceId': probe.RESOURCE, 'draftTableId': probe.DRAFT, 'metadataTableId': probe.METADATA,
              'stable': True, 'structuralReadback': 'passed', 'traceIds': ['offline-trace'],
              'batchRef': 'offline-batch.json', 'before': copy.deepcopy(layers), 'after': layers}
    plan = {'fieldMap': dict(MAP), 'acknowledgeAutoIncrementEffects': identity,
            'seedValues': {'itemName': 'DB_PROBE item', 'quantity': 2, 'purpose': 'DB_PROBE purpose',
                           'applicantId': 'DB_PROBE_OWNER', 'createdAt': '2026-10-03 00:00:00',
                           'status': 'draft', 'flowInstId': None, 'decision': None, 'reviewedAt': None},
            'maxProbeCharacters': 4096}
    return manifest, report, plan


class NativeError(Exception):
    pass


class FakeDatabase:
    def __init__(self, contract):
        self.contract = contract
        self.connections = []
        self.counter = 101
        self.engine = 'InnoDB'
        self.trigger_visibility = True
        self.savepoints_supported = True
        self.triggers = []
        self.reject_code = None
        self.accept_invalid = False
        self.mutate_on_reject = False
        self.fail_rollback = False
        self.drift_after_rollback = False
        self.fail_statement = False
        self.schema = probe.SCHEMA
        self.rows = [{MAP[field]: value for field, value in contract['seedValues'].items()}]
        self.rows[0].update(ID=100, REQUEST_NO='BASELINE')
        self.sql = []
        self.columns = []
        for name, column in contract['physicalColumns'].items():
            datatype = column['columnType'].lower()
            self.columns.append({'COLUMN_NAME': name, 'DATA_TYPE': datatype, 'COLUMN_TYPE': datatype,
                                 'IS_NULLABLE': 'NO' if column['mandatory'] else 'YES',
                                 'CHARACTER_MAXIMUM_LENGTH': column['maxLength'] if datatype in
                                 ('varchar', 'char', 'longtext') else None,
                                 'NUMERIC_PRECISION': 19 if datatype == 'bigint' else 10 if datatype == 'int' else None,
                                 'NUMERIC_SCALE': 0 if datatype in ('bigint', 'int') else None,
                                 'COLUMN_DEFAULT': None,
                                 'EXTRA': 'auto_increment' if column['autoIncrement'] == 'YES' else ''})

    def connect(self):
        if self.drift_after_rollback and self.connections:
            self.rows[0]['PURPOSE'] = 'concurrent data changed'
        connection = FakeConnection(self)
        self.connections.append(connection)
        return connection


class FakeConnection:
    def __init__(self, database):
        self.db = database
        self.rows = copy.deepcopy(database.rows)
        self.savepoints = {}
        self.closed = False
        self.rolled_back = False

    def autocommit(self, _value):
        pass

    def cursor(self):
        return FakeCursor(self)

    def rollback(self):
        if self.db.fail_rollback:
            raise NativeError(2013, 'PRIVATE_PASSWORD must never escape')
        self.rows = copy.deepcopy(self.db.rows)
        self.rolled_back = True

    def close(self):
        self.closed = True


class FakeCursor:
    def __init__(self, connection):
        self.connection = connection
        self.result = []
        self.lastrowid = 0

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        pass

    def fetchall(self):
        return copy.deepcopy(self.result)

    def validate(self, row, own_id=None):
        db = self.connection.db
        error = None
        for column in db.columns:
            name = column['COLUMN_NAME']
            if row[name] is None and column['IS_NULLABLE'] == 'NO':
                error = 1048
                break
            if column['DATA_TYPE'] in ('varchar', 'char') and isinstance(row[name], str) \
                    and len(row[name]) > column['CHARACTER_MAXIMUM_LENGTH']:
                error = 1406
                break
        if error is None and any(other['REQUEST_NO'] == row['REQUEST_NO'] and other['ID'] != own_id
                                 for other in self.connection.rows):
            error = 1062
        if error and not db.accept_invalid:
            if db.mutate_on_reject:
                self.connection.rows[0]['PURPOSE'] = 'unexpected mutation during a rejected statement'
            raise NativeError(db.reject_code or error, 'PRIVATE_PASSWORD must never escape')

    def execute(self, sql, values=()):
        connection, db = self.connection, self.connection.db
        db.sql.append(sql)
        self.result = []
        if sql.startswith('SELECT DATABASE()'):
            self.result = [{'db': db.schema, 'version': 'offline-mysql',
                            'sqlMode': 'STRICT_TRANS_TABLES', 'timeZone': '+00:00'}]
        elif 'FROM information_schema.TABLES' in sql:
            self.result = [{'TABLE_NAME': db.contract['table'], 'ENGINE': db.engine,
                            'AUTO_INCREMENT': db.counter}]
        elif 'FROM information_schema.TRIGGERS' in sql:
            self.result = db.triggers
        elif 'FROM information_schema.USER_PRIVILEGES' in sql:
            self.result = [{'PRIVILEGE_TYPE': 'TRIGGER'}] if db.trigger_visibility else []
        elif 'FROM information_schema.COLUMNS' in sql:
            self.result = db.columns
        elif 'FROM information_schema.STATISTICS' in sql:
            self.result = [{'INDEX_NAME': 'PRIMARY', 'NON_UNIQUE': 0, 'COLUMN_NAME': 'ID',
                            'SEQ_IN_INDEX': 1, 'SUB_PART': None},
                           {'INDEX_NAME': 'UQ_REQUEST_NO', 'NON_UNIQUE': 0, 'COLUMN_NAME': 'REQUEST_NO',
                            'SEQ_IN_INDEX': 1, 'SUB_PART': None}]
        elif sql == 'SHOW WARNINGS':
            self.result = []
        elif sql.startswith('SELECT COUNT(*) AS count'):
            length, prefix = values
            self.result = [{'count': sum(row['REQUEST_NO'][:length] == prefix for row in connection.rows)}]
        elif sql.startswith('SAVEPOINT'):
            if not db.savepoints_supported:
                raise NativeError(1235, 'PRIVATE_PASSWORD must never escape')
            connection.savepoints['c01_case'] = copy.deepcopy(connection.rows)
        elif sql.startswith('ROLLBACK TO SAVEPOINT'):
            connection.rows = copy.deepcopy(connection.savepoints['c01_case'])
        elif sql.startswith('RELEASE SAVEPOINT'):
            del connection.savepoints['c01_case']
        elif sql.startswith('SELECT '):
            fields = re.findall(r'`([^`]+)`', sql.split(' FROM ')[0])
            selected = sorted(connection.rows, key=lambda row: row['ID'])
            if ' WHERE ' in sql:
                selected = [row for row in selected if row['ID'] == values[0]]
            self.result = [{field: row[field] for field in fields} for row in selected]
        elif sql.startswith('INSERT INTO'):
            if db.fail_statement:
                raise NativeError(2013, 'PRIVATE_PASSWORD must never escape')
            fields = re.findall(r'`([^`]+)`', re.search(r' \((.+)\) VALUES', sql).group(1))
            row = dict(zip(fields, values))
            if row['ID'] is None:
                row['ID'] = db.counter
                db.counter += 1
                self.lastrowid = row['ID']
            self.validate(row)
            connection.rows.append(row)
            return 1
        elif sql.startswith('UPDATE '):
            field = re.search(r' SET `([^`]+)`=', sql).group(1)
            value, own_id = values
            row = next(row for row in connection.rows if row['ID'] == own_id)
            updated = dict(row, **{field: value})
            self.validate(updated, own_id)
            row[field] = value
            return 1
        else:
            raise AssertionError('Unexpected offline SQL shape: ' + sql)
        return len(self.result)


class InputTests(unittest.TestCase):
    def test_actual_native_readback_and_exact_mapping_are_accepted_offline(self):
        directory = Path(__file__).parent / 'runs' / probe.RUN_ID
        manifest = json.loads((directory / 'run-manifest.json').read_text(encoding='utf-8-sig'))
        readback = json.loads((directory / 't02-readback-1791020612023-22601ad2.json').read_text(encoding='utf-8-sig'))
        contract = probe.validate_inputs(manifest, readback, inputs()[2])
        self.assertEqual(contract['table'], probe.TABLE.lower())
        self.assertEqual(contract['fieldMap'], MAP)

    def test_manifest_ids_and_batch_trace_are_mandatory(self):
        for mutation in ('id', 'trace', 'stable', 'resource'):
            manifest, report, plan = inputs()
            if mutation == 'id':
                manifest['artifacts'][0]['metadataTableId'] = 'pending'
            if mutation == 'trace':
                report['traceIds'] = []
            if mutation == 'stable':
                report['after']['draft']['columns'].pop()
            if mutation == 'resource':
                manifest['resourceScope']['resourceId'] = 'another-resource'
            with self.assertRaises(probe.ProbeError):
                probe.validate_inputs(manifest, report, plan)

    def test_exact_eleven_unique_columns_in_every_layer(self):
        for layer in ('draft', 'metadataColumns', 'physical'):
            manifest, report, plan = inputs()
            observed = report['after']
            rows = observed[layer]['columns'] if layer in ('draft', 'physical') else observed[layer]
            rows[-1]['columnName'] = rows[0]['columnName']
            report['before'] = copy.deepcopy(report['after'])
            with self.assertRaises(probe.ProbeError):
                probe.validate_inputs(manifest, report, plan)

    def test_table_alias_wrong_schema_and_composite_unique_fail_closed(self):
        for mutation in ('table', 'schema', 'composite'):
            manifest, report, plan = inputs()
            physical = report['after']['physical']
            if mutation == 'table':
                physical['tableName'] = 'another_table'
            if mutation == 'schema':
                physical['catalog'] = 'testapp'
            if mutation == 'composite':
                physical['indexes'].append(dict(physical['indexes'][0], columnName='ITEM_NAME'))
            report['before'] = copy.deepcopy(report['after'])
            with self.assertRaises(probe.ProbeError):
                probe.validate_inputs(manifest, report, plan)

    def test_bijective_column_map_cannot_swap_native_property_semantics(self):
        manifest, report, plan = inputs()
        plan['fieldMap']['itemName'], plan['fieldMap']['purpose'] = 'PURPOSE', 'ITEM_NAME'
        with self.assertRaisesRegex(probe.ProbeError, 'NATIVE_PROPERTY_TO_COLUMN_MAP_MISMATCH'):
            probe.validate_inputs(manifest, report, plan)

    def test_hash_distinguishes_null_empty_type_and_column_boundaries(self):
        values = [None, '', '0', 0, b'', b'\x00']
        self.assertEqual(len({probe.row_summary([{'ID': value}], ['ID'])['sha256'] for value in values}), len(values))
        self.assertNotEqual(probe.row_summary([{'A': 'a\x00b', 'B': 'c'}], ['A', 'B']),
                            probe.row_summary([{'A': 'a', 'B': 'b\x00c'}], ['A', 'B']))

    def test_default_plan_only_does_not_read_private_file_or_import_driver(self):
        directory = Path(__file__).parent / 'runs' / probe.RUN_ID
        output = StringIO()
        with redirect_stdout(output):
            result = probe.main([
                '--manifest', str(directory / 'run-manifest.json'),
                '--readback', str(directory / 't02-readback-1791020612023-22601ad2.json'),
                '--probe-plan', str(Path(__file__).with_name('probe-database-plan.example.json')),
                '--credentials-file', 'C:/DO_NOT_READ_PRIVATE/missing.json',
            ])
        self.assertEqual(result, 0)
        self.assertEqual(json.loads(output.getvalue())['databaseConnections'], 0)
        self.assertNotIn('pymysql', __import__('sys').modules)


class ExecutionTests(unittest.TestCase):
    def fixture(self):
        contract = probe.validate_inputs(*inputs())
        db = FakeDatabase(contract)
        evidence = {'probePrefix': 'AI_TEST_6FB2_DB_PROBE_OFFLINE_'}
        saved = []
        def save(value):
            saved.append(copy.deepcopy(value))
        return contract, db, evidence, saved, save

    def run_fixture(self, changes=None):
        contract, db, evidence, saved, save = self.fixture()
        if changes:
            changes(contract, db)
        report = probe.run_probe(contract, db.connect, evidence, save)
        return report, db, saved

    def test_supported_insert_update_cases_rollback_and_fresh_connection(self):
        result, db, saved = self.run_fixture()
        self.assertEqual(result['physicalConstraintEffects'], 'passed')
        self.assertTrue(all(case['passed'] for case in result['cases']))
        self.assertIn('unique-requestNo-insert', [case['id'] for case in result['cases']])
        self.assertIn('unique-requestNo-update', [case['id'] for case in result['cases']])
        self.assertIn('notnull-createdAt-update', [case['id'] for case in result['cases']])
        self.assertIn('length-itemName-insert', [case['id'] for case in result['cases']])
        self.assertIn('length-flowInstId-update', [case['id'] for case in result['cases']])
        self.assertEqual(result['persistedProbeRows'], 0)
        self.assertEqual(result['probePrefixCountBefore'], 0)
        self.assertEqual(result['probePrefixCountAfter'], 0)
        self.assertEqual(result['before'], result['afterNewConnection'])
        self.assertEqual(len(db.connections), 2)
        self.assertTrue(db.connections[0].rolled_back)
        self.assertTrue(all(connection.closed for connection in db.connections))
        self.assertFalse(any(re.search(r'\b(COMMIT|CREATE|ALTER|DELETE|TRUNCATE)\b', sql) for sql in db.sql))
        self.assertTrue(any(saved_report.get('mutations') for saved_report in saved))
        self.assertNotIn('PRIVATE_PASSWORD', json.dumps(result))

    def test_identity_null_generation_and_nonrollback_counter_are_honest(self):
        result, _, _ = self.run_fixture()
        self.assertTrue(result['autoIncrementCounterChanged'])
        self.assertGreater(result['autoIncrementCounterAfter'], result['autoIncrementCounterBefore'])
        case = next(case for case in result['cases'] if case['id'] == 'identity-null-insert-generates-nonnull-id')
        self.assertIsNone(case['expectedNativeCode'])
        self.assertGreater(case['generatedId'], 0)
        self.assertTrue(case['passed'])

    def test_engine_trigger_and_auto_increment_acknowledgement_block_all_dml(self):
        for change in (lambda c, d: setattr(d, 'engine', 'MyISAM'),
                       lambda c, d: d.triggers.append({'TRIGGER_NAME': 'unsafe_trigger'}),
                       lambda c, d: setattr(d, 'trigger_visibility', False),
                       lambda c, d: setattr(d, 'savepoints_supported', False),
                       lambda c, d: c.update(acknowledgeAutoIncrementEffects=False),
                       lambda c, d: setattr(d, 'schema', 'testapp')):
            result, db, _ = self.run_fixture(change)
            self.assertFalse(any(sql.startswith(('INSERT', 'UPDATE')) for sql in db.sql))
            self.assertEqual(result['transactionResult'], 'failed')

    def test_wrong_driver_error_is_not_a_constraint_pass(self):
        result, _, _ = self.run_fixture(lambda c, d: setattr(d, 'reject_code', 2013))
        self.assertEqual(result['physicalConstraintEffects'], 'failed')
        self.assertEqual(result['persistedProbeRows'], 0)

    def test_accepted_invalid_write_and_rejected_statement_side_effect_are_failures(self):
        for attr in ('accept_invalid', 'mutate_on_reject'):
            result, _, _ = self.run_fixture(lambda c, d: setattr(d, attr, True))
            self.assertEqual(result['physicalConstraintEffects'], 'failed')
            self.assertEqual(result['persistedProbeRows'], 0)

    def test_new_connection_row_drift_cannot_claim_zero_persistence(self):
        result, _, _ = self.run_fixture(lambda c, d: setattr(d, 'drift_after_rollback', True))
        self.assertEqual(result['outcome'], 'unknown')
        self.assertEqual(result['persistedProbeRows'], 'unknown')
        self.assertNotEqual(result['physicalConstraintEffects'], 'passed')

    def test_rollback_or_driver_failure_retains_unknown_and_redacts_private_message(self):
        result, _, _ = self.run_fixture(lambda c, d: setattr(d, 'fail_rollback', True))
        self.assertEqual(result['outcome'], 'unknown')
        self.assertEqual(result['persistedProbeRows'], 'unknown')
        self.assertNotIn('PRIVATE_PASSWORD', json.dumps(result))
        failed, _, _ = self.run_fixture(lambda c, d: setattr(d, 'fail_statement', True))
        self.assertEqual(failed['transactionResult'], 'failed')
        self.assertEqual(failed['persistedProbeRows'], 0)
        self.assertNotIn('PRIVATE_PASSWORD', json.dumps(failed))

    def test_receipt_failure_before_dml_cannot_mutate_workspace(self):
        contract, db, evidence, saved, _ = self.fixture()
        def fail_before_dml(report):
            saved.append(copy.deepcopy(report))
            if report.get('outcome') == 'unknown' and not report.get('mutations'):
                raise OSError('offline receipt unavailable')
        with self.assertRaises(OSError):
            probe.run_probe(contract, db.connect, evidence, fail_before_dml)
        self.assertFalse(any(sql.startswith(('INSERT', 'UPDATE')) for sql in db.sql))
        self.assertTrue(db.connections[0].rolled_back)

    def test_unbounded_varchar_budget_is_unverified_without_inventing_full_driver_support(self):
        contract, db, evidence, _, save = self.fixture()
        column = next(column for column in db.columns if column['COLUMN_NAME'] == 'ITEM_NAME')
        column['CHARACTER_MAXIMUM_LENGTH'] = 100000
        contract['physicalColumns']['ITEM_NAME']['maxLength'] = 100000
        result = probe.run_probe(contract, db.connect, evidence, save)
        self.assertEqual(result['physicalConstraintEffects'], 'unverified')
        self.assertEqual(result['persistedProbeRows'], 0)
        self.assertTrue(any('unverified' in boundary for boundary in result['capabilityBoundaries']))


if __name__ == '__main__':
    unittest.main(verbosity=2)
