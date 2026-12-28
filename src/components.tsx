import { Component, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import type { ButtonHTMLAttributes, ReactNode, SVGProps } from "react";
import {
  buttonClasses,
  copyText,
  cx,
  errorMessage,
  initials,
  inviteUrl,
  readableTextColor,
  tallyTotal,
} from "./lib";
import { reportError } from "./sentry";
import type { ButtonSize, ButtonVariant, ClaimLabel, VoteTally } from "./lib";

/* -------------------------------------------------------------------------- */
/* Icons                                                                      */
/* -------------------------------------------------------------------------- */

type IconProps = SVGProps<SVGSVGElement>;

function IconBase({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {children}
    </svg>
  );
}

export function ReceiptIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3Z" />
      <path d="M8.5 8h7M8.5 12h7M8.5 16h4" />
    </IconBase>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="m5 12.5 4.5 4.5L19 7" />
    </IconBase>
  );
}

export function XIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M6 6l12 12M18 6 6 18" />
    </IconBase>
  );
}

export function QuestionIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M9.5 9a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.2 1-1.2 1.8" />
      <path d="M12 17h.01" />
      <circle cx="12" cy="12" r="9.5" />
    </IconBase>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3.5 2.5 20h19L12 3.5Z" />
      <path d="M12 9.5v4.5M12 17h.01" />
    </IconBase>
  );
}

export function ExternalIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M14 4h6v6M20 4l-8.5 8.5" />
      <path d="M18 13.5V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5.5" />
    </IconBase>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
    </IconBase>
  );
}

export function QrIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h3v-3" />
    </IconBase>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </IconBase>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="9" cy="8" r="3.25" />
      <path d="M2.75 20a6.25 6.25 0 0 1 12.5 0" />
      <path d="M16 5.2a3.25 3.25 0 0 1 0 5.6M17.5 14.4A6.25 6.25 0 0 1 21.25 20" />
    </IconBase>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.25 2" />
    </IconBase>
  );
}

export function LinkIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M10 13.5a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.5 1.5" />
      <path d="M14 10.5a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.5-1.5" />
    </IconBase>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M4 12h15M13 6l6 6-6 6" />
    </IconBase>
  );
}

export function SparkIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
      <path d="M19 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2Z" />
    </IconBase>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M20 11a8 8 0 0 0-14.5-4.5L4 8" />
      <path d="M4 4v4h4" />
      <path d="M4 13a8 8 0 0 0 14.5 4.5L20 16" />
      <path d="M20 20v-4h-4" />
    </IconBase>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <IconBase {...props}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </IconBase>
  );
}

/* -------------------------------------------------------------------------- */
/* Button                                                                     */
/* -------------------------------------------------------------------------- */

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
};

export function Button({
  variant = "primary",
  size = "md",
  type = "button",
  className,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cx(buttonClasses(variant, size), className)}
      {...rest}
    />
  );
}

/* -------------------------------------------------------------------------- */
/* Brand                                                                      */
/* -------------------------------------------------------------------------- */

export function Logo({ className }: { className?: string }) {
  return (
    <a
      href="#/"
      className={cx(
        "group inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg",
        className,
      )}
      aria-label="Receipts home"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-accent text-accent-fg shadow-sm transition-transform duration-200 group-hover:-rotate-6">
        <ReceiptIcon className="h-[18px] w-[18px]" />
      </span>
      <span className="text-[17px] font-semibold tracking-tight text-fg">
        Receipts
      </span>
    </a>
  );
}

/* -------------------------------------------------------------------------- */
/* Feedback primitives                                                        */
/* -------------------------------------------------------------------------- */

