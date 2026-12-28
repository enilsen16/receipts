import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useMutation } from "convex/react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { reportError } from "./sentry";
import {
  ArrowRightIcon,
  ErrorNotice,
  Logo,
  SparkIcon,
  Spinner,
  Button,
} from "./components";
import {
  cx,
  clientId,
  errorMessage,
  loadName,
  navigate,
  roomHash,
  saveName,
  savePlayerId,
} from "./lib";
import { Recorder } from "./Recorder";

// A finished room (the demo podcast clip) so visitors see results instantly.
const SHOWCASE_ROOM = "SPICY-LLAMA";

const EXAMPLES: Array<{ label: string; text: string }> = [
  {
    // Short two-voice clip hosted with the app; AssemblyAI transcribes it.
    label: "Podcast clip 🎧",
    text: `${window.location.origin}/demo/morning-mix.m4a`,
  },
  {
    label: "Viral post",
    text: "The Great Wall of China is the only man-made structure visible from space. Honey found in ancient Egyptian tombs is still edible after thousands of years. And most developers write their best code after midnight.",
  },
  {
    label: "History myths",
    text: "Napoleon Bonaparte was unusually short for his time. Cleopatra lived closer in time to the Moon landing than to the construction of the Great Pyramid of Giza. The Vikings wore horned helmets into battle.",
  },
  {
    label: "Health tips",
    text: "You need to drink eight glasses of water every day to stay healthy. Cracking your knuckles causes arthritis. Coffee stunts your growth.",
  },
];

const inputClasses =
  "w-full rounded-xl border border-line bg-bg/50 text-fg placeholder:text-faint outline-none transition focus:border-accent/50 focus:bg-bg focus:ring-4 focus:ring-accent/10";

