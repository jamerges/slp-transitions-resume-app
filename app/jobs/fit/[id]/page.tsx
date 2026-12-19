import { PageShell } from "@/components/ui";
import SLPCareerSuite from "@/components/SLPCareerSuite";
import { currentBoard, storage, postingKey } from "@/lib/jobs-store";
import { pathInfo } from "@/lib/open-roles";
import initial from "@/content/jobs-initial-descriptions.json";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Check my fit | SLP Transitions",
  robots: { index: false },
};

export default async function JobFit({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { roles } = await currentBoard();
  const job = roles.find((role) => role.fitId === id);
  if (!job)
    return (
      <PageShell>
        <h1>This job is no longer on the board.</h1>
        <p>
          It may have closed or moved.{" "}
          <a href="/jobs">Browse current openings</a> or{" "}
          <a href="/">check another posting for free</a>.
        </p>
      </PageShell>
    );
  let text = (initial as Record<string, string>)[job.url] || "";
  try {
    const saved = await storage().get<{ text: string }>(postingKey(job.url));
    if (saved?.text) text = saved.text;
  } catch {
    /* Use the bundled text or offer manual entry for this listing. */
  }
  return (
    <PageShell>
      <SLPCareerSuite
        key={id}
        posting={{
          title: job.title,
          company: job.company,
          url: job.url,
          description: text,
          path: job.path,
          target: pathInfo(job.path)?.roleOption || job.title,
        }}
      />
    </PageShell>
  );
}
