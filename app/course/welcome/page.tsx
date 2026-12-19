import { Suspense } from "react";
import PaidReturn from "@/components/PaidReturn";
import GroundWelcome from "@/components/course/GroundWelcome";
export const metadata = { title: "You're in | Transition OS", robots: { index: false, follow: false } };
export default async function Welcome({ searchParams }: { searchParams: Promise<{ session_id?: string; paid_return?: string }> }) {
  const { paid_return, session_id } = await searchParams;
  return <>
    {paid_return === "1" && session_id && <Suspense fallback={null}><PaidReturn id={session_id} product="ground" /></Suspense>}
    <GroundWelcome sessionId={session_id || ""} />
  </>;
}
