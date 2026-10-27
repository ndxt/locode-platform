#Requires -Version 7.0
[CmdletBinding()]
param(
    [string]$AppHome = (Join-Path $env:USERPROFILE '.locode-local-test'),
    [string]$JavaHome = 'C:/Program Files/Eclipse Adoptium/jdk-17.0.18.8-hotspot',
    [string]$H2Jar = 'D:/appdata/maven3/repo/com/h2database/h2/2.3.232/h2-2.3.232.jar',
    [switch]$Build
)

$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$AppHome = [IO.Path]::GetFullPath($AppHome)
$runtimeDirectory = Join-Path $repoRoot 'locode-background-apis/target/local-h2'
$databaseDirectory = Join-Path $AppHome 'dbs'
$databasePath = Join-Path $databaseDirectory 'locode-platform'
$initializationMarker = Join-Path $databaseDirectory 'locode-platform.initialized'
$java = Join-Path $JavaHome 'bin/java.exe'
$jar = Join-Path $repoRoot 'locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar'

if (Get-NetTCPConnection -LocalPort 8080 -State Listen -ErrorAction SilentlyContinue) {
    throw 'Port 8080 is occupied. Verify and stop the existing backend before starting.'
}
if (!(Test-Path -LiteralPath $java) -or !(Test-Path -LiteralPath $H2Jar)) {
    throw 'Java 17 or the H2 JAR is missing. Pass -JavaHome and -H2Jar explicitly.'
}
New-Item -ItemType Directory -Force $runtimeDirectory, $databaseDirectory | Out-Null

if ($Build) {
    $env:JAVA_HOME = $JavaHome
    Push-Location $repoRoot
    try {
        & mvn -pl locode-platform-core -am install '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
        if ($LASTEXITCODE -ne 0) { throw 'Core build failed.' }
        & mvn -f locode-background-apis/pom.xml package '-DskipTests' '-Dmaven.jar.forceCreation=true' -B
        if ($LASTEXITCODE -ne 0) { throw 'Backend build failed.' }
    } finally { Pop-Location }
}
if (!(Test-Path -LiteralPath $jar)) { throw 'Backend JAR is missing. Run with -Build.' }

if ((Test-Path -LiteralPath "$databasePath.mv.db") -and !(Test-Path -LiteralPath $initializationMarker)) {
    throw 'An unverified database file already exists. Inspect it before starting; no data will be overwritten.'
}
if (!(Test-Path -LiteralPath "$databasePath.mv.db")) {
    $schema = [IO.File]::ReadAllText((Join-Path $repoRoot 'locode-background-apis/src/main/resources/db/bootstrap/createTables.sql'))
    # H2 MySQL mode accepts the table syntax, but not charset/collation options.
    $schema = $schema -replace '(?i)\s+CHARACTER SET\s+\w+', '' `
        -replace '(?i)\s+COLLATE\s*=?\s*\w+', '' `
        -replace '(?i)\s+ENGINE\s*=\s*\w+', '' `
        -replace '(?i)\s+DEFAULT CHARSET\s*=\s*\w+', ''
    # H2 index names are schema-wide; MySQL index names are table-local.
    $schema = [regex]::Replace($schema, '(?is)CREATE TABLE `(?<table>\w+)`.*?;', {
        param($tableMatch)
        $tableName = $tableMatch.Groups['table'].Value
        [regex]::Replace($tableMatch.Value, '(?i)(\bKEY\s+)`([^`]+)`', {
            param($indexMatch)
            $indexMatch.Groups[1].Value + '`' + $tableName + '_' + $indexMatch.Groups[2].Value + '`'
        })
    })
    $seed = [IO.File]::ReadAllText((Join-Path $repoRoot 'locode-background-apis/src/main/resources/db/bootstrap/initData.sql'))
    $referenceData = [IO.File]::ReadAllText((Join-Path $repoRoot 'locode-background-apis/src/main/resources/db/bootstrap/referenceData.sql'))
    $initializationFile = Join-Path $runtimeDirectory 'initialize.sql'
    [IO.File]::WriteAllText($initializationFile, $schema + "`n" + $seed + "`n" + $referenceData, [Text.UTF8Encoding]::new($false))
    $databaseUrl = 'jdbc:h2:file:' + $databasePath.Replace('\', '/') + ';MODE=MySQL;DATABASE_TO_LOWER=TRUE;CASE_INSENSITIVE_IDENTIFIERS=TRUE'
    & $java -cp $H2Jar org.h2.tools.RunScript -url $databaseUrl -user sa -script $initializationFile
    if ($LASTEXITCODE -ne 0) { throw "Database initialization failed. Inspect $databasePath.mv.db before retrying." }
    'Initialized from locode-background-apis/src/main/resources/db/bootstrap/createTables.sql, initData.sql and referenceData.sql' | Set-Content $initializationMarker
}

$javaArgs = @('-Xms256m', '-Xmx1536m', '-jar', "`"$jar`"",
    '--spring.profiles.active=local-h2', "`"--framework.app.home=$($AppHome.Replace('\', '/'))`"")
$backendProcess = Start-Process -FilePath $java -ArgumentList $javaArgs -WorkingDirectory $repoRoot `
    -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $runtimeDirectory 'backend.stdout.log') `
    -RedirectStandardError (Join-Path $runtimeDirectory 'backend.stderr.log')
$backendProcess.Id | Set-Content (Join-Path $runtimeDirectory 'backend.pid')
Write-Host "Backend PID: $($backendProcess.Id). Logs: $runtimeDirectory"
Write-Host "Database: $databasePath.mv.db"
