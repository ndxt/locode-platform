#Requires -Version 7.0

[CmdletBinding()]
param(
    [switch]$SkipPull
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$repository = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$webDirectory = Join-Path $repository 'locode-www'
$apiJar = Join-Path $repository 'locode-background-apis/target/locode-background-apis-1.0-SNAPSHOT.jar'
$ports = @(8080, 3100, 5173, 8890)
$runDirectory = Join-Path $repository ('.agent-runtime/local-services/' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
$startupLock = $null
$previousPath = $env:PATH

function Invoke-BuildCommand {
    param([string]$Command, [string[]]$Arguments, [string]$Directory, [string]$LogName)

    Write-Host "执行 $LogName"
    Push-Location -LiteralPath $Directory
    try {
        & $Command @Arguments *> (Join-Path $runDirectory $LogName)
        if ($LASTEXITCODE -ne 0) {
            Get-Content -LiteralPath (Join-Path $runDirectory $LogName) -Tail 25 | Write-Host
            throw "$LogName 执行失败，退出码 $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
}

function Stop-WorkspaceServices {
    $processes = @{}
    foreach ($process in Get-CimInstance Win32_Process) {
        $processes[[int]$process.ProcessId] = $process
    }
    $stops = @{}
    $webPath = $webDirectory.Replace('\', '/').ToLowerInvariant()
    $listeners = @(Get-NetTCPConnection -State Listen -ErrorAction Stop |
        Where-Object { $_.LocalPort -in $ports } | Sort-Object OwningProcess, LocalPort -Unique)
    foreach ($listener in $listeners) {
        $process = $processes[[int]$listener.OwningProcess]
        if (!$process -or !$process.CommandLine) {
            throw "无法确认端口 $($listener.LocalPort) 的进程身份"
        }
        $arguments = @([regex]::Matches($process.CommandLine, '"[^"]*"|\S+') | ForEach-Object { $_.Value.Trim('"') })
        if ($listener.LocalPort -eq 8080) {
            $jarArgument = [Array]::IndexOf($arguments, '-jar') + 1
            if ($process.Name -ne 'java.exe' -or $jarArgument -eq 0 -or $jarArgument -ge $arguments.Count -or
                $arguments[$jarArgument].Replace('\', '/') -ine $apiJar.Replace('\', '/')) {
                throw '8080 被其他后端占用，请核对进程后重试'
            }
            $stops[[int]$process.ProcessId] = $process
            continue
        }

        $ancestors = [System.Collections.Generic.List[object]]::new()
        $seen = [System.Collections.Generic.HashSet[int]]::new()
        $current = $process
        while ($current -and $seen.Add([int]$current.ProcessId)) {
            $ancestors.Add($current)
            $parent = $processes[[int]$current.ParentProcessId]
            if ($parent -and $parent.CreationDate -gt $current.CreationDate) { break }
            $current = $parent
        }
        $expected = switch ($listener.LocalPort) {
            5173 { $arguments.Count -gt 1 -and $arguments[1].Replace('\', '/') -ieq "$webPath/apps/preview/node_modules/vite/bin/vite.js" }
            8890 { $arguments.Count -gt 1 -and $arguments[1].Replace('\', '/') -ieq "$webPath/apps/applications/node_modules/vite/bin/vite.js" }
            3100 {
                $arguments -contains 'src/server.ts' -and @($ancestors | Where-Object {
                    $_.CommandLine -and $_.CommandLine.Replace('\', '/').ToLowerInvariant().Contains("$webPath/vendor/claude-lib/apps/web-api/")
                }).Count -gt 0
            }
        }
        if ($process.Name -ne 'node.exe' -or !$expected) {
            throw "端口 $($listener.LocalPort) 被其他程序占用，请核对进程后重试"
        }
        # A relative launcher name is accepted only after its listener was verified against this workspace.
        $launcher = $ancestors | Where-Object {
            $_.Name -eq 'node.exe' -and $_.CommandLine -and
            ($_.CommandLine.Replace('\', '/').ToLowerInvariant().Contains("$webPath/scripts/preview-web.mjs") -or
                $_.CommandLine -match '(?:^|\s|")scripts[/\\]preview-web\.mjs(?:"|\s|$)')
        } | Select-Object -First 1
        if (!$launcher) { $launcher = $process }
        $stops[[int]$launcher.ProcessId] = $launcher
    }

    # Validate all occupied ports before stopping any service.
    foreach ($process in $stops.Values) {
        $current = Get-CimInstance Win32_Process -Filter "ProcessId=$($process.ProcessId)"
        if (!$current) { continue }
        if ($current.CreationDate -ne $process.CreationDate) { throw '进程身份已变化，请重新运行' }
        Write-Host "停止 $($process.Name) PID=$($process.ProcessId)"
        & taskkill.exe /PID $process.ProcessId /T /F | Out-Null
        if ($LASTEXITCODE -ne 0) { throw "停止 PID=$($process.ProcessId) 失败" }
    }
    $deadline = (Get-Date).AddSeconds(20)
    do {
        $occupied = @(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object { $_.LocalPort -in $ports })
        if ($occupied.Count -eq 0) { return }
        Start-Sleep -Seconds 1
    } while ((Get-Date) -lt $deadline)
    throw "端口未释放 $($occupied.LocalPort -join ', ')"
}

function Wait-JsonEndpoint {
    param([string]$Uri, [string]$Property, [object]$Expected)

    $deadline = (Get-Date).AddSeconds(180)
    do {
        if ($api.HasExited -or $web.HasExited) { throw "服务进程已退出，请查看 $runDirectory" }
        try {
            $response = Invoke-RestMethod -Uri $Uri -TimeoutSec 5
            if ($response.$Property -eq $Expected) { return }
        } catch {
            # Startup includes compilation of the Node Agent and connection to company services.
        }
        Start-Sleep -Seconds 2
    } while ((Get-Date) -lt $deadline)
    throw "服务启动或代理验证超时 $Uri，请查看 $runDirectory"
}

function Invoke-SpecialtyQuery {
    param([string]$Base, [string]$Action, [hashtable]$Body)

    $response = Invoke-RestMethod -Method Post -Uri "$Base/specialty/$Action" -ContentType 'application/json' `
        -Body (ConvertTo-Json -InputObject $Body -Compress) -TimeoutSec 30
    if ($response.code -ne 0) { throw "领域中心 $Action 验证失败，业务码 $($response.code)" }
    return $response.data
}

function Test-SpecialtyEnabled {
    param([string]$Base)

    $uri = "$Base/specialty/capabilities"
    $response = Invoke-RestMethod -Uri $uri -TimeoutSec 10 -SkipHttpErrorCheck -StatusCodeVariable status
    if ($status -eq 404) { return $false }
    if ($status -ne 200) { throw "领域中心能力检查失败，HTTP $status，接口 $uri" }
    if ($response.code -ne 0) { throw "领域中心能力检查失败，业务码 $($response.code)，接口 $uri" }
    return $true
}

function Test-Specialty {
    param([string]$Base)

    $facets = Invoke-SpecialtyQuery $Base 'facets' @{}
    $search = Invoke-SpecialtyQuery $Base 'search' @{ limit = 2 }
    if (@($facets.industry).Count -gt 0) {
        $industry = Invoke-SpecialtyQuery $Base 'search' @{ limit = 2; industry = $facets.industry[0].value }
        if ($facets.industry[0].count -gt 0 -and $industry.total -le 0) { throw "领域中心行业筛选无结果，接口 $Base" }
    }
    if (@($search.items).Count -gt 0) {
        $keyword = Invoke-SpecialtyQuery $Base 'search' @{ limit = 2; query = $search.items[0].entry.title }
        if ($keyword.total -le 0) { throw "领域中心关键词检索无结果，接口 $Base" }
    }
    Write-Host "领域中心通过 $Base，行业 $(@($facets.industry).Count)，业务分类 $(@($facets.business).Count)，知识 $($search.total)"
}

try {
    if (!$IsWindows) { throw '本启动脚本适用于 Windows，请使用 PowerShell 7' }
    New-Item -ItemType Directory -Path $runDirectory -Force | Out-Null
    Write-Host "本次日志 $runDirectory"
    $lockPath = Join-Path $repository '.agent-runtime/local-services/start-company.lock'
    try {
        $startupLock = [System.IO.FileStream]::new($lockPath, [IO.FileMode]::OpenOrCreate,
            [IO.FileAccess]::ReadWrite, [IO.FileShare]::None, 4096, [IO.FileOptions]::DeleteOnClose)
    } catch {
        throw '已有公司环境启动流程正在执行，请等待其结束后重试'
    }
    $git = (Get-Command git.exe -ErrorAction Stop).Source
    $maven = (Get-Command mvn.cmd -ErrorAction Stop).Source
    $pnpmCommand = Get-Command pnpm.cmd -ErrorAction SilentlyContinue
    $pnpm = if ($pnpmCommand) { $pnpmCommand.Source } else {
        Join-Path (Split-Path (Get-Command node.exe -ErrorAction Stop).Source) 'node_modules/corepack/shims/pnpm.cmd'
    }
    if (!(Test-Path -LiteralPath $pnpm)) { throw '请安装 pnpm 11，或使用附带 Corepack 的 Node.js' }
    $env:PATH = (Split-Path $pnpm) + [IO.Path]::PathSeparator + $env:PATH
    $java = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin/java.exe' } else { (Get-Command java.exe -ErrorAction Stop).Source }
    $javaVersion = & $java -version 2>&1 | Out-String
    if ($LASTEXITCODE -ne 0 -or $javaVersion -notmatch 'version "17\.') { throw '请配置 JDK 17 的 JAVA_HOME' }

    if (!$SkipPull) {
        Invoke-BuildCommand $git @('pull', '--ff-only') $repository 'git-sync.log'
    }
    Stop-WorkspaceServices
    Invoke-BuildCommand $maven @('-pl', 'locode-platform-core', '-am', 'install', '-DskipTests', '-Dmaven.jar.forceCreation=true', '-B') $repository 'core-build.log'
    Invoke-BuildCommand $maven @('-f', 'locode-background-apis/pom.xml', 'package', '-DskipTests', '-Dmaven.jar.forceCreation=true', '-B') $repository 'api-build.log'
    Invoke-BuildCommand $pnpm @('install', '--frozen-lockfile') $webDirectory 'frontend-install.log'

    $apiArguments = @('-Dfile.encoding=UTF-8', '-jar', ('"' + $apiJar + '"'),
        '--spring.profiles.active=default', '--server.port=8080', '--platform.timed-tasks.flow-enabled=false')
    $api = Start-Process -FilePath $java -ArgumentList $apiArguments -WorkingDirectory $repository -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $runDirectory 'api.out.log') -RedirectStandardError (Join-Path $runDirectory 'api.err.log') -PassThru

    $webEnvironment = @{
        LOCODE_DEV_HOST = 'localhost'
        LOCODE_API_PORT = '8080'
        PREVIEW_PORT = '5173'
        APPLICATIONS_PORT = '8890'
        WEB_API_PORT = '3100'
        WEB_API_ORIGIN = 'http://localhost:3100'
    }
    $previousEnvironment = @{}
    try {
        foreach ($name in $webEnvironment.Keys) {
            $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
            [Environment]::SetEnvironmentVariable($name, $webEnvironment[$name], 'Process')
        }
        # pnpm run provides npm_execpath, including installations exposed through the Codex pnpm shim.
        $webCommand = "& '" + $pnpm.Replace("'", "''") + "' run preview:web -t localhost"
        $encodedCommand = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($webCommand))
        $web = Start-Process -FilePath (Join-Path $PSHOME 'pwsh.exe') -ArgumentList @('-NoProfile', '-EncodedCommand', $encodedCommand) `
            -WorkingDirectory $webDirectory -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runDirectory 'web.out.log') `
            -RedirectStandardError (Join-Path $runDirectory 'web.err.log') -PassThru
    } finally {
        foreach ($name in $previousEnvironment.Keys) {
            [Environment]::SetEnvironmentVariable($name, $previousEnvironment[$name], 'Process')
        }
    }
    Write-Host "已启动后端 PID=$($api.Id)，前端启动器 PID=$($web.Id)，等待接口就绪"
    Wait-JsonEndpoint 'http://localhost:8080/apis/sys/auth/loginConfig' 'code' 0
    Wait-JsonEndpoint 'http://localhost:3100/api/agent/health' 'ok' $true
    Wait-JsonEndpoint 'http://localhost:5173/apis/locode/sys/auth/loginConfig' 'code' 0
    Wait-JsonEndpoint 'http://localhost:8890/apis/locode/sys/auth/loginConfig' 'code' 0
    Wait-JsonEndpoint 'http://localhost:8890/locode2/agents/health' 'ok' $true
    $apiBase = 'http://localhost:8080/apis'
    if (Test-SpecialtyEnabled $apiBase) {
        Test-Specialty $apiBase
        Test-Specialty 'http://localhost:5173/apis/locode'
        Write-Host '知识分类 http://localhost:5173/specialty/categories'
        Write-Host '知识检索 http://localhost:5173/specialty/search'
    } else {
        Write-Host '当前 API 未启用领域中心，已跳过领域分类与检索验证。'
    }
    Write-Host '公司环境启动和验证完成，8080、3100、5173、8890 已就绪。工作流定时器已关闭。'
} catch {
    Write-Host "公司环境启动失败 $($_.Exception.Message)" -ForegroundColor Red
    Write-Host "请查看日志 $runDirectory"
    exit 1
} finally {
    if ($null -ne $startupLock) { $startupLock.Dispose() }
    $env:PATH = $previousPath
}
