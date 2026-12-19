import { REPORT_SAMPLE } from "@/lib/report-sample";
import { track } from "@/lib/analytics";

// Verbatim excerpts from a test report. Never imply these are the reader's answers.
export default function ReportSample() {
  const week = REPORT_SAMPLE.thirtyDayPlan[0];
  return (
    <details
      style={{ fontSize: 14, lineHeight: 1.55, margin: "4px 0 8px" }}
      onToggle={(event) => {
        if (event.currentTarget.open) {
          track("report_sample_open");
          track("select_content", { content_type: "report_sample", placement: "result_top" });
        }
      }}
    >
      <summary style={{ cursor: "pointer", padding: "11px 0", fontWeight: 600, color: "var(--accent)" }}>
        See a sample first week and LinkedIn message
      </summary>
      <div style={{ padding: "14px 16px", textAlign: "left", border: "1px solid var(--border)", borderRadius: 12, background: "#fff" }}>
        <div style={{ color: "var(--muted)", fontSize: 13, marginBottom: 10 }}>
          Example from a test quiz for an SLP who helped colleagues learn a new documentation system and wants to work in implementation.
        </div>
        <strong>{week.week} · {week.theme}</strong>
        <ol style={{ margin: "6px 0 14px", paddingLeft: 20 }}>
          {week.actions.map(action => <li key={action} style={{ marginBottom: 6 }}>{action}</li>)}
        </ol>
        <strong>Reaching out to an SLP who made the switch</strong>
        <blockquote style={{ borderLeft: "3px solid var(--accent)", paddingLeft: 12, margin: "8px 0 0", fontSize: "inherit" }}>
          {REPORT_SAMPLE.outreach.messages[0].template}
        </blockquote>
      </div>
    </details>
  );
}
