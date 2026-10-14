param([Parameter(Mandatory = $true)][string]$EnvironmentFile)
$ErrorActionPreference = 'Stop'
$fixtureRoot = $PSScriptRoot
$repositoryRoot = [System.IO.Path]::GetFullPath((Join-Path $fixtureRoot '../../../../../..'))
$rootStore = Join-Path $repositoryRoot 'locode-www/node_modules/.pnpm'
$installedLoaders = @(Get-ChildItem -LiteralPath $rootStore -Directory -Filter 'tsx@*' | ForEach-Object {
  $loaderPath = Join-Path $_.FullName 'node_modules/tsx/dist/cli.mjs'
  if (Test-Path -LiteralPath $loaderPath -PathType Leaf) { $loaderPath }
})
if ($installedLoaders.Count -ne 1) { throw 'T01_LOADER_REQUIRED：先在 locode-www 根目录完成 frozen install，再确认唯一的 root-installed tsx。' }
$environmentPath = (Resolve-Path -LiteralPath $EnvironmentFile).Path
$configuration = Get-Content -LiteralPath $environmentPath -Raw | ConvertFrom-Json
if ($configuration.sourceConfirmed -ne $true) { throw 'T01_SOURCE_UNCONFIRMED：必须先确认实际 TestDB 项目来源。' }
$secureCredential = Read-Host '输入已有 Locode 会话/Bearer 凭据（此操作仅盘点，不写数据库）' -AsSecureString
$credentialPointer = [IntPtr]::Zero
$plainCredential = $null
try {
  $credentialPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureCredential)
  $plainCredential = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($credentialPointer)
  $plainCredential | & node $installedLoaders[0] (Join-Path $fixtureRoot 'inspect-live.ts') --environment $environmentPath
  if ($LASTEXITCODE -ne 0) { throw "T01_INSPECTION_FAILED：退出码 $LASTEXITCODE；未进行创建或发布。" }
} finally {
  $plainCredential = $null
  if ($credentialPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($credentialPointer) }
  $secureCredential.Dispose()
}
