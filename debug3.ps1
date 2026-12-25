$ErrorActionPreference = 'Stop'
$API_KEY = $env:GEMINI_API_KEY
if (-not $API_KEY) { throw "Set GEMINI_API_KEY first: $env:GEMINI_API_KEY = '...'" }

try {
    $response = Invoke-RestMethod -Uri "https://generativelanguage.googleapis.com/v1beta/models?key=$API_KEY" -Method Get
    $response.models | Select-Object name | ConvertTo-Json -Depth 10
} catch {
    $streamReader = [System.IO.StreamReader]::new($_.Exception.Response.GetResponseStream())
    $streamReader.ReadToEnd()
}
