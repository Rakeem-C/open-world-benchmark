import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
export const metadata: Metadata = {
  title: "Open World Bench — CRM engineering evaluation",
  description:
    "An open engineering evaluation platform: real tasks, observable outcomes, deterministic scoring.",
};
const links = [
  ["/", "CRM workflows"],
  ["/leaderboard", "Leaderboard"],
  ["/compare", "Compare"],
  ["/benchmarks/open-world-0-1", "Benchmark"],
  ["/browser", "Browser"],
  ["/orchestration", "Orchestration"],
  ["/copy", "Copy preference"],
  ["/methodology", "Methodology"],
  ["/registry", "Registry"],
];
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <header>
          <Link href="/" className="brand">
            <span className="brand-mark">OW</span> BENCH
            <span className="alpha">0.1 ALPHA</span>
          </Link>
          <span className="private">● Public demo data</span>
        </header>
        <div className="shell">
          <aside>
            <div className="nav-label">EVALUATE</div>
            <nav>
              {links.map(([href, label]) => (
                <Link key={href} href={href}>
                  {label}
                  <span>↗</span>
                </Link>
              ))}
            </nav>
            <div className="sidebar-note">
              CRM outcomes.
              <br />
              Measured with evidence.
            </div>
          </aside>
          <main id="main">
            <div className="demo-banner">
              <span>DEMO DATA</span> Synthetic results for interface
              calibration. No model performance claims.
            </div>
            {children}
            <footer>
              Open World Bench 0.1 · Scoring v0.1.0 · Public evaluation suite
            </footer>
          </main>
        </div>
      </body>
    </html>
  );
}
