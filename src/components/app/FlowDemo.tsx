"use client";

// The sign-in screen's picture: Claritia's flow as a small, looping product scene. A visitor fills a form and the
// follow-up emails go out. One clock (`t`, in ms) drives every frame; under reduced motion it stands
// on the finished state.

import { useEffect, useState } from "react";
import { Check, Mail } from "../Icons";

const TYPE = 55; // ms per typed character

const FIELDS = [
  { label: "Name", hint: "Your name", value: "Ana Lima", at: 500 },
  { label: "Work email", hint: "you@company.com", value: "ana@acme.com", at: 1200 },
  { label: "How we can help", hint: "A short description", value: "A demo for our team", at: 2100 },
] as const;
const SEND = 3500; // the Send pill is pressed
const SENT = 3700;
const EMAILS = 4400; // the follow-up step starts
const MAILS = [
  { title: "Thanks for reaching out", when: "Now", at: EMAILS + 300 },
  { title: "Your demo guide", when: "Next day", at: EMAILS + 1300 },
  { title: "Following up", when: "In 3 days", at: EMAILS + 2300 },
] as const;
const SENT_AFTER = 700;
const END = EMAILS + 5200; // the loop starts again
const LEAVE = 280; // each step fades out over the calm speed before the next one
const TICK = 50;
const FINISHED = EMAILS + 3400; // the still frame under reduced motion

const STEPS = ["Form", "Emails"] as const;

const typed = (t: number, value: string, at: number) => value.slice(0, Math.max(0, Math.min(value.length, Math.floor((t - at) / TYPE))));
const typingEnd = (f: (typeof FIELDS)[number]) => f.at + f.value.length * TYPE;

/** The clock: counts up and loops, or stands on the finished frame under reduced motion. */
function useLoop(): number {
  const [t, setT] = useState(0);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) clearInterval(timer);
      timer = null;
      if (mq.matches) {
        setT(FINISHED);
        return;
      }
      setT(0);
      timer = setInterval(() => setT((v) => (v + TICK >= END ? 0 : v + TICK)), TICK);
    };
    start();
    mq.addEventListener("change", start);
    return () => {
      if (timer) clearInterval(timer);
      mq.removeEventListener("change", start);
    };
  }, []);
  return t;
}

export function FlowDemo({ className = "" }: { className?: string }) {
  const t = useLoop();
  const step = t < EMAILS ? 0 : 1;
  const stepEnd = step === 0 ? EMAILS : END;
  const leaving = t >= stepEnd - LEAVE;
  return (
    <div className={`w-full ${className}`} role="img" aria-label="A visitor submits a form and the follow-up emails are sent.">
      <div aria-hidden="true" className="flex flex-col gap-4">
        <Steps step={step} />
        <div className="min-h-[318px] rounded-xl bg-card p-5 shadow-hover">
          <div key={step} className={`anim-rise-sm flex min-h-[278px] flex-col transition-opacity duration-[280ms] ease-calm ${leaving ? "opacity-0" : "opacity-100"}`}>
            {step === 0 ? <FormStep t={t} /> : <EmailsStep t={t} />}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Done steps read in ink, the open one is green, later ones muted. */
function chipTone(i: number, step: number): string {
  if (i === step) return "bg-signal-soft text-signal-text shadow-chip";
  if (i < step) return "bg-card text-ink shadow-chip";
  return "bg-card text-muted shadow-chip";
}

/** Form, Emails: done ones carry a check, the open one is green. */
function Steps({ step }: { step: number }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-center gap-2">
      {STEPS.map((name, i) => (
        <span key={name} className="flex min-w-0 items-center gap-2">
          {i > 0 ? <span className={`h-px w-6 transition-colors duration-[280ms] ${i <= step ? "bg-muted" : "bg-line-strong"}`} /> : null}
          <span
            className={`inline-flex h-7 items-center gap-1.5 rounded-sm px-3 text-[12.5px] font-medium transition-[background-color,color] duration-[280ms] ease-calm ${chipTone(i, step)}`}
          >
            {i < step ? <Check size={12} className="text-muted" /> : <span className="num text-[11px] opacity-70">{i + 1}</span>}
            {name}
          </span>
        </span>
      ))}
    </div>
  );
}

function FormStep({ t }: { t: number }) {
  const pressed = t >= SEND && t < SENT;
  const sent = t >= SENT;
  return (
    <div className="flex flex-1 flex-col gap-4">
      <p className="text-[15px] font-medium tracking-[-0.01em] text-ink">Get a demo</p>
      <div className="flex flex-col gap-3">
        {FIELDS.map((f) => {
          const value = typed(t, f.value, f.at);
          const typing = t >= f.at && t < typingEnd(f) + 200;
          return (
            <div key={f.label} className="flex min-w-0 flex-col gap-1.5">
              <span className="text-[12.5px] font-medium text-body">{f.label}</span>
              <span className="flex min-h-9 min-w-0 items-center rounded-md bg-card px-3 py-2 text-[13px] leading-[18px] shadow-input">
                <span className={`min-w-0 break-words ${value ? "text-text" : "text-faint"}`}>{value || (typing ? "" : f.hint)}</span>
                {typing ? <span className="ml-px inline-block h-[15px] w-px shrink-0 bg-ink" /> : null}
              </span>
            </div>
          );
        })}
      </div>
      <div className="mt-auto flex min-w-0 flex-wrap justify-end">
        <span
          className={`inline-flex h-[34px] items-center gap-1.5 rounded-sm bg-brand px-4 text-[13.5px] font-medium text-on-brand shadow-primary transition-transform duration-[150ms] ease-out ${pressed ? "scale-[0.94]" : "scale-100"}`}
        >
          {sent ? <Check size={14} /> : null}
          {sent ? "Sent" : "Send"}
        </span>
      </div>
    </div>
  );
}

function EmailsStep({ t }: { t: number }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-w-0 flex-col">
        <span className="text-[15px] font-medium tracking-[-0.01em] text-ink">Follow-up</span>
        <span className="text-[12.5px] break-words text-muted">To ana@acme.com</span>
      </div>
      <div className="flex flex-col divide-y divide-line rounded-lg bg-card shadow-rest">
        {MAILS.filter((m) => t >= m.at).map((m) => {
          const sent = t >= m.at + SENT_AFTER;
          return (
            <div key={m.title} className="anim-rise-sm flex min-w-0 flex-wrap items-center gap-3 px-3 py-3">
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-paper-deep text-body">
                <Mail size={15} />
              </span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="text-[13px] font-medium break-words text-ink">{m.title}</span>
                <span className="text-[12px] text-muted">{m.when}</span>
              </div>
              <span className={`inline-flex items-center gap-1 text-[12.5px] transition-colors duration-[280ms] ${sent ? "text-body" : "text-faint"}`}>
                {sent ? <Check size={14} className="text-signal" /> : null}
                {sent ? "Sent" : "Sending"}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
