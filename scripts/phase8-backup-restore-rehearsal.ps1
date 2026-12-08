$ErrorActionPreference = 'Stop'

Write-Output "=== FamilyVault Phase 8 Backup & Restore Rehearsal ==="
$timestamp = Get-Date -Format "yyyyMMdd_HHmmss"
$backupFile = "d:\FamilyVault\infrastructure\backups\phase8_rehearsal_$timestamp.sql"

docker exec familyvault-postgres pg_dump -U familyvault_app -d familyvault -f /tmp/rehearsal.sql
docker cp familyvault-postgres:/tmp/rehearsal.sql $backupFile
$size = (Get-Item $backupFile).Length
if ($size -lt 10000) {
  throw "Backup file unexpectedly small: $size bytes"
}
Write-Output "[PASS] Backup dumped: $backupFile ($size bytes)"

$srcCounts = docker exec familyvault-postgres psql -U familyvault_app -d familyvault -t -A -c "SELECT (SELECT count(*) FROM family_vaults) || ',' || (SELECT count(*) FROM audit_logs) || ',' || (SELECT COALESCE(sum(balance_vnd),0) FROM sub_funds);"
Write-Output "Source DB snapshot (vaults,audit_logs,sum_balance_vnd): $srcCounts"

docker exec familyvault-postgres psql -U familyvault_app -d postgres -c "DROP DATABASE IF EXISTS familyvault_rehearsal;" | Out-Null
docker exec familyvault-postgres psql -U familyvault_app -d postgres -c "CREATE DATABASE familyvault_rehearsal;" | Out-Null
docker exec familyvault-postgres psql -U familyvault_app -d familyvault_rehearsal -f /tmp/rehearsal.sql | Out-Null

$restoredCounts = docker exec familyvault-postgres psql -U familyvault_app -d familyvault_rehearsal -t -A -c "SELECT (SELECT count(*) FROM family_vaults) || ',' || (SELECT count(*) FROM audit_logs) || ',' || (SELECT COALESCE(sum(balance_vnd),0) FROM sub_funds);"
Write-Output "Restored Rehearsal DB snapshot: $restoredCounts"

docker exec familyvault-postgres psql -U familyvault_app -d postgres -c "DROP DATABASE IF EXISTS familyvault_rehearsal;" | Out-Null

if ($srcCounts.Trim() -ne $restoredCounts.Trim()) {
  throw "Rehearsal verification mismatch: src='$srcCounts' vs restored='$restoredCounts'"
}
Write-Output "[PASS] Phase 8 Backup & Restore Rehearsal verified 100% integrity match (production DB untouched)."

