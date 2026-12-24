// What would stop a social post from going out, checked while it's written: a network that needs a picture, an account
// that lost access, and text over a network's limit.
import type { PostChannel } from "./shape.ts";

export type PostIssue = { kind: "picture" | "reconnect" | "long"; channel: PostChannel; text: string };

export function postIssues(p: { channels: PostChannel[]; text: string; own: Record<string, string>; pictures: number }): PostIssue[] {
  return p.channels.flatMap((c): PostIssue[] => {
    const over = c.character_limit > 0 ? (p.own[c.id] ?? p.text).length - c.character_limit : 0;
    return [
      ...(c.status === "reconnect" ? [{ kind: "reconnect" as const, channel: c, text: `${c.name} ${c.network_name} needs to be reconnected.` }] : []),
      ...(c.needs_media && !p.pictures ? [{ kind: "picture" as const, channel: c, text: `${c.network_name} needs a picture or video.` }] : []),
      ...(over > 0 ? [{ kind: "long" as const, channel: c, text: `${c.network_name} is ${over.toLocaleString("en-US")} ${over === 1 ? "character" : "characters"} over its limit.` }] : []),
    ];
  });
}