export default function Home() {
  const createRoom = useMutation(api.rooms.create);
  const generateUploadUrl = useMutation(api.rooms.generateUploadUrl);

  const [text, setText] = useState("");
  const [name, setName] = useState<string>(() => loadName());
  const [guessMode, setGuessMode] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function applyExample(exampleText: string) {
    setText(exampleText);
    setFormError(null);
    textareaRef.current?.focus();
  }

  async function handleCheck(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;

    const input = text.trim();
    if (!input) {
      setFormError("Paste some text or a link to check first.");
      textareaRef.current?.focus();
      return;
    }

    const hostName = name.trim() || "Guest";
    setSubmitting(true);
    setFormError(null);

    try {
      saveName(hostName);
      const result = await createRoom({
        hostName,
        input,
        guessMode,
        clientId: clientId(),
      });
      savePlayerId(result.code, result.playerId);
      navigate(roomHash(result.code));
    } catch (err) {
      reportError(err, "create");
      setFormError(errorMessage(err));
      setSubmitting(false);
    }
  }

  async function handleRecording(blob: Blob) {
    if (submitting) return;
    const hostName = name.trim() || "Guest";
    setSubmitting(true);
    setFormError(null);
    try {
      saveName(hostName);
      const uploadUrl = await generateUploadUrl({ clientId: clientId() });
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": blob.type || "audio/webm" },
        body: blob,
      });
      if (!res.ok) throw new Error("The recording didn't upload. Try again.");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      const result = await createRoom({
        hostName,
        input: "",
        guessMode,
        clientId: clientId(),
        audioStorageId: storageId,
      });
      savePlayerId(result.code, result.playerId);
      navigate(roomHash(result.code));
    } catch (err) {
      reportError(err, "record");
      setFormError(errorMessage(err));
      setSubmitting(false);
    }
  }

  function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (!code) {
      setJoinError("Enter the room code a host shared with you.");
      return;
    }
    setJoinError(null);
    navigate(roomHash(code));
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col px-5 sm:px-6">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <span className="hidden items-center gap-1.5 text-xs text-faint sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-accent" />
          Live fact-checking rooms
        </span>
      </header>

      <main className="flex-1 pb-16">
        <section className="animate-rise pt-8 sm:pt-12">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent-soft px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-accent uppercase">
            <SparkIcon className="h-3.5 w-3.5" />
            Fact-check anything
          </span>
          <h1 className="mt-5 text-[2.5rem] leading-[1.04] font-semibold tracking-[-0.03em] text-fg sm:text-6xl">
            Show me the <span className="text-accent">receipts.</span>
          </h1>
          <p className="mt-4 max-w-[540px] text-[16px] leading-relaxed text-muted sm:text-[17px]">
            Paste an article, post, link, or podcast clip. We pull out the
            checkable claims, search the web for each one, and show you the
            evidence — with quotes and links.
          </p>
          <a
            href={roomHash(SHOWCASE_ROOM)}
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-accent transition hover:gap-2.5"
          >
            See a finished example
            <ArrowRightIcon className="h-4 w-4" />
          </a>
        </section>

        <form
          onSubmit={(event) => {
            void handleCheck(event);
          }}
          className="mt-8 animate-rise rounded-2xl border border-line bg-surface p-4 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_16px_40px_-28px_rgba(0,0,0,0.45)] sm:p-5"
          noValidate
        >
          <label htmlFor="source-input" className="sr-only">
            Article, post, or link
          </label>
          <textarea
            id="source-input"
            ref={textareaRef}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (formError) setFormError(null);
            }}
            rows={6}
            placeholder="Paste an article, post, link, or podcast/video file URL…"
            className={cx(
              inputClasses,
              "min-h-[150px] resize-y p-4 text-[15px] leading-relaxed",
            )}
          />

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-faint">
              Try an example:
            </span>
            {EXAMPLES.map((example) => (
              <button
                key={example.label}
                type="button"
                onClick={() => applyExample(example.text)}
                className="rounded-full border border-line bg-surface-2/60 px-3 py-1 text-xs font-medium text-muted transition hover:border-accent/40 hover:bg-accent-soft hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                {example.label}
              </button>
            ))}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-faint">
              Or check what's being said:
            </span>
            <Recorder
              disabled={submitting}
              onRecorded={(blob) => void handleRecording(blob)}
              onError={setFormError}
            />
            {submitting && (
              <span className="inline-flex items-center gap-1.5 text-xs text-muted">
                <Spinner className="h-3.5 w-3.5 text-accent" />
                Starting…
              </span>
            )}
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="name-input"
                className="mb-1.5 block text-[11px] font-semibold tracking-[0.12em] text-faint uppercase"
              >
                Your name
              </label>
              <input
                id="name-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Guest"
                maxLength={40}
                autoComplete="nickname"
                className={cx(inputClasses, "h-[46px] px-3.5 text-sm")}
              />
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-bg/40 px-3.5 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-sm font-medium text-fg">
                  Guess mode
                </div>
                <p className="mt-0.5 text-xs leading-snug text-muted">
                  Everyone votes before the evidence is revealed.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={guessMode}
                aria-label="Guess mode — everyone votes before the evidence is revealed"
                onClick={() => setGuessMode((value) => !value)}
                className={cx(
                  "relative h-6 w-11 shrink-0 rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg focus-visible:outline-none",
                  guessMode
                    ? "border-accent bg-accent"
                    : "border-line-strong bg-surface-2",
                )}
              >
                <span
                  className={cx(
                    "block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-200",
                    guessMode ? "translate-x-[22px]" : "translate-x-[3px]",
                  )}
                />
              </button>
            </div>
          </div>

          {formError && (
            <ErrorNotice
              message={formError}
              className="mt-4"
              onDismiss={() => setFormError(null)}
            />
          )}

          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="mt-4 w-full"
          >
            {submitting ? (
              <>
                <Spinner className="h-4 w-4" />
                Checking…
              </>
            ) : (
              <>
                Check it
                <ArrowRightIcon className="h-4 w-4" />
              </>
            )}
          </Button>

          <p className="mt-3 text-center text-xs leading-relaxed text-faint">
            Labels describe what the sources say — not absolute truth. Read the
            receipts and decide.
          </p>
        </form>

        <form
          onSubmit={handleJoin}
          className="mt-5 animate-rise rounded-2xl border border-line bg-surface/70 p-4 sm:p-5"
          noValidate
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1">
              <label
                htmlFor="join-code"
                className="mb-1.5 block text-[11px] font-semibold tracking-[0.12em] text-faint uppercase"
              >
                Join a live room
              </label>
              <input
                id="join-code"
                value={joinCode}
                onChange={(event) => {
                  setJoinCode(event.target.value.toUpperCase());
                  if (joinError) setJoinError(null);
                }}
                placeholder="SPICY-OTTER"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                maxLength={32}
                className={cx(
                  inputClasses,
                  "h-[46px] px-3.5 font-mono text-sm tracking-wider uppercase",
                )}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              className="h-[46px] shrink-0 px-6"
            >
              Join room
            </Button>
          </div>
          <p className="mt-2 text-xs text-faint">
            Got an invite code from a host? Enter it to follow along and vote
            live.
          </p>
          {joinError && (
            <ErrorNotice
              message={joinError}
              className="mt-3"
              onDismiss={() => setJoinError(null)}
            />
          )}
        </form>
      </main>

      <footer className="pb-8 text-center text-xs text-faint">
        Receipts · Show me the receipts.
      </footer>
    </div>
  );
}
