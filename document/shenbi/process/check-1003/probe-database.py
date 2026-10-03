"""C01/R03 physical effects on one native MySQL table; default is offline plan-only.

Never creates/publishes a table, changes SQL mode, commits, or updates the native ledger.
Private connection data is read only after --execute, and never included in evidence.
"""
import argparse
import base64
import datetime as dt
import decimal
import hashlib
import json
import os
import re
import sys
import uuid
from pathlib import Path

RUN_ID = 'local-20261003-143730-6fb2'
RESOURCE = 'KIjh8CsqOwq93LPR6eux4w'
SCHEMA = 'shenbi_check_1003_6fb2'
TABLE = 'AI_TEST_6FB2_REQUISITION'
DRAFT = 'phEzC2vUTk-TluX6Usk1hw'
METADATA = 'nFBkvPl5a-IX3XphcsNHXA'
FIELDS = ('id', 'requestNo', 'itemName', 'quantity', 'purpose', 'applicantId',
          'createdAt', 'status', 'flowInstId', 'decision', 'reviewedAt')
BOUNDARY = ('Only declared physical constraints are exercised; R03-01/R03-02 '
            'semantic comparison, R03-04 API rules, publication and all other targets '
            'remain independently unverified. Rollback does not restore AUTO_INCREMENT counters.')


class ProbeError(Exception):
    """Public stable diagnostic only; do not wrap a private driver error message."""


def require(condition, code):
    if not condition:
        raise ProbeError(code)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def sha(value):
    return hashlib.sha256(value).hexdigest()


def typed(value):
    # Null/empty/string/number/binary boundaries cannot collide as in delimiter-only digests.
    if value is None:
        return ['null']
    if isinstance(value, bytes):
        return ['bytes', base64.b64encode(value).decode('ascii')]
    if isinstance(value, (dt.datetime, dt.date, dt.time)):
        return [type(value).__name__, value.isoformat()]
    if isinstance(value, decimal.Decimal):
        return ['decimal', str(value)]
    if isinstance(value, (str, int, float, bool)):
        return [type(value).__name__, value]
    raise ProbeError('UNSUPPORTED_ROW_VALUE_TYPE')


def row_summary(rows, ordered_columns):
    encoded = [[typed(row[column]) for column in ordered_columns] for row in rows]
    # SQL already orders by the single native primary key; count is independently retained.
    return {'count': len(rows), 'sha256': sha(canonical(encoded).encode('utf-8'))}


def identifier(value):
    require(isinstance(value, str) and re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', value),
            'UNSAFE_SQL_IDENTIFIER')
    return '`' + value + '`'


def columns_by_name(rows):
    require(isinstance(rows, list) and len(rows) == 11, 'COMPLETE_ELEVEN_COLUMNS_REQUIRED')
    result = {}
    for row in rows:
        name = row.get('columnName')
        identifier(name)
        require(name not in result, 'DUPLICATE_COLUMN_IDENTITY')
        result[name] = row
    return result


