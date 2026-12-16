"use client";

import React, { createContext, useContext, useRef, useState } from "react";
import { useAuth } from "./auth-context";

interface StellarWalletContextValue {
  connectedAddress: string | null;
  walletName: string | null;
  connecting: boolean;
  error: string | null;
  connectWallet: () => Promise<string | null>;
  disconnectWallet: () => Promise<void>;
  signTransactionXdr: (xdr: string, networkPassphrase: string) => Promise<string>;
}

const StellarWalletContext = createContext<StellarWalletContextValue | undefined>(
  undefined
);

export function StellarWalletProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, updateWalletAddress } = useAuth();
  const [connectedAddress, setConnectedAddress] = useState<string | null>(null);
  const [walletName, setWalletName] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Lazily initialized on browser client only (avoids SSR window errors)
  const kitRef = useRef<any>(null);

  const effectiveAddress = connectedAddress || user?.stellarPublicKey || null;

  async function ensureKit() {
    if (kitRef.current) return kitRef.current;
    const mod = await import("@creit.tech/stellar-wallets-kit");
    // Load only lightweight native Stellar wallets (skips heavy WalletConnect/Ledger/Trezor bundles)
    const kit = new mod.StellarWalletsKit({
      network: mod.WalletNetwork.TESTNET,
      selectedWalletId: mod.FREIGHTER_ID,
      modules: [
        new mod.FreighterModule(),
        new mod.xBullModule(),
        new mod.AlbedoModule(),
        new mod.LobstrModule(),
      ],
    });
    kitRef.current = kit;
    return kit;
  }

  const connectWallet = async (): Promise<string | null> => {
    setConnecting(true);
    setError(null);
    try {
      const kit = await ensureKit();
      return await new Promise<string | null>((resolve, reject) => {
        kit.openModal({
          onWalletSelected: async (option: { id: string; name: string }) => {
            try {
              kit.setWallet(option.id);
              const { address } = await kit.getAddress();
              setConnectedAddress(address);
              setWalletName(option.name);
              if (user) {
                await updateWalletAddress(address);
              }
              resolve(address);
            } catch (err) {
              const message =
                err instanceof Error
                  ? err.message
                  : "Wallet connection was declined or wallet extension is not installed.";
              setError(message);
              reject(err);
            } finally {
              setConnecting(false);
            }
          },
          onClosed: () => {
            setConnecting(false);
            resolve(null);
          },
        });
      });
    } catch (err) {
      setConnecting(false);
      const message =
        err instanceof Error
          ? err.message
          : "Unable to initialize Stellar Wallets Kit";
      setError(message);
      return null;
    }
  };

  const disconnectWallet = async () => {
    setConnectedAddress(null);
    setWalletName(null);
    setError(null);
    if (user) {
      await updateWalletAddress(null);
    }
  };

  const signTransactionXdr = async (
    xdr: string,
    networkPassphrase: string
  ): Promise<string> => {
    const kit = await ensureKit();
    if (!effectiveAddress) {
      throw new Error(
        "No Stellar wallet connected. Please connect Freighter, xBull, Albedo, or another supported Stellar wallet first."
      );
    }
    const { signedTxXdr } = await kit.signTransaction(xdr, {
      address: effectiveAddress,
      networkPassphrase,
    });
    return signedTxXdr;
  };

  return (
    <StellarWalletContext.Provider
      value={{
        connectedAddress: effectiveAddress,
        walletName,
        connecting,
        error,
        connectWallet,
        disconnectWallet,
        signTransactionXdr,
      }}
    >
      {children}
    </StellarWalletContext.Provider>
  );
}

export function useStellarWallet() {
  const ctx = useContext(StellarWalletContext);
  if (!ctx) {
    throw new Error("useStellarWallet must be used inside StellarWalletProvider");
  }
  return ctx;
}
