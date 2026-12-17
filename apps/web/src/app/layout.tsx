import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { StellarWalletProvider } from "@/lib/stellar-wallet";

export const metadata: Metadata = {
  title: "OVRO — The People's Data Economy",
  description:
    "Your Data. Your Terms. Your Earnings. Decentralized personal data licensing, privacy-preserving compute, and Stellar settlement.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Outfit:wght@400;500;600&family=Space+Grotesk:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-obsidian font-sans text-offwhite antialiased">
        <AuthProvider>
          <StellarWalletProvider>{children}</StellarWalletProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