def validate_inputs(manifest, report, plan):
    require(manifest.get('kind') == 'local_acceptance_manifest' and manifest.get('frozen') is True,
            'FROZEN_MANIFEST_REQUIRED')
    require(manifest.get('runId') == RUN_ID and manifest.get('caseId') == 'LOCAL-CHECK1003-6fb2'
            and manifest.get('dataPrefix') == 'AI_TEST_6FB2',
            'RUN_IDENTITY_MISMATCH')
    scope = manifest.get('resourceScope', {})
    require(scope.get('applicationId') == 'SC6FB2' and scope.get('resourceId') == RESOURCE
            and scope.get('actualBusinessDatabaseSchema') == SCHEMA, 'RESOURCE_SCOPE_MISMATCH')
    artifacts = [item for item in manifest.get('artifacts', []) if item.get('targetId') == 'T02']
    require(len(artifacts) == 1, 'UNIQUE_T02_ARTIFACT_REQUIRED')
    require(artifacts[0].get('draftTableId') == DRAFT
            and artifacts[0].get('metadataTableId') == METADATA, 'ACTUAL_MANIFEST_TABLE_IDS_REQUIRED')
    require(report.get('kind') == 'independent_database_three_layer_readback'
            and report.get('runId') == RUN_ID and report.get('resourceId') == RESOURCE
            and report.get('draftTableId') == DRAFT and report.get('metadataTableId') == METADATA,
            'READBACK_IDENTITY_MISMATCH')
    require(report.get('stable') is True and report.get('structuralReadback') == 'passed'
            and report.get('before') == report.get('after'), 'STABLE_COMPLETE_READBACK_REQUIRED')
    require(isinstance(report.get('traceIds'), list) and len(report['traceIds']) > 0
            and isinstance(report.get('batchRef'), str) and report['batchRef'], 'BATCH_TRACE_REQUIRED')
    observed = report['after']
    for key, expected in [('draftTable', DRAFT), ('metadataTable', METADATA)]:
        table = observed.get(key, {})
        require(table.get('tableId') == expected and table.get('serviceId') == RESOURCE
                and (table.get('tableName') == TABLE if key == 'draftTable'
                     else table.get('tableName') == observed.get('physical', {}).get('tableName')),
                'LAYER_NATIVE_TABLE_IDENTITY_MISMATCH')
    physical = observed.get('physical', {})
    folded = TABLE.lower() if physical.get('unquotedIdentifierCase') == 'lower' else TABLE.upper()
    exact = physical.get('identityResolution') == 'exact' and physical.get('tableName') == TABLE
    folded_identity = (physical.get('identityResolution') == 'unquoted-case-fold'
                       and physical.get('unquotedIdentifierCase') in ('lower', 'upper')
                       and folded != TABLE and physical.get('tableName') == folded)
    require(physical.get('source') == 'jdbc-verification'
            and physical.get('requestedTableName') == TABLE and (exact or folded_identity)
            and SCHEMA in (physical.get('catalog'), physical.get('schema')),
            'EXACT_PHYSICAL_IDENTITY_REQUIRED')
    for key in ('primaryKeys', 'indexes', 'importedKeys', 'exportedKeys', 'unverified'):
        require(isinstance(physical.get(key), list), 'COMPLETE_PHYSICAL_EVIDENCE_REQUIRED')
    require(not physical['importedKeys'] and not physical['exportedKeys'],
            'FOREIGN_KEY_EFFECTS_OUTSIDE_THIS_PROBE')
    mapping = plan.get('fieldMap')
    require(isinstance(mapping, dict) and set(mapping) == set(FIELDS)
            and len(set(mapping.values())) == 11, 'EXPLICIT_BIJECTIVE_ELEVEN_FIELD_MAP_REQUIRED')
    for value in mapping.values():
        identifier(value)
    layers = [columns_by_name(observed.get('draft', {}).get('columns')),
              columns_by_name(observed.get('metadataColumns')),
              columns_by_name(physical.get('columns'))]
    require(all(set(layer) == set(mapping.values()) for layer in layers), 'LAYER_FIELD_MAP_MISMATCH')
    require(all(row.get('tableId') == METADATA for row in observed['metadataColumns']),
            'COLUMN_METADATA_TABLE_ID_MISMATCH')
    require(all(layers[1][column].get('propertyName') == logical for logical, column in mapping.items()),
            'NATIVE_PROPERTY_TO_COLUMN_MAP_MISMATCH')
    for key, expected in [('runId', RUN_ID), ('resourceId', RESOURCE),
                          ('draftTableId', DRAFT), ('metadataTableId', METADATA)]:
        require(key not in plan or plan[key] == expected, 'PROBE_PLAN_IDENTITY_MISMATCH')
    require(physical['primaryKeys'] and len(physical['primaryKeys']) == 1
            and physical['primaryKeys'][0].get('columnName') == mapping['id'],
            'SINGLE_ID_PRIMARY_KEY_REQUIRED')
    unique = {}
    for row in physical['indexes']:
        unique.setdefault(row.get('name'), []).append(row)
    require(any(len(rows) == 1 and rows[0].get('unique') is True
                and rows[0].get('columnName') == mapping['requestNo']
                and rows[0].get('filter') is None for rows in unique.values()),
            'NATIVE_REQUEST_NO_UNIQUE_INDEX_REQUIRED')
    seeds = plan.get('seedValues')
    require(isinstance(seeds, dict) and set(seeds) == set(FIELDS) - {'id', 'requestNo'},
            'EXPLICIT_PROBE_SEED_VALUES_REQUIRED')
    require(seeds['quantity'] == 2 and seeds['status'] == 'draft'
            and all(seeds[field] is None for field in ('flowInstId', 'decision', 'reviewedAt')),
            'ISOLATED_SEED_SHAPE_REQUIRED')
    require(all(isinstance(seeds[key], str) and seeds[key]
                for key in ('itemName', 'purpose', 'applicantId', 'createdAt')),
            'NONEMPTY_SEED_VALUES_REQUIRED')
    bound = plan.get('maxProbeCharacters', 4096)
    require(isinstance(bound, int) and not isinstance(bound, bool) and 64 <= bound <= 65536,
            'BOUNDED_PROBE_BUDGET_REQUIRED')
    return {'schema': SCHEMA, 'table': physical['tableName'], 'fieldMap': mapping,
            'seedValues': seeds, 'maxProbeCharacters': bound,
            'acknowledgeAutoIncrementEffects': plan.get('acknowledgeAutoIncrementEffects') is True,
            'physicalColumns': layers[2], 'expectedPhysical': physical}


