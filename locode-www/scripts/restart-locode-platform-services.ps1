#Requires -Version 7.0

[CmdletBinding(SupportsShouldProcess = $true)]
param(
  [string]$BaseUrl = "http://192.168.134.250:30880",
  [string]$Cluster = "default",
  [ValidatePattern('^/apis(?:/clusters/[^/]+)?$')]
  [string]$ApiPrefix = "/apis",
  [string]$Username = "admin",
  [System.Management.Automation.PSCredential]$Credential = $null,
  [ValidateRange(30, 1800)]
  [int]$StopTimeoutSeconds = 180,
  [ValidateRange(60, 1800)]
  [int]$MySqlStartTimeoutSeconds = 600,
  [ValidateRange(30, 1800)]
  [int]$BackendStartTimeoutSeconds = 300,
  [ValidateRange(1, 30)]
  [int]$PollSeconds = 3,
  [switch]$AllowInsecureHttp,
  [switch]$AllowDifferentKubeSphereTarget,
  [switch]$CheckOnly,
  [Alias("Force")]
  [switch]$Yes
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$script:LogPrefix = "[restart:locode-platform]"
$script:BaseUri = ""
$script:WebSession = $null
$script:LoginCredential = $null
$script:MutationStarted = $false
$script:MySqlNodePort = 0
$script:ExpectedBaseUri = "http://192.168.134.250:30880"
$script:ExpectedCluster = "default"

$backend = [pscustomobject]@{
  Label = "Locode 后台"
  Namespace = "platform-prev"
  Name = "locode-backgound-apis"
  BaselineTerminatingPodIds = @()
  ExpectedUid = ""
  ExpectedSelector = ""
}

$mysql = [pscustomobject]@{
  Label = "MySQL 8"
  Namespace = "platform5-2"
  Name = "mysql8"
  BaselineTerminatingPodIds = @()
  ExpectedUid = ""
  ExpectedSelector = ""
  ExpectedPvcUid = ""
  ExpectedServiceUid = ""
}

function Write-Log {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Message,
    [ValidateSet("INFO", "WARN", "OK", "ERROR")]
    [string]$Level = "INFO"
  )

  $color = switch ($Level) {
    "WARN" { "Yellow" }
    "OK" { "Green" }
    "ERROR" { "Red" }
    default { "Cyan" }
  }

  Write-Host "$script:LogPrefix [$Level] $Message" -ForegroundColor $color
}

function Get-OptionalProperty {
  param(
    [AllowNull()]
    [object]$InputObject,
    [Parameter(Mandatory = $true)]
    [string]$Name,
    [AllowNull()]
    [object]$DefaultValue = $null
  )

  if ($null -eq $InputObject) {
    return $DefaultValue
  }

  $property = $InputObject.PSObject.Properties[$Name]
  if ($null -eq $property -or $null -eq $property.Value) {
    return $DefaultValue
  }

  return $property.Value
}

function Convert-ToInt {
  param(
    [AllowNull()]
    [object]$Value,
    [int]$DefaultValue = 0
  )

  if ($null -eq $Value -or "$Value" -eq "") {
    return $DefaultValue
  }

  return [int]$Value
}

function ConvertTo-KsEncryptedPassword {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Password,
    [string]$Salt = "kubesphere"
  )

  # KubeSphere 3.1 console login uses this reversible browser-compatible obfuscation.
  $latin1 = [Text.Encoding]::GetEncoding(28591)
  $passwordBase64 = [Convert]::ToBase64String($latin1.GetBytes($Password))
  if ($passwordBase64.Length -gt $Salt.Length) {
    $Salt += $passwordBase64.Substring(0, $passwordBase64.Length - $Salt.Length)
  }

  $signs = [Text.StringBuilder]::new()
  $mixed = [Text.StringBuilder]::new()
  for ($index = 0; $index -lt $Salt.Length; $index++) {
    $other = if ($index -lt $passwordBase64.Length) {
      [int][char]$passwordBase64[$index]
    } else {
      64
    }
    $sum = [int][char]$Salt[$index] + $other
    [void]$signs.Append($(if (($sum % 2) -eq 0) { "0" } else { "1" }))
    [void]$mixed.Append([char][int]([Math]::Floor($sum / 2)))
  }

  $prefix = [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes($signs.ToString()))
  return "$prefix@$($mixed.ToString())"
}

function Connect-KubeSphere {
  param([Parameter(Mandatory = $true)][System.Management.Automation.PSCredential]$LoginCredential)

  $passwordPointer = [IntPtr]::Zero
  $plainPassword = $null
  $encryptedPassword = $null
  $body = $null
  try {
    $passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($LoginCredential.Password)
    $plainPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    $encryptedPassword = ConvertTo-KsEncryptedPassword -Password $plainPassword
    $body = @{
      username = $LoginCredential.UserName
      encrypt = $encryptedPassword
    } | ConvertTo-Json -Compress

    $newSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    [void](Invoke-WebRequest `
        -Uri "$script:BaseUri/login" `
        -Method Post `
        -WebSession $newSession `
        -ContentType "application/json" `
        -Body $body `
        -UseBasicParsing `
        -TimeoutSec 30)
  } catch {
    throw "KubeSphere 登录请求失败：$($_.Exception.Message)"
  } finally {
    $plainPassword = $null
    $encryptedPassword = $null
    $body = $null
    if ($passwordPointer -ne [IntPtr]::Zero) {
      [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    }
  }

  $cookies = $newSession.Cookies.GetCookies([Uri]$script:BaseUri)
  $tokenCookie = @($cookies | Where-Object { $_.Name -eq "token" }) | Select-Object -First 1
  if ($null -eq $tokenCookie -or [string]::IsNullOrWhiteSpace($tokenCookie.Value)) {
    throw "KubeSphere 登录失败，没有取得有效会话。请检查用户名和密码。"
  }

  $script:WebSession = $newSession
  $script:LoginCredential = $LoginCredential
  Write-Log "已登录 KubeSphere（用户：$($LoginCredential.UserName)）。" "OK"
}

function Refresh-KubeSphereSession {
  if ($null -eq $script:LoginCredential) {
    throw "没有可用于刷新会话的内存凭据。"
  }

  Write-Log "刷新 KubeSphere 会话后再执行恢复。" "WARN"
  Connect-KubeSphere -LoginCredential $script:LoginCredential
}

function Disconnect-KubeSphere {
  if ($null -eq $script:WebSession) {
    return
  }

  try {
    [void](Invoke-WebRequest `
        -Uri "$script:BaseUri/logout" `
        -Method Post `
        -WebSession $script:WebSession `
        -UseBasicParsing `
        -TimeoutSec 10)
  } catch {
    Write-Log "本次 KubeSphere 会话未能主动注销，将等待令牌自然过期。" "WARN"
  } finally {
    $script:WebSession = $null
  }
}

