"use client";

// A list's Ads audiences tab (docs/audiences-table-plan.md): one card for each ad platform. A platform the list goes
// to shows each ad account it's sent to, with how many people went up, its state, when it last synced and, for owners,
// Unlink. A connected platform it doesn't go to yet offers Send this list (owners); a platform not connected offers
// Connect, which opens Ads. Linking uses the Ads page's own dialog (LinkSheet) and table (ad_audiences, 198); the
// ads_audience_sync job sends the list's members up every hour, hashed.

import { useState } from "react";
import type { AdPlatform } from "@/lib/ads/types";
import { BrandLogo } from "../BrandLogo";
import { askConfirm } from "../Dialogs";
import { AD_ORDER, AD_STATUS, LinkSheet, loadAds, PLATFORM, type AdsData, type Audience } from "../ads/AdsView";
import { Badge, Button, ErrorNote, errorText, Loading, must, timeAgo, useQuery, type ViewProps } from "../ui";

const count = (x: number) => x.toLocaleString("en-US");
/** A platform's logo on its card, in px. */
const LOGO = 20;

/** The key the tab reads its data under, so a link or unlink shows at once. */
export const adsKey = (ws: string) => `ads:${ws}`;

export function AudienceAds({ sb, ws, list, owner, navigate }: { sb: ViewProps["sb"]; ws: string; list: { id: string; name: string }; owner: boolean; navigate: ViewProps["navigate"] }) {
  const data = useQuery(adsKey(ws), () => loadAds(sb, ws));
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState("");
  const d = data.data;
  if (!d) return data.error ? <ErrorNote message={data.error} onRetry={data.reload} className="m-4" /> : <Loading />;

  const unlink = async (a: Audience) => {
    const ok = await askConfirm("Stop sending this list?", { body: `The audience stays in ${PLATFORM[a.platform].name}.`, ok: "Unlink", danger: true });
    if (!ok) return;
    setError("");
    try {
      must(await sb.rpc("ads_audience_unlink", { p_id: a.id }));
      data.reload();
    } catch (e) {
      setError(errorText(e));
    }
  };
  const mine = d.audiences.filter((a) => a.list_id === list.id);
  return (
    <div className="flex min-w-0 flex-col gap-3 p-4">
      <ErrorNote message={error} onClose={() => setError("")} />
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-2">
        {AD_ORDER.map((p) => (
          <PlatformCard
            key={p}
            platform={p}
            d={d}
            links={mine.filter((a) => a.platform === p)}
            owner={owner}
            onLink={() => setLinking(true)}
            onUnlink={(a) => void unlink(a)}
            onConnect={() => navigate("ads")}
          />
        ))}
      </div>
      {linking ? (
        <LinkSheet
          sb={sb}
          ws={ws}
          d={{ ...d, lists: [{ id: list.id, name: list.name }] }}
          list={list.id}
          onClose={() => setLinking(false)}
          onDone={() => {
            setLinking(false);
            data.reload();
          }}
        />
      ) : null}
    </div>
  );
}

function PlatformCard({
  platform,
  d,
  links,
  owner,
  onLink,
  onUnlink,
  onConnect,
}: {
  platform: AdPlatform;
  d: AdsData;
  links: Audience[];
  owner: boolean;
  onLink: () => void;
  onUnlink: (a: Audience) => void;
  onConnect: () => void;
}) {
  const p = PLATFORM[platform];
  const connected = d.sources.some((s) => s.kind === platform);
  const accounts = d.accounts.filter((a) => a.platform === platform);
  const head = (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 px-4 py-3">
      <BrandLogo domain={p.domain} name={p.name} size={LOGO} />
      <span className="min-w-0 flex-1 text-[13.5px] font-semibold break-words text-ink">{p.name}</span>
      {connected ? null : <span className="text-[12.5px] text-muted">Not connected</span>}
      {!connected && owner ? (
        <Button size="sm" variant="ghost" onClick={onConnect}>
          Connect
        </Button>
      ) : null}
      {connected && owner && accounts.length && !links.length ? (
        <Button size="sm" variant="ghost" onClick={onLink}>
          Send this list
        </Button>
      ) : null}
    </div>
  );
  return (
    <section aria-label={p.name} className="min-w-0 rounded-xl bg-card shadow-rest">
      {head}
      {links.length ? (
        <ul className="flex min-w-0 flex-col divide-y divide-line border-t border-line">
          {links.map((a) => {
            const s = AD_STATUS[a.status];
            const account = d.accounts.find((x) => x.source_id === a.source_id && x.account_id === a.account_id);
            return (
              <li key={a.id} className="flex min-w-0 flex-col gap-2 px-4 py-3">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 flex-1 text-[13px] font-medium break-words text-ink">{account?.name || a.account_id}</span>
                  <Badge tone={s.tone} dot>
                    {s.label}
                  </Badge>
                  {owner ? (
                    <Button size="sm" variant="plain" onClick={() => onUnlink(a)}>
                      Unlink
                    </Button>
                  ) : null}
                </div>
                <dl className="grid grid-cols-2 gap-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-[12px] text-muted">Sent</dt>
                    <dd className="text-[15px] font-semibold text-ink tabular-nums">{count(a.sent)}</dd>
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-[12px] text-muted">Synced</dt>
                    <dd className="text-[13px] text-body">{a.synced_at ? timeAgo(a.synced_at) : "Not yet"}</dd>
                  </div>
                </dl>
                {a.error ? <p className="min-w-0 text-[12.5px] break-words text-body">{a.error}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
