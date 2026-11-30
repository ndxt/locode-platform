@echo off
setlocal
set "LOCODE_COMPANY_SCRIPT=%~dp0scripts\start-company.ps1"
set "LOCODE_COMPANY_SKIP_PULL="
if /i "%~1"=="-SkipPull" set "LOCODE_COMPANY_SKIP_PULL=1"
if not "%~1"=="" if /i not "%~1"=="-SkipPull" (
  echo Usage: start-company.cmd [-SkipPull]
  exit /b 2
)
powershell.exe -NoProfile -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$shell = Get-Command pwsh.exe -ErrorAction SilentlyContinue;" ^
  "$shellPath = if ($shell) { $shell.Source } else { Join-Path $env:ProgramFiles 'PowerShell/7/pwsh.exe' };" ^
  "if (!(Test-Path -LiteralPath $shellPath)) {" ^
  "  $runtime = Get-AppxPackage 'OpenAI.CodexPrimaryRuntime*' | Sort-Object Version -Descending | Select-Object -First 1;" ^
  "  if ($runtime) { $shellPath = Join-Path $runtime.InstallLocation 'dependencies/native/powershell/pwsh.exe' };" ^
  "};" ^
  "if (!(Test-Path -LiteralPath $shellPath)) { throw 'PowerShell 7 is required.' };" ^
  "$options = @(); if ($env:LOCODE_COMPANY_SKIP_PULL) { $options += '-SkipPull' };" ^
  "& $shellPath -NoProfile -File $env:LOCODE_COMPANY_SCRIPT @options; exit $LASTEXITCODE"
set "startup_result=%ERRORLEVEL%"
if not "%startup_result%"=="0" pause
exit /b %startup_result%