function Invoke-KsJson {
  param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("GET", "PATCH")]
    [string]$Method,
    [Parameter(Mandatory = $true)]
    [string]$Path,
    [AllowNull()]
    [object]$Body = $null,
    [ValidateRange(1, 30)]
    [int]$TimeoutSeconds = 30
  )

  if ($null -eq $script:WebSession) {
    throw "KubeSphere 会话尚未建立。"
  }

  $Path = Resolve-KsApiPath -Path $Path

  $parameters = @{
    Uri = "$script:BaseUri$Path"
    Method = $Method
    WebSession = $script:WebSession
    UseBasicParsing = $true
    TimeoutSec = $TimeoutSeconds
  }
  if ($null -ne $Body) {
    $parameters.ContentType = "application/merge-patch+json"
    $parameters.Body = $Body | ConvertTo-Json -Depth 10 -Compress
  }

  try {
    # Retry transient reads only; a failed PATCH may already have taken effect.
    $attemptLimit = if ($Method -eq 'GET') { 3 } else { 1 }
    $requestDeadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
    for ($attempt = 1; $attempt -le $attemptLimit; $attempt++) {
      $parameters.TimeoutSec = [Math]::Max(1, [Math]::Ceiling(($requestDeadline - [DateTime]::UtcNow).TotalSeconds))
      try {
        $response = Invoke-WebRequest @parameters
        break
      } catch {
        $retryResponse = Get-OptionalProperty -InputObject $_.Exception -Name 'Response'
        $retryStatus = Get-OptionalProperty -InputObject $retryResponse -Name 'StatusCode' -DefaultValue 0
        if ($attempt -ge $attemptLimit -or [int]$retryStatus -notin @(408, 429, 500, 502, 503, 504) -or
          ($requestDeadline - [DateTime]::UtcNow).TotalSeconds -le 1) { throw }
        Write-Log "GET $Path 返回 HTTP $([int]$retryStatus)，重试状态查询（$attempt/$attemptLimit）；不重复写入。" "WARN"
        Start-Sleep -Seconds 1
      }
    }
  } catch {
    $caught = $_
    $statusCode = ""
    $statusNumber = 0
    $errorResponse = Get-OptionalProperty -InputObject $caught.Exception -Name "Response"
    $rawStatus = Get-OptionalProperty -InputObject $errorResponse -Name "StatusCode"
    if ($null -ne $rawStatus) {
      try {
        $statusNumber = [int]$rawStatus
        $statusCode = " HTTP $statusNumber"
      } catch {
        $statusCode = ""
      }
    }
    $wrapped = [InvalidOperationException]::new(
      "$Method $Path 失败。$statusCode $($caught.Exception.Message)",
      $caught.Exception
    )
    if ($statusNumber -in @(401, 403)) {
      $wrapped.Data["KubeSphereAuthFailure"] = $true
    }
    throw $wrapped
  }

  if ([string]::IsNullOrWhiteSpace($response.Content)) {
    return $null
  }

  try {
    return $response.Content | ConvertFrom-Json
  } catch {
    throw "$Method $Path 返回了无法解析的数据。"
  }
}

function Resolve-KsApiPath {
  param([Parameter(Mandatory = $true)][string]$Path)

  if ($ApiPrefix -ne '/apis' -and $ApiPrefix -cne "/apis/clusters/$Cluster") {
    throw "ApiPrefix 与目标 Cluster 不一致，已停止。"
  }
  $groupPrefix = "/apis/clusters/$Cluster"
  $corePrefix = "/api/clusters/$Cluster"
  if ($Path.StartsWith("$groupPrefix/", [StringComparison]::Ordinal)) {
    return $ApiPrefix + $Path.Substring($groupPrefix.Length)
  }
  if ($Path.StartsWith("$corePrefix/", [StringComparison]::Ordinal)) {
    return ($ApiPrefix -replace '^/apis', '/api') + $Path.Substring($corePrefix.Length)
  }
  throw "非预期的 Kubernetes 请求路径：$Path"
}

function Get-DeploymentPath {
  param([Parameter(Mandatory = $true)]$Target)

  return "/apis/clusters/$Cluster/apps/v1/namespaces/$($Target.Namespace)/deployments/$($Target.Name)"
}

function Get-Deployment {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [ValidateRange(1, 30)][int]$TimeoutSeconds = 30
  )

  return Invoke-KsJson -Method GET -Path (Get-DeploymentPath -Target $Target) -TimeoutSeconds $TimeoutSeconds
}

function Get-DeploymentSelector {
  param([Parameter(Mandatory = $true)]$Deployment)

  $selector = Get-OptionalProperty -InputObject $Deployment.spec -Name "selector"
  $matchExpressions = @(Get-OptionalProperty -InputObject $selector -Name "matchExpressions" -DefaultValue @())
  if ($matchExpressions.Count -gt 0) {
    throw "Deployment 使用了 matchExpressions，当前脚本为避免选错 Pod 而拒绝继续。"
  }

  $matchLabels = Get-OptionalProperty -InputObject $selector -Name "matchLabels"
  if ($null -eq $matchLabels) {
    throw "Deployment 没有 spec.selector.matchLabels，无法安全识别所属 Pod。"
  }

  $parts = @(
    $matchLabels.PSObject.Properties |
      Sort-Object Name |
      ForEach-Object { "$($_.Name)=$($_.Value)" }
  )
  if ($parts.Count -eq 0) {
    throw "Deployment 的 Pod selector 为空，无法安全继续。"
  }

  return $parts -join ","
}

