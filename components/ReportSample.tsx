import { track } from "@/lib/analytics";
import type { QuizPath } from "@/lib/quiz";
import samples from "@/lib/report-excerpts.json";

type Sample = { action: string; message: string };

// Only excerpts from fictional test runs. A buyer's plan uses their own answers.
export default function ReportSample({
  path,
  compact = false,
}: {
  path: QuizPath;
  compact?: boolean;
}) {
  const sample = (samples as Record<string, Sample>)[path.slug];
  if (!sample) return null;

  const action = (
    <>
      <strong style={{ color: "var(--accent)", fontSize: 13 }}>
        Week 1 example · {path.label}
      </strong>
      <p style={{ margin: "5px 0 0" }}>{sample.action}</p>
    </>
  );
  return (
    <div
      style={{
        margin: compact ? "8px 0 0" : "14px 0",
        padding: compact ? 0 : "14px 16px 4px",
        fontSize: 14.5,
        lineHeight: 1.55,
        textAlign: "left",
        background: compact ? "transparent" : "var(--card)",
        borderRadius: 12,
      }}
    >
      {!compact && action}
      <details
        key={path.slug}
        onToggle={(event) => {
          if (!event.currentTarget.open) return;
          const info = {
            item_id: path.slug,
            placement: compact ? "result_secondary" : "result_top",
          };
          track("report_sample_open", info);
          track("select_content", { content_type: "report_sample", ...info });
        }}
      >
        <summary
          style={{
            cursor: "pointer",
            padding: "11px 0",
            fontWeight: 600,
            color: "var(--accent)",
          }}
        >
          {compact
            ? "See a sample task and message"
            : "See a sample LinkedIn message"}
        </summary>
        {compact && action}
        <blockquote
          style={{
            borderLeft: "3px solid var(--accent-bg)",
            paddingLeft: 12,
            margin: "6px 0 12px",
          }}
        >
          {sample.message}
        </blockquote>
        <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 10px" }}>
          This example uses fictional quiz answers. Your report uses yours.
        </p>
      </details>
    </div>
  );
}