export function Spinner({ className }: { className?: string }) {
  return (
    <svg
      className={cx("animate-spin", className)}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth="3"
      />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ErrorNotice({
  message,
  onDismiss,
  className,
}: {
  message: string;
  onDismiss?: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cx(
        "flex items-start gap-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-700 dark:text-rose-300",
        className,
      )}
    >
      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 break-words leading-snug">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="-mr-1 rounded-md p-0.5 text-rose-600/70 transition hover:bg-rose-500/10 hover:text-rose-600 dark:text-rose-300/70 dark:hover:text-rose-200"
          aria-label="Dismiss error"
        >
          <XIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Labels, evidence, votes                                                    */
/* -------------------------------------------------------------------------- */

const LABEL_META: Record<
  ClaimLabel,
  { text: string; pill: string; dot: string }
> = {
  supported: {
    text: "Supported",
    pill: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
  },
  contested: {
    text: "Contested",
    pill: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    dot: "bg-amber-500",
  },
  no_source: {
    text: "No source found",
    pill: "border-line-strong bg-surface-2 text-muted",
    dot: "bg-zinc-400 dark:bg-zinc-500",
  },
};

export function LabelPill({
  label,
  size = "md",
}: {
  label: ClaimLabel;
  size?: "sm" | "md";
}) {
  const meta = LABEL_META[label];
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap",
        meta.pill,
        size === "sm"
          ? "px-2 py-0.5 text-[11px]"
          : "px-2.5 py-1 text-xs tracking-wide",
      )}
    >
      <span className={cx("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.text}
    </span>
  );
}

export function VoteSplit({ tally }: { tally: VoteTally }) {
  const total = tallyTotal(tally);
  const segments: Array<{ key: string; count: number; bar: string }> = [
    { key: "true", count: tally.true, bar: "bg-emerald-500" },
    { key: "false", count: tally.false, bar: "bg-rose-500" },
    { key: "unsure", count: tally.unsure, bar: "bg-zinc-400 dark:bg-zinc-500" },
  ];

  return (
    <div className="space-y-2">
      <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface-2">
        {total > 0 &&
          segments.map((seg) =>
            seg.count > 0 ? (
              <div
                key={seg.key}
                className={cx(
                  "h-full transition-[width] duration-300",
                  seg.bar,
                )}
                style={{ width: `${(seg.count / total) * 100}%` }}
              />
            ) : null,
          )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          True <span className="font-semibold text-fg">{tally.true}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-rose-500" />
          False <span className="font-semibold text-fg">{tally.false}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-zinc-400 dark:bg-zinc-500" />
          Unsure <span className="font-semibold text-fg">{tally.unsure}</span>
        </span>
      </div>
    </div>
  );
}

export function VoteLine({ tally }: { tally: VoteTally }) {
  const total = tallyTotal(tally);
  if (total === 0) {
    return (
      <p className="text-sm text-muted">No one voted before the reveal.</p>
    );
  }
  return (
    <p className="text-sm text-muted">
      <span className="font-semibold text-fg">
        {tally.true} of {total}
      </span>{" "}
      of you believed this
    </p>
  );
}

/* -------------------------------------------------------------------------- */
/* Players                                                                    */
/* -------------------------------------------------------------------------- */

export type PlayerLike = { key: string; name: string; color: string };

export function Avatar({
  player,
  size = "md",
}: {
  player: PlayerLike;
  size?: "sm" | "md";
}) {
  const bg = player.color || "#0e9f6e";
  return (
    <span
      title={player.name}
      style={{ backgroundColor: bg, color: readableTextColor(bg) }}
      className={cx(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold select-none ring-2 ring-surface",
        size === "sm" ? "h-8 w-8 text-[11px]" : "h-9 w-9 text-xs",
      )}
    >
      {initials(player.name)}
    </span>
  );
}

export function PlayerAvatars({
  players,
  max = 5,
}: {
  players: PlayerLike[];
  max?: number;
}) {
  const shown = players.slice(0, max);
  const extra = players.length - shown.length;
  return (
    <div
      className="flex items-center -space-x-2"
      aria-label={`${players.length} in the room`}
    >
      {shown.map((p) => (
        <Avatar key={p.key} player={p} size="sm" />
      ))}
      {extra > 0 && (
        <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-surface-2 text-[11px] font-medium text-muted ring-2 ring-surface">
          +{extra}
        </span>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Copy invite link                                                           */
/* -------------------------------------------------------------------------- */

export function CopyInviteButton({ code }: { code: string }) {
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  async function handleCopy() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    try {
      await copyText(inviteUrl(code));
      setState("copied");
    } catch {
      setState("error");
    }
    timer.current = window.setTimeout(() => setState("idle"), 2000);
  }

  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={() => {
        void handleCopy();
      }}
      aria-live="polite"
      className="whitespace-nowrap"
    >
      {state === "copied" ? (
        <CheckIcon className="h-3.5 w-3.5 text-emerald-500" />
      ) : state === "error" ? (
        <AlertIcon className="h-3.5 w-3.5 text-rose-500" />
      ) : (
        <CopyIcon className="h-3.5 w-3.5" />
      )}
      {state === "copied"
        ? "Link copied!"
        : state === "error"
          ? "Copy failed"
          : "Copy invite link"}
    </Button>
  );
}

/* -------------------------------------------------------------------------- */
/* Error boundary                                                             */
/* -------------------------------------------------------------------------- */

export function ErrorScreen({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col px-5 sm:px-6">
      <header className="flex items-center py-5">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center pb-24">
        <div className="w-full max-w-md animate-rise rounded-2xl border border-line bg-surface p-6 text-center shadow-sm sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-rose-500/20 bg-rose-500/10 text-rose-500">
            <AlertIcon className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">
            Something went wrong
          </h1>
          <p className="mt-2 text-sm text-muted">
            We couldn't load this view. The backend may still be warming up.
          </p>
          <p className="mt-3 rounded-xl border border-line bg-bg/60 px-3 py-2 font-mono text-xs break-words text-muted">
            {message}
          </p>
          <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button onClick={onRetry}>
              <RefreshIcon className="h-4 w-4" />
              Try again
            </Button>
            <a href="#/" className={buttonClasses("secondary", "md")}>
              Back to home
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}

type ErrorBoundaryProps = { children: ReactNode; resetKey?: string };
type ErrorBoundaryState = { error: unknown };

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: unknown) {
    reportError(error, "render");
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (
      prevProps.resetKey !== this.props.resetKey &&
      this.state.error !== null
    ) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error !== null) {
      return (
        <ErrorScreen
          message={errorMessage(this.state.error)}
          onRetry={() => this.setState({ error: null })}
        />
      );
    }
    return this.props.children;
  }
}

/* -------------------------------------------------------------------------- */
/* Invite QR                                                                  */
/* -------------------------------------------------------------------------- */

export function ShowQrButton({ code }: { code: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const url = inviteUrl(code);

  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => setOpen(true)}
        className="whitespace-nowrap"
        aria-haspopup="dialog"
      >
        <QrIcon className="h-3.5 w-3.5" />
        Show QR
      </Button>
      {open &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Scan to join room ${code}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          >
            <div
              className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl bg-white p-6 text-center text-zinc-900 shadow-2xl sm:p-8"
              onClick={(event) => event.stopPropagation()}
            >
              <p className="text-sm font-medium text-zinc-500">
                Scan to join the room
              </p>
              <QRCodeSVG
                value={url}
                size={512}
                level="M"
                marginSize={2}
                className="h-auto w-full max-w-[min(70vh,360px)]"
              />
              <p className="font-mono text-2xl font-bold tracking-wider">
                {code}
              </p>
              <p className="max-w-full truncate text-xs text-zinc-500">{url}</p>
              <div className="flex gap-2">
                <CopyInviteButton code={code} />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setOpen(false)}
                  autoFocus
                >
                  Close
                </Button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
