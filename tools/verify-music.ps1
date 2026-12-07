$ErrorActionPreference = "Continue"
$base = "https://happy-beibei-api-358713-13-1523656282.sh.run.tcloudbase.com"
$envParams = ((Get-Content "$env:TEMP\cb-detail.json" -Raw | ConvertFrom-Json).data.ServerConfig.EnvParams | ConvertFrom-Json)
$code = $envParams.APP_ACCESS_CODE
$sess = $null
for ($i = 1; $i -le 20; $i++) {
  try {
    $login = Invoke-WebRequest -Uri "$base/api/session" -Method POST -ContentType "application/json" -Body (ConvertTo-Json @{ code = $code }) -SessionVariable sess -UseBasicParsing -TimeoutSec 60
    Write-Output ("LOGIN-OK on attempt " + $i)
    break
  } catch {
    $status = 0
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode.value__ }
    Write-Output ("attempt " + $i + " status=" + $status + ", waiting 60s")
    Start-Sleep -Seconds 60
  }
}
if (-not $sess) { Write-Output "STILL-LOCKED"; exit 1 }
foreach ($kw in @("%E5%91%A8%E6%9D%B0%E4%BC%A6", "%E8%88%92%E7%BC%93%E7%9A%84%E6%AD%8C")) {
  try {
    $music = Invoke-WebRequest -Uri ("$base/api/music/search?keywords=" + $kw) -WebSession $sess -UseBasicParsing -TimeoutSec 40
    $j = $music.Content | ConvertFrom-Json
    $songs = @($j.result.songs)
    $names = ($songs | Select-Object -First 3 | ForEach-Object { $_.name }) -join " / "
    Write-Output ("SEARCH " + $kw + " status=" + $music.StatusCode + " code=" + $j.code + " songs=" + $songs.Count + " first=" + $names)
  } catch {
    $body = ""
    if ($_.ErrorDetails) { $body = $_.ErrorDetails.Message }
    Write-Output ("SEARCH-FAIL " + $kw + " " + $_.Exception.Message + " :: " + $body.Substring(0, [Math]::Min(300, $body.Length)))
  }
}
Write-Output "MUSIC-VERIFY-DONE"

