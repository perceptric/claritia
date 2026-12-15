// How a landing page's blocks look (src/lib/pages/blocks.ts), shared by the public page at /l/<slug> (live) and the
// editor (edit). No hooks and no "use client", so the server renders it and the editor draws the same page. In the
// editor, empty words show a gray stand-in and buttons don't go anywhere; on the public page, empty words are left
// out, and a form or booking block with nothing to show is left out.

import type { ReactNode } from "react";
import { LINK_BOOKING, LINK_FORM, type Block, type BookingBlock, type FormBlock, type Link, type NewsletterBlock, type PageDoc } from "@/lib/pages/blocks";

export type RenderMode = "live" | "edit";
export type RenderCtx = {
  mode: RenderMode;
  team: string;
  year: number;
  /** What a form block shows: the form itself on the public page, a stand-in in the editor. Null leaves the block out. */
  form: (b: FormBlock) => ReactNode;
  /** The booking page's address for a booking block, or "" when it has none. */
  bookingHref: (b: BookingBlock) => string;
  /** What a newsletter signup block shows: the signup form on the public page, a stand-in in the editor. Null leaves it out. */
  newsletter: (b: NewsletterBlock) => ReactNode;
};

/** The ids of the first form and booking blocks, where "#form" and "#booking" buttons go. */
export type Anchors = { form: string; booking: string };
export const anchorsOf = (doc: PageDoc): Anchors => ({
  form: doc.blocks.find((b) => b.type === "form")?.id ?? "",
  booking: doc.blocks.find((b) => b.type === "booking")?.id ?? "",
});

const PILL =
  "inline-flex min-h-11 max-w-full items-center justify-center rounded-full bg-brand px-5 py-2.5 text-center text-[15px] font-medium text-on-brand shadow-primary transition-colors duration-quick ease-calm hover:bg-brand-hover focus-visible:shadow-focus focus-visible:outline-none";

function Words({ value, stand, ctx, className }: { value: string; stand: string; ctx: RenderCtx; className: string }) {
  if (value.trim()) return <span className={className}>{value}</span>;
  if (ctx.mode === "edit") return <span className={`${className} text-faint`}>{stand}</span>;
  return null;
}

function Pill({ label, link, ctx }: { label: string; link: Link; ctx: RenderCtx }) {
  const words = label.trim() || (ctx.mode === "edit" ? "Button" : "");
  if (!words) return null;
  if (ctx.mode === "live" && link) return <a href={link} className={PILL}>{words}</a>;
  return <span className={PILL}>{words}</span>;
}

// Two or more line breaks between paragraphs: "a\n\nb" matches; "a\nb" doesn't.
// https://regex101.com/?regex=%5Cn%5Cs*%5Cn&testString=a%0A%0Ab
const PARAGRAPHS = /\n\s*\n/;

function Heading({ value, stand, ctx, big = false }: { value: string; stand: string; ctx: RenderCtx; big?: boolean }) {
  const size = big ? "text-4xl leading-[1.1] sm:text-5xl" : "text-2xl leading-tight sm:text-3xl";
  if (!value.trim() && ctx.mode === "live") return null;
  return (
    <h2 className={`text-balance font-semibold tracking-tight text-ink ${size}`}>
      <Words value={value} stand={stand} ctx={ctx} className="" />
    </h2>
  );
}

function Hero({ b, ctx }: { b: Extract<Block, { type: "hero" }>; ctx: RenderCtx }) {
  return (
    <section className="px-6 pb-14 pt-20 text-center sm:pb-20 sm:pt-28">
      <div className="mx-auto flex max-w-3xl min-w-0 flex-col items-center gap-5">
        <Heading value={b.heading} stand="Your heading" ctx={ctx} big />
        <p className="max-w-2xl text-pretty text-lg text-muted">
          <Words value={b.line} stand="One line under the heading" ctx={ctx} className="" />
        </p>
        <div className="pt-2">
          <Pill label={b.button} link={b.link} ctx={ctx} />
        </div>
      </div>
    </section>
  );
}

function Text({ b, ctx }: { b: Extract<Block, { type: "text" }>; ctx: RenderCtx }) {
  const paras = b.body.split(PARAGRAPHS).filter((p) => p.trim());
  return (
    <section className="px-6 py-10">
      <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-4">
        {b.heading.trim() ? <Heading value={b.heading} stand="" ctx={ctx} /> : null}
        {paras.length > 0 ? (
          paras.map((p, i) => (
            <p key={i} className="whitespace-pre-line break-words text-pretty text-[17px] leading-relaxed text-body">
              {p}
            </p>
          ))
        ) : (
          <p className="text-[17px] text-faint">{ctx.mode === "edit" ? "Your words" : ""}</p>
        )}
      </div>
    </section>
  );
}

function Picture({ b, ctx }: { b: Extract<Block, { type: "picture" }>; ctx: RenderCtx }) {
  if (!b.url && ctx.mode === "live") return null;
  return (
    <section className="px-6 py-8">
      <figure className="mx-auto flex max-w-3xl min-w-0 flex-col gap-3">
        {b.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={b.url} alt={b.alt} loading="lazy" className="h-auto w-full rounded-xl shadow-rest" />
        ) : (
          <div className="flex aspect-[16/9] w-full items-center justify-center rounded-xl bg-paper-deep text-sm text-faint shadow-rest">Add a picture</div>
        )}
        {b.caption.trim() ? <figcaption className="text-center text-sm text-muted">{b.caption}</figcaption> : null}
      </figure>
    </section>
  );
}

