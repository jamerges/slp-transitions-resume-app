"use client";
import { useState } from "react";

import { PageShell, S, Card } from "./ui";
import { track } from "@/lib/analytics";
import StageMap from "./StageMap";
import { PRODUCTS, type ProductKey } from "./ProductMenu";
import { STAGE_MAP, STAGE_ORDER, offerForStage } from "@/lib/stage-map";
import type { StageKey } from "@/lib/quiz";
import { COMPANY_COUNT } from "@/lib/companies";

/**
 * The map, without the quiz. Two thirds of what we sell was reachable only
 * from a quiz result, so anyone arriving from an article or an email could
 * not find it. Pick the stage you are in and the page shows the one move and
 * the one thing worth buying, if any. Same logic as the quiz result, minus
 * the nine questions.
 */
const HREF: Record<ProductKey, string> = { ground: "/course", report: "/quiz", suite: "/" };
const FREE = [
  { label: "The two-minute quiz", detail: "Names the path your experience already fits, without needing your r\u00e9sum\u00e9.", href: "/quiz" },
  { label: "Open roles, by path", detail: "What is actually posted this week for each of the twenty paths.", href: "/jobs" },
  { label: `${COMPANY_COUNT} companies that hire former SLPs`, detail: "Health-tech and ed-tech companies that value clinical skills. Sent to your inbox.", href: "https://slptransitions.com/ed-health-tech-jobs/" },
  { label: "The five stages of leaving", detail: "Where people get stuck, and the one move out of each.", href: "https://slptransitions.com/youre-allowed-to-want-out/" },
];

