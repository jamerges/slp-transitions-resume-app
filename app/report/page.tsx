import { Suspense } from "react";
import PaidReturn from "@/components/PaidReturn";
import { PageShell } from "@/components/ui";
import ReportFlow from "./ReportFlow";

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; paid_return?: string }>;
}) {
  const { paid_return, session_id: sessionId } = await searchParams;
  return (
    <PageShell>
      {paid_return === "1" && sessionId && <Suspense fallback={null}><PaidReturn id={sessionId} product="pivot_report" /></Suspense>}
      <ReportFlow sessionId={sessionId} />
    </PageShell>
  );
}
