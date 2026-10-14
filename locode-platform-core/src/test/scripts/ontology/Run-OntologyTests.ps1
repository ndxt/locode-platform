param(
    [switch]$MySql,
    [switch]$Stage5,
    [switch]$LiveSources,
    [string]$Maven = 'mvn',
    [string]$JdbcDriverJar,
    [string]$Tests = '*Ontology*Test,SemanticGraphValidatorTest,CrossArtifactValidatorTest,DdeActionContractMapperTest'
)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../../../..')).Path
function Require-Environment([string[]]$Names) {
    foreach ($name in $Names) {
        if ([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name, 'Process'))) {
            throw "Set $name explicitly before running integration tests."
        }
    }
}
if ($Stage5) {
    $MySql = $true
    if (-not $PSBoundParameters.ContainsKey('Tests')) {
        $Tests = 'TodoSyncFlowDemoTest,FlowBizInfoSyncDemoTest,FlowOptLogDemoTest,OntologyStage5IntegrationTest'
    }
}
if ($MySql) {
    Require-Environment @('ONTOLOGY_TEST_MYSQL_URL', 'ONTOLOGY_TEST_MYSQL_USER', 'ONTOLOGY_TEST_MYSQL_PASSWORD')
    if ($env:ONTOLOGY_TEST_MYSQL_URL -notmatch '^jdbc:mysql://[^/]+/test(?:\?.*)?$') {
        throw 'MySQL integration tests require a dedicated test database.'
    }
}
if ($LiveSources) {
    Require-Environment @('ONTOLOGY_PILOT_READONLY_URL', 'ONTOLOGY_PILOT_READONLY_USER', 'ONTOLOGY_PILOT_READONLY_PASSWORD')
}
$names = @('DDE_TEST_MYSQL_URL', 'DDE_TEST_MYSQL_USER', 'DDE_TEST_MYSQL_PASSWORD',
    'ONTOLOGY_TEST_MYSQL_URL', 'ONTOLOGY_TEST_MYSQL_USER', 'ONTOLOGY_TEST_MYSQL_PASSWORD',
    'ONTOLOGY_PILOT_READONLY_URL', 'ONTOLOGY_PILOT_READONLY_USER', 'ONTOLOGY_PILOT_READONLY_PASSWORD')
$saved = @{}
foreach ($name in $names) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
Push-Location $repoRoot
try {
    # Optional integration environments stay disabled unless the corresponding switch is explicit.
    if (-not $MySql) {
        foreach ($name in @('ONTOLOGY_TEST_MYSQL_URL', 'ONTOLOGY_TEST_MYSQL_USER', 'ONTOLOGY_TEST_MYSQL_PASSWORD')) {
            [Environment]::SetEnvironmentVariable($name, $null, 'Process')
        }
    }
    if (-not $LiveSources) {
        foreach ($name in @('ONTOLOGY_PILOT_READONLY_URL', 'ONTOLOGY_PILOT_READONLY_USER', 'ONTOLOGY_PILOT_READONLY_PASSWORD')) {
            [Environment]::SetEnvironmentVariable($name, $null, 'Process')
        }
    }
    foreach ($name in @('DDE_TEST_MYSQL_URL', 'DDE_TEST_MYSQL_USER', 'DDE_TEST_MYSQL_PASSWORD')) {
        [Environment]::SetEnvironmentVariable($name, $null, 'Process')
    }
    if ($Stage5) {
        $env:DDE_TEST_MYSQL_URL = $env:ONTOLOGY_TEST_MYSQL_URL
        $env:DDE_TEST_MYSQL_USER = $env:ONTOLOGY_TEST_MYSQL_USER
        $env:DDE_TEST_MYSQL_PASSWORD = $env:ONTOLOGY_TEST_MYSQL_PASSWORD
    }
    $jdbcArgs = @()
    if ($JdbcDriverJar) {
        $driverPath = (Resolve-Path -LiteralPath $JdbcDriverJar -ErrorAction Stop).Path
        if (-not (Test-Path -LiteralPath $driverPath -PathType Leaf) -or [IO.Path]::GetExtension($driverPath) -ne '.jar') {
            throw 'JdbcDriverJar must point to an existing JDBC driver JAR.'
        }
        $jdbcArgs = @("-Dmaven.test.additionalClasspath=$driverPath")
    }
    & $Maven @jdbcArgs '-pl' 'locode-platform-core' 'test' '-DskipTests=false' "-Dtest=$Tests" '-B'
    if ($LASTEXITCODE -ne 0) { throw "Maven tests failed: $LASTEXITCODE" }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
    Pop-Location
}
