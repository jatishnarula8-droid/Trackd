$ErrorActionPreference = 'Stop'
$API_KEY="AIzaSyC-a5ch9mJYfBC_-6Tagir_FUMgqvfyf78"

try {
    $response = Invoke-RestMethod -Uri "https://generativelanguage.googleapis.com/v1beta/models?key=$API_KEY" -Method Get
    $response.models | Select-Object name | ConvertTo-Json -Depth 10
} catch {
    $streamReader = [System.IO.StreamReader]::new($_.Exception.Response.GetResponseStream())
    $streamReader.ReadToEnd()
}
