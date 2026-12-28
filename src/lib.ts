import { useEffect, useState } from "react";
import { ConvexError } from "convex/values";

export const HOME_TITLE = "Receipts — show me the receipts";

const NAME_KEY = "receipts:name";
const PLAYER_PREFIX = "receipts:player:";

/* -------------------------------------------------------------------------- */
/* localStorage helpers                                                       */
/* -------------------------------------------------------------------------- */

export function normalizeCode(code: string): string {
  return code.trim().toUpperCase();
}

export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Storage can be unavailable (private mode / blocked); the app still works.
  }
}

function playerKey(code: string): string {
  return `${PLAYER_PREFIX}${normalizeCode(code)}`;
}

export function loadPlayerId(code: string): string | null {
  try {
    return localStorage.getItem(playerKey(code));
  } catch {
    return null;
  }
}

const CLIENT_KEY = "receipts:client";

/** Stable per-browser id, used only for server-side rate limiting. */
export function clientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(CLIENT_KEY, id);
    }
    return id;
  } catch {
    return "no-storage";
  }
}

export function savePlayerId(code: string, playerId: string): void {
  try {
    localStorage.setItem(playerKey(code), playerId);
  } catch {
    // ignore
  }
}

/* -------------------------------------------------------------------------- */
/* Hash routing                                                               */
/* -------------------------------------------------------------------------- */

export type Route = { name: "home" } | { name: "room"; code: string };

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, "");
  const match = path.match(/^\/r\/([^/?#]+)/i);
  if (match) {
    let code = match[1];
    try {
      code = decodeURIComponent(code);
    } catch {
      // keep raw segment if it isn't valid percent-encoding
    }
    const normalized = normalizeCode(code);
    if (normalized) return { name: "room", code: normalized };
  }
  return { name: "home" };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return route;
}

export function navigate(hash: string): void {
  const target = hash.startsWith("#") ? hash : `#${hash}`;
  if (window.location.hash === target) return;
  window.location.hash = target;
}

export function roomHash(code: string): string {
  return `#/r/${encodeURIComponent(normalizeCode(code))}`;
}

export function inviteUrl(code: string): string {
  const { origin, pathname, search } = window.location;
  return `${origin}${pathname}${search}${roomHash(code)}`;
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

/** Turn a thrown value (ConvexError, Error, anything) into a clean message. */
export function errorMessage(err: unknown): string {
  let raw: string;

  if (err instanceof ConvexError) {
    const data: unknown = err.data;
    if (typeof data === "string") {
      raw = data;
    } else if (
      data &&
      typeof data === "object" &&
      "message" in data &&
      typeof (data as { message?: unknown }).message === "string"
    ) {
      raw = (data as { message: string }).message;
    } else {
      try {
        raw = JSON.stringify(data);
      } catch {
        raw = String(data);
      }
    }
  } else if (err instanceof Error) {
    raw = err.message;
  } else {
    raw = String(err);
  }

  return cleanErrorMessage(raw);
}

export function cleanErrorMessage(message: string): string {
  const cleaned = message
    .replace(/\[CONVEX [^\]]*\]\s*/gi, "")
    .replace(/\[Request ID: [^\]]*\]\s*/gi, "")
    .replace(/Uncaught (?:Error|ConvexError):\s*/gi, "")
    .replace(/Server Error:?\s*/gi, "")
    .trim();
  return cleaned || "Something went wrong. Please try again.";
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url.replace(/^https?:\/\//i, "").split("/")[0] || url;
  }
}

export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Pick dark or light text for an arbitrary CSS background color. */
export function readableTextColor(color: string): string {
  const value = color.trim();
  let hex = value.replace(/^#/, "");

  if (/^[0-9a-f]{3}$/i.test(hex)) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }

  if (/^[0-9a-f]{6}$/i.test(hex)) {
    const r = parseInt(hex.slice(0, 2), 16) / 255;
    const g = parseInt(hex.slice(2, 4), 16) / 255;
    const b = parseInt(hex.slice(4, 6), 16) / 255;
    const toLinear = (c: number) =>
      c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    const luminance =
      0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
    return luminance > 0.55 ? "#0b0f0d" : "#ffffff";
  }

  return "#ffffff";
}

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  textarea.style.pointerEvents = "none";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(textarea);
  if (!ok) throw new Error("Copy failed");
}

/* -------------------------------------------------------------------------- */
/* Hooks                                                                      */
/* -------------------------------------------------------------------------- */

/** Milliseconds until `revealAt`, ticking every 250ms. Null when no deadline. */
export function useCountdown(revealAt: number | undefined): number | null {
  const [now, setNow] = useState<number>(() => Date.now());

  useEffect(() => {
    if (revealAt === undefined) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [revealAt]);

  if (revealAt === undefined) return null;
  return Math.max(0, revealAt - now);
}

export function cx(
  ...parts: Array<string | false | null | undefined>
): string {
  return parts.filter(Boolean).join(" ");
}

/* -------------------------------------------------------------------------- */
/* Shared UI types & style maps                                               */
/* -------------------------------------------------------------------------- */

export type ClaimLabel = "supported" | "contested" | "no_source";
export type Stance = "supports" | "refutes" | "context";
export type VoteTally = { true: number; false: number; unsure: number };
export type ButtonVariant = "primary" | "secondary" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export function buttonClasses(
  variant: ButtonVariant = "primary",
  size: ButtonSize = "md",
): string {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg disabled:cursor-not-allowed disabled:opacity-50 select-none",
    variant === "primary" &&
      "bg-accent text-accent-fg font-semibold shadow-sm hover:brightness-110 active:scale-[0.99]",
    variant === "secondary" &&
      "border border-line-strong bg-surface text-fg hover:bg-surface-2 active:scale-[0.99]",
    variant === "ghost" && "text-muted hover:bg-surface-2 hover:text-fg",
    size === "sm" && "px-3 py-1.5 text-xs",
    size === "md" && "px-4 py-2.5 text-sm",
    size === "lg" && "px-5 py-3.5 text-base",
  );
}

export const STANCE_META: Record<
  Stance,
  { text: string; border: string; textCls: string }
> = {
  supports: {
    text: "Supports",
    border: "border-l-emerald-500",
    textCls: "text-emerald-600 dark:text-emerald-400",
  },
  refutes: {
    text: "Refutes",
    border: "border-l-rose-500",
    textCls: "text-rose-600 dark:text-rose-400",
  },
  context: {
    text: "Context",
    border: "border-l-line-strong",
    textCls: "text-faint",
  },
};

export function tallyTotal(tally: VoteTally): number {
  return tally.true + tally.false + tally.unsure;
}