def query(connection, sql, values=()):
    with connection.cursor() as cursor:
        cursor.execute(sql, values)
        return cursor.fetchall()


def execute(connection, sql, values=()):
    with connection.cursor() as cursor:
        affected = cursor.execute(sql, values)
        return affected, cursor.lastrowid


def public_driver_error(error):
    code = error.args[0] if error.args and isinstance(error.args[0], int) else None
    return {'class': type(error).__name__, 'nativeCode': code}


def read_environment(connection, contract):
    rows = query(connection, 'SELECT DATABASE() AS db, VERSION() AS version, '
                 '@@session.sql_mode AS sqlMode, @@session.time_zone AS timeZone')
    require(len(rows) == 1 and rows[0]['db'] == SCHEMA, 'CONNECTED_SCHEMA_MISMATCH')
    runtime = rows[0]
    tables = query(connection, 'SELECT TABLE_NAME, ENGINE, AUTO_INCREMENT FROM information_schema.TABLES '
                   'WHERE TABLE_SCHEMA=%s AND BINARY TABLE_NAME=%s', (SCHEMA, contract['table']))
    require(len(tables) == 1 and tables[0]['TABLE_NAME'] == contract['table']
            and tables[0]['ENGINE'].upper() == 'INNODB', 'EXACT_INNODB_TABLE_REQUIRED')
    grantee = ("CONCAT(QUOTE(SUBSTRING_INDEX(CURRENT_USER(),'@',1)),'@',"
               "QUOTE(SUBSTRING_INDEX(CURRENT_USER(),'@',-1)))")
    visibility = query(connection,
        "SELECT PRIVILEGE_TYPE FROM information_schema.USER_PRIVILEGES WHERE GRANTEE=" + grantee
        + " AND PRIVILEGE_TYPE='TRIGGER' UNION ALL SELECT PRIVILEGE_TYPE FROM "
        + "information_schema.SCHEMA_PRIVILEGES WHERE GRANTEE=" + grantee
        + " AND TABLE_SCHEMA=%s AND PRIVILEGE_TYPE='TRIGGER' UNION ALL SELECT PRIVILEGE_TYPE FROM "
        + "information_schema.TABLE_PRIVILEGES WHERE GRANTEE=" + grantee
        + " AND TABLE_SCHEMA=%s AND BINARY TABLE_NAME=%s AND PRIVILEGE_TYPE='TRIGGER'",
        (SCHEMA, SCHEMA, contract['table']))
    # A low-privilege empty TRIGGERS result cannot establish absence. No privileges are granted here.
    require(any(row['PRIVILEGE_TYPE'] == 'TRIGGER' for row in visibility),
            'DIRECT_TRIGGER_VISIBILITY_REQUIRED')
    triggers = query(connection, 'SELECT TRIGGER_NAME FROM information_schema.TRIGGERS '
                     'WHERE EVENT_OBJECT_SCHEMA=%s AND BINARY EVENT_OBJECT_TABLE=%s',
                     (SCHEMA, contract['table']))
    require(not triggers, 'TRIGGER_SIDE_EFFECTS_OUTSIDE_THIS_PROBE')
    columns = query(connection, 'SELECT COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE, '
                    'CHARACTER_MAXIMUM_LENGTH, NUMERIC_PRECISION, NUMERIC_SCALE, COLUMN_DEFAULT, EXTRA '
                    'FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=%s AND BINARY TABLE_NAME=%s '
                    'ORDER BY ORDINAL_POSITION', (SCHEMA, contract['table']))
    require(len(columns) == 11 and len({row['COLUMN_NAME'] for row in columns}) == 11
            and {row['COLUMN_NAME'] for row in columns} == set(contract['fieldMap'].values()),
            'LIVE_ELEVEN_COLUMNS_MISMATCH')
    indexes = query(connection, 'SELECT INDEX_NAME, NON_UNIQUE, COLUMN_NAME, SEQ_IN_INDEX, SUB_PART '
                    'FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=%s AND BINARY TABLE_NAME=%s '
                    'ORDER BY INDEX_NAME, SEQ_IN_INDEX', (SCHEMA, contract['table']))
    grouped = {}
    for row in indexes:
        grouped.setdefault(row['INDEX_NAME'], []).append(row)
    require(any(len(rows) == 1 and rows[0]['NON_UNIQUE'] == 0
                and rows[0]['COLUMN_NAME'] == contract['fieldMap']['requestNo']
                and rows[0]['SUB_PART'] is None for rows in grouped.values()),
            'LIVE_FULL_REQUEST_NO_UNIQUENESS_REQUIRED')
    expected = contract['physicalColumns']
    for column in columns:
        prior = expected[column['COLUMN_NAME']]
        require(isinstance(prior.get('mandatory'), bool)
                and prior['mandatory'] == (column['IS_NULLABLE'] == 'NO'), 'NATIVE_NULLABILITY_DRIFT')
        require((str(prior.get('autoIncrement')).upper() == 'YES')
                == ('auto_increment' in column['EXTRA'].lower()), 'NATIVE_IDENTITY_DRIFT')
        require(column['DATA_TYPE'].upper() == re.split(r'[ (]', prior['columnType'].upper())[0]
                or (column['DATA_TYPE'].upper(), prior['columnType'].upper()) == ('INT', 'INTEGER'),
                'NATIVE_COLUMN_TYPE_DRIFT')
        if column['DATA_TYPE'].lower() in ('varchar', 'char'):
            require(prior.get('maxLength') == column['CHARACTER_MAXIMUM_LENGTH'], 'NATIVE_LENGTH_DRIFT')
    return {'runtime': runtime, 'table': tables[0], 'columns': columns, 'indexes': indexes,
            'triggerVisibility': 'direct-global-schema-or-table-grant', 'triggerCount': 0}


