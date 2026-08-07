[CmdletBinding()]
param(
  [string]$Version,
  [string]$EnvFile,
  [string]$Registry,
  [string]$PushRegistry,
  [string]$HarborApiBase,
  [string]$Project,
  [string]$Repository,
  [string]$Username,
  [string]$Password,
  [string]$RootMavenGoals,
  [string]$ModuleMavenGoals,
  [switch]$SkipGitPull,
  [switch]$SkipPackage,
  [switch]$SkipDockerLogin,
  [switch]$NoPush,
  [switch]$NoVerify
)

$ErrorActionPreference = 'Stop'

$moduleDir = Resolve-Path (Join-Path $PSScriptRoot '..')
$repoRoot = Resolve-Path (Join-Path $moduleDir '..')

function Import-EnvFile {
  param([string]$Path)

  if (-not $Path -or -not (Test-Path -LiteralPath $Path)) {
    return
  }

  foreach ($rawLine in (Get-Content -LiteralPath $Path)) {
    $line = $rawLine.Trim()
    if (-not $line -or $line.StartsWith('#')) {
      continue
    }

    $equalsIndex = $line.IndexOf('=')
    if ($equalsIndex -lt 1) {
      continue
    }

    $name = $line.Substring(0, $equalsIndex).Trim()
    $value = $line.Substring($equalsIndex + 1).Trim()
    if (($value.StartsWith('"') -and $value.EndsWith('"')) -or
        ($value.StartsWith("'") -and $value.EndsWith("'"))) {
      $value = $value.Substring(1, $value.Length - 2)
    }

    [Environment]::SetEnvironmentVariable($name, $value, 'Process')
  }
}

function Require-Command {
  param([string]$Name)

  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "Required command '$Name' was not found in PATH."
  }
}

function Invoke-External {
  param(
    [string]$File,
    [string[]]$Arguments,
    [string]$WorkingDirectory,
    [string]$InputText
  )

  $displayArgs = $Arguments -join ' '
  Write-Host ">> $File $displayArgs"
  Push-Location $WorkingDirectory
  try {
    if ($null -ne $InputText) {
      $InputText | & $File @Arguments
    } else {
      & $File @Arguments
    }

    if ($LASTEXITCODE -ne 0) {
      throw "Command failed with exit code $LASTEXITCODE`: $File $displayArgs"
    }
  } finally {
    Pop-Location
  }
}

function Invoke-ExternalWithRetry {
  param(
    [string]$File,
    [string[]]$Arguments,
    [string]$WorkingDirectory,
    [string]$InputText,
    [int]$MaxAttempts = 3,
    [int[]]$RetryDelaySeconds = @(2, 5)
  )

  if ($MaxAttempts -lt 1) {
    throw 'MaxAttempts must be at least 1.'
  }

  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    try {
      Invoke-External -File $File -Arguments $Arguments -WorkingDirectory $WorkingDirectory -InputText $InputText
      return
    } catch {
      if ($attempt -ge $MaxAttempts) {
        throw
      }

      $delaySeconds = 0
      if ($RetryDelaySeconds.Count -gt 0) {
        $delayIndex = [Math]::Min($attempt - 1, $RetryDelaySeconds.Count - 1)
        $delaySeconds = $RetryDelaySeconds[$delayIndex]
      }

      Write-Warning "Command attempt $attempt/$MaxAttempts failed. Retrying in $delaySeconds second(s): $File $($Arguments -join ' ')"
      if ($delaySeconds -gt 0) {
        Start-Sleep -Seconds $delaySeconds
      }
    }
  }
}

function Assert-DockerReady {
  $serverVersion = & docker info --format '{{.ServerVersion}}' 2>$null
  if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace([string]$serverVersion)) {
    throw 'Docker daemon is not running. Start Docker Desktop and wait for the Linux engine before publishing.'
  }

  Write-Host "Docker server: $serverVersion"
}

