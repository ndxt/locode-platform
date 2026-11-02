param([switch]$ReuseBuiltDependencies)
$ErrorActionPreference = 'Stop'
$nativeRoot = (Resolve-Path (Join-Path $PSScriptRoot '../..')).Path
$originalDirectory = Get-Location
try {
    Set-Location $nativeRoot
    $taskTemp = Join-Path $nativeRoot '.native-build-temp'
    New-Item -ItemType Directory -Path $taskTemp -Force | Out-Null
    $env:TEMP = $taskTemp
    $env:TMP = $taskTemp
    $env:NODE_OPTIONS = '--max-old-space-size=8192'
    $env:VITE_PREVIEW_PUBLIC_BASE = '/locode2/'
    $env:VITE_APPLICATIONS_PUBLIC_BASE = '/locode2/applications/'
    $env:VITE_LOCODE_API_PREFIX = '/locode2/api'
    $env:VITE_LOCODE_AGENT_PREFIX = '/locode2/agents'
    $env:VITE_DOCUMENTS_URL = '/documents/'
    $env:VITE_DOCUMENTS_PUBLIC_BASE = '/documents/'
    $env:VITEPRESS_BASE = '/documents/'
    $env:VITE_LOCODE_IDE_URL = '/locode2/'
    if ($ReuseBuiltDependencies) {
        foreach ($target in '@shenbi/applications', '@shenbi/preview', '@local/claude-code-agent-web-api') {
            & pnpm --filter $target run build
            if ($LASTEXITCODE -ne 0) { throw "Build failed: $target" }
        }
    } else {
        & pnpm install --frozen-lockfile
        if ($LASTEXITCODE -ne 0) { throw 'Frozen dependency installation failed' }
        & pnpm --workspace-concurrency=2 --filter '@shenbi/applications...' --filter '@shenbi/preview...' --filter '@local/claude-code-agent-web-api...' run build
        if ($LASTEXITCODE -ne 0) { throw 'Native frontend dependency build failed' }
    }
    & pnpm --filter '@shenbi/documents' run build
    if ($LASTEXITCODE -ne 0) { throw 'Documentation build failed' }
} finally {
    Set-Location $originalDirectory
}
