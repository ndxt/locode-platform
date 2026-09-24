$ErrorActionPreference = 'Stop'
$tokens = $null; $parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'publish-image.ps1'), [ref]$tokens, [ref]$parseErrors)
if ($parseErrors.Count) { throw ($parseErrors | Out-String) }
# Load functions only. No real Docker, registry or Kubernetes commands run in these tests.
foreach ($function in $ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
  Invoke-Expression $function.Extent.Text
}
function Get-Regctl { return 'test-regctl' }
function Set-RegctlCredentials {
  param([string]$Regctl, [string]$RegistryName, [string]$WorkingDirectory)
  $script:credentials.Add(@{ registry = $RegistryName; config = $env:REGCTL_CONFIG })
  '{}' | Set-Content -LiteralPath $env:REGCTL_CONFIG
  if ($script:failCredentials) { throw 'Simulated credential failure.' }
}
function Invoke-External {
  param([string]$File, [string[]]$Arguments, [string]$WorkingDirectory, [string]$InputText)
  $script:calls.Add(@{ file = $File; arguments = $Arguments; config = $env:REGCTL_CONFIG })
  if ($File -eq 'docker') {
    if ($Arguments[0] -ne 'save') { throw 'HTTP publishing must not depend on Docker login.' }
    'test archive' | Set-Content -LiteralPath $Arguments[2]
    $script:archives.Add($Arguments[2])
  }
  if ($Arguments[0] -eq 'image' -and $Arguments[1] -eq 'import' -and $script:failImport) {
    throw 'Simulated import failure.'
  }
}
function Invoke-ExternalWithRetry {
  param([string]$File, [string[]]$Arguments, [string]$WorkingDirectory, [string]$InputText)
  Invoke-External -File $File -Arguments $Arguments -WorkingDirectory $WorkingDirectory -InputText $InputText
}
function Reset-Fixture {
  $script:calls = [Collections.Generic.List[object]]::new()
  $script:credentials = [Collections.Generic.List[object]]::new()
  $script:archives = [Collections.Generic.List[string]]::new()
  $script:failImport = $false
  $script:failCredentials = $false
}
function Check-Cleanup {
  if ($env:REGCTL_CONFIG -ne 'original-regctl-config') { throw 'REGCTL_CONFIG was not restored.' }
  foreach ($path in @($script:credentials | ForEach-Object { $_.config }) + @($script:archives)) {
    if (Test-Path -LiteralPath $path) { throw 'Temporary credential or archive file was not cleaned up.' }
    if (Test-Path -LiteralPath (Split-Path -Parent $path)) { throw 'Temporary directory was not cleaned up.' }
  }
}
function Publish-Fixture {
  Push-HttpImage -Image 'hub.centit.com:80/locode/locode-background-apis:49' -RegistryName 'hub.centit.com:80' -WorkingDirectory $PSScriptRoot
}
$originalConfig = $env:REGCTL_CONFIG
try {
  $env:REGCTL_CONFIG = 'original-regctl-config'
  $SkipDockerLogin = $false
  Reset-Fixture
  Publish-Fixture
  if ($script:credentials.Count -ne 1 -or $script:credentials[0].registry -ne 'hub.centit.com:80') { throw 'Credentials must target the upload host and port.' }
  $registrySet = @($script:calls | Where-Object { $_.arguments[0] -eq 'registry' })
  if ($registrySet.Count -ne 1 -or $registrySet[0].arguments -notcontains '--repo-auth' -or $registrySet[0].arguments -notcontains 'disabled') { throw 'Repository-scoped HTTP authentication was not configured.' }
  if (@($script:calls | Where-Object { $_.arguments -contains '--docker-cred=false' }).Count -ne 1) { throw 'Configured credentials must not be replaced by Docker helper entries.' }
  Check-Cleanup

  Reset-Fixture
  $SkipDockerLogin = $true
  Publish-Fixture
  if ($script:credentials.Count -or @($script:calls | Where-Object { $_.arguments -contains '--docker-cred=false' }).Count) { throw 'SkipDockerLogin must preserve Docker credential reuse.' }
  Check-Cleanup

  $SkipDockerLogin = $false
  foreach ($failure in @('import', 'credentials')) {
    Reset-Fixture
    $script:failImport = $failure -eq 'import'
    $script:failCredentials = $failure -eq 'credentials'
    $caught = $null
    try { Publish-Fixture } catch { $caught = $_.Exception.Message }
    if ($caught -notlike 'Simulated*') { throw "Expected $failure failure to propagate." }
    Check-Cleanup
  }

  Reset-Fixture
  $caught = $null
  try { Push-HttpImage -Image 'hub.centit.com/locode/locode-background-apis:49' -RegistryName 'hub.centit.com:80' -WorkingDirectory $PSScriptRoot } catch { $caught = $_.Exception.Message }
  if ($caught -notlike '*same registry host and port*' -or $script:calls.Count -or $script:credentials.Count) { throw 'A mismatched host/port must fail before running upload commands.' }
  Write-Host 'PASS: 5 HTTP registry authentication, compatibility, cleanup and endpoint checks.'
} finally {
  $env:REGCTL_CONFIG = $originalConfig
}
