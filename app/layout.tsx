import type { Metadata } from "next";
import Link from "next/link";
import { RoleToggle } from "@/components/role/RoleToggle";
import { StartOverLink } from "@/components/role/StartOverLink";
import "./globals.css";

export const metadata: Metadata = {
  title: "MietProof | Fair deposit settlement",
  description: "Document an Austrian apartment handover and deposit settlement.",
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
