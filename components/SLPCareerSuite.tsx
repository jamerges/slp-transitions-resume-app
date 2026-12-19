"use client";

import { useState, useEffect, useRef } from "react";
import { useReducedMotion } from "./course/ui";
import { SALE, priceOf, wasNote, wasOf } from "@/lib/pricing";
import { numbersAsText } from "@/components/course/tools";
import {
  S, Card, CopyButton, Chip, ProgressBar, CoverageTable, focusB, blurB, SERIF, FOREST_PANEL } from "./ui";
import {
  ROLE_OPTIONS, INDUSTRY_OPTIONS, NOT_SURE_OPTION, NOT_SURE_LABEL, WORK_PREFERENCES, STAGE_OPTIONS,
  getRelevantStories, COMPANY_COUNT,
} from "@/lib/companies";
import type { UserGoals } from "@/lib/prompts";
import { track } from "@/lib/analytics";
import { SUPPORT_EMAIL } from "@/lib/contact";

const STEPS = {
  WELCOME: 0, RESUME: 1, GOALS: 2, JOB: 3, EMAIL: 4,
  PROCESSING: 5, PREVIEW: 6, EXPLORE_RESULTS: 7, REDIRECTING: 8,
  REPORT_INTAKE: 9,
} as const;
type Step = (typeof STEPS)[keyof typeof STEPS];

// Backing out of Stripe used to land on the welcome step with the résumé, the
// posting and the free preview gone. The wizard saves itself to sessionStorage
// (this tab only) right before the redirect and restores on /?canceled=1.
const DRAFT_KEY = "slp:suite:draft:v1";
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// What the paid package adds, in the welcome page's words. The model used to
// echo this list back inside every preview, jargon included.
const FULL_INCLUDES = [
  "Every résumé bullet rewritten for this job",
  "A cover letter in your voice",
  "What the job wants that you don’t show yet, and how to close it",
  "Screening-question answers",
  "Your answer to “why are you leaving clinical work?”",
  "LinkedIn headline and About section",
  "Your 90-day transition plan",
  "Word documents you can edit",
  "Rewrite any section until it sounds like you",
];
// Previews saved before 2026-11-11 carry title-case levels.
const levelLabel = (v: unknown) => {
  const t = String(v || "").replace(/\s*—\s*/g, ", ");
  return t ? t.charAt(0) + t.slice(1).toLowerCase() : "";
};

// Files are parsed server-side (unpdf / mammoth). The old browser-side PDF
// regex hack produced binary garbage that the model then refused to work with.
async function parseFile(file: File): Promise<{ text: string; error?: string }> {
  const form = new FormData();
  form.append("file", file);
  try {
    const resp = await fetch("/api/parse-resume", { method: "POST", body: form });
    const data = await resp.json();
    if (!resp.ok) return { text: "", error: data.error || "Could not read that file." };
    return { text: data.text };
  } catch {
    return {
      text: "",
      error: 'Could not read that file. Please use the "Paste Text" tab instead.',
    };
  }
}


/** CSS-only "product shot" for the $24 package: the three headline
 *  deliverables as a fanned stack of paper. No images — skeleton lines on
 *  white sheets, one green-highlighted bullet on the resume to suggest the
 *  translation itself. Decorative only (aria-hidden). */
function DeliverablesGraphic() {
  const line = (w: string, h = 5, bg = "var(--border)"): React.CSSProperties => ({
    width: w, height: h, background: bg, borderRadius: 3,
  });
  const sheet: React.CSSProperties = {
    width: 138, height: 178, background: "#fff", borderRadius: 8,
    border: "1px solid var(--border)", padding: "12px 12px 10px",
    display: "flex", flexDirection: "column", gap: 7,
    boxShadow: "0 12px 26px rgba(27,27,30,0.10)", position: "relative",
  };
  const label: React.CSSProperties = {
    fontSize: 7.5, fontWeight: 700, letterSpacing: "0.12em",
    color: "var(--light)", marginBottom: 2,
  };
  const chip: React.CSSProperties = {
    position: "absolute", bottom: 8, left: 12, fontSize: 8, fontWeight: 700,
    letterSpacing: "0.06em", color: "var(--accent)", background: "var(--accent-bg)",
    borderRadius: 4, padding: "2px 6px",
  };
  return (
    // The reveal goes on this container rather than each sheet: the sheets
    // carry rotate/translate transforms that position the fan, and the
    // animation resolves to `transform: none`, which would flatten them.
    <div aria-hidden="true" className="slp-sheet-in" style={{
      display: "flex", justifyContent: "center", alignItems: "flex-end",
      padding: "18px 0 10px", overflow: "hidden",
    }}>
      {/* cover letter */}
      <div style={{ ...sheet, transform: "rotate(-7deg) translate(26px, 8px)", zIndex: 1 }}>
        <div style={label}>COVER LETTER</div>
        <div style={line("52%")} />
        <div style={{ height: 2 }} />
        <div style={line("100%")} /><div style={line("94%")} /><div style={line("97%")} />
        <div style={line("88%")} /><div style={line("96%")} /><div style={line("60%")} />
        <div style={{ height: 2 }} /><div style={line("34%")} />
        <span style={chip}>DOCX</span>
      </div>
      {/* resume — front and center */}
      <div style={{ ...sheet, height: 196, width: 148, zIndex: 3 }}>
        <div style={label}>RESUME</div>
        <div style={line("58%", 8, "var(--accent)")} />
        <div style={line("42%", 4)} />
        <div style={{ height: 3 }} />
        <div style={line("100%")} /><div style={line("92%")} />
        {/* the translated bullet */}
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 4, height: 4, borderRadius: "50%", background: "var(--accent)", flexShrink: 0 }} />
          <div style={{ ...line("100%", 6, "var(--accent-bg)"), flexGrow: 1 }} />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span style={{ width: 4, height: 4, borderRadius: "50%", background: "var(--accent)", flexShrink: 0 }} />
          <div style={{ ...line("86%", 6, "var(--accent-bg)"), flexGrow: 0 }} />
        </div>
        <div style={line("95%")} /><div style={line("89%")} />
        <span style={{ ...chip, background: "var(--accent)", color: "#fff" }}>ATS-READY</span>
      </div>
      {/* 90-day plan */}
      <div style={{ ...sheet, transform: "rotate(6deg) translate(-26px, 8px)", zIndex: 2 }}>
        <div style={{ ...label, textAlign: "right" }}>90-DAY PLAN</div>
        <div style={line("46%")} />
        <div style={{ height: 2 }} />
        {["78%", "70%", "82%", "64%"].map((w, i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <span style={{
              width: 7, height: 7, borderRadius: 2, flexShrink: 0,
              border: "1.5px solid var(--accent)",
              background: i < 2 ? "var(--accent)" : "transparent",
            }} />
            <div style={line(w)} />
          </div>
        ))}
      </div>
    </div>
  );
}

type BoardPosting = {
  company:string; title:string; description:string; url:string; target:string; path:string;
};

