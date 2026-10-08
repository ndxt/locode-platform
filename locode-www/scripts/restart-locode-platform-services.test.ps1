$ErrorActionPreference = 'Stop'
$tokens = $null
$parseErrors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile(
  (Join-Path $PSScriptRoot 'restart-locode-platform-services.ps1'),
  [ref]$tokens, [ref]$parseErrors
)
if ($parseErrors.Count) { throw ($parseErrors | Out-String) }
$resolver = $ast.Find({ param($node)
  $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
  $node.Name -eq 'Resolve-KsApiPath'
}, $true)
if ($null -eq $resolver) { throw 'API path resolver is missing.' }
Invoke-Expression $resolver.Extent.Text
$Cluster = 'default'
foreach ($ApiPrefix in @('/apis', '/apis/clusters/default')) {
  foreach ($case in @(
    @('/apis/clusters/default/apps/v1/namespaces/platform-prev/deployments/locode-backgound-apis', "$ApiPrefix/apps/v1/namespaces/platform-prev/deployments/locode-backgound-apis"),
    @('/apis/clusters/default/autoscaling/v2beta2/namespaces/platform5-2/horizontalpodautoscalers', "$ApiPrefix/autoscaling/v2beta2/namespaces/platform5-2/horizontalpodautoscalers"),
    @('/api/clusters/default/v1/namespaces/platform5-2/pods?labelSelector=app%3Dmysql8', "$($ApiPrefix -replace '^/apis', '/api')/v1/namespaces/platform5-2/pods?labelSelector=app%3Dmysql8"),
    @('/api/clusters/default/v1/namespaces/platform5-2/persistentvolumeclaims/mysql8', "$($ApiPrefix -replace '^/apis', '/api')/v1/namespaces/platform5-2/persistentvolumeclaims/mysql8"),
    @('/api/clusters/default/v1/namespaces/platform5-2/services/mysql8', "$($ApiPrefix -replace '^/apis', '/api')/v1/namespaces/platform5-2/services/mysql8")
  )) {
    if ((Resolve-KsApiPath -Path $case[0]) -cne $case[1]) { throw "Wrong API path for $($case[0])" }
  }
}
$rejected = $false
try { Resolve-KsApiPath -Path '/api/clusters/another/v1/namespaces/platform5-2/pods' } catch { $rejected = $true }
if (-not $rejected) { throw 'Unexpected cluster path was accepted.' }
$ApiPrefix = '/apis/clusters/another'
$rejected = $false
try { Resolve-KsApiPath -Path '/api/clusters/default/v1/namespaces/platform5-2/pods' } catch { $rejected = $true }
if (-not $rejected) { throw 'Mismatched API prefix was accepted.' }
Write-Host 'PASS: 10 core/grouped API routing cases and 2 cluster mismatch rejections. No cluster mutations.'

foreach ($functionName in @('Get-OptionalProperty', 'Invoke-KsJson')) {
  $definition = $ast.Find({ param($node)
    $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
    $node.Name -eq $functionName
  }, $true)
  if ($null -eq $definition) { throw "Missing $functionName" }
  Invoke-Expression $definition.Extent.Text
}

# Mock the HTTP boundary, so these tests never log in or contact a cluster.
$ApiPrefix = '/apis'
$script:BaseUri = 'http://localhost.invalid'
$script:WebSession = [object]::new()
function Write-Log { param($Message, $Level) }
function Start-Sleep { param($Seconds) }
function Invoke-WebRequest {
  param($Uri, $Method, $WebSession, $TimeoutSec, $ContentType, $Body, [switch]$UseBasicParsing)
  $script:TestRequestCount++
  if ($script:TestRequestCount -le $script:TestFailureCount) {
    $failure = [Exception]::new('Simulated HTTP failure')
    $failure | Add-Member -NotePropertyName Response -NotePropertyValue ([pscustomobject]@{ StatusCode = $script:TestStatusCode })
    throw $failure
  }
  return [pscustomobject]@{ Content = '{"kind":"Status","status":"Success"}' }
}

foreach ($case in @(
  @{ Method = 'GET'; Status = 500; Failures = 2; ExpectedRequests = 3; Success = $true },
  @{ Method = 'GET'; Status = 503; Failures = 3; ExpectedRequests = 3; Success = $false },
  @{ Method = 'GET'; Status = 401; Failures = 3; ExpectedRequests = 1; Success = $false },
  @{ Method = 'GET'; Status = 404; Failures = 3; ExpectedRequests = 1; Success = $false },
  @{ Method = 'PATCH'; Status = 500; Failures = 3; ExpectedRequests = 1; Success = $false }
)) {
  $script:TestRequestCount = 0
  $script:TestFailureCount = $case.Failures
  $script:TestStatusCode = $case.Status
  $succeeded = $false
  try {
    $result = Invoke-KsJson -Method $case.Method -Path '/apis/clusters/default/apps/v1/namespaces/platform5-2/deployments/mysql8' -TimeoutSeconds 10
    $succeeded = $result.status -eq 'Success'
  } catch {
    if ($case.Success) { throw }
  }
  if ($succeeded -ne $case.Success -or $script:TestRequestCount -ne $case.ExpectedRequests) {
    throw "Wrong retry behavior for $($case.Method) HTTP $($case.Status): requests=$script:TestRequestCount success=$succeeded"
  }
}
Write-Host 'PASS: transient reads recover, repeated read failures stop, auth/404 fail immediately, and writes are never retried.'

$handshake = $ast.Find({ param($node)
  $node -is [System.Management.Automation.Language.FunctionDefinitionAst] -and
  $node.Name -eq 'Test-MySqlHandshake'
}, $true)
if ($null -eq $handshake) { throw 'Handshake function is missing.' }
Invoke-Expression $handshake.Extent.Text
$script:MySqlNodePort = 30308
$mysql = [pscustomobject]@{ Name = 'mysql8' }
$script:TestControlPlaneTimeout = 0
function Get-TargetState {
  param($Target, $TimeoutSeconds)
  $script:TestControlPlaneTimeout = $TimeoutSeconds
  return [pscustomobject]@{ ReadyPods = @() }
}
if (Test-MySqlHandshake -TimeoutMilliseconds 250) { throw 'An unready database must not pass the handshake check.' }
if ($script:TestControlPlaneTimeout -ne 30) { throw 'Socket probe budget must not shorten control-plane requests.' }
Write-Host 'PASS: database readiness is required and control-plane reads keep their own timeout.'
