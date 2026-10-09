[CmdletBinding()]
param(
  [string]$Image,
  [string]$EnvFile,
  [switch]$CheckOnly,
  [switch]$EnsureReadinessProbe,
  [ValidateRange(1, 3600)][int]$TimeoutSeconds = 300,
  [ValidateRange(1, 30)][int]$PollSeconds = 5
)

$ErrorActionPreference = 'Stop'

function ConvertTo-KubeSphereLoginValue {
  param([string]$Password)
  # Match the installed console's E('kubesphere', password), including btoa's Latin-1 input.
  if (@($Password.ToCharArray() | Where-Object { [int]$_ -gt 255 }).Count) {
    throw 'This KubeSphere console supports only Latin-1 login passwords.'
  }
  $encoded = [Convert]::ToBase64String([Text.Encoding]::GetEncoding(28591).GetBytes($Password))
  $key = 'kubesphere'
  if ($encoded.Length -gt $key.Length) { $key += $encoded.Substring(0, $encoded.Length - $key.Length) }
  $bits = ''; $characters = ''
  for ($i = 0; $i -lt $key.Length; $i++) {
    $right = if ($i -lt $encoded.Length) { [int][char]$encoded[$i] } else { 64 }
    $value = [int][char]$key[$i] + $right
    $bits += [string]($value % 2)
    $characters += [char][int][Math]::Floor($value / 2)
  }
  return [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($bits)) + '@' + $characters
}

function Test-KubeSphereRollout {
  param($Deployment, [long]$Generation, [string]$ContainerName, [string]$ExpectedImage)
  $actual = @($Deployment.spec.template.spec.containers | Where-Object name -eq $ContainerName)
  if ($actual.Count -ne 1 -or $actual[0].image -ne $ExpectedImage -or [long]$Deployment.metadata.generation -ne $Generation) {
    throw 'Deployment changed concurrently; refusing to report this rollout as successful.'
  }
  if ([long]$Deployment.status.observedGeneration -lt $Generation) { return $false }
  $desired = [int]$Deployment.spec.replicas
  if ($desired -gt 0 -and [int]$Deployment.status.updatedReplicas -eq $desired -and
      [int]$Deployment.status.replicas -eq $desired -and
      [int]$Deployment.status.readyReplicas -eq $desired -and
      [int]$Deployment.status.availableReplicas -eq $desired) { return $true }
  $failure = @($Deployment.status.conditions | Where-Object { $_.type -eq 'Progressing' -and $_.status -eq 'False' })
  if ($failure.Count) { throw "Rollout failed: $($failure[0].reason) $($failure[0].message)" }
  return $false
}

function New-KubeSphereDeploymentPatch {
  param($Deployment, $Container, [string]$Image, [switch]$EnsureReadinessProbe)
  $addProbe = $EnsureReadinessProbe -and -not $Container.readinessProbe
  if ($Container.image -eq $Image -and -not $addProbe) { return $null }
  $containerPatch = @{ name = $Container.name; image = $Image }
  if ($addProbe) {
    $containerPatch.readinessProbe = @{
      httpGet = @{ path = '/apis/sys/auth/heartbeat'; port = 8080; scheme = 'HTTP' }
      initialDelaySeconds = 5; periodSeconds = 5; timeoutSeconds = 3
      failureThreshold = 3; successThreshold = 1
    }
  }
  # One guarded strategic merge preserves environment, volumes, resources, sidecars and existing probes.
  return @{
    metadata = @{ resourceVersion = $Deployment.metadata.resourceVersion }
    spec = @{ template = @{ spec = @{ containers = @($containerPatch) } } }
  }
}