export default function SLPCareerSuite({posting}: {posting?: BoardPosting}) {
  const reducedMotion = useReducedMotion();
  const [step, setStep] = useState<Step>(posting ? STEPS.RESUME : STEPS.WELCOME);
  const [inputMode, setInputMode] = useState<"upload" | "paste">("upload");
  const [resumeText, setResumeText] = useState("");
  // Numbers mined in course lesson 4.3 live in this browser's progress store.
  // When they exist, the résumé step offers to append them, so the generator
  // starts with figures instead of asking for them.
  const [courseNumbers, setCourseNumbers] = useState("");
  useEffect(() => {
    try {
      const raw = localStorage.getItem("tos:progress:v1");
      const shared = raw ? JSON.parse(raw)?.answers?.__shared : null;
      setCourseNumbers(numbersAsText(shared?.numbers));
    } catch { /* private mode or no course yet */ }
  }, []);
  const [fileName, setFileName] = useState("");
  const [fileError, setFileError] = useState("");
  const [parsing, setParsing] = useState(false);
  const [rehydrating, setRehydrating] = useState(false);
  const [carriedFromQuiz, setCarriedFromQuiz] = useState<string | null>(null);
  // Quiz buyers heading for the $9 report: resume → one stage question → checkout.
  const [reportIntent, setReportIntent] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [goals, setGoals] = useState<UserGoals>({
    targetRoles: posting ? [posting.target] : [],
    targetIndustries: [],
    workPreferences: [],
    topSkills: "",
    whyLeaving: "",
  });
  const [jobDesc, setJobDesc] = useState(posting?.description || "");
  const [jobTitle, setJobTitle] = useState(posting?.title || "");
  const [jobUrl, setJobUrl] = useState(posting?.url || "");
  const [fetchingJob, setFetchingJob] = useState(false);
  const [jobFetchNote, setJobFetchNote] = useState<{ ok: boolean; msg: string } | null>(null);
  const [email, setEmail] = useState("");
  const [writingSample, setWritingSample] = useState("");
  const [writingSampleFileName, setWritingSampleFileName] = useState("");
  const [showWritingSample, setShowWritingSample] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const [exploreResults, setExploreResults] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [loadMsg, setLoadMsg] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [debugInfo, setDebugInfo] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const writingFileRef = useRef<HTMLInputElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const [canceledNote, setCanceledNote] = useState<null | "restored" | "plain">(null);
  // The preview was emailed (this run), or reopened from that email's link.
  const [previewNote, setPreviewNote] = useState<null | "emailed" | "returned">(null);
  // Optional goal fields sit behind one link so the step reads as one decision.
  const [showGoalExtras, setShowGoalExtras] = useState(false);

  const saveDraft = (returnStep: Step) => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
        returnStep, resumeText, fileName, goals, jobTitle, jobDesc, jobUrl, email,
        writingSample, preview, exploreResults, reportIntent,
      }));
    } catch { /* storage full or blocked: checkout still proceeds */ }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    // Stripe's back link carries ?canceled=1; the browser's Back button
    // reloads the page instead (production sends no-store), so treat a
    // back_forward load with a saved draft the same way.
    let navType = "";
    try { navType = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type || ""; } catch { /* old browser */ }
    const fromStripe = params.get("canceled") === "1";
    if (posting && !fromStripe) return;
    if (!fromStripe && navType !== "back_forward") return;
    if (fromStripe) window.history.replaceState({}, "", window.location.pathname);
    try {
      const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
      if (d && typeof d.resumeText === "string" && d.resumeText) {
        setResumeText(d.resumeText);
        setFileName(d.fileName || "your résumé");
        if (d.goals) setGoals(d.goals);
        setJobTitle(d.jobTitle || ""); setJobDesc(d.jobDesc || ""); setJobUrl(d.jobUrl || "");
        setEmail(d.email || ""); setWritingSample(d.writingSample || "");
        if (d.preview) setPreview(d.preview);
        if (d.exploreResults) setExploreResults(d.exploreResults);
        setReportIntent(!!d.reportIntent);
        setStep(d.returnStep);
        setCanceledNote("restored");
        return;
      }
    } catch { /* fall through to the plain note */ }
    if (fromStripe) setCanceledNote("plain");
  }, []);

  // Frozen in the back/forward cache, the page would come back on the
  // "Redirecting" screen. Return to the step checkout started from.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      let back: Step = STEPS.PREVIEW;
      try { back = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null")?.returnStep ?? back; } catch { /* ignore */ }
      setStep((s) => (s === STEPS.REDIRECTING ? back : s));
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const isExploreMode = goals.targetRoles.length === 1 && goals.targetRoles[0] === NOT_SURE_OPTION;

  const loadingMsgs = [
    "Reading your resume through non-clinical eyes...",
    "Translating clinical jargon into market language...",
    "Matching your skills to the job description...",
    "Drafting your cover letter and interview prep...",
    "Polishing the final output (this takes a minute)...",
  ];
  const exploreLoadingMsgs = [
    "Analyzing your resume for transferable strengths...",
    "Cross-referencing your interests and clinical experience...",
    "Mapping you to non-clinical career paths...",
    "Building your personalized exploration report...",
  ];

  useEffect(() => {
    if (loading) {
      const msgs = isExploreMode ? exploreLoadingMsgs : loadingMsgs;
      let i = 0;
      setLoadMsg(msgs[0]);
      const iv = setInterval(() => { i = (i + 1) % msgs.length; setLoadMsg(msgs[i]); }, 4000);
      return () => clearInterval(iv);
    }
  }, [loading, isExploreMode]);

  // Scroll to the top of each new step, but not on first load: on a phone that
  // jump pushed the sale banner and the site header off-screen before the
  // reader had seen the page.
  const firstStepRender = useRef(true);
  useEffect(() => {
    if (firstStepRender.current) { firstStepRender.current = false; return; }
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [step]);

  // Returning paid customers arrive as /?continue=<stripe_session_id>. Pull their
  // resume and answers back from the server so they never re-enter anything —
  // they just add the new job posting.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (posting) {
      track("job_fit_loaded", {item_id:posting.path, loaded:!!posting.description});
      return;
    }
    const continueId = params.get("continue");
    const quizPath = params.get("path");

    if (quizPath) {
      // The quiz sends its path's exact ROLE_OPTIONS chip, so this is a direct
      // hit; the loose fallbacks only cover hand-written or legacy links.
      const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
      const target = norm(quizPath);
      const match =
        ROLE_OPTIONS.find((r) => norm(r) === target) ||
        ROLE_OPTIONS.find((r) => target.startsWith(norm(r.split("/")[0]))) ||
        ROLE_OPTIONS.find((r) => norm(r.split("/")[0]).startsWith(norm(quizPath.split("/")[0])));
      if (match) {
        setGoals((p) => ({ ...p, targetRoles: [match] }));
        if (params.get("from") === "quiz") setCarriedFromQuiz(match);
      }
      if (params.get("from") === "quiz") {
        if (params.get("goal") === "report") setReportIntent(true);
        setStep(STEPS.RESUME);
        window.history.replaceState({}, "", window.location.pathname);
      }
    }

    // /?preview=<id> is the link in the free preview's email: reopen it with the
    // résumé, the posting and the answers in place, ready to buy or re-run.
    const previewId = params.get("preview");
    if (previewId) {
      setRehydrating(true);
      (async () => {
        try {
          const resp = await fetch(`/api/preview-saved?k=${encodeURIComponent(previewId)}`);
          const data = await resp.json();
          if (!resp.ok || !data.preview || !data.inputs?.resumeText) throw new Error("expired");
          const i = data.inputs;
          setResumeText(i.resumeText);
          setFileName("your saved résumé");
          if (i.goals) setGoals((g) => ({ ...g, ...i.goals }));
          setJobTitle(i.jobTitle || ""); setJobDesc(i.jobDesc || "");
          setEmail(i.email || ""); setWritingSample(i.writingSample || "");
          setPreview(data.preview);
          setPreviewNote("returned");
          setStep(STEPS.PREVIEW);
        } catch {
          setError("That preview link has expired (they last 7 days). Add your résumé and the posting again and a new preview takes about a minute.");
          setStep(STEPS.RESUME);
        } finally {
          setRehydrating(false);
          window.history.replaceState({}, "", window.location.pathname);
        }
      })();
      return;
    }

    if (!continueId) return;
    setRehydrating(true);
    (async () => {
      try {
        const resp = await fetch(`/api/session-inputs?session_id=${encodeURIComponent(continueId)}`);
        const data = await resp.json();
        if (!resp.ok || !data.resumeText) throw new Error(data.error || "expired");
        setResumeText(data.resumeText);
        setFileName("your saved resume");
        if (data.email) setEmail(data.email);
        if (data.writingSample) setWritingSample(data.writingSample);
        const savedGoals = data.goals || {};
        const hadRealTarget =
          Array.isArray(savedGoals.targetRoles) &&
          savedGoals.targetRoles.length > 0 &&
          !savedGoals.targetRoles.includes(NOT_SURE_OPTION);

        // A ?path= from the report's top role stands in for a target function, so
        // report buyers go straight to the job posting instead of re-picking roles.
        const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
        const fromPath = quizPath
          ? ROLE_OPTIONS.find((r) => norm(r) === norm(quizPath)) ||
            ROLE_OPTIONS.find((r) => norm(quizPath).startsWith(norm(r.split("/")[0]))) ||
            ROLE_OPTIONS.find((r) => norm(r).includes(norm(quizPath.split("/")[0].split(" ")[0])))
          : undefined;

        const targetRoles = hadRealTarget
          ? savedGoals.targetRoles
          : fromPath
          ? [fromPath]
          : [];
        setGoals((p) => ({ ...p, ...savedGoals, targetRoles }));
        setStep(targetRoles.length ? STEPS.JOB : STEPS.GOALS);
      } catch {
        // Inputs expired (6h cache) — fall back to a normal start.
        setError(
          "We couldn't find your saved résumé (it's kept for 7 days). Add it again and carry on from there."
        );
        setStep(STEPS.RESUME);
      } finally {
        setRehydrating(false);
        window.history.replaceState({}, "", window.location.pathname);
      }
    })();
  }, []);

  const handleFile = async (file?: File | null) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { setFileError("File too large (max 5MB)"); return; }
    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    if (!["pdf", "docx", "txt", "md"].includes(ext)) { setFileError("Please upload .pdf, .docx, or .txt"); return; }
    setFileError("");
    setFileName(file.name);
    setResumeText("");
    setParsing(true);
    const { text, error: parseError } = await parseFile(file);
    setParsing(false);
    if (parseError) {
      setFileError(parseError);
      setFileName("");
      return;
    }
    setResumeText(text);
  };

  const handleWritingSampleFile = async (file?: File | null) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return;
    setWritingSampleFileName(file.name);
    const { text, error: parseError } = await parseFile(file);
    if (parseError) {
      setWritingSampleFileName("");
      return;
    }
    setWritingSample(text);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFile(e.dataTransfer?.files?.[0]);
  };

  const fetchJobFromUrl = async () => {
    const url = jobUrl.trim();
    if (!url || fetchingJob) return;
    setFetchingJob(true);
    setJobFetchNote(null);
    try {
      const resp = await fetch("/api/fetch-job", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.text) throw new Error(data.error || "Could not read that link.");
      setJobDesc(data.text);
      if (data.title && !jobTitle) setJobTitle(data.title);
      setJobFetchNote({ ok: true, msg: `✓ Pulled ${data.words} words. Give it a quick scan below and trim anything that isn't the job description.` });
    } catch (err: any) {
      setJobFetchNote({ ok: false, msg: err.message });
    } finally {
      setFetchingJob(false);
    }
  };

  const subscribeEmail = (addr: string) => {
    if (!addr || !addr.includes("@")) return;
    fetch("/api/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: addr }),
    }).catch((err) => console.error("[subscribe] failed", err));
  };

  const generateExplore = async () => {
    setLoading(true); setStep(STEPS.PROCESSING); setError(null); setDebugInfo(null);
    try {
      const workPreferenceLabels = goals.workPreferences
        .map((id) => WORK_PREFERENCES.find((w) => w.id === id)?.label)
        .filter(Boolean) as string[];
      // Generation occasionally exceeds the gateway timeout; retry once before failing.
      const attempt = async () =>
        fetch("/api/explore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resumeText, goals, workPreferenceLabels }),
        });
      let resp = await attempt();
      if (resp.status === 504 || resp.status === 502) {
        resp = await attempt();
      }
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(
          errBody.error ||
            (resp.status === 504
              ? "That took longer than expected. Try again: it usually works the second time."
              : `API ${resp.status}`)
        );
      }
      const parsed = await resp.json();
      setExploreResults(parsed);
      setStep(STEPS.EXPLORE_RESULTS);
    } catch (err: any) {
      console.error(err);
      setError(`Could not generate exploration: ${err.message}`);
      setStep(STEPS.GOALS);
    } finally { setLoading(false); }
  };

  const generatePreview = async () => {
    subscribeEmail(email);
    setLoading(true); setStep(STEPS.PROCESSING); setError(null); setDebugInfo(null);
    try {
      const resp = await fetch("/api/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, jobTitle, jobDesc, goals, email: email.trim(), writingSample }),
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.error || `API ${resp.status}`);
      }
      const parsed = await resp.json();
      track("suite_preview_ready");
      setPreview(parsed);
      if (posting) track("job_fit_preview", {item_id:posting.path});
      setPreviewNote(parsed.emailed ? "emailed" : null);
      setStep(STEPS.PREVIEW);
    } catch (err: any) {
      console.error(err);
      setError(`Preview failed: ${err.message}`);
      setStep(posting ? STEPS.RESUME : STEPS.JOB);
    } finally { setLoading(false); }
  };

  const handleReportClick = async () => {
    track("begin_checkout", { currency: "USD", value: priceOf("report"), items: [{ item_id: "pivot_report", item_name: "Pivot Report" }] });
    setError(null);
    setStep(STEPS.REDIRECTING);
    try {
      const workPreferenceLabels = goals.workPreferences
        .map((id) => WORK_PREFERENCES.find((w) => w.id === id)?.label)
        .filter(Boolean) as string[];
      const resp = await fetch("/api/report-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, goals, workPreferenceLabels }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.url) {
        throw new Error(data.error || `Checkout API ${resp.status}`);
      }
      saveDraft(reportIntent ? STEPS.REPORT_INTAKE : STEPS.EXPLORE_RESULTS);
      track("checkout_redirect", { product: "pivot_report" });
      window.location.href = data.url;
    } catch (err: any) {
      console.error(err);
      setError(`Could not start checkout: ${err.message}. Please try again or email ${SUPPORT_EMAIL}.`);
      // Quiz-path buyers have no explore results to return to.
      setStep(reportIntent ? STEPS.REPORT_INTAKE : STEPS.EXPLORE_RESULTS);
    }
  };

  const handlePaywallClick = async (placement: "preview_top" | "paywall" = "paywall") => {
    // The $24 flow had no begin_checkout at all, so its funnel was invisible
    // in GA. No PII: the payload is product identity only.
    track("begin_checkout", {
      currency: "USD",
      value: priceOf("suite"),
      items: [{ item_id: "career_pivot_suite", item_name: `$${priceOf("suite")} Career Pivot Suite` }],
      placement,
    });
    setError(null); setDebugInfo(null); setStep(STEPS.REDIRECTING);
    try {
      const resp = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resumeText, jobTitle, jobDesc, goals, email, writingSample,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.url) {
        throw new Error(data.error || `Checkout API ${resp.status}`);
      }
      saveDraft(STEPS.PREVIEW);
      track("checkout_redirect", { product: "career_pivot_suite" });
      window.location.href = data.url;
    } catch (err: any) {
      console.error(err);
      setError(`Could not start checkout: ${err.message}. Please try again or email ${SUPPORT_EMAIL}.`);
      setStep(STEPS.PREVIEW);
    }
  };

  const ErrorBanner = () =>
    error ? (
      <Card style={{ background: "var(--err-bg)", borderColor: "#FCA5A5", marginBottom: 20 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: "var(--err)", marginBottom: 6 }}>⚠️ Something went wrong</div>
        <div style={{ fontSize: 13, color: "var(--err)", marginBottom: 8 }}>{error}</div>
        {debugInfo && (
          <details style={{ fontSize: 12, color: "var(--muted)", marginTop: 8 }}>
            <summary style={{ cursor: "pointer" }}>Show technical details</summary>
            <pre style={{ marginTop: 8, padding: 8, background: "rgba(0,0,0,0.05)", borderRadius: 4, overflow: "auto", maxHeight: 120 }}>{debugInfo}</pre>
          </details>
        )}
      </Card>
    ) : null;

  const renderWelcome = () => (
    <div style={{ ...S.wrap, textAlign: "center", padding: "48px 0 20px" }}>
      <span style={S.tag}>Free preview · No account</span>
      <h1 style={{ ...S.h1, fontSize: "clamp(31px, 6.2vw, 46px)", lineHeight: 1.08, marginTop: 18, textWrap: "balance" }}>Does your SLP résumé <em>fit this job?</em></h1>
      <p style={{ ...S.p, maxWidth: 520, margin: "0 auto 28px", fontSize: 16 }}>Compare your résumé with a job posting. See where you meet the requirements, what’s missing and how to rewrite three bullets for free.</p>
      <button style={S.btn} onClick={() => { track("select_content", { content_type: "resume_preview_start" }); setStep(STEPS.RESUME); }}
        onMouseEnter={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent-light)")}
        onMouseLeave={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent)")}>
        Check my résumé free →
      </button>
      <p style={{ fontSize: 13, color: "var(--muted)", marginTop: 14 }}>About 3 minutes · Full package ${priceOf("suite")} once{wasNote("suite")}</p>

      {/* The product, shown rather than described. A 24-second motion cut of the before/after (Remotion,
          ~/Desktop/slp-transitions-video, ResumeTranslated-Wide), muted and looping; readers who ask for
          reduced motion get the still before/after instead. */}
      {reducedMotion ? (
        <img
          src="/marketing/resume-before-after-hero.png"
          width={1200}
          height={560}
          alt="Two résumé bullets before and after translation. Managed caseload of 55 students becomes managed a portfolio of 55 concurrent clients, running each engagement through assessment, goal-setting, delivery and documented outcome review."
          style={{ display: "block", width: "100%", maxWidth: 640, height: "auto", margin: "32px auto 0", borderRadius: 12, border: "1px solid var(--border)", boxShadow: "0 8px 30px rgba(27,27,30,0.08)" }}
        />
      ) : (
        <video
          src="/marketing/resume-translated-wide.mp4"
          poster="/marketing/resume-translated-wide-poster.jpg"
          width={1920}
          height={1080}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-label="A clinical résumé bullet rewritten, line by line, into the language a hiring manager reads."
          style={{ display: "block", width: "100%", maxWidth: 640, height: "auto", margin: "32px auto 0", borderRadius: 12, border: "1px solid var(--border)", boxShadow: "0 8px 30px rgba(27,27,30,0.08)", background: "#FAFAF9" }}
        />
      )}

      <Card style={{ marginTop: 36, textAlign: "left" }} highlight>
        <div style={{ fontSize: 14, fontWeight: 700, color: "var(--accent)", marginBottom: 4 }}>
          Free: no payment, no account
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>Just your email, so we can send your results.</div>
        {[
          "Match score against the job's actual requirements",
          "Requirement-by-requirement breakdown (covered / partial / gap)",
          "3 of your bullets translated",
          "Two things to do this week",
          "Stories from SLPs who made a similar move",
        ].map((t, i) => (
          <div key={i} style={{ fontSize: 14, display: "flex", gap: 8, padding: "3px 0" }}>
            <span style={{ color: "var(--accent)", flexShrink: 0 }}>✓</span>
            <span>{t}</span>
          </div>
        ))}
      </Card>

      <Card style={{ marginTop: 8, textAlign: "left" }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>
          Full package · ${priceOf("suite")} once{wasNote("suite")}
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
          Everything above, plus:
        </div>
        <DeliverablesGraphic />
        <div style={{ fontSize: 12, color: "var(--muted)", textAlign: "center", margin: "10px 0 16px" }}>
          What lands in your inbox: rewritten résumé content, a cover letter and a 90-day plan, with the résumé and letter as Word docs you keep.
        </div>
        {/* Twelve checkmarks in one grid read as a wall. Three groups of four,
            named for what each helps with, scan in the order a buyer uses them. */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px 22px" }}>
          {[
            { head: "Your résumé", items: ["Every bullet rewritten, not just 3", "Summary and skills section in the posting's own words", "Word doc downloads", "Rewrite any section on request, up to 10 times"] },
            { head: "Your application", items: ["Cover letter in your voice", "Screening-question answers", "LinkedIn headline and About section", `${COMPANY_COUNT} health and ed-tech companies that value clinical skills`] },
            { head: "Interviews and after", items: ["30-second elevator pitch", "Your answer to \"why are you leaving clinical work?\"", "What the job wants that you don't show yet, and how to close it", "Your 90-day transition plan"] },
          ].map((g) => (
            <div key={g.head}>
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.04em", textTransform: "uppercase", color: "var(--muted)", marginBottom: 4 }}>{g.head}</div>
              {g.items.map((t) => (
                <div key={t} style={{ fontSize: 14, display: "flex", gap: 8, padding: "3px 0", lineHeight: 1.45 }}>
                  <span style={{ color: "var(--accent)", flexShrink: 0 }}>✓</span>
                  <span>{t}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 10, lineHeight: 1.6 }}>
          The Word docs hold your rewritten content to drop into your own résumé layout. We don&rsquo;t reformat your whole file.
        </div>
      </Card>

      {/* The page used to end on a card with no button: a reader who scrolled
          through the package to decide had to scroll back up to start. */}
      {/* The one saturated panel on the page, the same device the homepage
          uses for its closing call (2026-11-21). */}
      <div style={{ ...FOREST_PANEL, margin: "26px 0 14px", padding: "clamp(28px, 5vw, 42px) 22px" }}>
        <div style={{ fontFamily: SERIF, fontWeight: 300, fontSize: "clamp(25px, 4.8vw, 34px)", lineHeight: 1.14, letterSpacing: "-0.01em", marginBottom: 18 }}>
          See three of your bullets <em>translated.</em>
        </div>
        <button style={{ ...S.btn, background: "#fff", color: "#002F15" }} onClick={() => { track("select_content", { content_type: "resume_preview_start" }); setStep(STEPS.RESUME); }}>Check my résumé free →</button>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,.84)", margin: "12px 0 0" }}>Free preview first. You pay only if you want the full package.</p>
      </div>

      <Card style={{ marginTop: 8, textAlign: "left" }}>
        <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Not sure what role you want yet?</div>
        <div style={{ fontSize: 14, color: "var(--text)", lineHeight: 1.65, marginBottom: 10 }}>
          Two options that don&rsquo;t need a job posting. Take the <a href="/quiz" style={{ color: "var(--accent)", fontWeight: 600 }}>2-minute career quiz</a> for a direction with real salary ranges, or start here and pick{" "}
          <strong style={{ color: "var(--accent)" }}>&ldquo;{NOT_SURE_LABEL}&rdquo;</strong> on the next screen for free role matches from your résumé.
        </div>
        <div style={{ fontSize: 13, color: "var(--muted)", lineHeight: 1.6 }}>
          From either one you can add the <strong>Pivot Report</strong> (${priceOf("report")}): the stage you&rsquo;re actually in, the three paths your résumé already fits, the first job title to apply for in each, and a 30-day plan.
        </div>
      </Card>
    </div>
  );

  const renderResume = () => (
    <div style={S.wrap}>
      <ProgressBar step={1} total={posting ? 2 : 4} />
      {posting && (
        <Card highlight style={{marginBottom:22}}>
          <div style={{fontSize:14,fontWeight:600,color:"var(--accent)"}}>{posting.company}</div>
          <h1 style={{...S.h2,fontSize:25,margin:"6px 0 12px"}}>{posting.title}</h1>
          {posting.description ? <>
            <p style={{...S.p,marginBottom:12}}>We’ve loaded the posting. Add your résumé to see which requirements you meet, what’s missing and three rewritten bullets. Free, no card needed.</p>
            <details>
              <summary style={{cursor:"pointer",color:"var(--accent)",fontWeight:600}}>Review or edit the posting</summary>
              <label style={{...S.label,marginTop:14}} htmlFor="fit-description">Job description</label>
              <textarea id="fit-description" style={{...S.textarea,minHeight:220}} value={jobDesc} onChange={e=>setJobDesc(e.target.value)} />
              <button style={S.btnOut} onClick={()=>setJobDesc(posting.description)}>Restore original</button>
            </details>
          </> : <p style={S.p}>We loaded the title and link. Open the original posting and paste its text below to check your fit.</p>}
          <a href={posting.url} target="_blank" rel="noopener noreferrer" style={{display:"inline-block",fontSize:14,marginTop:12,color:"var(--accent)"}}>View original posting ↗</a>
          {!posting.description && <textarea aria-label="Job description" style={{...S.textarea,minHeight:180,marginTop:12}} value={jobDesc} onChange={e=>setJobDesc(e.target.value)} />}
          {jobDesc.trim().length<50 && <p role="alert">Include at least 50 characters from the job posting to continue.</p>}
        </Card>
      )}
      {carriedFromQuiz && (
        <Card highlight style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent)" }}>
            ✓ Carried over from your quiz: {carriedFromQuiz}
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4, lineHeight: 1.6 }}>
            We'll target that. Add your résumé and we'll show you how your experience already maps to it. You can change the target on the next screen.
          </div>
        </Card>
      )}
      <h2 style={S.h2}>{posting ? "Add your résumé" : "Let's start with your résumé."}</h2>
      <ErrorBanner />
      <p style={S.p}>PDF, Word, or paste it in.</p>
      <p style={{ ...S.p, fontSize: 14 }}>Your file is sent to our server to extract the text. Remove patient and student identifiers before sharing. You can also leave out your home address, phone number and references. Keep the work examples and results.</p>

      <div style={{ display: "flex", gap: 0, marginBottom: 20, borderBottom: "1px solid var(--border)" }}>
        {(["upload", "paste"] as const).map((mode) => (
          <button key={mode} onClick={() => setInputMode(mode)} style={{
            padding: "10px 20px", fontSize: 14, fontWeight: inputMode === mode ? 600 : 400,
            color: inputMode === mode ? "var(--accent)" : "var(--muted)",
            background: "none", border: "none", cursor: "pointer",
            borderBottom: inputMode === mode ? "2px solid var(--accent)" : "2px solid transparent",
            fontFamily: "'DM Sans', sans-serif",
          }}>{mode === "upload" ? "📎 Upload file" : "📋 Paste text"}</button>
        ))}
      </div>

      {inputMode === "upload" ? (
        <div onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }} onDragLeave={() => setIsDragging(false)} onDrop={handleDrop} onClick={() => fileInputRef.current?.click()} style={{
          border: `2px dashed ${isDragging ? "var(--accent)" : "var(--border)"}`, borderRadius: 12,
          padding: "48px 24px", textAlign: "center", background: isDragging ? "var(--accent-bg-subtle)" : "var(--card)",
          cursor: "pointer", marginBottom: 16,
        }}>
          <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt,.md" style={{ display: "none" }} onChange={(e) => handleFile(e.target.files?.[0])} />
          {parsing ? (
            <div>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📄</div>
              <div style={{ fontSize: 15, fontWeight: 500 }}>Reading your résumé…</div>
            </div>
          ) : fileName ? (
            <div>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📄</div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{fileName}</div>
              <div style={{ fontSize: 13, color: resumeText.length > 100 ? "var(--accent)" : "var(--warn)", marginTop: 4 }}>
                {resumeText.length > 100 ? `✓ ${resumeText.split(/\s+/).length} words extracted` : "⚠ We couldn't read much of that file. Try Paste text."}
              </div>
              <button onClick={(e) => { e.stopPropagation(); setFileName(""); setResumeText(""); }} style={{ marginTop: 8, fontSize: 13, color: "var(--muted)", background: "none", border: "none", cursor: "pointer", textDecoration: "underline", fontFamily: "'DM Sans', sans-serif" }}>Remove</button>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📎</div>
              <div style={{ fontSize: 15, fontWeight: 500 }}>Choose your résumé file</div>
              <div style={{ fontSize: 13, color: "var(--light)", marginTop: 6 }}>or drag it here · PDF, DOCX or TXT, up to 5MB</div>
            </div>
          )}
        </div>
      ) : (
        <textarea style={{ ...S.textarea, minHeight: 200 }} value={resumeText} onChange={(e) => setResumeText(e.target.value)}
          placeholder={"Paste your full résumé here, or the Experience section of your LinkedIn profile."} onFocus={focusB} onBlur={blurB} />
      )}

      {/* Most people on a phone have no résumé file on it. Same route the report intake offers. */}
      {inputMode === "upload" && !fileName && !parsing && (
        <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>
          No résumé on this device? Copy the Experience section of your LinkedIn profile and{" "}
          <button type="button" onClick={() => setInputMode("paste")} style={{ background: "none", border: "none", padding: 0, font: "inherit", color: "var(--accent)", fontWeight: 600, textDecoration: "underline", cursor: "pointer" }}>paste it here</button>.
        </p>
      )}

      {fileError && <div style={{ fontSize: 13, color: "var(--err)", marginBottom: 12 }}>{fileError}</div>}
      <p style={{ fontSize: 13, color: "var(--light)", marginBottom: courseNumbers ? 10 : 20 }}>Numbers make the difference: caseload size, evaluations a year, people you trained, one outcome you moved. Put them in even if the résumé leaves them out.</p>
      {courseNumbers && !resumeText.includes("Numbers from my clinical work:") && (
        <div style={{ marginBottom: 20, padding: "10px 14px", borderRadius: 10, background: "var(--accent-bg-subtle)", border: "1px solid var(--accent-bg)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 13.5 }}>You mined {courseNumbers.split("\n").length - 1} numbers in the course. Add them under your résumé so every bullet gets one.</span>
          <button type="button" style={{ ...S.btn, padding: "8px 14px", fontSize: 13.5 }} onClick={() => setResumeText((t) => (t.trim() ? `${t.trim()}\n\n${courseNumbers}` : courseNumbers))}>Add my numbers</button>
        </div>
      )}

      <div style={{ display: "flex", gap: 12 }}>
        {posting ? <a href="/jobs" style={{...S.btnOut,textDecoration:"none"}}>← All jobs</a> : <button style={S.btnOut} onClick={() => setStep(STEPS.WELCOME)}>← Back</button>}
        <button style={{...S.btn,opacity:resumeText.length<50 || parsing || (posting && jobDesc.trim().length<50) ? 0.4 : 1}}
          disabled={resumeText.length<50 || parsing || (!!posting && jobDesc.trim().length<50)}
          onClick={()=>{ setError(null); setStep(posting ? STEPS.EMAIL : reportIntent ? STEPS.REPORT_INTAKE : STEPS.GOALS); }}>Continue →</button>
      </div>
      {resumeText.length < 50 && !parsing && (
        <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>Upload or paste your résumé to continue.</p>
      )}
    </div>
  );

  const goalExtrasOpen = showGoalExtras || !!goals.topSkills || !!goals.whyLeaving || (goals.targetIndustries || []).length > 0;
  const renderGoals = () => (
    <div style={S.wrap}>
      <ProgressBar step={2} total={isExploreMode ? 3 : 4} />
      <h2 style={S.h2}>Tell us about your transition.</h2>

      <ErrorBanner />

      {carriedFromQuiz && (
        <Card highlight style={{ marginBottom: 20 }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent)" }}>
            ✓ Pre-selected from your quiz: {carriedFromQuiz}
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4, lineHeight: 1.6 }}>
            Nothing to re-answer. Hit Continue, or change anything below if your thinking has moved on.
          </div>
        </Card>
      )}

      <div style={{ marginBottom: 24 }}>
        <label style={S.label}>What kind of work interests you? <span style={{ fontWeight: 400, color: "var(--light)" }}>(pick all that apply)</span></label>
        <div style={{ display: "flex", flexWrap: "wrap" }}>
          {ROLE_OPTIONS.map((r) => (
            <Chip key={r} label={r} selected={goals.targetRoles.includes(r)} onClick={() => {
              setGoals((p) => ({
                ...p,
                targetRoles: p.targetRoles.includes(r)
                  ? p.targetRoles.filter((x) => x !== r)
                  : [...p.targetRoles.filter((x) => x !== NOT_SURE_OPTION), r],
              }));
            }} />
          ))}
        </div>
        {!isExploreMode && goalExtrasOpen && (
          <div style={{ marginTop: 18 }}>
            <label style={S.label}>Any industry preference? <span style={{ fontWeight: 400, color: "var(--muted)" }}>(optional, since most of these roles exist in every industry)</span></label>
            <div style={{ display: "flex", flexWrap: "wrap" }}>
              {INDUSTRY_OPTIONS.map((ind) => {
                const sel = (goals.targetIndustries || []).includes(ind);
                const isOpen = ind === "Open to any";
                return (
                  <Chip key={ind} label={ind} selected={sel} onClick={() => {
                    setGoals((p) => {
                      const cur = p.targetIndustries || [];
                      if (isOpen) return { ...p, targetIndustries: sel ? [] : ["Open to any"] };
                      const next = cur.includes(ind)
                        ? cur.filter((x) => x !== ind)
                        : [...cur.filter((x) => x !== "Open to any"), ind];
                      return { ...p, targetIndustries: next };
                    });
                  }} />
                );
              })}
            </div>
          </div>
        )}

        <div style={{ marginTop: 18, padding: "12px 14px", background: isExploreMode ? "var(--accent-bg-subtle)" : "var(--bg)", borderRadius: 8, border: `1px solid ${isExploreMode ? "var(--accent)" : "var(--border)"}` }}>
          <Chip label={NOT_SURE_LABEL} selected={isExploreMode} onClick={() => {
            setGoals((p) => ({ ...p, targetRoles: isExploreMode ? [] : [NOT_SURE_OPTION] }));
          }} />
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
            Choose this and we'll suggest roles based on what you enjoy doing instead of translating for one specific job.
          </div>
        </div>
      </div>

      {isExploreMode && (
        <div style={{ marginBottom: 24, padding: 20, background: "var(--accent-bg-subtle)", borderRadius: 12, border: "1px solid var(--accent-bg)" }}>
          <label style={{ ...S.label, color: "var(--accent)", fontSize: 15, marginBottom: 4 }}>What aspects of your work do you actually enjoy?</label>
          <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12, marginTop: 0 }}>Pick at least 3. Be honest, because this is what we use to suggest roles that fit you.</p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {WORK_PREFERENCES.map((p) => {
              const sel = goals.workPreferences.includes(p.id);
              return (
                <button type="button" aria-pressed={sel} key={p.id} onClick={() => {
                  setGoals((prev) => ({ ...prev, workPreferences: sel ? prev.workPreferences.filter((x) => x !== p.id) : [...prev.workPreferences, p.id] }));
                }} style={{
                  display: "block", width: "100%", textAlign: "left", fontFamily: "inherit",
                  padding: "10px 12px", border: `1.5px solid ${sel ? "var(--accent)" : "var(--border)"}`,
                  background: sel ? "#fff" : "var(--card)", borderRadius: 8, cursor: "pointer", transition: "all 0.15s",
                }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: sel ? "var(--accent)" : "var(--text)" }}>
                    {sel && "✓ "}{p.label}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{p.desc}</div>
                </button>
              );
            })}
          </div>

          <div style={{ marginTop: 20 }}>
            <label style={{ ...S.label, color: "var(--accent)", fontSize: 15, marginBottom: 4 }}>Where are you in this so far?</label>
            <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12, marginTop: 0 }}>
              There&rsquo;s no wrong answer. It tells us which advice is useful to you right now and which would just be noise.
            </p>
            {STAGE_OPTIONS.map((s) => {
              const sel = goals.transitionStage === s.label;
              return (
                <button type="button" aria-pressed={sel} key={s.id} onClick={() => setGoals((prev) => ({ ...prev, transitionStage: s.label }))} style={{
                  display: "block", width: "100%", textAlign: "left", fontFamily: "inherit",
                  padding: "11px 14px", border: `1.5px solid ${sel ? "var(--accent)" : "var(--border)"}`,
                  background: sel ? "#fff" : "var(--card)", borderRadius: 8, cursor: "pointer",
                  marginBottom: 8, fontSize: 14, lineHeight: 1.5,
                  color: sel ? "var(--accent)" : "var(--text)", fontWeight: sel ? 600 : 400,
                }}>
                  {sel && "✓ "}{s.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!goalExtrasOpen && (
        <button type="button" onClick={() => setShowGoalExtras(true)} style={{ background: "none", border: "none", padding: 0, marginBottom: 22, color: "var(--accent)", fontWeight: 600, fontSize: 14, cursor: "pointer", fontFamily: "inherit" }}>
          + Add {isExploreMode ? "" : "an industry, "}skills or your reason for leaving (optional)
        </button>
      )}
      {goalExtrasOpen && (<>
      <div style={{ marginBottom: 20 }}>
        <label style={S.label}>Skills to highlight <span style={{ fontWeight: 400, color: "var(--muted)" }}>(optional)</span></label>
        <textarea style={{ ...S.textarea, minHeight: 70 }} placeholder="data analysis, project management, training..." value={goals.topSkills} onChange={(e) => setGoals((p) => ({ ...p, topSkills: e.target.value }))} onFocus={focusB} onBlur={blurB} />
      </div>

      <div style={{ marginBottom: 24 }}>
        <label style={S.label}>Why are you transitioning? <span style={{ fontWeight: 400, color: "var(--muted)" }}>(optional)</span></label>
        <textarea style={{ ...S.textarea, minHeight: 60 }} placeholder="Burnout? Curiosity? Want autonomy? Be honest. It never appears in your documents and only shapes how we frame your story." value={goals.whyLeaving} onChange={(e) => setGoals((p) => ({ ...p, whyLeaving: e.target.value }))} onFocus={focusB} onBlur={blurB} />
      </div>
      </>)}

      <div style={{ display: "flex", gap: 12 }}>
        <button style={S.btnOut} onClick={() => { track("select_content", { content_type: "resume_preview_start" }); setStep(STEPS.RESUME); }}>← Back</button>
        {isExploreMode ? (
          <button style={{ ...S.btn, opacity: goals.workPreferences.length < 3 ? 0.4 : 1 }} disabled={goals.workPreferences.length < 3} onClick={generateExplore}>Explore My Career Paths →</button>
        ) : (
          <button style={{ ...S.btn, opacity: goals.targetRoles.length === 0 ? 0.4 : 1 }} disabled={goals.targetRoles.length === 0} onClick={() => setStep(STEPS.JOB)}>Continue →</button>
        )}
      </div>
      {(isExploreMode ? goals.workPreferences.length < 3 : goals.targetRoles.length === 0) && (
        <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>{isExploreMode ? "Pick at least 3 things you enjoy to continue." : "Pick at least one kind of work to continue."}</p>
      )}
    </div>
  );

  const renderJob = () => (
    <div style={S.wrap}>
      <ProgressBar step={3} total={4} />
      <h2 style={S.h2}>Paste the job you're targeting.</h2>
      <p style={S.p}>The more specific, the better the translation.</p>
      <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "-8px 0 18px" }}>
        No posting picked yet?{" "}
        <a href="/jobs" target="_blank" rel="noopener" style={{ color: "var(--accent)", fontWeight: 600 }}>Browse open roles at companies that value clinical skills</a>, then come back to this tab.
      </p>

      <ErrorBanner />

      <div style={{ marginBottom: 20 }}>
        <label style={S.label}>Job title</label>
        <input style={S.input} placeholder="e.g., Customer Success Manager" value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} onFocus={focusB} onBlur={blurB} />
      </div>
      <div style={{ marginBottom: 20 }}>
        <label style={S.label}>Job description</label>
        <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
          <input
            style={{ ...S.input, flex: 1, minWidth: 220, fontSize: 14 }}
            placeholder="Paste a job link and we'll try to fetch it…"
            value={jobUrl}
            onChange={(e) => setJobUrl(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); fetchJobFromUrl(); } }}
            onFocus={focusB}
            onBlur={blurB}
          />
          <button
            style={{ ...S.btnOut, whiteSpace: "nowrap", opacity: jobUrl.trim() && !fetchingJob ? 1 : 0.5 }}
            disabled={!jobUrl.trim() || fetchingJob}
            onClick={fetchJobFromUrl}
          >
            {fetchingJob ? "Fetching…" : "Fetch"}
          </button>
        </div>
        {jobFetchNote && (
          <div style={{ fontSize: 13, color: jobFetchNote.ok ? "var(--accent)" : "var(--warn)", marginBottom: 10, lineHeight: 1.5 }}>
            {jobFetchNote.msg}
          </div>
        )}
        <textarea style={{ ...S.textarea, minHeight: 200 }} placeholder="…or paste the complete description here." value={jobDesc} onChange={(e) => setJobDesc(e.target.value)} onFocus={focusB} onBlur={blurB} />
        <p style={{ fontSize: 12, color: "var(--light)", marginTop: 6 }}>
          Heads up: LinkedIn and Indeed block automated readers, so links from those usually need a copy-paste. Company career pages and Greenhouse/Lever links normally work.
        </p>
      </div>

      <div style={{ marginBottom: 24 }}>
        <button onClick={() => setShowWritingSample(!showWritingSample)} style={{
          background: "none", border: "1px dashed var(--border)", borderRadius: 8,
          padding: "10px 14px", width: "100%", textAlign: "left", cursor: "pointer",
          fontFamily: "'DM Sans', sans-serif",
        }}>
          <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent)" }}>
            {showWritingSample ? "▾" : "▸"} Recommended: add a writing sample so it sounds like you, not AI
          </div>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
            Hiring managers increasingly reject applications that read as AI-written. Paste an old cover letter, email or article and your cover letter comes back in your own voice.
          </div>
        </button>

        {showWritingSample && (
          <div style={{ marginTop: 12, padding: 16, background: "var(--accent-bg-subtle)", borderRadius: 8 }}>
            <input ref={writingFileRef} type="file" accept=".pdf,.docx,.txt,.md" style={{ display: "none" }} onChange={(e) => handleWritingSampleFile(e.target.files?.[0])} />

            {writingSampleFileName && (
              <div style={{ fontSize: 13, color: "var(--accent)", marginBottom: 8 }}>
                ✓ {writingSampleFileName} ({writingSample.split(/\s+/).length} words)
                <button onClick={() => { setWritingSampleFileName(""); setWritingSample(""); }} style={{ marginLeft: 8, fontSize: 12, background: "none", border: "none", color: "var(--muted)", cursor: "pointer", textDecoration: "underline" }}>Remove</button>
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <button onClick={() => writingFileRef.current?.click()} style={{ ...S.btnOut, fontSize: 13, padding: "6px 14px" }}>📎 Upload Sample</button>
              <span style={{ fontSize: 12, color: "var(--muted)", alignSelf: "center" }}>or paste below:</span>
            </div>

            <textarea style={{ ...S.textarea, minHeight: 100, fontSize: 13 }}
              placeholder="Paste a cover letter, email, or any writing that sounds like you. We'll mirror your tone in the AI-generated cover letter."
              value={writingSample} onChange={(e) => { setWritingSample(e.target.value); if (writingSampleFileName) setWritingSampleFileName(""); }}
              onFocus={focusB} onBlur={blurB} />
            <div style={{ fontSize: 11, color: "var(--light)", marginTop: 4 }}>
              💡 Even 100-200 words is enough to capture your voice
            </div>
          </div>
        )}
      </div>

      <div style={{ display: "flex", gap: 12 }}>
        <button style={S.btnOut} onClick={() => setStep(STEPS.GOALS)}>← Back</button>
        <button style={{ ...S.btn, opacity: (jobDesc.length < 50 || !jobTitle) ? 0.4 : 1 }} disabled={jobDesc.length < 50 || !jobTitle} onClick={() => setStep(STEPS.EMAIL)}>Continue →</button>
      </div>
      {(jobDesc.length < 50 || !jobTitle) && (
        <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>Add the job title and paste the description to continue.</p>
      )}
    </div>
  );

  const renderEmail = () => (
    <div style={S.wrap}>
      <ProgressBar step={posting ? 2 : 4} total={posting ? 2 : 4} />
      {posting && <p style={S.p}>{jobTitle} · {posting.company}</p>}
      <h2 style={S.h2}>Where should we send your preview?</h2>
      <p style={S.p}>We'll email it with a link back, so you can pick it up later or on another device.</p>
      <div style={{ marginBottom: 24 }}>
        <label style={S.label} htmlFor="suite-email">Email address</label>
        <input id="suite-email" style={S.input} type="email" inputMode="email" autoComplete="email" placeholder="you@email.com" value={email} onChange={(e) => setEmail(e.target.value)} onFocus={focusB} onBlur={blurB}
          onKeyDown={(e) => { if (e.key === "Enter" && EMAIL_OK.test(email.trim())) generatePreview(); }} />
        <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>
          You'll also get our emails about leaving clinical work. One click unsubscribes.
        </p>
      </div>
      <div style={{ display: "flex", gap: 12, marginBottom: 8 }}>
        <button style={S.btnOut} onClick={() => setStep(posting ? STEPS.RESUME : STEPS.JOB)}>← Back</button>
        <button style={{ ...S.btn, opacity: !EMAIL_OK.test(email.trim()) ? 0.4 : 1 }} disabled={!EMAIL_OK.test(email.trim())} onClick={generatePreview}>Generate my free preview →</button>
      </div>
      {!EMAIL_OK.test(email.trim()) && (
        <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 0, marginBottom: 16 }}>Enter your email to continue.</p>
      )}
    </div>
  );

  const renderProcessing = () => (
    <div style={{ ...S.wrap, textAlign: "center", padding: "80px 0" }}>
      <div style={{ width: 48, height: 48, border: "3px solid var(--border)", borderTopColor: "var(--accent)", borderRadius: "50%", margin: "0 auto 24px", animation: "spin 0.8s linear infinite" }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <h2 style={{ ...S.h2, marginBottom: 12 }}>{isExploreMode ? "Building your career exploration..." : "Translating your experience..."}</h2>
      <p style={{ ...S.p, maxWidth: 400, margin: "0 auto" }}>{loadMsg}</p>
      <p style={{ fontSize: 12, color: "var(--light)", marginTop: 16 }}>This takes 30 to 60 seconds. Keep this tab open.</p>
    </div>
  );

  const renderReportIntake = () => (
    <div style={S.wrap}>
      <ProgressBar step={2} total={2} />
      <h2 style={S.h2}>Last step before your report.</h2>
      <p style={S.p}>
        Two quick things so the report meets you where you are, then straight to checkout.
      </p>

      <ErrorBanner />

      <div style={{ marginBottom: 22 }}>
        <label style={{ ...S.label, fontSize: 15 }}>Where are you in this so far?</label>
        {STAGE_OPTIONS.map((s) => {
          const sel = goals.transitionStage === s.label;
          return (
            <button type="button" aria-pressed={sel} key={s.id} onClick={() => setGoals((prev) => ({ ...prev, transitionStage: s.label }))} style={{
              display: "block", width: "100%", textAlign: "left", fontFamily: "inherit",
              padding: "12px 14px", border: `1.5px solid ${sel ? "var(--accent)" : "var(--border)"}`,
              background: sel ? "var(--accent-bg-subtle)" : "var(--card)", borderRadius: 8, cursor: "pointer",
              marginBottom: 8, fontSize: 14, lineHeight: 1.5,
              color: sel ? "var(--accent)" : "var(--text)", fontWeight: sel ? 600 : 400,
            }}>
              {sel && "✓ "}{s.label}
            </button>
          );
        })}
      </div>

      <div style={{ marginBottom: 24 }}>
        <label style={S.label}>Why are you transitioning? <span style={{ fontWeight: 400, color: "var(--light)" }}>(optional)</span></label>
        <textarea style={{ ...S.textarea, minHeight: 60 }} placeholder="Be honest. This never appears anywhere, it only shapes the advice." value={goals.whyLeaving} onChange={(e) => setGoals((p) => ({ ...p, whyLeaving: e.target.value }))} onFocus={focusB} onBlur={blurB} />
      </div>

      <button
        style={{ ...S.btn, width: "100%", padding: "15px", fontSize: 16, opacity: goals.transitionStage ? 1 : 0.5 }}
        disabled={!goals.transitionStage}
        onClick={handleReportClick}
        onMouseEnter={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent-light)")}
        onMouseLeave={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent)")}
      >
        Get my Pivot Report · ${priceOf("report")}{"\u00a0"}→
      </button>
      <p style={{ fontSize: 12, color: "var(--light)", textAlign: "center", marginTop: 8 }}>
        One-time payment via Stripe. Emailed to you + shown right here. 30-day refund if it doesn't help.
      </p>
    </div>
  );

  const renderRedirecting = () => (
    <div style={{ ...S.wrap, textAlign: "center", padding: "80px 0" }}>
      <div style={{ width: 48, height: 48, border: "3px solid var(--border)", borderTopColor: "var(--accent)", borderRadius: "50%", margin: "0 auto 24px", animation: "spin 0.8s linear infinite" }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      <h2 style={{ ...S.h2, marginBottom: 12 }}>Redirecting to secure checkout…</h2>
      <p style={{ ...S.p, maxWidth: 400, margin: "0 auto" }}>You'll be sent to Stripe to complete payment, then back here to see your results.</p>
    </div>
  );

  const renderExploreResults = () => {
    if (!exploreResults) return null;
    const { personalitySnapshot, topRoleMatches, transferableStrengths, exploratoryActions, warningQuestions } = exploreResults;

    return (
      <div style={S.wrap}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <span style={S.tag}>Career exploration</span>
          <h2 style={{ ...S.h2, marginTop: 12 }}>Where your experience points</h2>
        </div>

        <Card highlight>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--accent)", letterSpacing: "0.04em", marginBottom: 6 }}>YOUR PROFESSIONAL SNAPSHOT</div>
          <div style={{ fontSize: 15, lineHeight: 1.7 }}>{personalitySnapshot}</div>
        </Card>

        <Card>
          <h3 style={{ ...S.h3, marginBottom: 16 }}>Roles that fit you best</h3>
          {topRoleMatches?.map((r: any, i: number) => (
            <div key={i} style={{ padding: 16, marginBottom: 12, border: "1px solid var(--border)", borderRadius: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 8 }}>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{r.role}</div>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 12, background: r.transitionDifficulty === "Easy" ? "#DCE1D2" : r.transitionDifficulty === "Moderate" ? "#FEF3C7" : "#FEE2E2", color: r.transitionDifficulty === "Easy" ? "#004820" : r.transitionDifficulty === "Moderate" ? "#92400E" : "#991B1B" }}>{r.transitionDifficulty}</span>
                  <span style={{ fontSize: 18, fontWeight: 700, color: "var(--accent)" }}>{r.matchScore}%</span>
                </div>
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8, lineHeight: 1.6 }}>{r.fit}</div>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12, color: "var(--muted)" }}>
                <span>💰 {r.salaryRange}</span>
                <span>📅 {r.dayInLife}</span>
              </div>
            </div>
          ))}
        </Card>

        <Card>
          <h3 style={{ ...S.h3, marginBottom: 12 }}>What you already have</h3>
          <p style={{ fontSize: 13, color: "var(--light)", marginBottom: 12 }}>What you already have that the market wants:</p>
          {transferableStrengths?.map((s: any, i: number) => (
            <div key={i} style={{ padding: "12px 14px", background: "var(--accent-bg-subtle)", borderRadius: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600, color: "var(--accent)" }}>{s.strength}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}><strong style={{ color: "var(--text)" }}>Where it shows up:</strong> {s.evidence}</div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 4 }}><strong style={{ color: "var(--text)" }}>How to sell it:</strong> {s.sellsAs}</div>
            </div>
          ))}
        </Card>

        <Card>
          <h3 style={{ ...S.h3, marginBottom: 12 }}>Try this week</h3>
          {exploratoryActions?.map((a: any, i: number) => (
            <div key={i} style={{ padding: "10px 0 10px 14px", borderLeft: "2px solid var(--accent)", marginBottom: 8 }}>
              <div style={{ fontSize: 14, fontWeight: 600 }}>{a.action} <span style={{ fontSize: 12, fontWeight: 400, color: "var(--light)" }}>· {a.timeNeeded}</span></div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>{a.why}</div>
            </div>
          ))}
        </Card>

        <Card>
          <h3 style={{ ...S.h3, marginBottom: 12 }}>Honest questions to sit with</h3>
          <p style={{ fontSize: 13, color: "var(--light)", marginBottom: 12 }}>Before you commit to a direction:</p>
          {warningQuestions?.map((q: string, i: number) => (
            <div key={i} style={{ fontSize: 14, padding: "10px 14px", background: "var(--warn-bg)", borderRadius: 8, marginBottom: 8, color: "var(--text)", lineHeight: 1.6 }}>
              {q}
            </div>
          ))}
        </Card>

        <Card style={{ textAlign: "center", border: "1.5px solid var(--accent)", background: "linear-gradient(135deg, var(--accent-bg-subtle) 0%, #fff 100%)" }}>
          <h3 style={{ ...S.h2, fontSize: 22, marginBottom: 8 }}>Want the full picture?</h3>
          <p style={{ ...S.p, maxWidth: 460, margin: "0 auto 6px" }}>
            This was the overview. Your <strong>Pivot Report</strong> goes deeper: which stage you&rsquo;re in and what to ignore for now, your top 3 paths with the first job title to apply for in each, and a week-by-week 30-day plan, built from your résumé and answers and emailed to keep.
          </p>
          <button style={{ ...S.btn, padding: "14px 40px", fontSize: 16, marginTop: 10 }} onClick={handleReportClick}
            onMouseEnter={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent-light)")}
            onMouseLeave={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent)")}>
            Get my Pivot Report · ${priceOf("report")}{"\u00a0"}→
          </button>
          <p style={{ fontSize: 12, color: "var(--light)", marginTop: 8 }}>One-time payment. No subscription, ever. 30-day refund if it doesn't help.</p>
        </Card>

        <Card style={{ textAlign: "center" }}>
          <p style={{ fontSize: 14, color: "var(--muted)", margin: "0 0 10px" }}>Already know which role you're going after? Skip the report and translate your resume for a real job posting instead.</p>
          <button style={S.btnOut} onClick={() => {
            setGoals((p) => ({ ...p, targetRoles: [], targetIndustries: [], workPreferences: [] }));
            setExploreResults(null);
            setStep(STEPS.GOALS);
          }}>Translate for a specific role →</button>
        </Card>

        <div style={{ textAlign: "center", marginTop: 12 }}>
          <button style={{ ...S.btnOut, fontSize: 13 }} onClick={() => { setStep(STEPS.WELCOME); setExploreResults(null); }}>← Start over</button>
        </div>
      </div>
    );
  };

  const renderPreview = () => {
    if (!preview) return null;
    const { matchScore, matchLevel, snapshot, requirementsCoverage, translatedBullets, quickWins } = preview;
    const stories = getRelevantStories({ targetRoles: goals.targetRoles, jobTitle });

    return (
      <div style={S.wrap}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <span style={S.tag}>Free preview</span>
          <h2 style={{ ...S.h2, marginTop: 12 }}>Your SLP → {jobTitle} translation</h2>
        </div>

        <ErrorBanner />

        <Card highlight>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 56, fontWeight: 300, color: "var(--accent)", fontFamily: "'Fraunces', Georgia, serif", lineHeight: 1 }}>{matchScore}%</div>
            <div style={{ fontSize: 15, fontWeight: 600, color: "var(--accent)", marginBottom: 10 }}>{levelLabel(matchLevel)}</div>
            {/* Left-aligned: nine centred lines on a phone have no edge to read down. */}
            <p style={{ fontSize: 14.5, color: "var(--text)", margin: 0, lineHeight: 1.6, textAlign: "left" }}>{snapshot}</p>
          </div>
        </Card>
        {previewNote && (
          <p style={{ fontSize: 13, color: "var(--muted)", textAlign: "center", margin: "-6px 0 16px" }}>
            {previewNote === "emailed"
              ? `We emailed this preview to ${email.trim()} with a link back to it.`
              : "Opened from your email. Your résumé and the posting are still in place."}
          </p>
        )}

        {/* The only buy button used to sit ~2,000px down, under the whole
            preview. The score is the moment of value, so offer it here too
            (GA placement preview_top vs paywall). */}
        <div style={{ textAlign: "center", margin: "0 0 22px" }}>
          <button style={{ ...S.btn, padding: "13px 24px", minHeight: 46, fontSize: 15 }} onClick={() => handlePaywallClick("preview_top")}>
            Rewrite every bullet for this job · ${priceOf("suite")}{"\u00a0"}→
          </button>
          <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>
            Plus the cover letter, your LinkedIn and the interview answers. One payment, 30-day refund.
            {wasOf("suite") ? ` $${priceOf("suite")} ${SALE.note}, usually $${wasOf("suite")}.` : ""}
          </div>
        </div>

        {requirementsCoverage?.length > 0 && (
          <Card>
            <h3 style={{ ...S.h3, marginBottom: 4 }}>How your score breaks down</h3>
            <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>The job&rsquo;s top requirements, checked against your résumé:</p>
            <CoverageTable items={requirementsCoverage} />
          </Card>
        )}

        <Card>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
            <h3 style={{ ...S.h3, margin: 0 }}>{translatedBullets?.length === 3 ? "Three of your bullets, rewritten" : "Your bullets, rewritten"}</h3>
            <CopyButton text={translatedBullets?.map((b: any) => b.translated).join("\n\n")} label="Copy all" />
          </div>
          {translatedBullets?.map((b: any, i: number) => (
            <div key={i} style={{ marginBottom: i < translatedBullets.length - 1 ? 20 : 0 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--light)", marginBottom: 4, letterSpacing: "0.04em" }}>BEFORE</div>
              <div style={{ fontSize: 14, color: "var(--muted)", padding: "8px 12px", background: "#F9FAFB", borderRadius: 6, marginBottom: 8, borderLeft: "3px solid var(--border)", lineHeight: 1.6 }}>{b.original}</div>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--accent)", marginBottom: 4, letterSpacing: "0.04em" }}>AFTER</div>
              <div style={{ fontSize: 14, color: "var(--text)", padding: "8px 12px", background: "var(--accent-bg-subtle)", borderRadius: 6, borderLeft: "3px solid var(--accent)", lineHeight: 1.6, fontWeight: 500 }}>{b.translated}</div>
              {i < translatedBullets.length - 1 && <div style={{ height: 1, background: "var(--border)", margin: "16px 0" }} />}
            </div>
          ))}
        </Card>

        {quickWins?.length > 0 && (
          <Card>
            <h3 style={{ ...S.h3, marginBottom: 10 }}>{quickWins.length === 2 ? "Two things to do this week" : "To do this week"}</h3>
            {quickWins.map((w: string, i: number) => (
              <div key={i} style={{ fontSize: 14, color: "var(--text)", padding: "6px 0 6px 12px", borderLeft: "2px solid var(--accent)", marginBottom: 8, lineHeight: 1.6 }}>{w}</div>
            ))}
          </Card>
        )}

        {stories.length > 0 && (
          <Card>
            <h3 style={{ ...S.h3, marginBottom: 10 }}>SLPs who made similar transitions</h3>
            {stories.map((s, i) => (
              <div key={i} style={{ padding: "10px 14px", background: i % 2 === 0 ? "var(--accent-bg-subtle)" : "#F9FAFB", borderRadius: 8, marginBottom: 8 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{s.name}: {s.from} → {s.to}</div>
                <div style={{ fontSize: 13, color: "var(--muted)", fontStyle: "italic", marginTop: 4 }}>"{s.quote}"</div>
              </div>
            ))}
          </Card>
        )}

        <Card style={{ textAlign: "center", border: "1.5px solid var(--accent)", background: "linear-gradient(135deg, var(--accent-bg-subtle) 0%, #fff 100%)" }}>
          <h3 style={{ ...S.h2, fontSize: 22, marginBottom: 8 }}>Get the full translation package</h3>
          <p style={{ ...S.p, maxWidth: 440, margin: "0 auto 16px" }}>Every bullet rewritten, the cover letter, what the job wants that you don&rsquo;t show yet, interview prep and your LinkedIn, all for this exact role.</p>
          {/* Left-aligned: a centred checklist has a ragged left edge the eye can't scan down. */}
          <div style={{ display: "inline-block", textAlign: "left", maxWidth: 440 }}>
            {FULL_INCLUDES.map((item, i) => (
              <div key={i} style={{ fontSize: 14, padding: "3px 0", display: "flex", alignItems: "flex-start", gap: 8, color: "var(--text)", lineHeight: 1.5 }}>
                <span style={{ color: "var(--accent)", flexShrink: 0 }}>✓</span> <span>{item}</span>
              </div>
            ))}
          </div>
          <div>
            <button style={{ ...S.btn, padding: "14px 22px", fontSize: 16, marginTop: 20 }} onClick={() => handlePaywallClick("paywall")}
              onMouseEnter={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent-light)")}
              onMouseLeave={(e) => ((e.target as HTMLButtonElement).style.background = "var(--accent)")}>
              Get the full package · ${priceOf("suite")}{"\u00a0"}→
            </button>
          </div>
          <p style={{ fontSize: 13, fontWeight: 600, color: "var(--accent)", marginTop: 10, marginBottom: 2 }}>
            One-time payment. No subscription, no auto-renewal, ever.
            {wasOf("suite") ? ` $${priceOf("suite")} ${SALE.note}, usually $${wasOf("suite")}.` : ""}
          </p>
          <p style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 4 }}>Secure checkout via Stripe. Results on screen and emailed to you. Not happy? Email us within 30 days for a full refund.</p>
        </Card>

        <div style={{ textAlign: "center", marginTop: 12 }}>
          <button style={{ ...S.btnOut, fontSize: 13 }} onClick={() => { setStep(STEPS.RESUME); setPreview(null); setError(null); }}>← Start over</button>
        </div>
      </div>
    );
  };

  if (rehydrating) {
    return (
      <div style={{ ...S.wrap, textAlign: "center", padding: "80px 0" }}>
        <div style={{ width: 48, height: 48, border: "3px solid var(--border)", borderTopColor: "var(--accent)", borderRadius: "50%", margin: "0 auto 24px", animation: "spin 0.8s linear infinite" }} />
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        <h2 style={{ ...S.h2, marginBottom: 12 }}>Welcome back. Loading your résumé…</h2>
        <p style={{ ...S.p, maxWidth: 420, margin: "0 auto" }}>You won't have to enter it again.</p>
      </div>
    );
  }

  return (
    <>
      <div ref={topRef} />
      {canceledNote && step !== STEPS.REDIRECTING && (
        <div style={{ ...S.wrap, marginTop: 16 }}>
          <Card>
            <div style={{ fontSize: 14, color: "var(--muted)" }}>
              Checkout closed. Nothing was charged{canceledNote === "restored" ? ", and everything you added is still here." : "."}
            </div>
          </Card>
        </div>
      )}
      {step === STEPS.WELCOME && renderWelcome()}
      {step === STEPS.RESUME && renderResume()}
      {step === STEPS.GOALS && renderGoals()}
      {step === STEPS.JOB && renderJob()}
      {step === STEPS.EMAIL && renderEmail()}
      {step === STEPS.PROCESSING && renderProcessing()}
      {step === STEPS.PREVIEW && renderPreview()}
      {step === STEPS.EXPLORE_RESULTS && renderExploreResults()}
      {step === STEPS.REDIRECTING && renderRedirecting()}
      {step === STEPS.REPORT_INTAKE && renderReportIntake()}
    </>
  );
}