function Assert-DeploymentSafeIdentity {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [Parameter(Mandatory = $true)]$Deployment
  )

  $metadata = Get-OptionalProperty -InputObject $Deployment -Name "metadata"
  $name = Get-OptionalProperty -InputObject $metadata -Name "name" -DefaultValue ""
  $namespace = Get-OptionalProperty -InputObject $metadata -Name "namespace" -DefaultValue ""
  $uid = Get-OptionalProperty -InputObject $metadata -Name "uid" -DefaultValue ""
  if ($name -cne $Target.Name -or $namespace -cne $Target.Namespace -or [string]::IsNullOrWhiteSpace($uid)) {
    throw "集群返回的 Deployment 身份与预期不一致或缺少 UID，已停止。"
  }
  if (-not [string]::IsNullOrWhiteSpace($Target.ExpectedUid) -and $uid -cne $Target.ExpectedUid) {
    throw "$($Target.Namespace)/$($Target.Name) 已被删除并重建（UID 发生变化），脚本拒绝操作新对象。请重新运行预检。"
  }
  if (-not [string]::IsNullOrWhiteSpace((Get-OptionalProperty -InputObject $metadata -Name "deletionTimestamp" -DefaultValue ""))) {
    throw "$($Target.Namespace)/$($Target.Name) 正在删除，不能执行重启。"
  }

  $spec = Get-OptionalProperty -InputObject $Deployment -Name "spec"
  if ([bool](Get-OptionalProperty -InputObject $spec -Name "paused" -DefaultValue $false)) {
    throw "$($Target.Namespace)/$($Target.Name) 已暂停，不能执行重启。"
  }
  $desired = Convert-ToInt (Get-OptionalProperty -InputObject $spec -Name "replicas" -DefaultValue 1) 1
  if ($desired -lt 0 -or $desired -gt 1) {
    throw "$($Target.Namespace)/$($Target.Name) 当前期望副本为 $desired；脚本只允许 0 或 1，避免误缩容。"
  }

  $selector = Get-DeploymentSelector -Deployment $Deployment
  if (-not [string]::IsNullOrWhiteSpace($Target.ExpectedSelector) -and $selector -cne $Target.ExpectedSelector) {
    throw "$($Target.Namespace)/$($Target.Name) 的 Pod selector 在预检后发生变化，已停止。"
  }

  return [pscustomobject]@{
    Uid = $uid
    Selector = $selector
    Desired = $desired
  }
}

function Get-Pods {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [Parameter(Mandatory = $true)][string]$Selector,
    [ValidateRange(1, 30)][int]$TimeoutSeconds = 30
  )

  $encodedSelector = [Uri]::EscapeDataString($Selector)
  $path = "/api/clusters/$Cluster/v1/namespaces/$($Target.Namespace)/pods?labelSelector=$encodedSelector"
  $podList = Invoke-KsJson -Method GET -Path $path -TimeoutSeconds $TimeoutSeconds
  return @(Get-OptionalProperty -InputObject $podList -Name "items" -DefaultValue @())
}

function Test-PodReady {
  param([Parameter(Mandatory = $true)]$Pod)

  $status = Get-OptionalProperty -InputObject $Pod -Name "status"
  if ((Get-OptionalProperty -InputObject $status -Name "phase" -DefaultValue "") -ne "Running") {
    return $false
  }

  $conditions = @(Get-OptionalProperty -InputObject $status -Name "conditions" -DefaultValue @())
  $ready = @($conditions | Where-Object {
      (Get-OptionalProperty -InputObject $_ -Name "type" -DefaultValue "") -eq "Ready" -and
      (Get-OptionalProperty -InputObject $_ -Name "status" -DefaultValue "") -eq "True"
    })
  return $ready.Count -gt 0
}

function Get-PodIdentity {
  param([Parameter(Mandatory = $true)]$Pod)

  $uid = Get-OptionalProperty -InputObject $Pod.metadata -Name "uid" -DefaultValue ""
  if (-not [string]::IsNullOrWhiteSpace($uid)) {
    return "uid:$uid"
  }

  $name = Get-OptionalProperty -InputObject $Pod.metadata -Name "name" -DefaultValue ""
  return "name:$name"
}

function Get-TargetState {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [ValidateRange(1, 30)][int]$TimeoutSeconds = 30
  )

  $deployment = Get-Deployment -Target $Target -TimeoutSeconds $TimeoutSeconds
  $selector = Get-DeploymentSelector -Deployment $deployment
  $pods = @(Get-Pods -Target $Target -Selector $selector -TimeoutSeconds $TimeoutSeconds)
  $nonDeletingPods = @($pods | Where-Object {
      [string]::IsNullOrWhiteSpace((Get-OptionalProperty -InputObject $_.metadata -Name "deletionTimestamp" -DefaultValue ""))
    })
  $terminatingPods = @($pods | Where-Object {
      -not [string]::IsNullOrWhiteSpace((Get-OptionalProperty -InputObject $_.metadata -Name "deletionTimestamp" -DefaultValue ""))
    })
  $terminalPods = @($nonDeletingPods | Where-Object {
      (Get-OptionalProperty -InputObject $_.status -Name "phase" -DefaultValue "") -in @("Succeeded", "Failed")
    })
  $activePods = @($nonDeletingPods | Where-Object {
      (Get-OptionalProperty -InputObject $_.status -Name "phase" -DefaultValue "") -notin @("Succeeded", "Failed")
    })
  $readyPods = @($activePods | Where-Object { Test-PodReady -Pod $_ })

  $spec = Get-OptionalProperty -InputObject $deployment -Name "spec"
  $status = Get-OptionalProperty -InputObject $deployment -Name "status"
  $metadata = Get-OptionalProperty -InputObject $deployment -Name "metadata"

  return [pscustomobject]@{
    Deployment = $deployment
    Desired = Convert-ToInt (Get-OptionalProperty -InputObject $spec -Name "replicas" -DefaultValue 1) 1
    Generation = Convert-ToInt (Get-OptionalProperty -InputObject $metadata -Name "generation")
    ObservedGeneration = Convert-ToInt (Get-OptionalProperty -InputObject $status -Name "observedGeneration")
    Replicas = Convert-ToInt (Get-OptionalProperty -InputObject $status -Name "replicas")
    UpdatedReplicas = Convert-ToInt (Get-OptionalProperty -InputObject $status -Name "updatedReplicas")
    ReadyReplicas = Convert-ToInt (Get-OptionalProperty -InputObject $status -Name "readyReplicas")
    AvailableReplicas = Convert-ToInt (Get-OptionalProperty -InputObject $status -Name "availableReplicas")
    UnavailableReplicas = Convert-ToInt (Get-OptionalProperty -InputObject $status -Name "unavailableReplicas")
    ActivePods = $activePods
    ReadyPods = $readyPods
    TerminatingPods = $terminatingPods
    TerminalPods = $terminalPods
  }
}

