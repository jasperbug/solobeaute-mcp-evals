import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const dynamic = "force-dynamic";

export default function EvalPage() {
  const reportPath = resolve(process.cwd(), "reports/latest.md");
  const hasReport = existsSync(reportPath);
  const markdown = hasReport ? readFileSync(reportPath, "utf8") : null;

  return (
    <main>
      <header>
        <h1>Latest eval report</h1>
        <p className="lede">
          Reports are committed only after a real run. This page never shows fabricated metrics.
        </p>
        <nav className="nav">
          <a href="/">Back to demo</a>
        </nav>
      </header>
      <section className="panel">
        {markdown ? (
          <pre className="report">{markdown}</pre>
        ) : (
          <p>
            No eval report is committed yet. A real run needs <code>OPENAI_API_KEY</code> and
            <code> npm run eval</code>. Until that happens, this repository leaves the report out
            on purpose.
          </p>
        )}
      </section>
    </main>
  );
}
