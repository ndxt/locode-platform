#requires -Version 7.0
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Url,
    [string]$ApplicationId = 'net.locode.mobileshell',
    [string]$AppName,
    [string]$VersionName,
    [int]$VersionCode,
    [string]$OutputDir,
    [string]$Keystore,
    [string]$StorePassword,
    [string]$KeyAlias,
    [string]$KeyPassword,
    [string]$ApiUrl,
    [string]$H5Url,
    [string]$RuntimeApplicationId,
    [string]$EntryPageId,
    [string]$Architectures
)
$ErrorActionPreference = 'Stop'
# Forward values as process environment, including secrets, never as shell command text.
$mapping = @{
    Url = 'MOBILE_SHELL_URL'; ApplicationId = 'MOBILE_SHELL_APPLICATION_ID'
    AppName = 'MOBILE_SHELL_APP_NAME'; VersionName = 'MOBILE_SHELL_VERSION_NAME'
    VersionCode = 'MOBILE_SHELL_VERSION_CODE'; OutputDir = 'MOBILE_SHELL_OUTPUT_DIR'
    Keystore = 'MOBILE_SHELL_STORE_FILE'; StorePassword = 'MOBILE_SHELL_STORE_PASSWORD'
    KeyAlias = 'MOBILE_SHELL_KEY_ALIAS'; KeyPassword = 'MOBILE_SHELL_KEY_PASSWORD'
    ApiUrl = 'MOBILE_SHELL_API_URL'; H5Url = 'MOBILE_SHELL_H5_URL'
    RuntimeApplicationId = 'MOBILE_SHELL_RUNTIME_APPLICATION_ID'
    EntryPageId = 'MOBILE_SHELL_ENTRY_PAGE_ID'; Architectures = 'MOBILE_SHELL_ARCHITECTURES'
}
$previous = @{}
try {
    foreach ($name in $PSBoundParameters.Keys) {
        if (!$mapping.ContainsKey($name)) { continue }
        $envName = $mapping[$name]
        $previous[$envName] = [Environment]::GetEnvironmentVariable($envName, 'Process')
        [Environment]::SetEnvironmentVariable($envName, [string]$PSBoundParameters[$name], 'Process')
    }
    & node (Join-Path $PSScriptRoot 'build-apk.mjs')
    if ($LASTEXITCODE -ne 0) { throw "APK 构建失败，退出码：$LASTEXITCODE" }
} finally {
    foreach ($name in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($name, $previous[$name], 'Process')
    }
}
