# FamilyVault Phase 1 — Verification Runner (Windows PowerShell)
$ErrorActionPreference = "Continue"

Write-Host "=== 1. Docker Compose & PostgreSQL ==="
docker compose -f d:\FamilyVault\infrastructure\docker-compose.yml --env-file d:\FamilyVault\.env config -q
docker compose -f d:\FamilyVault\infrastructure\docker-compose.yml --env-file d:\FamilyVault\.env ps

Write-Host "`n=== 2. Backend Typecheck, Lint, Unit Tests, Build ==="
Set-Location d:\FamilyVault\apps\backend
npm run typecheck
npm run lint
npm test
npm run build

Write-Host "`n=== 3. Soroban Contract Tests & Build ==="
Set-Location d:\FamilyVault\blockchain\contracts
cargo test
stellar contract build

Write-Host "`n=== 4. Flutter Format, Analyze, Test, Debug APK ==="
Set-Location d:\FamilyVault\apps\mobile
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
flutter build apk --debug

