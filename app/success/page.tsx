import { Suspense } from "react";
import PaidReturn from "@/components/PaidReturn";
import { PageShell } from "@/components/ui";
import SuccessFlow from "./SuccessFlow";

export const dynamic = "force-dynamic";

export default async function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; paid_return?: string }>;
}) {
  const { paid_return, session_id: sessionId } = await searchParams;
  return (
    <PageShell>
      {paid_return === "1" && sessionId && <Suspense fallback={null}><PaidReturn id={sessionId} product="career_pivot_suite" /></Suspense>}
      <SuccessFlow sessionId={sessionId} />
    </PageShell>
  );
}