function Get-NewTerminatingPods {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [Parameter(Mandatory = $true)]$State
  )

  return @($State.TerminatingPods | Where-Object {
      $Target.BaselineTerminatingPodIds -notcontains (Get-PodIdentity -Pod $_)
    })
}

function Format-TargetState {
  param([Parameter(Mandatory = $true)]$State)

  return "desired=$($State.Desired), current=$($State.Replicas), ready=$($State.ReadyReplicas), activePods=$($State.ActivePods.Count), terminatingPods=$($State.TerminatingPods.Count), terminalPods=$($State.TerminalPods.Count)"
}

function Test-TargetStateReady {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [Parameter(Mandatory = $true)]$State
  )

  $newTerminatingPods = @(Get-NewTerminatingPods -Target $Target -State $State)
  return $State.Desired -eq 1 -and
    $State.ObservedGeneration -ge $State.Generation -and
    $State.Replicas -eq 1 -and
    $State.UpdatedReplicas -eq 1 -and
    $State.ReadyReplicas -eq 1 -and
    $State.AvailableReplicas -eq 1 -and
    $State.UnavailableReplicas -eq 0 -and
    $State.ActivePods.Count -eq 1 -and
    $State.ReadyPods.Count -eq 1 -and
    $newTerminatingPods.Count -eq 0
}

function Assert-NoHpa {
  param([Parameter(Mandatory = $true)]$Target)

  $path = "/apis/clusters/$Cluster/autoscaling/v2beta2/namespaces/$($Target.Namespace)/horizontalpodautoscalers"
  $hpaList = Invoke-KsJson -Method GET -Path $path
  $items = @(Get-OptionalProperty -InputObject $hpaList -Name "items" -DefaultValue @())
  foreach ($item in $items) {
    $reference = Get-OptionalProperty -InputObject $item.spec -Name "scaleTargetRef"
    $kind = Get-OptionalProperty -InputObject $reference -Name "kind" -DefaultValue ""
    $name = Get-OptionalProperty -InputObject $reference -Name "name" -DefaultValue ""
    if ($kind -eq "Deployment" -and $name -eq $Target.Name) {
      throw "$($Target.Namespace)/$($Target.Name) 受 HPA 控制，直接改副本数会发生冲突，已停止。"
    }
  }
}

function Assert-MySqlStorage {
  param([Parameter(Mandatory = $true)]$Deployment)

  $templateSpec = $Deployment.spec.template.spec
  $volumes = @(Get-OptionalProperty -InputObject $templateSpec -Name "volumes" -DefaultValue @())
  $containers = @(Get-OptionalProperty -InputObject $templateSpec -Name "containers" -DefaultValue @())
  $dataMounts = @()
  foreach ($container in $containers) {
    $mounts = @(Get-OptionalProperty -InputObject $container -Name "volumeMounts" -DefaultValue @())
    foreach ($mount in $mounts) {
      $mountPath = (Get-OptionalProperty -InputObject $mount -Name "mountPath" -DefaultValue "").TrimEnd("/")
      if ($mountPath -eq "/var/lib/mysql") {
        $dataMounts += [pscustomobject]@{
          Container = Get-OptionalProperty -InputObject $container -Name "name" -DefaultValue ""
          VolumeName = Get-OptionalProperty -InputObject $mount -Name "name" -DefaultValue ""
        }
      }
    }
  }
  if ($dataMounts.Count -ne 1) {
    throw "mysql8 必须且只能有一个容器把 PVC 挂载到 /var/lib/mysql；当前找到 $($dataMounts.Count) 个数据目录挂载。"
  }

  $dataVolume = @($volumes | Where-Object {
      (Get-OptionalProperty -InputObject $_ -Name "name" -DefaultValue "") -eq $dataMounts[0].VolumeName
    })
  if ($dataVolume.Count -ne 1) {
    throw "mysql8 的 /var/lib/mysql 挂载引用了不存在或重复的 Volume。"
  }

  $pvcReference = Get-OptionalProperty -InputObject $dataVolume[0] -Name "persistentVolumeClaim"
  $claimName = Get-OptionalProperty -InputObject $pvcReference -Name "claimName" -DefaultValue ""
  if ($claimName -ne "mysql8") {
    throw "mysql8 的 /var/lib/mysql 未使用预期 PVC mysql8（当前：$claimName）。为避免数据风险，脚本拒绝继续。"
  }

  $encodedClaimName = [Uri]::EscapeDataString($claimName)
  $pvcPath = "/api/clusters/$Cluster/v1/namespaces/$($mysql.Namespace)/persistentvolumeclaims/$encodedClaimName"
  $pvc = Invoke-KsJson -Method GET -Path $pvcPath
  if ((Get-OptionalProperty -InputObject $pvc.metadata -Name "name" -DefaultValue "") -ne $claimName -or
    (Get-OptionalProperty -InputObject $pvc.metadata -Name "namespace" -DefaultValue "") -ne $mysql.Namespace) {
    throw "KubeSphere 返回的 MySQL PVC 身份与预期不一致。"
  }
  $pvcUid = Get-OptionalProperty -InputObject $pvc.metadata -Name "uid" -DefaultValue ""
  if ([string]::IsNullOrWhiteSpace($pvcUid)) {
    throw "MySQL PVC 缺少 UID，无法防止预检后被替换。"
  }
  if (-not [string]::IsNullOrWhiteSpace($mysql.ExpectedPvcUid) -and $pvcUid -cne $mysql.ExpectedPvcUid) {
    throw "MySQL PVC mysql8 在预检后被替换（UID 发生变化）。为防止使用错误数据盘，脚本已停止。"
  }
  $phase = Get-OptionalProperty -InputObject $pvc.status -Name "phase" -DefaultValue ""
  if ($phase -ne "Bound") {
    throw "MySQL PVC $($mysql.Namespace)/$claimName 当前状态为 '$phase'，不是 Bound。"
  }

  Write-Log "MySQL 数据目录 /var/lib/mysql 使用已绑定 PVC：$($mysql.Namespace)/$claimName。" "OK"
  return $pvcUid
}

