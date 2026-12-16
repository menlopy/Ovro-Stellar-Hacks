#!/usr/bin/env bash
set -euo pipefail

# Build, deploy, and initialize OVRO Soroban contract on Stellar Testnet
# Prerequisites: rustc + wasm32-unknown-unknown target + stellar-cli

cd "$(dirname "$0")/.."

echo "[OVRO] Building Soroban WASM contract..."
stellar contract build

WASM_PATH="target/wasm32-unknown-unknown/release/ovro_protocol.wasm"

if ! stellar keys address ovro-deployer >/dev/null 2>&1; then
  echo "[OVRO] Generating and funding Stellar Testnet deployer identity..."
  stellar keys generate --global ovro-deployer --network testnet --fund
fi

DEPLOYER_PUBKEY=$(stellar keys address ovro-deployer)
echo "[OVRO] Deployer Public Key: $DEPLOYER_PUBKEY"

echo "[OVRO] Deploying ovro_protocol.wasm to Stellar Testnet..."
CONTRACT_ID=$(stellar contract deploy \
  --wasm "$WASM_PATH" \
  --source ovro-deployer \
  --network testnet)

USDC_ISSUER="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
USDC_SAC_ID=$(stellar contract id asset --asset "USDC:$USDC_ISSUER" --network testnet)

echo "[OVRO] Initializing OvroProtocolContract (commission = 1200 bps / 12%)..."
stellar contract invoke \
  --id "$CONTRACT_ID" \
  --source ovro-deployer \
  --network testnet \
  -- initialize \
  --admin "$DEPLOYER_PUBKEY" \
  --treasury "$DEPLOYER_PUBKEY" \
  --usdc_token "$USDC_SAC_ID" \
  --commission_bps 1200

echo ""
echo "=========================================================="
echo "[OVRO] Stellar Testnet Deployment Complete!"
echo "SOROBAN_CONTRACT_ID=$CONTRACT_ID"
echo "NEXT_PUBLIC_SOROBAN_CONTRACT_ID=$CONTRACT_ID"
echo "STELLAR_USDC_SAC_ID=$USDC_SAC_ID"
echo "STELLAR_TREASURY_PUBLIC_KEY=$DEPLOYER_PUBKEY"
echo "Explorer: https://stellar.expert/explorer/testnet/contract/$CONTRACT_ID"
echo "=========================================================="