def snapshot(connection, contract):
    ordered = [contract['fieldMap'][field] for field in FIELDS]
    sql = 'SELECT ' + ','.join(map(identifier, ordered)) + ' FROM ' + identifier(SCHEMA) + '.' \
        + identifier(contract['table']) + ' ORDER BY ' + identifier(contract['fieldMap']['id'])
    return row_summary(query(connection, sql), ordered)


def schema_summary(environment):
    return sha(canonical([environment['columns'], environment['indexes'],
                          environment['table']['ENGINE']]).encode('utf-8'))


def run_probe(contract, connect, report, save):
    """Injectable driver boundary: offline tests use a transactional fake, never PyMySQL."""
    connection = None
    baseline = None
    environment = None
    rollback_confirmed = False
    mapping = contract['fieldMap']
    columns = {}
    table_sql = identifier(SCHEMA) + '.' + identifier(contract['table'])
    cases = report.setdefault('cases', [])
    report.update(outcome='prepared', physicalConstraintEffects='unverified',
                  persistedProbeRows='unknown', boundary=BOUNDARY)
    save(report)
    try:
        connection = connect()
        connection.autocommit(False)
        environment = read_environment(connection, contract)
        columns = {row['COLUMN_NAME']: row for row in environment['columns']}
        identity = 'auto_increment' in columns[mapping['id']]['EXTRA'].lower()
        require(not identity or contract['acknowledgeAutoIncrementEffects'],
                'AUTO_INCREMENT_NONROLLBACK_EFFECT_REQUIRES_ACKNOWLEDGEMENT')
        require(all(not row['EXTRA'] or row['EXTRA'].lower() in ('auto_increment', 'default_generated')
                    for row in columns.values()), 'GENERATED_COLUMN_EFFECTS_OUTSIDE_THIS_PROBE')
        require(not any(row['DATA_TYPE'].lower() == 'enum' for row in columns.values()),
                'ENUM_DOMAIN_REQUIRES_SEPARATE_PROBE_PLAN')
        baseline = snapshot(connection, contract)
        prefix_count = query(connection, 'SELECT COUNT(*) AS count FROM ' + table_sql
                             + ' WHERE LEFT(' + identifier(mapping['requestNo']) + ',%s)=%s',
                             (len(report['probePrefix']), report['probePrefix']))
        require(prefix_count == [{'count': 0}], 'PROBE_PREFIX_ALREADY_EXISTS_DO_NOT_REPLAY')
        # Verify the actual savepoint capability before even the first valid seed DML.
        execute(connection, 'SAVEPOINT c01_case')
        execute(connection, 'ROLLBACK TO SAVEPOINT c01_case')
        execute(connection, 'RELEASE SAVEPOINT c01_case')
        report.update(environment=environment, before=baseline, probePrefixCountBefore=0,
                      schemaBeforeSha256=schema_summary(environment), outcome='unknown')
        save(report)  # Durable unknown before the first DML. Failure here performs no write.

        def seed(number):
            values = dict(contract['seedValues'])
            values['requestNo'] = report['probePrefix'] + str(number)
            id_column = columns[mapping['id']]
            if identity:
                values['id'] = None
            elif id_column['DATA_TYPE'].lower() in ('varchar', 'char'):
                values['id'] = report['probePrefix'] + str(number)
            else:
                raise ProbeError('MANUAL_NUMERIC_ID_NEEDS_SEPARATE_EXPLICIT_PLAN')
            return {mapping[key]: value for key, value in values.items()}

        def insert(row):
            fields = list(row)
            report.setdefault('mutations', []).append({
                'operation': 'insert', 'plannedId': row[mapping['id']],
                'plannedRequestNo': row[mapping['requestNo']], 'outcome': 'unknown',
            })
            save(report)
            return execute(connection, 'INSERT INTO ' + table_sql + ' ('
                           + ','.join(map(identifier, fields)) + ') VALUES ('
                           + ','.join(['%s'] * len(fields)) + ')', tuple(row[field] for field in fields))

        def update(row_id, field, value):
            report.setdefault('mutations', []).append({
                'operation': 'update', 'rowId': row_id, 'column': field,
                'valueSha256': sha(canonical(typed(value)).encode('utf-8')), 'outcome': 'unknown',
            })
            save(report)
            return execute(connection, 'UPDATE ' + table_sql + ' SET ' + identifier(field)
                           + '=%s WHERE ' + identifier(mapping['id']) + '=%s', (value, row_id))

        def warnings():
            return [{'level': row['Level'], 'nativeCode': row['Code']}
                    for row in query(connection, 'SHOW WARNINGS')]

        def case(label, action, expected_code=None, check=None):
            before = snapshot(connection, contract)
            execute(connection, 'SAVEPOINT c01_case')
            result = {'id': label, 'expectedNativeCode': expected_code, 'before': before,
                      'outcome': 'unknown'}
            cases.append(result)
            save(report)  # Every attempt is independently registered before dispatch.
            try:
                affected, generated = action()
                result.update(affectedRows=affected, generatedId=generated, warnings=warnings())
                result['passed'] = expected_code is None and affected == 1 and not result['warnings']
                if check:
                    result['passed'] = result['passed'] and check(generated)
            except Exception as error:
                result['error'] = public_driver_error(error)
                result['passed'] = expected_code is not None and result['error']['nativeCode'] == expected_code
            after_attempt = snapshot(connection, contract)
            result['afterAttempt'] = after_attempt
            if expected_code is not None:
                result['unchangedAfterRejectedStatement'] = after_attempt == before
                result['passed'] = result['passed'] and result['unchangedAfterRejectedStatement']
            execute(connection, 'ROLLBACK TO SAVEPOINT c01_case')
            execute(connection, 'RELEASE SAVEPOINT c01_case')
            result['afterSavepointRollback'] = snapshot(connection, contract)
            result['passed'] = result['passed'] and result['afterSavepointRollback'] == before
            result['outcome'] = 'confirmed'
            save(report)

        seeds = [seed(1), seed(2)]
        for row in seeds:
            # Seed identity and full intended row are explicit probe-only data, not business evidence.
            report.setdefault('probeRows', []).append({'requestNo': row[mapping['requestNo']],
                                                      'id': row[mapping['id']], 'outcome': 'unknown'})
            save(report)
            affected, generated = insert(row)
            require(affected == 1 and not warnings(), 'VALID_SEED_INSERT_FAILED')
            if identity:
                require(isinstance(generated, int) and generated > 0, 'GENERATED_ID_NOT_CONFIRMED')
                row[mapping['id']] = generated
            report['probeRows'][-1].update(id=row[mapping['id']], outcome='confirmed_in_transaction')
            save(report)
        require(snapshot(connection, contract)['count'] == baseline['count'] + 2,
                'SEED_ROW_DENOMINATOR_MISMATCH')
        case('positive-update-quantity', lambda: update(seeds[1][mapping['id']], mapping['quantity'], 3),
             check=lambda _: query(connection, 'SELECT ' + identifier(mapping['quantity'])
                                   + ' FROM ' + table_sql + ' WHERE ' + identifier(mapping['id'])
                                   + '=%s', (seeds[1][mapping['id']],))[0][mapping['quantity']] == 3)
        serial = 3
        row = seed(serial)
        row[mapping['requestNo']] = seeds[0][mapping['requestNo']]
        case('unique-requestNo-insert', lambda: insert(row), 1062)
        case('unique-requestNo-update',
             lambda: update(seeds[1][mapping['id']], mapping['requestNo'], seeds[0][mapping['requestNo']]), 1062)
        report['capabilityBoundaries'] = []
        for logical in FIELDS:
            field = mapping[logical]
            native = columns[field]
            if native['IS_NULLABLE'] == 'NO':
                serial += 1
                row = seed(serial)
                row[field] = None
                if logical == 'id' and identity:
                    case('identity-null-insert-generates-nonnull-id', lambda row=row: insert(row),
                         check=lambda generated: isinstance(generated, int) and generated > 0
                         and query(connection, 'SELECT ' + identifier(mapping['id'])
                                   + ' FROM ' + table_sql + ' WHERE ' + identifier(mapping['id'])
                                   + '=%s', (generated,)) == [{mapping['id']: generated}])
                    report['capabilityBoundaries'].append('id: INSERT NULL generates an identity; not a rejection assertion')
                else:
                    case('notnull-' + logical + '-insert', lambda row=row: insert(row), 1048)
                case('notnull-' + logical + '-update',
                     lambda field=field: update(seeds[1][mapping['id']], field, None), 1048)
            limit = native['CHARACTER_MAXIMUM_LENGTH']
            if native['DATA_TYPE'].lower() in ('varchar', 'char') and isinstance(limit, int):
                if limit + 1 > contract['maxProbeCharacters']:
                    report['capabilityBoundaries'].append(logical + ': physical length exceeds bounded probe budget; unverified')
                    continue
                serial += 1
                boundary_row = seed(serial)
                boundary_row[field] = 'X' * limit
                case('length-' + logical + '-boundary-insert',
                     lambda row=boundary_row: insert(row),
                     check=lambda generated, row=boundary_row, field=field: query(
                         connection, 'SELECT ' + identifier(field) + ' FROM ' + table_sql
                         + ' WHERE ' + identifier(mapping['id']) + '=%s',
                         (generated if identity else row[mapping['id']],)) == [{field: row[field]}])
                case('length-' + logical + '-boundary-update',
                     lambda field=field, limit=limit: update(seeds[1][mapping['id']], field, 'X' * limit),
                     check=lambda _, field=field, limit=limit: query(
                         connection, 'SELECT ' + identifier(field) + ' FROM ' + table_sql
                         + ' WHERE ' + identifier(mapping['id']) + '=%s',
                         (seeds[1][mapping['id']],)) == [{field: 'X' * limit}])
                serial += 1
                row = seed(serial)
                row[field] = 'X' * (limit + 1)
                case('length-' + logical + '-insert', lambda row=row: insert(row), 1406)
                case('length-' + logical + '-update',
                     lambda field=field, limit=limit: update(seeds[1][mapping['id']], field, 'X' * (limit + 1)), 1406)
            elif limit is not None:
                report['capabilityBoundaries'].append(logical + ': large/text/native capacity is not a bounded VARCHAR business-length assertion')
        report['transactionResult'] = 'passed' if cases and all(case['passed'] for case in cases) else 'failed'
    except Exception as error:
        report['failure'] = {'code': str(error) if isinstance(error, ProbeError) else 'DRIVER_OR_EVIDENCE_FAILURE',
                             **public_driver_error(error)}
        report['transactionResult'] = 'failed'
    finally:
        if connection is not None:
            try:
                connection.rollback()
                rollback_confirmed = True
            except Exception as error:
                report['rollbackError'] = public_driver_error(error)
            try:
                connection.close()
            except Exception:
                pass
        report['rollbackAcknowledged'] = rollback_confirmed
        report['outcome'] = 'unknown'
        save(report)
    if baseline is not None and rollback_confirmed:
        fresh = None
        try:
            fresh = connect()
            fresh.autocommit(True)
            final_environment = read_environment(fresh, contract)
            after = snapshot(fresh, contract)
            prefix_count = query(fresh, 'SELECT COUNT(*) AS count FROM ' + table_sql
                                 + ' WHERE LEFT(' + identifier(mapping['requestNo']) + ',%s)=%s',
                                 (len(report['probePrefix']), report['probePrefix']))
            require(len(prefix_count) == 1 and isinstance(prefix_count[0]['count'], int),
                    'FRESH_PROBE_PREFIX_COUNT_UNAVAILABLE')
            report.update(afterNewConnection=after, environmentAfter=final_environment,
                          schemaAfterSha256=schema_summary(final_environment),
                          probePrefixCountAfter=prefix_count[0]['count'])
            stable = (after == baseline and schema_summary(final_environment) == schema_summary(environment)
                      and prefix_count[0]['count'] == 0)
            report['baselineRestored'] = stable
            report['persistedProbeRows'] = 0 if stable else 'unknown'
            if stable:
                for mutation in report.get('mutations', []):
                    mutation['persistentDisposition'] = 'rolled_back_zero_persistence'
            report['autoIncrementCounterBefore'] = environment['table']['AUTO_INCREMENT']
            report['autoIncrementCounterAfter'] = final_environment['table']['AUTO_INCREMENT']
            report['autoIncrementCounterChanged'] = (report['autoIncrementCounterBefore']
                                                     != report['autoIncrementCounterAfter'])
            report['outcome'] = 'confirmed' if stable else 'unknown'
            report['physicalConstraintEffects'] = ('passed' if stable and report['transactionResult'] == 'passed'
                                                   and not any('unverified' in value for value in report.get('capabilityBoundaries', []))
                                                   else 'failed' if report['transactionResult'] == 'failed' else 'unverified')
        except Exception as error:
            report['freshReadError'] = public_driver_error(error)
        finally:
            if fresh is not None:
                fresh.close()
    report['observedAt'] = dt.datetime.now(dt.timezone.utc).isoformat()
    save(report)
    return report


