# Build, deploy, and initialize OVRO Soroban contract on Stellar Testnet (PowerShell)
# Prerequisites: Rust (rustup target add wasm32-unknown-unknown) + stellar-cli

$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "[OVRO] Building Soroban WASM contract..."
stellar contract build

$WasmPath = "target\wasm32-unknown-unknown\release\ovro_protocol.wasm"

$existingKey = $null
try { $existingKey = stellar keys address ovro-deployer 2>$null } catch {}
if (-not $existingKey) {
  Write-Host "[OVRO] Generating and funding Stellar Testnet deployer keypair..."
  stellar keys generate --global ovro-deployer --network testnet --fund
}

$DeployerPubKey = (stellar keys address ovro-deployer).Trim()
Write-Host "[OVRO] Deployer Public Key: $DeployerPubKey"

Write-Host "[OVRO] Deploying ovro_protocol.wasm to Stellar Testnet..."
$ContractId = (stellar contract deploy --wasm $WasmPath --source ovro-deployer --network testnet).Trim()

# Resolve or deploy Stellar Testnet Circle USDC Soroban Asset Contract (SAC)
$UsdcIssuer = "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
Write-Host "[OVRO] Resolving Testnet USDC SAC ID..."
$UsdcSacId = (stellar contract id asset --asset "USDC:$UsdcIssuer" --network testnet).Trim()

Write-Host "[OVRO] Initializing OvroProtocolContract (commission = 1200 bps / 12%)..."
stellar contract invoke `
  --id $ContractId `
  --source ovro-deployer `
  --network testnet `
  -- initialize `
  --admin $DeployerPubKey `
  --treasury $DeployerPubKey `
  --usdc_token $UsdcSacId `
  --commission_bps 1200

Write-Host ""
Write-Host "=========================================================="
Write-Host "[OVRO] Stellar Testnet Deployment Complete!"
Write-Host "SOROBAN_CONTRACT_ID=$ContractId"
Write-Host "NEXT_PUBLIC_SOROBAN_CONTRACT_ID=$ContractId"
Write-Host "STELLAR_USDC_SAC_ID=$UsdcSacId"
Write-Host "STELLAR_TREASURY_PUBLIC_KEY=$DeployerPubKey"
Write-Host "Explorer: https://stellar.expert/explorer/testnet/contract/$ContractId"
Write-Host "=========================================================="
