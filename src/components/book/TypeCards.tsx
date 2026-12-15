import { ChevronRight, Clock, Dollar, Users } from "@/components/Icons";
import { LOCATION_LABEL, lengthLabel, priceLabel, type GuestHost, type GuestType } from "@/lib/meetings/guest";
import { welcomeHtml } from "@/lib/meetings/welcome";
import { Avatar, hostLine, LocationIcon } from "./parts";

// The team page's and a person's page's meeting types (docs/meetings-scheduler.md 1.8b, docs/redesign-plan.md R2):
// the host or the team on the left, and the meetings as rows on the right, in one card.

/**
 * The page's host column: the logo, the host's photo, name and line (or the team's name), and the welcome line.
 * `title` is the page's heading for screen readers when a host is shown ("Book time with Sam").
 */
export function PageHead({ title, line, hosts, logo, welcome }: { title: string; line?: string | null; hosts?: GuestHost[]; logo?: string | null; big?: boolean; welcome?: string | null }) {
  // The welcome line is rich text, cleaned again here before it's drawn (src/lib/meetings/welcome.ts).
  const words = welcomeHtml(welcome);
  const host = hosts?.[0] ?? null;
  const sub = host && line && line !== host.name ? line : null;
  return (
    <header className="cb-head">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {logo && <img className="cb-logo" src={logo} alt="" height={28} decoding="async" referrerPolicy="no-referrer" />}
      {host ? <Avatar host={host} size="md" /> : null}
      <div className="cb-head-t">
        {host ? <h1 className="cb-sr">{title}</h1> : null}
        {host ? <span className="cb-hn">{host.name}</span> : <h1 className="cb-h cb-hn">{title}</h1>}
        {sub ? <span className="cb-muted">{sub}</span> : null}
      </div>
      {words ? <div className="cb-muted cb-welcome" dangerouslySetInnerHTML={{ __html: words }} /> : null}
    </header>
  );
}

/** Who takes a meeting, to tell whether the rows have different hosts (then each row names them). */
const hostsKey = (t: GuestType) => t.hosts.map((h) => h.name).join("|");

export function TypeCards({ types }: { types: { href: string; type: GuestType }[] }) {
  if (!types.length)
    return (
      <section className="cb-list">
        <div className="cb-empty">
          <span className="cb-muted">No meeting types to book yet.</span>
        </div>
      </section>
    );
  const mixed = types.some(({ type }) => hostsKey(type) !== hostsKey(types[0]!.type));
  return (
    <section className="cb-list">
      <h2 className="cb-h">Book a meeting</h2>
      <div className="cb-types">
        {types.map(({ href, type: t }) => (
          <a key={href} href={href} className="cb-type">
            <span className="cb-tt">
              <span className="cb-tn">{t.name}</span>
              <span className="cb-tm">
                <span>
                  <Clock size={14} />
                  {t.lengths.map(lengthLabel).join(", ")}
                </span>
                <span>
                  <LocationIcon kind={t.location.kind} size={14} />
                  {LOCATION_LABEL[t.location.kind]}
                </span>
                {t.price && (
                  <span>
                    <Dollar size={14} />
                    {priceLabel(t.price)}
                  </span>
                )}
                {t.seats !== null && t.seats > 1 && (
                  <span>
                    <Users size={14} />
                    Group
                  </span>
                )}
                {mixed && t.hosts.length ? <span>{hostLine(t.hosts)}</span> : null}
              </span>
            </span>
            <span className="cb-arr" aria-hidden="true">
              <ChevronRight size={16} />
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