function Assert-MySqlService {
  param([Parameter(Mandatory = $true)]$Deployment)

  $servicePath = "/api/clusters/$Cluster/v1/namespaces/$($mysql.Namespace)/services/$($mysql.Name)"
  $service = Invoke-KsJson -Method GET -Path $servicePath
  if ((Get-OptionalProperty -InputObject $service.metadata -Name "name" -DefaultValue "") -ne $mysql.Name -or
    (Get-OptionalProperty -InputObject $service.metadata -Name "namespace" -DefaultValue "") -ne $mysql.Namespace) {
    throw "KubeSphere 返回的 MySQL Service 身份与预期不一致。"
  }
  $serviceUid = Get-OptionalProperty -InputObject $service.metadata -Name "uid" -DefaultValue ""
  if ([string]::IsNullOrWhiteSpace($serviceUid)) {
    throw "mysql8 Service 缺少 UID，无法防止预检后被替换。"
  }
  if (-not [string]::IsNullOrWhiteSpace($mysql.ExpectedServiceUid) -and $serviceUid -cne $mysql.ExpectedServiceUid) {
    throw "mysql8 Service 在预检后被替换（UID 发生变化），脚本已停止。"
  }

  if ((Get-OptionalProperty -InputObject $service.spec -Name "type" -DefaultValue "") -ne "NodePort") {
    throw "mysql8 Service 不是 NodePort，运维机无法执行协议握手检查。"
  }

  $deploymentSelector = Get-DeploymentSelector -Deployment $Deployment
  $serviceSelector = Get-OptionalProperty -InputObject $service.spec -Name "selector"
  if ($null -eq $serviceSelector) {
    throw "mysql8 Service 没有 selector，无法确认它指向目标 Deployment。"
  }
  $serviceSelectorParts = @(
    $serviceSelector.PSObject.Properties |
      Sort-Object Name |
      ForEach-Object { "$($_.Name)=$($_.Value)" }
  )
  if ($serviceSelectorParts.Count -eq 0 -or ($serviceSelectorParts -join ",") -ne $deploymentSelector) {
    throw "mysql8 Service selector 与 Deployment selector 不完全一致，脚本拒绝通过可能指向其他数据库的健康检查。"
  }

  $ports = @(Get-OptionalProperty -InputObject $service.spec -Name "ports" -DefaultValue @())
  $mysqlPorts = @($ports | Where-Object {
      ((Get-OptionalProperty -InputObject $_ -Name "name" -DefaultValue "") -eq "tcp-3306" -or
        (Convert-ToInt (Get-OptionalProperty -InputObject $_ -Name "port")) -eq 3306) -and
      (Get-OptionalProperty -InputObject $_ -Name "protocol" -DefaultValue "TCP") -eq "TCP"
    })
  if ($mysqlPorts.Count -ne 1) {
    throw "mysql8 Service 必须且只能有一个 TCP 3306 端口；当前找到 $($mysqlPorts.Count) 个。"
  }

  $targetPort = Get-OptionalProperty -InputObject $mysqlPorts[0] -Name "targetPort" -DefaultValue 3306
  $numericTargetPort = 0
  $targetPortIsNumeric = [int]::TryParse("$targetPort", [ref]$numericTargetPort)
  if ($targetPortIsNumeric) {
    if ($numericTargetPort -ne 3306) {
      throw "mysql8 Service 的 targetPort 是 $numericTargetPort，不是预期的 3306。"
    }
  } else {
    $containers = @(Get-OptionalProperty -InputObject $Deployment.spec.template.spec -Name "containers" -DefaultValue @())
    $namedContainerPorts = @(
      $containers |
        ForEach-Object { @(Get-OptionalProperty -InputObject $_ -Name "ports" -DefaultValue @()) } |
        Where-Object {
          (Get-OptionalProperty -InputObject $_ -Name "name" -DefaultValue "") -ceq "$targetPort" -and
          (Convert-ToInt (Get-OptionalProperty -InputObject $_ -Name "containerPort")) -eq 3306 -and
          (Get-OptionalProperty -InputObject $_ -Name "protocol" -DefaultValue "TCP") -eq "TCP"
        }
    )
    if ($namedContainerPorts.Count -ne 1) {
      throw "mysql8 Service 的命名 targetPort '$targetPort' 没有唯一对应到 Deployment 的 TCP 3306 容器端口。"
    }
  }

  $nodePort = Convert-ToInt (Get-OptionalProperty -InputObject $mysqlPorts[0] -Name "nodePort")
  if ($nodePort -lt 1 -or $nodePort -gt 65535) {
    throw "mysql8 Service 没有有效的 NodePort。"
  }

  $script:MySqlNodePort = $nodePort
  Write-Log "MySQL Service 已验证：selector=$deploymentSelector，NodePort=$nodePort。" "OK"
  return $serviceUid
}

