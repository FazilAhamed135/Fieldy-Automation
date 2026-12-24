# .\Contact.ps1 lists tests. -RunProduction creates and edits live records.
param([switch]$RunProduction)

$settings = @{
    FIELDY_ENV = 'production'
    FIELDY_BROWSER = 'chrome'
    FIELDY_SMOKE_MODE = 'all'
    FIELDY_MODULES = $null
    FIELDY_ALLOW_PRODUCTION_WRITES = 'no'
}
$previous = @{}
Push-Location -LiteralPath $PSScriptRoot
try {
    foreach ($key in $settings.Keys) {
        $previous[$key] = [Environment]::GetEnvironmentVariable($key)
        [Environment]::SetEnvironmentVariable($key, $settings[$key])
    }
    if (!$RunProduction) {
        npm.cmd test -- tests/Contact.spec.js --list
        exit $LASTEXITCODE
    }

    try {
        $env:FIELDY_ALLOW_PRODUCTION_WRITES = 'yes'
        npm.cmd test -- tests/Contact.spec.js --headed
        $result = $LASTEXITCODE
    } finally {
        $env:FIELDY_ALLOW_PRODUCTION_WRITES = 'no'
    }
    npm.cmd run allure:report
    if ($result -eq 0) { $result = $LASTEXITCODE }
    exit $result
} finally {
    foreach ($key in $previous.Keys) {
        [Environment]::SetEnvironmentVariable($key, $previous[$key])
    }
    Pop-Location
}