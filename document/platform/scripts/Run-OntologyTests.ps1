param(
    [switch]$MySql,
    [switch]$LiveSources,
    [string]$Maven = 'mvn',
    [string]$Tests = '*Ontology*Test,SemanticGraphValidatorTest,CrossArtifactValidatorTest,DdeActionContractMapperTest'
)
$ErrorActionPreference = 'Stop'
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot '../../..')).Path
$info = [IO.File]::ReadAllText((Join-Path $repoRoot 'document/platform/测试环境信息.md'))
$names = @('ONTOLOGY_TEST_MYSQL_URL','ONTOLOGY_TEST_MYSQL_USER','ONTOLOGY_TEST_MYSQL_PASSWORD','ONTOLOGY_PILOT_READONLY_URL','ONTOLOGY_PILOT_READONLY_USER','ONTOLOGY_PILOT_READONLY_PASSWORD')
$saved = @{}
foreach ($name in $names) { $saved[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }
function Read-Field([string]$section, [string]$pattern) {
    $match = [regex]::Match($section, $pattern, 'IgnoreCase,Multiline')
    if (-not $match.Success) { throw '测试环境文档字段格式不匹配，未运行测试。' }
    return $match.Groups[1].Value.Trim().Trim('"', "'")
}
Push-Location $repoRoot
try {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $null, 'Process') }
    if ($MySql) {
        $section = ($info -split '(?m)^# 测试数据库\s*$', 2)[1] -split '(?m)^# ', 2 | Select-Object -First 1
        $url = Read-Field $section '^\s*URL\s*[:：]\s*(\S+)'
        if ($url -notmatch '^jdbc:mysql://[^/]+/test(?:\?.*)?$') { throw 'MySQL集成测试只允许专用 test 库。' }
        $env:ONTOLOGY_TEST_MYSQL_URL = $url
        $env:ONTOLOGY_TEST_MYSQL_USER = Read-Field $section '^\s*用户名\s*[:：]\s*(\S+)'
        $env:ONTOLOGY_TEST_MYSQL_PASSWORD = Read-Field $section '^\s*密码\s*[:：]\s*(\S+)'
    }
    if ($LiveSources) {
        $section = ($info -split '(?m)^# 开发库\s*$', 2)[1] -split '(?m)^# ', 2 | Select-Object -First 1
        $env:ONTOLOGY_PILOT_READONLY_URL = Read-Field $section '^\s*url\s*[:：]\s*(\S+)'
        $env:ONTOLOGY_PILOT_READONLY_USER = Read-Field $section '^\s*username\s*[:：]\s*(\S+)'
        $env:ONTOLOGY_PILOT_READONLY_PASSWORD = Read-Field $section '^\s*password\s*[:：]\s*(\S+)'
    }
    & $Maven '-pl' 'locode-platform-core' 'test' '-DskipTests=false' "-Dtest=$Tests" '-B'
    if ($LASTEXITCODE -ne 0) { throw "Maven 测试失败，退出码：$LASTEXITCODE" }
} finally {
    foreach ($name in $names) { [Environment]::SetEnvironmentVariable($name, $saved[$name], 'Process') }
    Pop-Location
}
