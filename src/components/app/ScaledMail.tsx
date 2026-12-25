"use client";

import { useEffect, useRef, useState } from "react";

/** How wide an email is drawn: on a computer, so it looks the same however narrow the stage is. */
const MAIL_WIDTH = 640;
const FIRST_HEIGHT = 900;

/** One email as it arrives on a computer, scaled to the room there is and as tall as it is. */
export function ScaledMail({ html, title }: { html: string; title: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState(FIRST_HEIGHT);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([e]) => e && setScale(Math.min(1, e.contentRect.width / MAIL_WIDTH)));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  // No scripts run in it; same-origin only lets its height be read.
  return (
    <div ref={box} className="w-full overflow-hidden" style={{ height: height * scale }}>
      <iframe
        title={title}
        srcDoc={html}
        sandbox="allow-same-origin"
        tabIndex={-1}
        onLoad={(e) => setHeight(e.currentTarget.contentDocument?.body?.scrollHeight || FIRST_HEIGHT)}
        className="pointer-events-none block origin-top-left border-0 bg-white"
        style={{ width: MAIL_WIDTH, height, transform: `scale(${scale})` }}
      />
    </div>
  );
}
