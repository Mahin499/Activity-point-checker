$ErrorActionPreference="Stop"
$PSNativeCommandUseErrorActionPreference=$true
$project=appwrite project get --raw | ConvertFrom-Json
if ($env:NEXT_PUBLIC_APPWRITE_PROJECT_ID -and $project.'$id' -ne $env:NEXT_PUBLIC_APPWRITE_PROJECT_ID) {throw "Check the linked Appwrite project"}
$existing=appwrite tablesdb list-tables --database-id pointup --raw | ConvertFrom-Json
foreach ($name in 'faculty','sfa_codes','assignments','rosters','verifications','verification_history','sfa_inbox','sfa_audit','faculty_applications','faculty_ids') {
 $found=$existing.tables | Where-Object {$_.'$id' -eq $name}
 if (!$found) {
  $found=appwrite tablesdb create-table --database-id pointup --table-id $name --name $name --columns '{"key":"payload","type":"longtext","required":true}' --raw | ConvertFrom-Json
 }
 if ($found.'$permissions'.Count -gt 0 -or $found.rowSecurity -eq $true -or 'payload' -notin $found.columns.key) {throw "Review existing table $name"}
 Write-Output "$name server only"
}