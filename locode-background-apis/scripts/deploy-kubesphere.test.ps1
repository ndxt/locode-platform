$ErrorActionPreference = 'Stop'
$tokens = $null; $errors = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile((Join-Path $PSScriptRoot 'deploy-kubesphere.ps1'), [ref]$tokens, [ref]$errors)
if ($errors.Count) { throw ($errors | Out-String) }
# Load only pure functions: tests must never log in or mutate a real deployment.
foreach ($function in $ast.FindAll({ param($node) $node -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $false)) {
  Invoke-Expression $function.Extent.Text
}
function New-Fixture {
  return ('{"metadata":{"generation":5},"spec":{"replicas":1,"template":{"spec":{"containers":[{"name":"app","image":"repo:34"},{"name":"sidecar","image":"sidecar:1"}]}}},"status":{"observedGeneration":5,"replicas":1,"updatedReplicas":1,"readyReplicas":1,"availableReplicas":1,"conditions":[]}}' | ConvertFrom-Json)
}
function Check($fixture) { Test-KubeSphereRollout $fixture 5 'app' 'repo:34' }
function Expect-Failure($fixture, $pattern) {
  $failure = $null
  try { Check $fixture | Out-Null } catch { $failure = $_.Exception.Message }
  if (-not $failure -or $failure -notmatch $pattern) { throw "Expected failure matching $pattern" }
}
$fixture = New-Fixture
if (-not (Check $fixture)) { throw 'A fully available rollout should succeed, including deployments with sidecars.' }
$fixture.status.observedGeneration = 4
$fixture.status.conditions = @(@{type='Progressing';status='False';reason='OldFailure'})
if (Check $fixture) { throw 'Old-generation status must not complete the new rollout.' }
$fixture = New-Fixture; $fixture.status.updatedReplicas = 0
if (Check $fixture) { throw 'Old ready replicas must not complete the new rollout.' }
$fixture = New-Fixture; $fixture.status.replicas = 2
if (Check $fixture) { throw 'An old remaining replica must not complete the rollout.' }
$fixture = New-Fixture; $fixture.status.availableReplicas = 0
if (Check $fixture) { throw 'Unavailable replicas must not complete the rollout.' }
$fixture = New-Fixture; $fixture.metadata.generation = 6
Expect-Failure $fixture 'concurrently'
$fixture = New-Fixture; $fixture.spec.template.spec.containers[0].image = 'repo:35'
Expect-Failure $fixture 'concurrently'
$fixture = New-Fixture; $fixture.status.updatedReplicas = 0
$fixture.status.conditions = @(@{type='Progressing';status='False';reason='ProgressDeadlineExceeded';message='Timed out'})
Expect-Failure $fixture 'ProgressDeadlineExceeded'
Write-Host 'PASS: 8 rollout completion, failure, and concurrency checks.'