function Get-NextImageVersion {
  param(
    [string]$ApiBase,
    [string]$ProjectName,
    [string]$RepositoryName
  )

  $encodedRepository = [Uri]::EscapeDataString($RepositoryName)
  $uri = "$ApiBase/api/v2.0/projects/$ProjectName/repositories/$encodedRepository/artifacts?page_size=100"
  Write-Host ">> Query Harbor tags: $uri"
  $artifacts = Invoke-RestMethod -Uri $uri -Method Get

  $numericTags = @(
    $artifacts |
      ForEach-Object { $_.tags } |
      Where-Object { $_ } |
      ForEach-Object { $_.name } |
      Where-Object { $_ -match '^\d+$' } |
      ForEach-Object { [int]$_ }
  )

  if ($numericTags.Count -eq 0) {
    return 1
  }

  return (($numericTags | Measure-Object -Maximum).Maximum + 1)
}

function Test-HarborTag {
  param(
    [string]$ApiBase,
    [string]$ProjectName,
    [string]$RepositoryName,
    [string]$Tag
  )

  $encodedRepository = [Uri]::EscapeDataString($RepositoryName)
  $uri = "$ApiBase/api/v2.0/projects/$ProjectName/repositories/$encodedRepository/artifacts?page_size=100"
  $artifacts = Invoke-RestMethod -Uri $uri -Method Get
  return [bool](
    $artifacts |
      Where-Object { @($_.tags | ForEach-Object { $_.name }) -contains $Tag } |
      Select-Object -First 1
  )
}

function Wait-HarborTag {
  param(
    [string]$ApiBase,
    [string]$ProjectName,
    [string]$RepositoryName,
    [string]$Tag,
    [int]$MaxAttempts = 4,
    [int[]]$RetryDelaySeconds = @(2, 3, 5)
  )

  for ($attempt = 1; $attempt -le $MaxAttempts; $attempt++) {
    if ($attempt -gt 1) {
      $delayIndex = [Math]::Min($attempt - 2, $RetryDelaySeconds.Count - 1)
      if ($RetryDelaySeconds.Count -gt 0) {
        Start-Sleep -Seconds $RetryDelaySeconds[$delayIndex]
      }
    }

    try {
      if (Test-HarborTag -ApiBase $ApiBase -ProjectName $ProjectName -RepositoryName $RepositoryName -Tag $Tag) {
        return $true
      }
    } catch {
      if ($attempt -ge $MaxAttempts) {
        throw
      }

      Write-Warning "Harbor verification attempt $attempt/$MaxAttempts failed: $($_.Exception.Message)"
    }
  }

  return $false
}

if (-not $EnvFile) {
  $EnvFile = Join-Path $moduleDir '.harbor.env'
}
Import-EnvFile -Path $EnvFile

if (-not $Registry) { $Registry = if ($env:HARBOR_REGISTRY) { $env:HARBOR_REGISTRY } else { 'hub.centit.com' } }
if (-not $PushRegistry) { $PushRegistry = if ($env:HARBOR_PUSH_REGISTRY) { $env:HARBOR_PUSH_REGISTRY } else { 'hub.centit.com' } }
if (-not $HarborApiBase) { $HarborApiBase = if ($env:HARBOR_API_BASE) { $env:HARBOR_API_BASE } else { "http://$Registry" } }
if (-not $Project) { $Project = if ($env:HARBOR_PROJECT) { $env:HARBOR_PROJECT } else { 'locode' } }
if (-not $Repository) { $Repository = if ($env:HARBOR_REPOSITORY) { $env:HARBOR_REPOSITORY } else { 'locode-background-apis' } }
if (-not $Username) { $Username = $env:HARBOR_USERNAME }
if (-not $Password) { $Password = $env:HARBOR_PASSWORD }
if (-not $RootMavenGoals) { $RootMavenGoals = if ($env:ROOT_MAVEN_GOALS) { $env:ROOT_MAVEN_GOALS } else { 'clean install' } }
if (-not $ModuleMavenGoals) { $ModuleMavenGoals = if ($env:MODULE_MAVEN_GOALS) { $env:MODULE_MAVEN_GOALS } else { 'clean package' } }

