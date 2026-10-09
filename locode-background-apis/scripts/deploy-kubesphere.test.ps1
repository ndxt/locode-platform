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

$fixture = New-Fixture
$fixture.metadata | Add-Member -NotePropertyName resourceVersion -NotePropertyValue '12345'
$container = $fixture.spec.template.spec.containers[0]
$container | Add-Member -NotePropertyName env -NotePropertyValue @(@{name='EXAMPLE';value='preserved'})
$container | Add-Member -NotePropertyName resources -NotePropertyValue @{requests=@{memory='2Gi'}}
$container | Add-Member -NotePropertyName livenessProbe -NotePropertyValue @{tcpSocket=@{port=8080}}
$original = $fixture | ConvertTo-Json -Depth 20 -Compress
$patch = New-KubeSphereDeploymentPatch $fixture $container 'repo:35' -EnsureReadinessProbe
$patchContainer = $patch.spec.template.spec.containers[0]
if ($patch.metadata.resourceVersion -ne '12345' -or $patch.spec.template.spec.containers.Count -ne 1 -or
    $patchContainer.name -ne 'app' -or $patchContainer.image -ne 'repo:35') { throw 'Image and readiness must share one version-guarded target-container patch.' }
if (($patchContainer.Keys | Sort-Object) -join ',' -ne 'image,name,readinessProbe') { throw 'Readiness patch must not overwrite other container fields or sidecars.' }
$probe = $patchContainer.readinessProbe
if ($probe.httpGet.path -ne '/apis/sys/auth/heartbeat' -or $probe.httpGet.port -ne 8080 -or
    $probe.httpGet.scheme -ne 'HTTP' -or $probe.initialDelaySeconds -ne 5 -or
    $probe.periodSeconds -ne 5 -or $probe.timeoutSeconds -ne 3) { throw 'Unexpected readiness HTTP settings.' }
if (($fixture | ConvertTo-Json -Depth 20 -Compress) -ne $original) { throw 'Patch construction mutated the original deployment.' }
$patch = New-KubeSphereDeploymentPatch $fixture $container 'repo:35'
if ($patch.spec.template.spec.containers[0].ContainsKey('readinessProbe')) { throw 'Readiness must remain explicitly opt-in.' }
if ($null -ne (New-KubeSphereDeploymentPatch $fixture $container 'repo:34')) { throw 'Unchanged image without opt-in must not cause a rollout.' }
$patch = New-KubeSphereDeploymentPatch $fixture $container 'repo:34' -EnsureReadinessProbe
if (-not $patch.spec.template.spec.containers[0].readinessProbe) { throw 'Explicit opt-in should add a missing readiness probe.' }
$container | Add-Member -NotePropertyName readinessProbe -NotePropertyValue @{exec=@{command=@('existing-health-check')}}
$patch = New-KubeSphereDeploymentPatch $fixture $container 'repo:35' -EnsureReadinessProbe
if ($patch.spec.template.spec.containers[0].ContainsKey('readinessProbe')) { throw 'An existing readiness probe must be preserved.' }
if ($null -ne (New-KubeSphereDeploymentPatch $fixture $container 'repo:34' -EnsureReadinessProbe)) { throw 'Existing probe and unchanged image must not cause another rollout.' }
Write-Host 'PASS: 9 readiness patch, opt-in, preservation and idempotency checks.'
