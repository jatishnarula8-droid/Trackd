$ErrorActionPreference = 'Stop'
$API_KEY="AIzaSyC-a5ch9mJYfBC_-6Tagir_FUMgqvfyf78"

$body = @{
    contents = @(
        @{
            parts = @(
                @{
                    text = "Hello"
                }
            )
        }
    )
}

try {
    $response = Invoke-RestMethod -Uri "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=$API_KEY" -Method Post -Body ($body | ConvertTo-Json -Depth 10) -ContentType "application/json"
    $response | ConvertTo-Json -Depth 10
} catch {
    $streamReader = [System.IO.StreamReader]::new($_.Exception.Response.GetResponseStream())
    $streamReader.ReadToEnd()
}
