# Backend operations tools

Publishing, deployment, local H2 startup and pure function tests remain in this directory.

See [operations documentation](../../document/operations/README.md) for environment, build, deployment and recovery instructions.

## Explicit offline first installation

Build the delivery JAR with `-Poffline-distribution`. This excludes company development
configuration, local fixed-account seed data and private certificate formats from the archive.
The server requires an external customer configuration; supply it with
`SPRING_CONFIG_LOCATION=file:/config/application-jituo.yaml`.

The same JAR has a separate, non-web first-install entry point:

```sh
java -jar /locode.jar --locode.bootstrap.enabled=true
```

This exact explicit argument selects a small bootstrap context. It starts no HTTP endpoint,
application startup jobs or Quartz scheduler, and exits when installation finishes. A normal
server process does not supply the argument. Both processes must use the same customer
database configuration and `framework.app.psw-encrypt-type=BCrypt`.

First installation requires an empty dedicated MySQL 8 database initialized with
`lower_case_table_names=1`. It executes only the ordered classpath manifest
`db/bootstrap/mysql8-first-install.json`; it never scans deployment SQL directories and never
executes metadata cleanup or existing-customer data migrations. The reviewed v2 manifest
loads the complete createTables.sql once, followed by referenceData.sql. Historical incremental
DDL and identity backfills are not part of first installation. This entry point is not an upgrade tool.

Inputs use the prefix `LOCODE_BOOTSTRAP_`:

| Suffix | Meaning |
| --- | --- |
| `CREDENTIALS_FILE` | Required absolute path on an owner-only mounted directory; generated file mode is 0600 on Linux |
| `PLATFORM_LOGIN` | Initial platform administrator login, default `admin` |
| `TENANT_LOGIN` | Initial customer tenant owner/administrator login, default `jituo-admin` |
| `TENANT_CODE`, `TENANT_NAME` | Customer tenant identity, defaults `jituo`, `济拓` |
| `TENANT_USE_LIMIT_DAYS` | Explicit positive tenant validity in days |
| `TENANT_USER_NUMBER_LIMIT`, `TENANT_UNIT_NUMBER_LIMIT` | Explicit positive user and organization quotas |
| `TENANT_APP_NUMBER_LIMIT`, `TENANT_SERVICE_NUMBER_LIMIT` | Explicit positive application and data-service quotas |
| `TENANT_FILE_SPACE_LIMIT`, `TENANT_DATA_SPACE_LIMIT` | Explicit positive storage quotas in bytes |

Passwords are randomly generated in the process and written only to the private credential
file. They are never accepted as process arguments or printed. The customer tenant is created
through `TenantManager`, including its root organization, owner membership/group role and five
built-in tenant dictionaries. Platform reference data comes from `referenceData.sql`. No customer
business application, datasource, role/menu authorization or project is fabricated.

`f_installation_bootstrap` records the package baseline, installation ID, stage and current SQL
script. `COMPLETE` retries perform schema/receipt checks without changing accounts or credentials.
Account initialization is one database transaction: a failure leaves `SCHEMA_READY` and no
business rows; retry requires the same credential file and an empty business schema. A failed or
interrupted schema step (`SCHEMA_FAILED`/`SCHEMA_RUNNING`) is refused on retry because MySQL DDL
cannot be assumed to roll back. Inspect the journal and the dedicated new database before any
manual recovery; the installer never drops or overwrites an existing database.

Opt-in MySQL integration tests require `LOCODE_BOOTSTRAP_TEST_MYSQL=jdbc:mysql://127.0.0.1:PORT/`
and `LOCODE_BOOTSTRAP_TEST_PASSWORD` for a dedicated local test container. Tests create and remove
only randomly named `locode_bootstrap_test_*` databases there. Run
`mvn -f locode-background-apis/pom.xml test -Dtest=BootstrapSqlTest,InstallationCredentialsTest,OfflineInstallerMySqlTest -DskipTests=false`.
