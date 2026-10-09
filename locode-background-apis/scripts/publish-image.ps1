[CmdletBinding()]
param(
  [string]$Version,
  [string]$EnvFile,
  [string]$Registry,
  [string]$PushRegistry,
  [ValidateSet('http', 'https')]
  [string]$PushProtocol,
  [string]$HarborApiBase,
  [string]$Project,
  [string]$Repository,
  [string]$Username,
  [string]$Password,
  [string]$RootMavenGoals,
  [string]$ModuleMavenGoals,
  [switch]$SkipGitPull,
  [switch]$SkipPackage,
  [switch]$SkipBuild,
  [switch]$SkipDockerLogin,
  [switch]$Deploy,
  [switch]$SkipDeploy,
  [switch]$DeployOnly,
  [switch]$EnsureReadinessProbe,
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

function Get-Regctl {
  # Pin the HTTP transport tool and verify it before executing downloaded code.
  $version = 'v0.11.6'
  $expectedHash = '02778e22c482d437e14fc06ee1e8504aa8f0f0d2ac266a89ab80c8a5503c8024'
  $toolDir = Join-Path $env:LOCALAPPDATA "locode-publish/$version"
  $toolPath = Join-Path $toolDir 'regctl.exe'
  if (-not (Test-Path -LiteralPath $toolPath)) {
    New-Item -ItemType Directory -Path $toolDir -Force | Out-Null
    Invoke-WebRequest -Uri "https://github.com/regclient/regclient/releases/download/$version/regctl-windows-amd64.exe" -OutFile $toolPath
  }
  if ((Get-FileHash -LiteralPath $toolPath -Algorithm SHA256).Hash -ine $expectedHash) {
    throw "regctl checksum mismatch: $toolPath"
  }
  return $toolPath
}

function Push-HttpImage {
  param([string]$Image, [string]$RegistryName, [string]$WorkingDirectory)

  if (($Image -split '/', 2)[0] -cne $RegistryName) {
    throw 'HTTP upload and authentication must use the same registry host and port.'
  }
  $regctl = Get-Regctl
  $tempDir = Join-Path ([IO.Path]::GetTempPath()) ('locode-publish-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $tempDir | Out-Null
  $archive = Join-Path $tempDir 'image.tar'
  $config = Join-Path $tempDir 'regctl.json'
  $previousConfig = $env:REGCTL_CONFIG
  try {
    $env:REGCTL_CONFIG = $config
    # Keep authentication scoped to the repository and the exact upload endpoint,
    # including its port. Harbor returns that endpoint in blob upload locations.
    Invoke-External -File $regctl -Arguments @('registry', 'set', $RegistryName, '--tls', 'disabled', '--repo-auth', '--skip-check') -WorkingDirectory $WorkingDirectory
    if (-not $SkipDockerLogin) {
      # Use this release's credentials directly instead of stale Docker helper entries.
      # --skip-check only skips the registry root ping; image uploads still authenticate.
      Invoke-External -File $regctl -Arguments @('config', 'set', '--docker-cred=false') -WorkingDirectory $WorkingDirectory
      Set-RegctlCredentials -Regctl $regctl -RegistryName $RegistryName -WorkingDirectory $WorkingDirectory
    }
    Invoke-External -File docker -Arguments @('save', '--output', $archive, $Image) -WorkingDirectory $WorkingDirectory
    Invoke-ExternalWithRetry -File $regctl -Arguments @('image', 'import', $Image, $archive) -WorkingDirectory $WorkingDirectory
  } finally {
    $env:REGCTL_CONFIG = $previousConfig
    # Remove only this invocation's known files; never recursively delete a computed path.
    foreach ($path in @($archive, $config)) {
      if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force }
    }
    if (@(Get-ChildItem -LiteralPath $tempDir -Force).Count -eq 0) { Remove-Item -LiteralPath $tempDir }
  }
}

function Set-RegctlCredentials {
  param([string]$Regctl, [string]$RegistryName, [string]$WorkingDirectory)

  Write-Host ">> Configure registry credentials for $RegistryName (password via stdin)"
  $start = [Diagnostics.ProcessStartInfo]::new($Regctl)
  $start.WorkingDirectory = $WorkingDirectory
  $start.UseShellExecute = $false
  $start.CreateNoWindow = $true
  $start.RedirectStandardInput = $true
  $start.RedirectStandardOutput = $true
  $start.RedirectStandardError = $true
  foreach ($argument in @('registry', 'login', $RegistryName, '--user', $Username, '--pass-stdin', '--skip-check')) {
    $start.ArgumentList.Add($argument)
  }
  $process = [Diagnostics.Process]::Start($start)
  try {
    $stdoutTask = $process.StandardOutput.ReadToEndAsync()
    $stderrTask = $process.StandardError.ReadToEndAsync()
    $process.StandardInput.Write($Password)
    $process.StandardInput.Close()
    if (-not $process.WaitForExit(30000)) {
      $process.Kill()
      throw 'Registry credential configuration timed out.'
    }
    if ($process.ExitCode -ne 0) {
      throw 'Registry credentials could not be stored in the isolated regctl configuration.'
    }
    $null = $stdoutTask.GetAwaiter().GetResult()
    $null = $stderrTask.GetAwaiter().GetResult()
  } finally {
    $process.Dispose()
  }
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
$deployEnvFile = Join-Path $moduleDir '.env.local'
Import-EnvFile -Path $deployEnvFile
if ($SkipDeploy -and ($Deploy -or $DeployOnly)) { throw 'SkipDeploy cannot be combined with Deploy or DeployOnly.' }
if ($NoPush -and ($Deploy -or $DeployOnly)) { throw 'NoPush cannot be combined with Deploy or DeployOnly.' }
if ($DeployOnly -and -not $Version) { throw 'DeployOnly requires an explicit Version already present in Harbor.' }
$shouldDeploy = -not $NoPush -and -not $SkipDeploy -and ($Deploy -or $DeployOnly)

if (-not $Registry) { $Registry = if ($env:HARBOR_REGISTRY) { $env:HARBOR_REGISTRY } else { 'hub.centit.com' } }
if (-not $PushRegistry) { $PushRegistry = if ($env:HARBOR_PUSH_REGISTRY) { $env:HARBOR_PUSH_REGISTRY } else { $Registry } }
if (-not $PushProtocol -and $env:HARBOR_PUSH_PROTOCOL) { $PushProtocol = $env:HARBOR_PUSH_PROTOCOL }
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
if (-not $PushProtocol) {
  $PushProtocol = if ($PushRegistry -in @('hub.centit.com', 'hub.centit.com:80')) { 'http' } else { 'https' }
}
if ($PushProtocol -notin @('http', 'https')) {
  throw 'HARBOR_PUSH_PROTOCOL must be http or https.'
}
if ($PushProtocol -eq 'http' -and $PushRegistry -ieq 'hub.centit.com') {
  $PushRegistry = 'hub.centit.com:80'
}

if (-not $DeployOnly -and -not $NoPush -and -not $SkipDockerLogin -and (-not $Username -or -not $Password)) {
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
Write-Host "Push endpoint:   $PushProtocol`://$PushRegistry"

$deployScript = Join-Path $PSScriptRoot 'deploy-kubesphere.ps1'
if ($DeployOnly) {
  if (-not (Wait-HarborTag -ApiBase $HarborApiBase -ProjectName $Project -RepositoryName $Repository -Tag $Version)) {
    throw "Harbor tag '$Version' was not found; deployment cancelled."
  }
  & $deployScript -Image $image -EnvFile $deployEnvFile -EnsureReadinessProbe:$EnsureReadinessProbe
  Write-Host "Done: deployed $image"
  return
}

Require-Command -Name git
Require-Command -Name mvn
Require-Command -Name docker
Assert-DockerReady
if ($shouldDeploy) { & $deployScript -CheckOnly -EnvFile $deployEnvFile }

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

if ($SkipBuild) {
  Invoke-External -File docker -Arguments @('image', 'inspect', '--format', '{{.Id}}', $image) -WorkingDirectory $moduleDir
} else {
  Invoke-External -File docker -Arguments @('build', '--provenance=false', '-t', $image, '.') -WorkingDirectory $moduleDir
}

if ($pushImage -ne $image) {
  Invoke-External -File docker -Arguments @('tag', $image, $pushImage) -WorkingDirectory $moduleDir
}

if (-not $NoPush) {
  if ($PushProtocol -eq 'http') {
    Push-HttpImage -Image $pushImage -RegistryName $PushRegistry -WorkingDirectory $moduleDir
  } else {
    if (-not $SkipDockerLogin) {
      Invoke-ExternalWithRetry -File docker -Arguments @('login', $PushRegistry, '-u', $Username, '--password-stdin') -WorkingDirectory $moduleDir -InputText $Password
    }
    Invoke-ExternalWithRetry -File docker -Arguments @('push', $pushImage) -WorkingDirectory $moduleDir
  }

  if (-not $NoVerify -or $shouldDeploy) {
    if (-not (Wait-HarborTag -ApiBase $HarborApiBase -ProjectName $Project -RepositoryName $Repository -Tag $Version)) {
      throw "Push finished, but Harbor tag '$Version' was not found."
    }
    Write-Host "Verified Harbor tag: $Version"
  }
  if ($shouldDeploy) { & $deployScript -Image $image -EnvFile $deployEnvFile -EnsureReadinessProbe:$EnsureReadinessProbe }
}

Write-Host "Done: $pushImage"
