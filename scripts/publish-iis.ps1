param(
    [string]$HostOpsRepo = 'C:/Users/kocmo/Documents/ChatGPT/cheap_API',
    [string]$Version = ''
)
$ErrorActionPreference = 'Stop'
$calculatorRepo = Split-Path -Parent $PSScriptRoot
$publishArgs = @('-m', 'scripts.publish_iis', '--repo', $calculatorRepo)
if ($Version) { $publishArgs += @('--version', $Version) }
Push-Location -LiteralPath $HostOpsRepo
try {
    & python @publishArgs
    if ($LASTEXITCODE -ne 0) { throw 'Dual publication failed. Check both destinations before reporting success.' }
} finally {
    Pop-Location
}