def load_json(path):
    return json.loads(Path(path).read_text(encoding='utf-8-sig'))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--readback', required=True)
    parser.add_argument('--probe-plan', required=True)
    parser.add_argument('--execute', action='store_true')
    parser.add_argument('--credentials-file')
    parser.add_argument('--output')
    args = parser.parse_args(argv)
    try:
        manifest, readback, plan = map(load_json, (args.manifest, args.readback, args.probe_plan))
        contract = validate_inputs(manifest, readback, plan)
        if not args.execute:
            print(canonical({'mode': 'offline_plan_only', 'runId': RUN_ID, 'table': contract['table'],
                             'fieldCount': 11, 'databaseConnections': 0, 'boundary': BOUNDARY}))
            return 0
        require(args.credentials_file and args.output, 'EXECUTION_REQUIRES_PRIVATE_FILE_AND_OUTPUT')
        output = Path(args.output).resolve()
        require(output.parent == Path(args.manifest).resolve().parent and not output.exists(),
                'NEW_RUN_DIRECTORY_EVIDENCE_REQUIRED_DO_NOT_REPLAY')
        require(re.fullmatch(r'c01-database-probe-[A-Za-z0-9_-]+\.json', output.name),
                'SCOPED_PROBE_EVIDENCE_NAME_REQUIRED')
        for previous in output.parent.glob('c01-database-probe-*.json'):
            prior = load_json(previous)
            require(not (prior.get('kind') == 'independent_mysql_rollback_constraint_probe'
                         and prior.get('resourceId') == RESOURCE and prior.get('metadataTableId') == METADATA
                         and prior.get('outcome') == 'unknown' and prior.get('mutations')),
                    'PRIOR_UNKNOWN_PROBE_REQUIRES_READ_ONLY_RECOVERY_DO_NOT_REPLAY')
        private = load_json(args.credentials_file)
        require(private.get('resourceId') == RESOURCE and private.get('applicationId') == 'SC6FB2'
                and private.get('schema') == SCHEMA and private.get('host') in ('localhost', '127.0.0.1')
                and private.get('port') == 3306 and isinstance(private.get('user'), str)
                and private['user'] and isinstance(private.get('password'), str), 'PRIVATE_CONNECTION_SCOPE_MISMATCH')
        import pymysql  # Never imported by plan-only or offline tests.
        def connect():
            return pymysql.connect(host=private['host'], port=private['port'], user=private['user'],
                                   password=private['password'], database=SCHEMA, charset='utf8mb4',
                                   autocommit=False, cursorclass=pymysql.cursors.DictCursor,
                                   connect_timeout=5, read_timeout=20, write_timeout=20)
        evidence = {'kind': 'independent_mysql_rollback_constraint_probe', 'runId': RUN_ID,
                    'resourceId': RESOURCE, 'draftTableId': DRAFT, 'metadataTableId': METADATA,
                    'schema': SCHEMA, 'table': contract['table'], 'batchRef': readback['batchRef'],
                    'traceIds': readback['traceIds'], 'startedAt': dt.datetime.now(dt.timezone.utc).isoformat(),
                    'probePrefix': 'AI_TEST_6FB2_DB_PROBE_' + uuid.uuid4().hex[:12] + '_',
                    'inputsSha256': {name: sha(Path(path).read_bytes()) for name, path in
                                    [('manifest', args.manifest), ('readback', args.readback), ('probePlan', args.probe_plan)]},
                    'semanticComparison': 'unverified', 'businessRuntimeAcceptance': 'unverified',
                    'nativeLedgerWrites': 0, 'commitsDispatched': 0}
        # Exclusive original receipt prevents concurrent/repeated execution under one evidence identity.
        with output.open('x', encoding='utf-8') as receipt:
            receipt.write(json.dumps(evidence, ensure_ascii=False, indent=2) + '\n')
        def save(value):
            temporary = output.with_suffix('.json.tmp')
            with temporary.open('w', encoding='utf-8', newline='\n') as receipt:
                receipt.write(json.dumps(value, ensure_ascii=False, indent=2, default=str) + '\n')
                receipt.flush()
                os.fsync(receipt.fileno())
            os.replace(temporary, output)
        result = run_probe(contract, connect, evidence, save)
        print(canonical({'evidenceRef': output.name, 'outcome': result['outcome'],
                         'physicalConstraintEffects': result['physicalConstraintEffects'],
                         'persistedProbeRows': result['persistedProbeRows'], 'businessRuntimeAcceptance': 'unverified'}))
        return 0 if result['physicalConstraintEffects'] == 'passed' else 1
    except Exception as error:
        # No private values, SQL values, driver messages or stack traces on stdout/stderr.
        print(canonical({'result': 'failed', 'code': str(error) if isinstance(error, ProbeError)
                         else 'INPUT_OR_PRIVATE_CONFIGURATION_FAILURE', 'class': type(error).__name__}))
        return 1


if __name__ == '__main__':
    sys.exit(main())
