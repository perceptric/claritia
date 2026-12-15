"use client";

// The Publish step's Test row and its "each reader's time zone" box (docs/transactional-newsletter-v4-plan.md K4, K6;
// docs/v4-kc.md). The rules live in src/lib/newsletters/postTest.ts and post_send (207).

import { useState } from "react";
import { DEFAULT_TEST_MINUTES, MAX_VERSIONS, MIN_VERSIONS, maxSubjects, minutesWords, suggestedAudience, testShare, TEST_MINUTES, titlesFromSearch, type TestKind } from "@/lib/newsletters/postTest";
import { allows } from "@/lib/plans";
import { Pencil, Plus, X } from "../../../Icons";
import { PlanLock } from "../../PlanLock";
import { Select } from "../../Select";
import { Button, Checkbox, ErrorNote, errorText, Input, must, Segmented, Toggle, useQuery } from "../../ui";
import { n } from "../newsletterParts";
import type { ShellProps } from "./Shell";

export type TestState = { on: boolean; kind: TestKind; subjects: string[]; minutes: number };

/** The Test row as it opens: closed, or filled from the writer's Make A/B test (abTestLink). */
export function startTest(): TestState {
  const titles = typeof window === "undefined" ? null : titlesFromSearch(window.location.search);
  return { on: !!titles?.length, kind: "subject", subjects: titles?.length ? titles : [""], minutes: DEFAULT_TEST_MINUTES };
}

/** What the publish API gets for the test, or null. */
export function testBody(t: TestState, contentEmail: string | null) {
  if (!t.on) return null;
  return t.kind === "content" ? { kind: "content", minutes: t.minutes, contentEmail } : { kind: "subject", minutes: t.minutes, subjects: t.subjects.map((s) => s.trim()).filter(Boolean) };
}

/** Why the test can't go yet, or "". */
export function testProblem(t: TestState, title: string, contentEmail: string | null): string {
  if (!t.on) return "";
  if (t.kind === "content") return contentEmail ? "" : "Write version B first.";
  const all = [title, ...t.subjects].map((s) => s.trim().toLowerCase());
  if (all.some((s) => !s)) return "Add a title to each version.";
  return new Set(all).size < all.length ? "Give each version its own title." : "";
}

const MINUTE_OPTIONS = TEST_MINUTES.map((m) => ({ value: m, label: minutesWords(m) }));
const FIRST_B = 66;

/** Version B of a content test (emails.ab_of), if it was written. */
export function useContentCopy(props: ShellProps & { post: string }) {
  return useQuery(`post_ab_copy:${props.post}`, async () => (must(await props.sb.from("emails").select("id").eq("ab_of", props.post).maybeSingle()) as { id: string } | null)?.id ?? null, { staleMs: 0 });
}

export function TestRow(
  props: ShellProps & { post: string; title: string; readers: number; plan: string | null; local: boolean; value: TestState; onChange: (t: TestState) => void; copy: string | null },
) {
  const { sb, pub, navigate, post, title, readers, plan, local, value: t, onChange, copy } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<TestState>) => onChange({ ...t, ...p });
  const max = maxSubjects(plan ?? "business");
  const versions = t.kind === "content" ? MIN_VERSIONS : t.subjects.length + 1;
  const contentOk = !plan || allows(plan, "post_content_test");
  const writeB = async () => {
    setBusy(true);
    setError("");
    try {
      const id = must(await sb.rpc("post_ab_copy", { p_email: post })) as string;
      navigate("emails", `newsletters/${pub.topic_id}/write/${id}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <section className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <h3 className="text-[12.5px] font-medium text-muted">A/B test</h3>
        <Toggle label="A/B test" on={t.on && !local} disabled={local} onChange={(on) => set({ on })} />
      </div>
      {local ? <p className="text-[12.5px] text-muted">Not with each reader&apos;s time zone.</p> : null}
      {t.on && !local ? (
        <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-paper p-3">
          <Segmented<TestKind> label="Test" size="sm" value={t.kind} onChange={(kind) => set({ kind })} options={[{ value: "subject", label: "Title" }, { value: "content", label: "Content" }]} />
          {t.kind === "subject" ? (
            <ul className="flex min-w-0 flex-col gap-1.5">
              <li className="flex min-w-0 items-center gap-2">
                <span className="w-4 shrink-0 text-[12.5px] font-medium text-muted">A</span>
                <span className="min-w-0 flex-1 text-[13px] break-words text-ink">{title || "Untitled"}</span>
              </li>
              {t.subjects.map((s, i) => (
                <li key={i} className="flex min-w-0 items-center gap-2">
                  <span className="w-4 shrink-0 text-[12.5px] font-medium text-muted">{String.fromCharCode(FIRST_B + i)}</span>
                  <Input aria-label={`Title ${String.fromCharCode(FIRST_B + i)}`} value={s} maxLength={300} onChange={(e) => set({ subjects: t.subjects.map((x, j) => (j === i ? e.target.value : x)) })} className="min-w-0 flex-1" />
                  {t.subjects.length > 1 ? (
                    <button type="button" aria-label="Remove" onClick={() => set({ subjects: t.subjects.filter((_, j) => j !== i) })} className="grid size-7 shrink-0 place-items-center rounded-sm text-muted hover:bg-hover hover:text-ink focus-visible:shadow-focus">
                      <X size={13} />
                    </button>
                  ) : null}
                </li>
              ))}
              {versions < Math.min(max, MAX_VERSIONS) ? (
                <li>
                  <Button variant="plain" size="sm" onClick={() => set({ subjects: [...t.subjects, ""] })}>
                    <Plus size={13} /> Add title
                  </Button>
                </li>
              ) : null}
            </ul>
          ) : null}
          {t.kind === "content" && contentOk ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] text-ink">{copy ? "Version B is written" : "Version B starts as a copy"}</span>
              <Button variant="ghost" size="sm" onClick={() => void (copy ? navigate("emails", `newsletters/${pub.topic_id}/write/${copy}`) : writeB())} busy={busy}>
                <Pencil size={12} /> {copy ? "Edit version B" : "Write version B"}
              </Button>
            </div>
          ) : null}
          {t.kind === "content" && !contentOk ? <PlanLock feature="post_content_test" /> : null}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] text-ink">Pick the winner after</span>
            <Select<number> ariaLabel="Test time" value={t.minutes} onChange={(minutes) => set({ minutes })} options={MINUTE_OPTIONS} menuWidth={160} className="h-9 rounded-sm bg-card px-3.5 text-[13px] text-ink shadow-input" />
          </div>
          <p className="text-[12.5px] text-muted">
            {testShare(versions)}% get each version · winner by {t.kind === "subject" ? "opens" : "clicks"} goes to the rest
          </p>
          {readers < suggestedAudience(versions) ? <p className="text-[12.5px] text-butter">Under {n(suggestedAudience(versions))} readers, the winner may be luck.</p> : null}
          <ErrorNote message={error} onClose={() => setError("")} />
        </div>
      ) : null}
    </section>
  );
}

/** "At this time in each reader's time zone", under When › Later. */
export function LocalTimeBox({ on, onChange, plan, testOn }: { on: boolean; onChange: (v: boolean) => void; plan: string | null; testOn: boolean }) {
  const locked = !!plan && !allows(plan, "post_local_time");
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Checkbox on={on && !locked && !testOn} onChange={onChange} disabled={locked || testOn}>
        At this time in each reader&apos;s time zone
      </Checkbox>
      {locked ? <PlanLock feature="post_local_time" /> : null}
      {!locked && testOn ? <p className="text-[12.5px] text-muted">Not with an A/B test.</p> : null}
    </div>
  );
}
