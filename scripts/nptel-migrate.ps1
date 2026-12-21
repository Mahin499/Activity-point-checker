$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
$project=appwrite project get --raw | ConvertFrom-Json
if ($env:NEXT_PUBLIC_APPWRITE_PROJECT_ID -and $project.'$id' -ne $env:NEXT_PUBLIC_APPWRITE_PROJECT_ID) {throw "Check the linked Appwrite project"}
$existing=appwrite tablesdb list-tables --database-id pointup --raw | ConvertFrom-Json
foreach ($name in 'nptel_courses','nptel_recommendations','nptel_bookmarks','nptel_tracking','nptel_sync_logs','nptel_reminders') {
 $found=$existing.tables | Where-Object {$_.'$id' -eq $name}
 if (!$found) {
  $found=appwrite tablesdb create-table --database-id pointup --table-id $name --name $name --raw | ConvertFrom-Json
 }
 if ('payload' -notin $found.columns.key) {
  appwrite tablesdb create-longtext-column --database-id pointup --table-id $name --key payload --required true --raw | Out-Null
  $found=appwrite tablesdb get-table --database-id pointup --table-id $name --raw | ConvertFrom-Json
 }
 if ($found.'$permissions'.Count -gt 0 -or $found.rowSecurity -eq $true -or 'payload' -notin $found.columns.key) {throw "Review existing table $name"}
 Write-Output "$name server only"
}
