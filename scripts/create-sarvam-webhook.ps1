<#
  Creates the signed campaign webhook in Sarvam and prints its ID and signing secret.

  Sarvam returns the signing secret ONLY in this create response (the dashboard never shows it),
  so run this once, copy both values into the Render dashboard (Environment), then close the window.

    powershell -ExecutionPolicy Bypass -File scripts\create-sarvam-webhook.ps1 -AppBaseUrl https://<service>.onrender.com

  API: POST https://apps.sarvam.ai/api/scheduling/v1/orgs/{org}/workspaces/{ws}/webhooks
  (docs.sarvam.ai/voice-agents/api/webhook-configs/create)
#>
param(
  # Public HTTPS address of the app, without a trailing slash (Render: https://<service>.onrender.com).
  [Parameter(Mandatory = $true)][string]$AppBaseUrl
)
$ErrorActionPreference = 'Stop'

$org = '01a1dda7-6239-747d-b929-42d2c2d4f0ff'
$workspace = '01a1dda7-6243-7b44-9961-f4d61b1c8d52'
$url = "$($AppBaseUrl.TrimEnd('/'))/api/webhooks/sarvam/campaign"
if (-not $url.StartsWith('https://')) { throw 'AppBaseUrl must start with https://' }

$secure = Read-Host 'Paste your Sarvam Voice Agents API key (input hidden)' -AsSecureString
$key = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))

$body = @{ name = 'Netcreators Voice campaigns signed'; url = $url } | ConvertTo-Json
$res = Invoke-RestMethod -Method Post `
  -Uri "https://apps.sarvam.ai/api/scheduling/v1/orgs/$org/workspaces/$workspace/webhooks" `
  -Headers @{ 'X-API-Key' = $key } -ContentType 'application/json' -Body $body

Write-Host ''
Write-Host "Created for $url" -ForegroundColor Green
Write-Host 'Put these in Render (service -> Environment), then close this window:' -ForegroundColor Green
Write-Host "  SARVAM_WEBHOOK_ID             = $($res.webhook_id)"
Write-Host "  SARVAM_WEBHOOK_SIGNING_SECRET = $($res.signing_secret)   (mark as secret)"
Write-Host ''
Write-Host 'The secret is not shown again. If you lose it, create a new webhook and delete this one.' -ForegroundColor Yellow
