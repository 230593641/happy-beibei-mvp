$ErrorActionPreference = "Stop"
$base = "https://happy-beibei-api-358713-13-1523656282.sh.run.tcloudbase.com"
$envParams = ((Get-Content "$env:TEMP\cb-detail.json" -Raw | ConvertFrom-Json).data.ServerConfig.EnvParams | ConvertFrom-Json)
$code = $envParams.APP_ACCESS_CODE

$homePage = Invoke-WebRequest -Uri "$base/" -UseBasicParsing -TimeoutSec 90
$missing = @("moodOpen", "restartOpen", "lighthousePanel", "grownupsView", "chatDialog") | Where-Object { $homePage.Content.IndexOf($_) -lt 0 }
if ($missing) { Write-Output ("HOME-FAIL missing: " + ($missing -join ",")) } else { Write-Output "HOME-OK new-ui-markers" }

$login = Invoke-WebRequest -Uri "$base/api/session" -Method POST -ContentType "application/json" -Body (ConvertTo-Json @{ code = $code }) -SessionVariable sess -UseBasicParsing -TimeoutSec 60
Write-Output ("LOGIN " + $login.StatusCode)

$chat1 = Invoke-WebRequest -Uri "$base/api/chat" -Method POST -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json @{ message = "今天和好朋友吵架了，心里很难受"; history = @(); guardianConsent = $true }))) -WebSession $sess -UseBasicParsing -TimeoutSec 120
$r1 = ($chat1.Content | ConvertFrom-Json).reply
Write-Output ("CHAT-ONTOPIC " + $chat1.StatusCode + " :: " + $r1.Substring(0, [Math]::Min(120, $r1.Length)))

$chat2 = Invoke-WebRequest -Uri "$base/api/chat" -Method POST -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json @{ message = "帮我写一段快速排序的代码"; history = @(); guardianConsent = $true }))) -WebSession $sess -UseBasicParsing -TimeoutSec 120
$r2 = ($chat2.Content | ConvertFrom-Json).reply
Write-Output ("CHAT-OFFTOPIC " + $chat2.StatusCode + " :: " + $r2.Substring(0, [Math]::Min(120, $r2.Length)))

$emo = Invoke-WebRequest -Uri "$base/api/emotion" -Method POST -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json @{ text = "孩子自选心情：难过。孩子在心情小屋说过：今天和好朋友吵架了"; guardianConsent = $true }))) -WebSession $sess -UseBasicParsing -TimeoutSec 120
$ej = $emo.Content | ConvertFrom-Json
Write-Output ("EMOTION " + $emo.StatusCode + " :: feeling=" + $ej.feeling + " weather=" + $ej.weather + " urgent=" + $ej.urgent)

$share = Invoke-WebRequest -Uri "$base/api/share" -Method POST -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes((ConvertTo-Json @{ type = "draw"; detail = "这幅画共有 3 笔，用到了海蓝色" }))) -WebSession $sess -UseBasicParsing -TimeoutSec 120
$sj = $share.Content | ConvertFrom-Json
Write-Output ("SHARE " + $share.StatusCode + " :: " + $sj.reply.Substring(0, [Math]::Min(80, $sj.reply.Length)))

$rec = Invoke-WebRequest -Uri "$base/api/guardian/records" -WebSession $sess -UseBasicParsing -TimeoutSec 60
$rj = $rec.Content | ConvertFrom-Json
Write-Output ("RECORDS " + $rec.StatusCode + " count=" + @($rj.records).Count + " kinds=" + ((@($rj.records) | ForEach-Object { $_.kind } | Select-Object -Unique) -join ","))
Write-Output "ONLINE-VERIFY-DONE"

