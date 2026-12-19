// Each example connects a posting requirement to something a reader can
// check against their own experience. Never assume they have done it.
export const examples: Record<string, [string, string, string]> = {
  "customer-success": ["Implementation Specialist", "onboard new users", "Have you walked a teacher through an AAC app, then checked in when they tried it in class?"],
  "project-management": ["Project Coordinator", "coordinate timelines", "Have you kept several people on track to finish an evaluation before a deadline?"],
  "data-analysis": ["Healthcare Data Analyst", "identify trends", "Have you spotted a pattern in progress data that changed a treatment plan?"],
  "liaison-ur": ["Clinical Liaison", "coordinate transitions of care", "Have you helped a family and a care team agree on what support someone would need after discharge?"],
  "research-coordinator": ["Clinical Research Coordinator", "follow study protocols", "Have you administered a standardized assessment and documented a departure from the usual procedure?"],
  informatics: ["EHR Trainer", "support end users", "Have you helped a colleague figure out why a note wasn’t showing up in the right chart section?"],
  "instructional-design": ["Instructional Designer", "design learning activities", "Have you built a training where teachers practiced a strategy and got feedback?"],
  "content-marketing": ["Health Content Writer", "write for a general audience", "Have you turned research into a handout a parent could use at home?"],
  "clinical-educator": ["Clinical Educator", "deliver product training", "Have you shown a team how to use a communication device during a regular classroom routine?"],
  "sales-bd": ["Medical Sales Representative", "assess customer needs", "Have you asked a family what wasn’t working before showing them two different devices?"],
  leadership: ["Rehab Program Manager", "manage staffing and coverage", "Have you rearranged coverage so the team could see everyone when a colleague called out?"],
};

export function reportLinkFor(base: string, slug: string, step: "day2" | "day6" | "checkout") {
  const url = new URL("/quiz", base);
  url.searchParams.set("path", slug);
  url.searchParams.set("utm_source", "slptransitions");
  url.searchParams.set("utm_medium", "email");
  url.searchParams.set("utm_campaign", "quiz_pivot");
  url.searchParams.set("utm_content", step);
  return url.toString();
}
