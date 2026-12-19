import { jobs } from "@/lib/jobs-run";
export const maxDuration = 300;
export async function GET(req: Request) {
  return jobs(req, false);
}