export default function StartHere() {
  const [topic, setTopic] = useState("");
  const [stage, setStage] = useState<StageKey | null>(null);
  // offerForStage returns "map" for stages 1-3, meaning "don't pitch". Here the
  // page already leads with the map, so the product to surface first is Ground.
  const raw = stage ? offerForStage(stage) : null;
  const offer: ProductKey | null = raw === null ? null : raw === "map" ? "ground" : raw;
  const pick = (k: ProductKey, placement: string) =>
    track("select_item", {
      item_list_id: "start_here", item_list_name: "Start here",
      items: [{ item_id: k, item_name: PRODUCTS[k].name, price: PRODUCTS[k].price, quantity: 1 }],
      placement, stage: stage || "none",
    });

  const Product = ({ k, lead, tag }: { k: ProductKey; lead?: boolean; tag?: string }) => {
    const p = PRODUCTS[k];
    return (
      <a
        href={HREF[k]}
        onClick={() => pick(k, lead ? "start_lead" : "start_menu")}
        style={{
          display: "block", textDecoration: "none", color: "inherit",
          border: `1.5px solid ${lead ? "var(--accent)" : "var(--border)"}`, borderRadius: 12,
          background: lead ? "var(--accent-bg-subtle)" : "var(--card)",
          padding: lead ? "18px 20px" : "14px 16px", marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
          <div style={{ flexGrow: 1, minWidth: 0 }}>
            {tag && <div style={{ display: "inline-block", fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--accent)", background: "var(--accent-bg)", padding: "3px 9px", borderRadius: 4, marginBottom: 8 }}>{tag}</div>}
            <div style={{ fontSize: lead ? 19 : 16, fontWeight: 400, fontFamily: lead ? "'Fraunces', Georgia, serif" : undefined }}>{p.name}</div>
            <div style={{ fontSize: lead ? 15 : 14, marginTop: 4 }}>{p.answers}</div>
            <div style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.55, marginTop: 4 }}>{p.detail}</div>
            <span style={{ display: "inline-block", marginTop: lead ? 14 : 10, padding: lead ? "11px 18px" : "8px 14px", borderRadius: 999, background: "var(--accent)", color: "#fff", fontSize: lead ? 15 : 13.5, fontWeight: 600 }}>
              {p.button || p.cta.via}&nbsp;&rarr;
            </span>
          </div>
          {p.thumb && <img src={p.thumb} width={lead ? 60 : 44} height={lead ? 78 : 57} alt="" style={{ width: lead ? 60 : 44, height: lead ? 78 : 57, objectFit: "cover", objectPosition: "top", borderRadius: 3, border: "1px solid var(--border)", flexShrink: 0 }} />}
        </div>
      </a>
    );
  };

  return (
    <PageShell>
      <div style={{ ...S.wrap, maxWidth: 660 }}>
        <div style={{ textAlign: "center", marginTop: 10 }}>
          <h1 style={{ ...S.h1, fontSize: "clamp(32px, 6vw, 44px)", margin: "0 0 10px", lineHeight: 1.1 }}>Where <em>are you?</em></h1>
          <p style={{ ...S.p, fontSize: 17, maxWidth: 480, margin: "0 auto 22px" }}>
            You can explore other careers without deciding to leave speech therapy. Pick what sounds most like you today, or compare the tools below.
          </p>
        </div>

        <Card>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(184px, 1fr))", gap: 8 }}>
            {STAGE_ORDER.map((k) => {
              const info = STAGE_MAP[k];
              const on = stage === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => { setStage(k); track("select_content", { content_type: "start_stage", stage: k }); }}
                  style={{
                    textAlign: "left", cursor: "pointer", padding: "11px 12px", borderRadius: 10,
                    border: `1.5px solid ${on ? "var(--accent)" : "var(--border)"}`,
                    background: on ? "var(--accent-bg-subtle)" : "var(--card)",
                    color: on ? "var(--accent)" : "var(--text)", fontFamily: "inherit",
                  }}
                >
                  <div style={{ fontSize: 11.5, fontWeight: 700, opacity: 0.65 }}>STAGE {info.n}</div>
                  <div style={{ fontSize: 14.5, fontWeight: 700, lineHeight: 1.25, margin: "3px 0 4px" }}>{info.name}</div>
                  <div style={{ fontSize: 12.5, lineHeight: 1.45, color: on ? "var(--accent)" : "var(--muted)", fontWeight: 500 }}>&ldquo;{info.belief}&rdquo;</div>
                </button>
              );
            })}
          </div>
          {!stage && (
            <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "14px 0 0" }}>
              If two of them fit, take the earlier one.
            </p>
          )}
        </Card>

        {stage && (
          <>
            <Card>
              <StageMap stage={stage} suiteHref="/" />
            </Card>
            <Card>
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 10 }}>
                What to use for this stage
              </div>
              {offer && <Product k={offer} lead />}
              {(["ground", "report", "suite"] as ProductKey[]).filter((k) => k !== offer).map((k) => <Product key={k} k={k} />)}
            </Card>
          </>
        )}

        {!stage && (
          <Card>
            <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 10 }}>
              Resources to help you find clarity and take action
            </div>
            <Product k="ground" lead tag="Start here" />
            {(["report", "suite"] as ProductKey[]).map((k) => <Product key={k} k={k} />)}
          </Card>
        )}

        <Card>
          <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.05em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 10 }}>Free</div>
          {FREE.map((f, i) => (
            <a key={f.href} href={f.href} onClick={() => track("select_content", { content_type: "start_free", item_id: f.href })}
              style={{ display: "block", textDecoration: "none", color: "inherit", padding: "11px 0", borderTop: i ? "1px solid var(--border)" : "none" }}>
              <div style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)" }}>{f.label} &rarr;</div>
              <div style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.55, marginTop: 2 }}>{f.detail}</div>
            </a>
          ))}
        </Card>

        <p style={{ fontSize: 13, color: "var(--light)", textAlign: "center", margin: "6px 0 34px", lineHeight: 1.6 }}>
          Every price is one payment. Thirty-day refund on all of them, by replying to one email.
        </p>
        <Card>
          <h2 style={S.h2}>Which $18 webinar would you join?</h2>
          <p style={S.p}>Help James choose a short live session for SLPs. Pick one topic to signal interest. This is a poll only. No payment or registration.</p>
          {["Finding part-time work beyond therapy", "Moving from AAC to clinical training", "Rewriting a résumé for customer success"].map((title,i) =>
            <button type="button" key={title} disabled={!!topic} aria-pressed={topic===title}
              onClick={() => {setTopic(title);track("select_content",{content_type:"webinar_interest",item_id:["part_time","aac_training","resume_cs"][i],placement:"start"});}}
              style={{width:"100%",padding:14,marginBottom:8,textAlign:"left",font:"inherit",fontSize:15,background:topic===title?"var(--accent)":"var(--card)",color:topic===title?"white":"var(--accent)",border:"1px solid var(--border)",borderRadius:10,cursor:topic?"default":"pointer"}}>{title}</button>)}
          <p role="status" style={{...S.p, fontSize:14}}>{topic ? "Thanks for choosing a topic. " : ""}<a style={{color:"var(--accent)"}} href="https://slptransitions.com/contact-us/">Send James a question</a> for a future session.</p>
        </Card>
      </div>
    </PageShell>
  );
}