function Assert-TargetPreflight {
  param([Parameter(Mandatory = $true)]$Target)

  Write-Log "检查 $($Target.Label)：$($Target.Namespace)/$($Target.Name)"
  $deployment = Get-Deployment -Target $Target
  $identity = Assert-DeploymentSafeIdentity -Target $Target -Deployment $deployment
  $Target.ExpectedUid = $identity.Uid
  $Target.ExpectedSelector = $identity.Selector
  Assert-NoHpa -Target $Target
  if ($Target.Name -eq $mysql.Name -and $Target.Namespace -eq $mysql.Namespace) {
    $mysql.ExpectedPvcUid = Assert-MySqlStorage -Deployment $deployment
    $mysql.ExpectedServiceUid = Assert-MySqlService -Deployment $deployment
  }

  $state = Get-TargetState -Target $Target
  [void](Assert-DeploymentSafeIdentity -Target $Target -Deployment $state.Deployment)
  $Target.BaselineTerminatingPodIds = @($state.TerminatingPods | ForEach-Object { Get-PodIdentity -Pod $_ })
  if ($state.TerminatingPods.Count -gt 0) {
    Write-Log "$($Target.Label) 有 $($state.TerminatingPods.Count) 个启动脚本前已存在的 Terminating Pod；这些历史残留会被容忍，但不会被强制删除。" "WARN"
  }
  Write-Log "$($Target.Label) 检查通过（$(Format-TargetState -State $state)）" "OK"
}

function Set-TargetReplicas {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [ValidateSet(0, 1)]
    [int]$Replicas
  )

  # Recheck immediately before every write in case an autoscaler was added after preflight.
  Assert-NoHpa -Target $Target
  $deployment = Get-Deployment -Target $Target
  $identity = Assert-DeploymentSafeIdentity -Target $Target -Deployment $deployment
  if ($Target.Name -eq $mysql.Name -and $Target.Namespace -eq $mysql.Namespace) {
    # Validate these cross-resource dependencies immediately before each database write.
    [void](Assert-MySqlStorage -Deployment $deployment)
    [void](Assert-MySqlService -Deployment $deployment)
  }
  $current = $identity.Desired
  if ($current -eq $Replicas) {
    Write-Log "$($Target.Label) 已经是 $Replicas 个副本。"
    return
  }
  if ($current -lt 0 -or $current -gt 1) {
    throw "$($Target.Namespace)/$($Target.Name) 的副本数刚被改为 $current；为避免覆盖并发操作，脚本停止。"
  }

  $resourceVersion = Get-OptionalProperty -InputObject $deployment.metadata -Name "resourceVersion" -DefaultValue ""
  if ([string]::IsNullOrWhiteSpace($resourceVersion)) {
    throw "$($Target.Namespace)/$($Target.Name) 缺少 resourceVersion，无法防止并发覆盖。"
  }

  Write-Log "$($Target.Label) 副本数：$current → $Replicas"
  # Mark before the request: a timeout can occur after the API server already applied the patch.
  $script:MutationStarted = $true
  [void](Invoke-KsJson -Method PATCH -Path (Get-DeploymentPath -Target $Target) -Body @{
      metadata = @{ resourceVersion = $resourceVersion }
      spec = @{ replicas = $Replicas }
    })
}

function Wait-TargetStopped {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [Parameter(Mandatory = $true)][int]$TimeoutSeconds
  )

  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  while ([DateTime]::UtcNow -lt $deadline) {
    $remainingSeconds = [Math]::Max(1, [Math]::Ceiling(($deadline - [DateTime]::UtcNow).TotalSeconds))
    $requestTimeout = [Math]::Min(30, $remainingSeconds)
    $state = Get-TargetState -Target $Target -TimeoutSeconds $requestTimeout
    $newTerminatingPods = @(Get-NewTerminatingPods -Target $Target -State $state)
    if ($state.Desired -eq 0 -and $state.Replicas -eq 0 -and
      $state.ActivePods.Count -eq 0 -and $newTerminatingPods.Count -eq 0) {
      Write-Log "$($Target.Label) 已停止（容忍的历史 Terminating Pod：$($state.TerminatingPods.Count)）。" "OK"
      return
    }
    Write-Log "等待 $($Target.Label) 停止：$(Format-TargetState -State $state)，本次新增 terminatingPods=$($newTerminatingPods.Count)"
    $sleepSeconds = [Math]::Min($PollSeconds, [Math]::Max(0, [Math]::Ceiling(($deadline - [DateTime]::UtcNow).TotalSeconds)))
    if ($sleepSeconds -gt 0) {
      Start-Sleep -Seconds $sleepSeconds
    }
  }

  throw "等待 $($Target.Label) 停止超时（$TimeoutSeconds 秒）。"
}

function Wait-TargetReady {
  param(
    [Parameter(Mandatory = $true)]$Target,
    [Parameter(Mandatory = $true)][int]$TimeoutSeconds
  )

  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  while ([DateTime]::UtcNow -lt $deadline) {
    $remainingSeconds = [Math]::Max(1, [Math]::Ceiling(($deadline - [DateTime]::UtcNow).TotalSeconds))
    $requestTimeout = [Math]::Min(30, $remainingSeconds)
    $state = Get-TargetState -Target $Target -TimeoutSeconds $requestTimeout
    $newTerminatingPods = @(Get-NewTerminatingPods -Target $Target -State $state)
    $ready = Test-TargetStateReady -Target $Target -State $state
    if ($ready) {
      Write-Log "$($Target.Label) Deployment 已就绪（容忍的历史 Terminating Pod：$($state.TerminatingPods.Count)）。" "OK"
      return $state
    }
    Write-Log "等待 $($Target.Label) 就绪：$(Format-TargetState -State $state)，本次新增 terminatingPods=$($newTerminatingPods.Count)"
    $sleepSeconds = [Math]::Min($PollSeconds, [Math]::Max(0, [Math]::Ceiling(($deadline - [DateTime]::UtcNow).TotalSeconds)))
    if ($sleepSeconds -gt 0) {
      Start-Sleep -Seconds $sleepSeconds
    }
  }

  throw "等待 $($Target.Label) 就绪超时（$TimeoutSeconds 秒）。"
}

