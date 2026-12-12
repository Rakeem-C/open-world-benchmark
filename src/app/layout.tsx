import type { Metadata } from "next";
import { OperationsFrame } from "../components/operations-frame";
import "./globals.css";
import "./operations.css";

export const metadata: Metadata = {
  title: "Open World Bench — CRM workflow evaluation",
  description:
    "Replay CRM tasks from operator request to verified record changes, then explore the separate CRM engineering benchmark.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <OperationsFrame>{children}</OperationsFrame>
      </body>
    </html>
  );
}
