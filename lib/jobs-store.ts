import { createHash } from "node:crypto";
import { Redis } from "@upstash/redis";
import { ROLES, GENERATED, PREFER_ON_SAME_DATE, type Role } from "./open-roles";

export const postingId = (url: string) =>
  createHash("sha256").update(url).digest("hex").slice(0, 24);
export const postingKey = (url: string) => "jobs:description:" + postingId(url);

export const BOARD = "jobs:public:v1";
export type Board = { generated: string; roles: Role[] };
export function storage() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw Error("Missing jobs storage");
  return new Redis({ url, token, cache: "no-store" });
}

export async function currentBoard(strict = false) {
  let data: Board | null = null;
  try {
    data = await storage().get<Board>(BOARD);
  } catch (error) {
    if (strict) throw error;
    console.error("Jobs storage unavailable, using bundled listings");
  }
  const board =
    data &&
    (data.generated > GENERATED ||
      (data.generated === GENERATED && (strict || !PREFER_ON_SAME_DATE)))
      ? data
      : { generated: GENERATED, roles: ROLES };
  return {
    ...board,
    roles: board.roles.map((r) => ({ ...r, fitId: postingId(r.url) })),
    date: new Date(board.generated + "T12:00:00Z"),
  };
}