function Test-MySqlHandshake {
  param(
    [ValidateRange(250, 3000)]
    [int]$TimeoutMilliseconds = 3000
  )

  if ($script:MySqlNodePort -le 0) {
    throw "MySQL Service 尚未通过预检，不能执行协议握手。"
  }

  # Control-plane reads may take longer than the database socket probe.
  # Do not mistake a slow KubeSphere response for a failed MySQL handshake.
  $stateRequestTimeout = 30
  $state = Get-TargetState -Target $mysql -TimeoutSeconds $stateRequestTimeout
  if ($state.ReadyPods.Count -ne 1) {
    return $false
  }

  $hostIp = Get-OptionalProperty -InputObject $state.ReadyPods[0].status -Name "hostIP" -DefaultValue ""
  if ([string]::IsNullOrWhiteSpace($hostIp)) {
    return $false
  }

  $client = [Net.Sockets.TcpClient]::new()
  $connectResult = $null
  $connectWaitHandle = $null
  try {
    $connectResult = $client.BeginConnect($hostIp, $script:MySqlNodePort, $null, $null)
    $connectWaitHandle = $connectResult.AsyncWaitHandle
    if (-not $connectWaitHandle.WaitOne($TimeoutMilliseconds)) {
      return $false
    }
    $client.EndConnect($connectResult)
    $stream = $client.GetStream()
    $stream.ReadTimeout = $TimeoutMilliseconds
    $buffer = New-Object byte[] 8
    $totalRead = 0
    while ($totalRead -lt 5) {
      $read = $stream.Read($buffer, $totalRead, $buffer.Length - $totalRead)
      if ($read -le 0) {
        return $false
      }
      $totalRead += $read
    }

    $packetLength = [int]$buffer[0] + ([int]$buffer[1] -shl 8) + ([int]$buffer[2] -shl 16)
    return $packetLength -ge 1 -and $buffer[3] -eq 0 -and $buffer[4] -eq 10
  } catch {
    return $false
  } finally {
    if ($null -ne $connectWaitHandle) {
      $connectWaitHandle.Dispose()
    }
    $client.Dispose()
  }
}

function Wait-MySqlHealthy {
  param([Parameter(Mandatory = $true)][int]$TimeoutSeconds)

  $deadline = [DateTime]::UtcNow.AddSeconds($TimeoutSeconds)
  while ([DateTime]::UtcNow -lt $deadline) {
    $remainingMilliseconds = [Math]::Max(250, [Math]::Floor(($deadline - [DateTime]::UtcNow).TotalMilliseconds))
    $probeTimeout = [Math]::Min(3000, $remainingMilliseconds)
    if (Test-MySqlHandshake -TimeoutMilliseconds $probeTimeout) {
      Write-Log "MySQL 已返回协议握手，数据库端口可用。" "OK"
      return
    }
    Write-Log "MySQL Pod 已启动，等待数据库协议握手。" "WARN"
    $sleepSeconds = [Math]::Min($PollSeconds, [Math]::Max(0, [Math]::Ceiling(($deadline - [DateTime]::UtcNow).TotalSeconds)))
    if ($sleepSeconds -gt 0) {
      Start-Sleep -Seconds $sleepSeconds
    }
  }

  throw "MySQL 未在 $TimeoutSeconds 秒内返回协议握手。"
}

function Start-MySqlAndWait {
  $deadline = [DateTime]::UtcNow.AddSeconds($MySqlStartTimeoutSeconds)
  Set-TargetReplicas -Target $mysql -Replicas 1
  $remainingSeconds = [Math]::Floor(($deadline - [DateTime]::UtcNow).TotalSeconds)
  if ($remainingSeconds -lt 1) {
    throw "启动 MySQL 的总等待时间已用尽。"
  }
  [void](Wait-TargetReady -Target $mysql -TimeoutSeconds $remainingSeconds)
  $remainingSeconds = [Math]::Floor(($deadline - [DateTime]::UtcNow).TotalSeconds)
  if ($remainingSeconds -lt 1) {
    throw "MySQL Deployment 已就绪，但协议握手的总等待时间已用尽。"
  }
  Wait-MySqlHealthy -TimeoutSeconds $remainingSeconds
}

function Restore-AfterFailure {
  $databaseRecovered = $false
  $backendRecovered = $false

  Write-Log "开始安全恢复：先恢复 MySQL，再恢复后台。" "WARN"
  try {
    Refresh-KubeSphereSession
  } catch {
    Write-Log "KubeSphere 会话刷新失败，将尝试使用原会话恢复：$($_.Exception.Message)" "WARN"
  }

  try {
    $mysqlState = Get-TargetState -Target $mysql
    [void](Assert-DeploymentSafeIdentity -Target $mysql -Deployment $mysqlState.Deployment)
    [void](Assert-MySqlStorage -Deployment $mysqlState.Deployment)
    [void](Assert-MySqlService -Deployment $mysqlState.Deployment)
    $mysqlAlreadyHealthy = (Test-TargetStateReady -Target $mysql -State $mysqlState) -and (Test-MySqlHandshake)
    if ($mysqlAlreadyHealthy) {
      Write-Log "MySQL 当前已就绪且协议握手正常，无需再次停库。" "OK"
    } else {
      Set-TargetReplicas -Target $mysql -Replicas 0
      Wait-TargetStopped -Target $mysql -TimeoutSeconds $StopTimeoutSeconds
      Start-MySqlAndWait
    }
    $databaseRecovered = $true
  } catch {
    Write-Log "MySQL 恢复失败：$($_.Exception.Message)" "ERROR"
  }

  if ($databaseRecovered) {
    try {
      $backendState = Get-TargetState -Target $backend
      [void](Assert-DeploymentSafeIdentity -Target $backend -Deployment $backendState.Deployment)
      if (Test-TargetStateReady -Target $backend -State $backendState) {
        Write-Log "后台当前已经就绪，无需再次重启。" "OK"
      } else {
        Set-TargetReplicas -Target $backend -Replicas 0
        Wait-TargetStopped -Target $backend -TimeoutSeconds $StopTimeoutSeconds
        Set-TargetReplicas -Target $backend -Replicas 1
        [void](Wait-TargetReady -Target $backend -TimeoutSeconds $BackendStartTimeoutSeconds)
      }
      $backendRecovered = $true
    } catch {
      Write-Log "后台恢复失败：$($_.Exception.Message)" "ERROR"
    }
  } else {
    try {
      Set-TargetReplicas -Target $backend -Replicas 0
      Wait-TargetStopped -Target $backend -TimeoutSeconds $StopTimeoutSeconds
    } catch {
      Write-Log "无法确认后台已保持停止：$($_.Exception.Message)" "ERROR"
    }
  }

  return [pscustomobject]@{
    DatabaseRecovered = $databaseRecovered
    BackendRecovered = $backendRecovered
  }
}

