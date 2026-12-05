$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$envPath = Join-Path $projectRoot ".env"

$chatModel = (Read-Host "火山引擎聊天 Endpoint ID").Trim()
$imageModel = (Read-Host "火山引擎 Seedream 生图 Endpoint ID").Trim()
if ([string]::IsNullOrWhiteSpace($chatModel) -or [string]::IsNullOrWhiteSpace($imageModel)) {
  throw "Endpoint ID 不能为空；请从火山引擎控制台复制后重试。"
}

$secureApiKey = Read-Host "轮换后的 ARK API Key（隐藏输入）" -AsSecureString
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
  Write-Host "本机 .env 已更新；密钥未回显，也不会进入 Git。"
} finally {
  if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
  if ($secureApiKey) { $secureApiKey.Dispose() }
  $apiKey = $null
}
