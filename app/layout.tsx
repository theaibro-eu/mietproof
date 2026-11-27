import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { RoleToggle } from "@/components/role/RoleToggle";
import { StartOverLink } from "@/components/role/StartOverLink";
import "./globals.css";

export const metadata: Metadata = {
  title: "MietProof | Fair deposit settlement",
  description: "Document an Austrian apartment handover and deposit settlement.",
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
  appleWebApp: { capable: true, title: "MietProof", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#245c4b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <header className="site-header">
          <Link className="wordmark" href="/" aria-label="MietProof home">
            Miet<span>Proof</span>
          </Link>
          <div className="header-actions">
            <RoleToggle />
            <StartOverLink />
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