function Points({ b, ctx }: { b: Extract<Block, { type: "points" }>; ctx: RenderCtx }) {
  return (
    <section className="px-6 py-12">
      <div className="mx-auto flex max-w-4xl min-w-0 flex-col gap-8">
        {b.heading.trim() || ctx.mode === "edit" ? (
          <div className="text-center">
            <Heading value={b.heading} stand="A heading for your points" ctx={ctx} />
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-3">
          {b.points.map((p, i) => (
            <div key={i} className="flex min-w-0 flex-col gap-1.5 rounded-xl bg-card p-5 shadow-rest">
              <Words value={p.title} stand="A point" ctx={ctx} className="break-words font-semibold text-ink" />
              <Words value={p.body} stand="One line about it" ctx={ctx} className="break-words text-[15px] leading-relaxed text-muted" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

function Quote({ b, ctx }: { b: Extract<Block, { type: "quote" }>; ctx: RenderCtx }) {
  if (!b.quote.trim() && ctx.mode === "live") return null;
  const who = [b.name.trim(), b.role.trim()].filter(Boolean).join(", ");
  return (
    <section className="px-6 py-12">
      <figure className="mx-auto flex max-w-2xl min-w-0 flex-col items-center gap-4 text-center">
        <blockquote className="text-balance break-words text-2xl font-medium leading-snug tracking-tight text-ink">
          <Words value={b.quote} stand="Their words" ctx={ctx} className="" />
        </blockquote>
        {who ? <figcaption className="text-[15px] text-muted">{who}</figcaption> : null}
      </figure>
    </section>
  );
}

function FormPart({ b, ctx }: { b: FormBlock; ctx: RenderCtx }) {
  const form = ctx.form(b);
  if (form === null && ctx.mode === "live") return null;
  return (
    <section className="px-6 py-12">
      <div className="mx-auto flex max-w-xl min-w-0 flex-col gap-6">
        {b.heading.trim() || b.line.trim() ? (
          <div className="flex flex-col gap-2 text-center">
            <Heading value={b.heading} stand="" ctx={ctx} />
            {b.line.trim() ? <p className="text-pretty text-muted">{b.line}</p> : null}
          </div>
        ) : null}
        <div className="min-w-0">{form}</div>
      </div>
    </section>
  );
}

function NewsletterPart({ b, ctx }: { b: NewsletterBlock; ctx: RenderCtx }) {
  const form = ctx.newsletter(b);
  if (form === null && ctx.mode === "live") return null;
  return (
    <section className="px-6 py-12">
      <div className="mx-auto flex max-w-xl min-w-0 flex-col gap-6">
        {b.heading.trim() || b.line.trim() ? (
          <div className="flex flex-col gap-2 text-center">
            <Heading value={b.heading} stand="" ctx={ctx} />
            {b.line.trim() ? <p className="text-pretty text-muted">{b.line}</p> : null}
          </div>
        ) : null}
        <div className="min-w-0">{form}</div>
      </div>
    </section>
  );
}

function Booking({ b, ctx }: { b: BookingBlock; ctx: RenderCtx }) {
  const href = ctx.bookingHref(b);
  if (!href && ctx.mode === "live") return null;
  return (
    <section className="px-6 py-12">
      <div className="mx-auto flex max-w-xl min-w-0 flex-col items-center gap-4 rounded-xl bg-card px-6 py-10 text-center shadow-rest">
        <Heading value={b.heading} stand="Book a time" ctx={ctx} />
        {b.line.trim() ? <p className="text-pretty text-muted">{b.line}</p> : null}
        <div className="pt-1">
          <Pill label={b.button} link={href} ctx={ctx} />
        </div>
      </div>
    </section>
  );
}

function ButtonPart({ b, ctx }: { b: Extract<Block, { type: "button" }>; ctx: RenderCtx }) {
  return (
    <section className="flex justify-center px-6 py-6">
      <Pill label={b.label} link={b.link} ctx={ctx} />
    </section>
  );
}

function Footer({ b, ctx }: { b: Extract<Block, { type: "footer" }>; ctx: RenderCtx }) {
  const words = b.text.trim() || `© ${ctx.year} ${ctx.team}`.trim();
  return (
    <footer className="mt-6 border-t border-line px-6 py-8 text-center text-sm text-muted">
      <p className="mx-auto max-w-3xl break-words">{words}</p>
    </footer>
  );
}

/** One block as the page shows it. */
export function BlockView({ block, ctx }: { block: Block; ctx: RenderCtx }) {
  if (block.type === "hero") return <Hero b={block} ctx={ctx} />;
  if (block.type === "text") return <Text b={block} ctx={ctx} />;
  if (block.type === "picture") return <Picture b={block} ctx={ctx} />;
  if (block.type === "points") return <Points b={block} ctx={ctx} />;
  if (block.type === "quote") return <Quote b={block} ctx={ctx} />;
  if (block.type === "form") return <FormPart b={block} ctx={ctx} />;
  if (block.type === "booking") return <Booking b={block} ctx={ctx} />;
  if (block.type === "newsletter") return <NewsletterPart b={block} ctx={ctx} />;
  if (block.type === "button") return <ButtonPart b={block} ctx={ctx} />;
  return <Footer b={block} ctx={ctx} />;
}

/** The anchor name a block carries, so "#form" and "#booking" buttons land on it. */
export function anchorFor(block: Block, anchors: Anchors): string | undefined {
  if (block.id === anchors.form) return LINK_FORM.slice(1);
  if (block.id === anchors.booking) return LINK_BOOKING.slice(1);
  return undefined;
}

/** The whole page (the public page draws this). */
export function PageBody({ doc, ctx }: { doc: PageDoc; ctx: RenderCtx }) {
  const anchors = anchorsOf(doc);
  return (
    <>
      {doc.blocks.map((b) => (
        <div key={b.id} id={anchorFor(b, anchors)} className="scroll-mt-6">
          <BlockView block={b} ctx={ctx} />
        </div>
      ))}
    </>
  );
}