$Registry = $Registry.TrimEnd('/')
$PushRegistry = $PushRegistry.TrimEnd('/')
if ($Registry -match '://') {
  throw 'HARBOR_REGISTRY must be a Docker registry name without http:// or https://.'
}
if ($PushRegistry -match '://') {
  throw 'HARBOR_PUSH_REGISTRY must be a Docker registry name without http:// or https://.'
}
if ($PushRegistry -ieq 'hub.centit.com:80') {
  Write-Warning 'Legacy HARBOR_PUSH_REGISTRY hub.centit.com:80 was normalized to hub.centit.com.'
  $PushRegistry = 'hub.centit.com'
}

Require-Command -Name git
Require-Command -Name mvn
Require-Command -Name docker
Assert-DockerReady

if (-not $NoPush -and -not $SkipDockerLogin -and (-not $Username -or -not $Password)) {
  throw 'HARBOR_USERNAME and HARBOR_PASSWORD must be set in the environment or .harbor.env.'
}

if (-not $Version) {
  $Version = [string](Get-NextImageVersion -ApiBase $HarborApiBase -ProjectName $Project -RepositoryName $Repository)
}

$image = "$Registry/$Project/$Repository`:$Version"
$pushImage = "$PushRegistry/$Project/$Repository`:$Version"
$jarPath = Join-Path $moduleDir 'target/locode-background-apis-1.0-SNAPSHOT.jar'
$dockerfilePath = Join-Path $moduleDir 'Dockerfile'

Write-Host "Repository root: $repoRoot"
Write-Host "Module dir:      $moduleDir"
Write-Host "Image:           $image"
Write-Host "Push image:      $pushImage"

if (-not $SkipGitPull) {
  Invoke-External -File git -Arguments @('pull') -WorkingDirectory $repoRoot
}

if (-not $SkipPackage) {
  Invoke-External -File mvn -Arguments ($RootMavenGoals -split '\s+') -WorkingDirectory $repoRoot
  Invoke-External -File mvn -Arguments ($ModuleMavenGoals -split '\s+') -WorkingDirectory $moduleDir
}

if (-not (Test-Path -LiteralPath $jarPath)) {
  throw "Jar not found: $jarPath"
}

if (-not (Test-Path -LiteralPath $dockerfilePath)) {
  @(
    'FROM hub.centit.com/library/openjdk:17.0.2'
    'COPY target/locode-background-apis-1.0-SNAPSHOT.jar /locode.jar'
    'EXPOSE 8080'
    'ENTRYPOINT ["java","-jar","/locode.jar"]'
  ) | Set-Content -LiteralPath $dockerfilePath -Encoding ASCII
}

Invoke-External -File docker -Arguments @('build', '--provenance=false', '-t', $image, '.') -WorkingDirectory $moduleDir

if ($pushImage -ne $image) {
  Invoke-External -File docker -Arguments @('tag', $image, $pushImage) -WorkingDirectory $moduleDir
}

if (-not $NoPush) {
  if (-not $SkipDockerLogin) {
    Invoke-ExternalWithRetry -File docker -Arguments @('login', $PushRegistry, '-u', $Username, '--password-stdin') -WorkingDirectory $moduleDir -InputText $Password
  }

  Invoke-ExternalWithRetry -File docker -Arguments @('push', $pushImage) -WorkingDirectory $moduleDir

  if (-not $NoVerify) {
    if (-not (Wait-HarborTag -ApiBase $HarborApiBase -ProjectName $Project -RepositoryName $Repository -Tag $Version)) {
      throw "Push finished, but Harbor tag '$Version' was not found."
    }
    Write-Host "Verified Harbor tag: $Version"
  }
}

Write-Host "Done: $pushImage"
