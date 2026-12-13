"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
const links = [
  ["/engineering", "Coverage"],
  ["/leaderboard", "Leaderboard"],
  ["/compare", "Compare"],
  ["/benchmarks/open-world-0-1", "Benchmark"],
  ["/browser", "Browser"],
  ["/orchestration", "Orchestration"],
  ["/copy", "Copy preference"],
  ["/methodology", "Methodology"],
  ["/registry", "Registry"],
];
export function OperationsFrame({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const operator =
    path === "/" || path === "/workflows" || path === "/workflows/calls";
  return (
    <>
      <header className="ops-top">
        <div className="ops-top-inner">
          {/* Navigation is explicit. Eager route fetches repeatedly loaded the large
              comparison in the background and could fail during a page change. */}
          <Link prefetch={false} href="/" className="ops-brand">
            <svg
              width="35"
              height="35"
              viewBox="0 0 36 36"
              fill="none"
              aria-hidden="true"
            >
              <rect width="36" height="36" rx="10" fill="#093f37" />
              <path
                d="M7 11L14 25L20 11L26 25L30 14"
                stroke="#b1e4b9"
                strokeWidth="3.4"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <circle cx="8" cy="11.5" r="3.8" fill="white" />
            </svg>
            Open World Bench
          </Link>
          <nav aria-label="Evaluation tracks" className="ops-modes">
            <Link
              prefetch={false}
              aria-current={operator ? "page" : undefined}
              href="/"
            >
              CRM operations
            </Link>
            <Link
              prefetch={false}
              aria-current={!operator ? "true" : undefined}
              href="/engineering"
            >
              Engineering
            </Link>
          </nav>
          <span className="ops-data">
            <span aria-hidden="true" />
            Public preview
          </span>
        </div>
      </header>
      {operator ? (
        <main className="ops-home" id="main">
          {children}
        </main>
      ) : (
        <div className="shell">
          <aside>
            <div className="nav-label">ENGINEERING</div>
            <nav aria-label="Engineering benchmark">
              {links.map(([href, label]) => (
                <Link
                  prefetch={false}
                  key={href}
                  href={href}
                  aria-current={path === href ? "page" : undefined}
                >
                  {label}
                  <span aria-hidden="true">↗</span>
                </Link>
              ))}
            </nav>
          </aside>
          <main id="main">
            <div className="demo-banner">
              <span>DEMO DATA</span>Engineering results are synthetic. They do
              not measure model performance on CRM operations.
            </div>
            {children}
            <footer>
              Open World Bench 0.1 · Engineering Index · Public evaluation suite
            </footer>
          </main>
        </div>
      )}
    </>
  );
}