if (-not $EnvFile) { $EnvFile = Join-Path $PSScriptRoot '../.env.local' }
$settings = @{}
if (Test-Path -LiteralPath $EnvFile) {
  foreach ($rawLine in Get-Content -LiteralPath $EnvFile) {
    if ($rawLine.Trim() -match '^(KUBESPHERE_[A-Z_]+)=(.*)$') {
      $settings[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
    }
  }
}
foreach ($name in @('URL', 'USERNAME', 'PASSWORD', 'CLUSTER', 'NAMESPACE', 'DEPLOYMENT', 'CONTAINER', 'API_PREFIX')) {
  $key = "KUBESPHERE_$name"
  $override = [Environment]::GetEnvironmentVariable($key, 'Process')
  if ($override) { $settings[$key] = $override }
}
foreach ($name in @('URL', 'USERNAME', 'PASSWORD', 'CLUSTER', 'NAMESPACE', 'DEPLOYMENT')) {
  if (-not $settings["KUBESPHERE_$name"]) { throw "KUBESPHERE_$name is required in $EnvFile or environment." }
}
if (-not $CheckOnly -and -not $Image) { throw 'Image is required for deployment.' }
$baseUrl = $settings.KUBESPHERE_URL.TrimEnd('/')
$cluster = [Uri]::EscapeDataString($settings.KUBESPHERE_CLUSTER)
$namespace = [Uri]::EscapeDataString($settings.KUBESPHERE_NAMESPACE)
$name = [Uri]::EscapeDataString($settings.KUBESPHERE_DEPLOYMENT)
$apiPrefix = $settings.KUBESPHERE_API_PREFIX
if (-not $apiPrefix) { $apiPrefix = "/apis/clusters/$cluster" }
if ($apiPrefix -notmatch '^/apis(?:/clusters/[^/]+)?$') { throw 'Invalid KUBESPHERE_API_PREFIX.' }
$url = "$baseUrl$apiPrefix/apps/v1/namespaces/$namespace/deployments/$name"
$body = @{ username = $settings.KUBESPHERE_USERNAME; encrypt = (ConvertTo-KubeSphereLoginValue $settings.KUBESPHERE_PASSWORD) } | ConvertTo-Json
$login = Invoke-WebRequest -Uri "$baseUrl/login" -Method Post -ContentType 'application/json' -Body $body -SessionVariable session -TimeoutSec 30
if (-not $session.Cookies.GetCookies([Uri]$baseUrl)['token']) { throw 'KubeSphere login failed (no session token returned).' }
$deployment = Invoke-RestMethod -Uri $url -WebSession $session -TimeoutSec 30
if ($deployment.kind -ne 'Deployment' -or $deployment.metadata.name -ne $settings.KUBESPHERE_DEPLOYMENT) {
  throw 'KubeSphere did not return the requested Deployment.'
}
Write-Host "Deployment: $($settings.KUBESPHERE_CLUSTER)/$($settings.KUBESPHERE_NAMESPACE)/$($deployment.metadata.name)"
foreach ($container in $deployment.spec.template.spec.containers) { Write-Host "Container: $($container.name) Image: $($container.image)" }
if ($CheckOnly) { Write-Host "Replicas: $($deployment.status.readyReplicas)/$($deployment.spec.replicas)"; return }

$containers = @($deployment.spec.template.spec.containers)
if ($settings.KUBESPHERE_CONTAINER) {
  $targets = @($containers | Where-Object name -eq $settings.KUBESPHERE_CONTAINER)
} else {
  $targets = $containers
}
if ($targets.Count -ne 1) { throw 'Set KUBESPHERE_CONTAINER to exactly one container in this Deployment.' }
if ($deployment.spec.paused) { throw 'Deployment is paused; resume it before publishing.' }
if ($deployment.spec.replicas -lt 1) { throw 'Deployment is scaled to zero; cannot verify a running rollout.' }
$target = $targets[0]
$patch = New-KubeSphereDeploymentPatch -Deployment $deployment -Container $target -Image $Image -EnsureReadinessProbe:$EnsureReadinessProbe
if ($patch) {
  Write-Host "Updating $($target.name): $($target.image) -> $Image"
  if ($patch.spec.template.spec.containers[0].readinessProbe) { Write-Host 'Adding HTTP readiness gate in the same rollout.' }
  $deployment = Invoke-RestMethod -Uri $url -Method Patch -WebSession $session -ContentType 'application/strategic-merge-patch+json' -Body ($patch | ConvertTo-Json -Depth 10) -TimeoutSec 30
}
$generation = [long]$deployment.metadata.generation
$deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
do {
  $current = Invoke-RestMethod -Uri $url -WebSession $session -TimeoutSec 30
  $desired = [int]$current.spec.replicas
  if (Test-KubeSphereRollout -Deployment $current -Generation $generation -ContainerName $target.name -ExpectedImage $Image) {
    Write-Host "Rollout complete: $Image ($desired/$desired ready)"
    return
  }
  Write-Host "Waiting: updated=$($current.status.updatedReplicas) ready=$($current.status.readyReplicas) available=$($current.status.availableReplicas) desired=$desired"
  Start-Sleep -Seconds $PollSeconds
} while ([DateTime]::UtcNow -lt $deadline)
throw "Rollout timed out after $TimeoutSeconds seconds; inspect the Deployment in KubeSphere."