$mutex = $null
$lockTaken = $false
$exitCode = 0

try {
  $mutex = [Threading.Mutex]::new($false, "Local\LocodePlatformServicesRestart")
  try {
    $lockTaken = $mutex.WaitOne(0)
  } catch [Threading.AbandonedMutexException] {
    # An abandoned mutex is granted to this process. Reconcile live state before writing.
    $lockTaken = $true
    Write-Log "检测到上一次脚本异常退出；已接管本机互斥锁，将从集群实时状态重新检查。" "WARN"
  }
  if (-not $lockTaken) {
    throw "已有另一个重启脚本正在运行，请等待它结束。"
  }

  $inputUri = [Uri]$BaseUrl
  if (-not $inputUri.IsAbsoluteUri -or $inputUri.Scheme -notin @("http", "https")) {
    throw "BaseUrl 必须是有效的 HTTP 或 HTTPS 地址。"
  }
  $script:BaseUri = $inputUri.GetLeftPart([UriPartial]::Authority).TrimEnd("/")
  if (-not [string]::IsNullOrWhiteSpace($inputUri.UserInfo) -or $inputUri.AbsolutePath -notin @("", "/") -or
    -not [string]::IsNullOrWhiteSpace($inputUri.Query) -or
    -not [string]::IsNullOrWhiteSpace($inputUri.Fragment)) {
    throw "BaseUrl 只能包含协议、主机和端口，不能包含用户信息、路径、查询参数或片段。"
  }
  $isExpectedTarget = $script:BaseUri -eq $script:ExpectedBaseUri -and $Cluster -eq $script:ExpectedCluster
  if (-not $isExpectedTarget -and -not $AllowDifferentKubeSphereTarget) {
    throw "目标不是预设的 $($script:ExpectedBaseUri) / $($script:ExpectedCluster)。如确需操作其他入口，必须显式添加 -AllowDifferentKubeSphereTarget。"
  }
  if (-not $isExpectedTarget) {
    Write-Log "正在使用显式允许的非默认 KubeSphere 目标：$script:BaseUri / $Cluster。" "WARN"
  }
  if ($inputUri.Scheme -eq "http") {
    if (-not $AllowInsecureHttp) {
      throw "KubeSphere 入口使用明文 HTTP。确认当前处于可信内网后，请显式添加 -AllowInsecureHttp。"
    }
    Write-Log "KubeSphere 使用 HTTP；登录凭据的网络保护强度与现有网页登录相同。建议仅在可信内网执行。" "WARN"
  }

  if ($null -eq $Credential) {
    $Credential = Get-Credential -UserName $Username -Message "请输入 KubeSphere 登录凭据（不会写入磁盘）"
  }
  if ($null -eq $Credential) {
    throw "未提供 KubeSphere 登录凭据。"
  }
  Connect-KubeSphere -LoginCredential $Credential

  Assert-TargetPreflight -Target $backend
  Assert-TargetPreflight -Target $mysql

  if ($CheckOnly) {
    if (Test-MySqlHandshake) {
      Write-Log "当前 MySQL 协议握手正常。" "OK"
    } else {
      Write-Log "当前 MySQL 未通过协议握手；执行正式重启可能恢复。" "WARN"
    }
    Write-Log "检查完成，未修改任何实例。" "OK"
  } else {
    if (-not $Yes -and -not $WhatIfPreference) {
      Write-Host ""
      Write-Host "将执行以下顺序：" -ForegroundColor Yellow
      Write-Host "  1. platform-prev/locode-backgound-apis → 0"
      Write-Host "  2. platform5-2/mysql8 → 0"
      Write-Host "  3. platform5-2/mysql8 → 1，等待 MySQL 协议握手"
      Write-Host "  4. platform-prev/locode-backgound-apis → 1，等待后台就绪"
      $confirmation = Read-Host "输入 RESTART 确认"
      if ($confirmation -cne "RESTART") {
        Write-Log "已取消，未修改任何实例。" "WARN"
        return
      }
    }

    $targetDescription = "$Cluster 集群上的 Locode 后台和 MySQL"
    if ($PSCmdlet.ShouldProcess($targetDescription, "按依赖顺序缩容到 0 后恢复到 1")) {
      try {
        Set-TargetReplicas -Target $backend -Replicas 0
        Wait-TargetStopped -Target $backend -TimeoutSeconds $StopTimeoutSeconds

        Set-TargetReplicas -Target $mysql -Replicas 0
        Wait-TargetStopped -Target $mysql -TimeoutSeconds $StopTimeoutSeconds

        Start-MySqlAndWait

        Set-TargetReplicas -Target $backend -Replicas 1
        [void](Wait-TargetReady -Target $backend -TimeoutSeconds $BackendStartTimeoutSeconds)

        Write-Log "重启完成：MySQL 端口可用，后台已就绪。" "OK"
      } catch {
        Write-Log "重启流程失败：$($_.Exception.Message)" "ERROR"
        if ($script:MutationStarted) {
          $recovery = Restore-AfterFailure
          if ($recovery.DatabaseRecovered -and $recovery.BackendRecovered) {
            Write-Log "服务已恢复到 1 个副本，但本次重启仍以失败结束，请检查上面的错误。" "WARN"
            $exitCode = 1
          } else {
            Write-Log "恢复不完整。后台可能保持为 0 或尚未就绪；请立即人工检查集群。" "ERROR"
            Write-Log "人工恢复顺序：先确认 platform5-2/mysql8=1 且数据库健康，再将 platform-prev/locode-backgound-apis 调为 1。" "ERROR"
            $exitCode = 2
          }
        } else {
          $exitCode = 1
        }
      }
    }
  }
} catch {
  Write-Log $_.Exception.Message "ERROR"
  $exitCode = 1
} finally {
  Disconnect-KubeSphere
  if ($lockTaken -and $null -ne $mutex) {
    [void]$mutex.ReleaseMutex()
  }
  if ($null -ne $mutex) {
    $mutex.Dispose()
  }
}

if ($exitCode -ne 0) {
  exit $exitCode
}
