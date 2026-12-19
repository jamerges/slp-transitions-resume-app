"use client";

import type { Role } from "@/lib/open-roles";
import { track } from "@/lib/analytics";
import styles from "./JobCard.module.css";

export default function JobCard({
  role: r,
}: {
  role: Role & { fitId: string };
}) {
  const log = (type: string) =>
    track("select_content", { content_type: type, item_id: r.path });
  return (
    <article className={styles.card}>
      <header>
        <div className={styles.company}>{r.company}</div>
        <h3>{r.title}</h3>
        <div className={styles.meta}>
          <span>{r.location}</span>
          {r.pay && !/^pay not listed/i.test(r.pay) && <strong>{r.pay}</strong>}
        </div>
      </header>
      <div className={styles.notes}>
        {r.fit && (
          <div>
            <h4>How your SLP skills transfer</h4>
            <p>{r.fit}</p>
          </div>
        )}
        {r.caveat && (
          <div>
            <h4>Check before applying</h4>
            <p>{r.caveat}</p>
          </div>
        )}
      </div>
      <footer>
        <a
          href={"/jobs/fit/" + r.fitId}
          className={styles.fit}
          onClick={() => log("job_to_preview")}
          aria-label={
            "Check my fit for free for " + r.title + " at " + r.company
          }
        >
          Check my fit for free <span aria-hidden>→</span>
        </a>
        <a
          href={r.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => log("employer_listing")}
          aria-label={
            "View original posting for " +
            r.title +
            " at " +
            r.company +
            " (new tab)"
          }
        >
          View original posting <span aria-hidden>↗</span>
        </a>
      </footer>
    </article>
  );
}
