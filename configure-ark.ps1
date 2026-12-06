$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$envPath = Join-Path $projectRoot ".env"

$chatModel = "doubao-seed-2-1-pro-260915"
$imageModel = "doubao-seedream-5-5-261028"

$secureApiKey = Read-Host "ARK API Key（隐藏输入；建议使用已轮换的新 Key）" -AsSecureString
if ($secureApiKey.Length -eq 0) { throw "API Key 不能为空。" }

$pointer = [IntPtr]::Zero
$apiKey = $null
try {
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureApiKey)
  $apiKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  $preserved = @()
  if (Test-Path -LiteralPath $envPath) {
    $preserved = Get-Content -LiteralPath $envPath | Where-Object { $_ -notmatch '^\s*(ARK_BASE_URL|ARK_API_KEY|ARK_CHAT_MODEL|ARK_IMAGE_MODEL|ARK_IMAGE_SIZE)=' }
  }
  $settings = @(
    "ARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3"
    "ARK_API_KEY=$apiKey"
    "ARK_CHAT_MODEL=$chatModel"
    "ARK_IMAGE_MODEL=$imageModel"
    "ARK_IMAGE_SIZE=2K"
  ) + $preserved
  [IO.File]::WriteAllText($envPath, ($settings -join [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
  Write-Host "本机 .env 已更新，聊天模型与 Seedream 已设为当前公开模型 ID；密钥未回显，也不会进入 Git。"
} finally {
  if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
  if ($secureApiKey) { $secureApiKey.Dispose() }
  $apiKey = $null
}
