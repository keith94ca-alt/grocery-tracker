"use client";

import { useEffect, useState } from "react";
import { BTN_SMALL } from "@/components/ui";

type State =
  | { kind: "loading" }
  | { kind: "unsupported"; why: string }
  | { kind: "ready"; on: boolean; publicKey: string; endpoint: string | null };

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function send(method: string, url: string, body: unknown) {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const answer = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(answer.error ?? `That didn't work (${res.status})`);
  return answer;
}

/** "Thursday deals" on/off for this phone (a Web Push subscription, nothing else stored on the phone). */
export default function PushToggle() {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setState({ kind: "unsupported", why: "This browser can't show notifications from the app. Use Chrome." });
      }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        const q = sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : "";
        const status = await (await fetch(`/api/push${q}`, { cache: "no-store" })).json();
        if (cancelled) return;
        if (!status.enabled) return setState({ kind: "unsupported", why: "Notifications aren't set up on the server yet." });
        // On here but unknown to the server (e.g. dropped, or the database was restored): sign up again.
        if (sub && !status.subscribed && Notification.permission === "granted") await send("POST", "/api/push", { subscription: sub.toJSON() });
        setState({ kind: "ready", on: !!sub && Notification.permission === "granted", publicKey: status.publicKey, endpoint: sub?.endpoint ?? null });
      } catch {
        if (!cancelled) setState({ kind: "unsupported", why: "Couldn't check notifications (no signal?). Try again later." });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state.kind === "loading") return <p className="text-[14px] text-muted">Checking this phone…</p>;
  if (state.kind === "unsupported") return <p className="text-[14px] text-muted">{state.why}</p>;

  async function turnOn(publicKey: string) {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Notifications are blocked for this site. Allow them in Chrome's site settings, then try again.");
    const reg = await navigator.serviceWorker.ready;
    const sub =
      (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) }));
    await send("POST", "/api/push", { subscription: sub.toJSON() });
    return sub.endpoint;
  }

  async function turnOff() {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await send("DELETE", "/api/push", { endpoint: sub.endpoint });
    await sub.unsubscribe();
  }

  const ready = state;
  const toggle = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (ready.on) {
        await turnOff();
        setState({ ...ready, on: false, endpoint: null });
        setMsg({ tone: "good", text: "Off on this phone." });
      } else {
        const endpoint = await turnOn(ready.publicKey);
        setState({ ...ready, on: true, endpoint });
        setMsg({ tone: "good", text: "On. This phone gets the deals when the new flyers come in on Thursday." });
      }
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof TypeError ? "No signal. Try again in a moment." : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await send("POST", "/api/push/test", { endpoint: ready.endpoint });
      if (r.gone) {
        setState({ ...ready, on: false, endpoint: null });
        setMsg({ tone: "bad", text: "Chrome says this phone's sign-up has expired. Turn it on again." });
      } else setMsg({ tone: "good", text: `Sent${r.deals ? ` (${r.deals} good deal${r.deals === 1 ? "" : "s"} this week)` : ""}. It should show up in a few seconds.` });
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof TypeError ? "No signal. Try again in a moment." : e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <label className="flex items-center justify-between gap-3">
        <span>
          <b className="block text-[16px]">Thursday deals</b>
          <span className="block text-[14px] text-muted">One notification when the new flyers are in, listing good deals on things you buy. Just this phone.</span>
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label="Thursday deals"
          className="h-6 w-6 shrink-0 accent-brand"
          checked={ready.on}
          disabled={busy}
          onChange={() => void toggle()}
        />
      </label>
      {ready.on && (
        <button type="button" className={BTN_SMALL} disabled={busy} onClick={() => void test()}>
          Send a test notification
        </button>
      )}
      {msg && (
        <p className={`text-[14px] ${msg.tone === "bad" ? "text-bad" : "text-muted"}`} aria-live="polite">
          {msg.text}
        </p>
      )}
    </div>
  );
}
