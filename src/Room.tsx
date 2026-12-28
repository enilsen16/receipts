import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { reportError } from "./sentry";
import {
  AlertIcon,
  ArrowRightIcon,
  Button,
  CheckIcon,
  ClockIcon,
  CopyInviteButton,
  ShowQrButton,
  ErrorNotice,
  ExternalIcon,
  EyeIcon,
  LabelPill,
  LinkIcon,
  LockIcon,
  Logo,
  PlayerAvatars,
  QuestionIcon,
  ReceiptIcon,
  Spinner,
  UsersIcon,
  VoteLine,
  VoteSplit,
  XIcon,
} from "./components";
import {
  buttonClasses,
  cx,
  errorMessage,
  formatCountdown,
  hostname,
  loadName,
  loadPlayerId,
  saveName,
  savePlayerId,
  STANCE_META,
  tallyTotal,
  useCountdown,
} from "./lib";
import type { ClaimLabel } from "./lib";

type RoomData = NonNullable<FunctionReturnType<typeof api.rooms.get>>;
type ClaimItem = FunctionReturnType<typeof api.claims.listForRoom>[number];
type ClaimEvidence = NonNullable<ClaimItem["evidence"]>[number];
type PlayerId = Id<"players">;
type VoteChoice = "true" | "false" | "unsure";

const fieldClasses =
  "h-[46px] w-full rounded-xl border border-line bg-bg/50 px-3.5 text-sm text-fg placeholder:text-faint outline-none transition focus:border-accent/50 focus:bg-bg focus:ring-4 focus:ring-accent/10";

const VOTE_OPTIONS: Array<{
  value: VoteChoice;
  label: string;
  sub: string;
  icon: typeof CheckIcon;
  selectedCls: string;
}> = [
  {
    value: "true",
    label: "True",
    sub: "It holds up",
    icon: CheckIcon,
    selectedCls:
      "border-emerald-500 bg-emerald-500/15 text-emerald-700 ring-4 ring-emerald-500/10 dark:text-emerald-300",
  },
  {
    value: "false",
    label: "False",
    sub: "It doesn't",
    icon: XIcon,
    selectedCls:
      "border-rose-500 bg-rose-500/15 text-rose-700 ring-4 ring-rose-500/10 dark:text-rose-300",
  },
  {
    value: "unsure",
    label: "Unsure",
    sub: "No idea",
    icon: QuestionIcon,
    selectedCls:
      "border-amber-500 bg-amber-500/15 text-amber-700 ring-4 ring-amber-500/10 dark:text-amber-300",
  },
];

function voteLabel(choice: VoteChoice): string {
  if (choice === "true") return "True";
  if (choice === "false") return "False";
  return "Unsure";
}

export default function Room({ code }: { code: string }) {
  const [storedPlayerId, setStoredPlayerId] = useState<string | null>(() =>
    loadPlayerId(code),
  );
  const room = useQuery(api.rooms.get, {
    code,
    ...(storedPlayerId ? { viewerId: storedPlayerId } : {}),
  });
  const [justJoinedId, setJustJoinedId] = useState<string | null>(null);

  useEffect(() => {
    document.title = room
      ? `${room.title || "Room"} · ${room.code} — Receipts`
      : `Room ${code} — Receipts`;
  }, [room, code]);

  const playerId = storedPlayerId as PlayerId | null;
  const isMember = !!room && !!playerId && room.isMember;
  const effectivePlayerId: PlayerId | null =
    playerId && (isMember || justJoinedId === playerId) ? playerId : null;
  const isHost = !!room && !!effectivePlayerId && room.isHost;

  const claims = useQuery(
    api.claims.listForRoom,
    room && effectivePlayerId
      ? { roomId: room._id, playerId: effectivePlayerId }
      : room && !room.guessMode
        ? { roomId: room._id } // spectators can read non-guess rooms
        : "skip",
  );

  function handleJoined(newPlayerId: PlayerId) {
    savePlayerId(code, newPlayerId);
    setStoredPlayerId(newPlayerId);
    setJustJoinedId(newPlayerId);
  }

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[760px] flex-col px-5 sm:px-6">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <a href="#/" className={cx(buttonClasses("ghost", "sm"), "gap-1.5")}>
          <ArrowRightIcon className="h-3.5 w-3.5 rotate-180" />
          New check
        </a>
      </header>

      <main className="flex-1 pb-16">
        {room === undefined ? (
          <RoomLoading />
        ) : room === null ? (
          <RoomNotFound code={code} />
        ) : (
          <>
            <RoomHeader room={room} />

            {room.status === "error" ? (
              <RoomError room={room} />
            ) : !effectivePlayerId && room.guessMode ? (
              <JoinRoom room={room} onJoined={handleJoined} />
            ) : room.status === "extracting" ? (
              <ExtractingState stage={room.stage} />
            ) : (
              <RoomBody
                room={room}
                claims={claims}
                playerId={effectivePlayerId}
                isHost={isHost}
              />
            )}
          </>
        )}

        <p className="mt-8 text-center text-xs leading-relaxed text-faint">
          Labels describe what the sources say — not absolute truth. Read the
          receipts and decide.
        </p>
      </main>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Header                                                                     */
/* -------------------------------------------------------------------------- */

function RoomHeader({ room }: { room: RoomData }) {
  const preview =
    room.sourceText.length > 1500
      ? `${room.sourceText.slice(0, 1500)}…`
      : room.sourceText;

  return (
    <section className="animate-rise rounded-2xl border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 basis-[240px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-lg border border-accent/20 bg-accent-soft px-2.5 py-1 font-mono text-sm font-semibold tracking-[0.12em] text-accent">
              {room.code}
            </span>
            {room.guessMode && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Guess mode
              </span>
            )}
          </div>

          <h1 className="mt-3 line-clamp-2 text-lg font-semibold tracking-tight text-fg sm:text-xl">
            {room.title || "Untitled source"}
          </h1>

          {room.sourceUrl ? (
            <a
              href={room.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex max-w-full items-center gap-1.5 text-xs text-muted transition hover:text-accent"
            >
              <LinkIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{hostname(room.sourceUrl)}</span>
              <ExternalIcon className="h-3 w-3 shrink-0" />
            </a>
          ) : (
            <p className="mt-1 text-xs text-faint">
              {room.title.startsWith("Audio:")
                ? "From a mic recording"
                : "From pasted text"}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col items-start gap-2.5 sm:items-end">
          <div className="flex items-center gap-2.5">
            <PlayerAvatars players={room.players} />
            <span className="text-xs whitespace-nowrap text-faint">
              {room.players.length} in room
            </span>
          </div>
          <div className="flex items-center gap-2">
            <ShowQrButton code={room.code} />
            <CopyInviteButton code={room.code} />
          </div>
        </div>
      </div>

      {room.sourceText.trim() && (
        <details className="group mt-3 text-xs">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-faint transition select-none hover:text-muted [&::-webkit-details-marker]:hidden">
            <span className="transition-transform group-open:rotate-90">›</span>
            {room.title.startsWith("Audio:")
              ? "Show transcript"
              : "Show source text"}
          </summary>
          <p className="mt-2 max-h-40 overflow-auto rounded-lg border border-line bg-bg/50 p-3 leading-relaxed break-words whitespace-pre-wrap text-muted">
            {preview}
          </p>
        </details>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Join prompt                                                                */
/* -------------------------------------------------------------------------- */

function JoinRoom({
  room,
  onJoined,
}: {
  room: RoomData;
  onJoined: (playerId: PlayerId) => void;
}) {
  const join = useMutation(api.rooms.join);
  const [name, setName] = useState(() => loadName());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const cleanName = name.trim() || "Guest";
    setBusy(true);
    setError(null);

    try {
      saveName(cleanName);
      const result = await join({ code: room.code, name: cleanName });
      onJoined(result.playerId);
    } catch (err) {
      reportError(err, "room");
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-5 animate-rise rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent-soft text-accent">
          <UsersIcon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-fg">
            Join room <span className="font-mono text-accent">{room.code}</span>
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            {room.players.length === 1
              ? "1 person is already here."
              : `${room.players.length} people are already here.`}{" "}
            Pick a name so everyone knows who voted.
          </p>
        </div>
      </div>

      <form
        onSubmit={(event) => {
          void handleJoin(event);
        }}
        className="mt-5"
        noValidate
      >
        <label
          htmlFor="join-name"
          className="mb-1.5 block text-[11px] font-semibold tracking-[0.12em] text-faint uppercase"
        >
          Your name
        </label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="join-name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Guest"
            maxLength={40}
            autoComplete="nickname"
            autoFocus
            className={fieldClasses}
          />
          <Button
            type="submit"
            disabled={busy}
            className="h-[46px] shrink-0 px-6"
          >
            {busy ? (
              <>
                <Spinner className="h-4 w-4" />
                Joining…
              </>
            ) : (
              "Join room"
            )}
          </Button>
        </div>
      </form>

      {error && (
        <ErrorNotice
          message={error}
          className="mt-3"
          onDismiss={() => setError(null)}
        />
      )}

      <div className="mt-4 flex items-center gap-2">
        <PlayerAvatars players={room.players} />
        <span className="text-xs text-faint">
          {room.players.length === 1
            ? "Waiting for you"
            : "Already in the room"}
        </span>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Room states                                                                */
/* -------------------------------------------------------------------------- */

function RoomNotFound({ code }: { code: string }) {
  return (
    <div className="mt-8 animate-rise rounded-2xl border border-line bg-surface p-8 text-center sm:p-10">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-line bg-surface-2 text-muted">
        <ReceiptIcon className="h-6 w-6" />
      </div>
      <h1 className="mt-4 text-xl font-semibold tracking-tight text-fg">
        Room not found
      </h1>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted">
        No room matches the code{" "}
        <span className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-xs text-fg">
          {code}
        </span>
        . Double-check the invite link, or start a new check.
      </p>
      <div className="mt-5 flex justify-center">
        <a href="#/" className={buttonClasses("primary", "md")}>
          Start a new check
        </a>
      </div>
    </div>
  );
}

function RoomError({ room }: { room: RoomData }) {
  return (
    <div className="mt-5 animate-rise rounded-2xl border border-rose-500/25 bg-rose-500/5 p-6 sm:p-8">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/20 bg-rose-500/10 text-rose-500">
          <AlertIcon className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-fg">
            We couldn't process this source
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed break-words text-muted">
            {room.error ||
              "Something went wrong while reading the text and pulling out claims."}
          </p>
          <a href="#/" className={cx(buttonClasses("secondary", "md"), "mt-4")}>
            Back to home
          </a>
        </div>
      </div>
    </div>
  );
}

function RoomLoading() {
  return (
    <div className="animate-rise">
      <div className="rounded-2xl border border-line bg-surface p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 space-y-3">
            <div className="skeleton h-7 w-36 rounded-lg" />
            <div className="skeleton h-5 w-3/4 rounded-md" />
            <div className="skeleton h-3 w-1/3 rounded-md" />
          </div>
          <div className="skeleton h-9 w-32 rounded-xl" />
        </div>
      </div>
      <div className="mt-5 space-y-4">
        {[0, 1].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
          >
            <div className="flex items-start gap-3.5">
              <div className="skeleton h-6 w-6 rounded-full" />
              <div className="flex-1 space-y-2.5">
                <div className="skeleton h-4 w-full rounded-md" />
                <div className="skeleton h-4 w-2/3 rounded-md" />
                <div className="skeleton h-5 w-28 rounded-full" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ExtractingState({ stage }: { stage?: string }) {
  const transcribing = stage === "transcribing";
  return (
    <div className="mt-5 animate-rise">
      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
            <Spinner className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[15px] font-medium text-fg">
              {transcribing
                ? "Transcribing the audio with AssemblyAI…"
                : "Reading the text and pulling out claims…"}
            </p>
            <p className="mt-0.5 text-sm text-muted">
              {transcribing
                ? "Short clips take about 15–30 seconds. Claims will appear once the transcript is ready."
                : "This usually takes a few seconds. Claims will appear as soon as they're found."}
            </p>
          </div>
        </div>
      </div>
      <div className="mt-4 space-y-4">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="rounded-2xl border border-line bg-surface p-5 sm:p-6"
          >
            <div className="flex items-start gap-3.5">
              <div className="skeleton h-6 w-6 rounded-full" />
              <div className="flex-1 space-y-2.5">
                <div className="skeleton h-4 w-full rounded-md" />
                <div
                  className={cx(
                    "skeleton h-4 rounded-md",
                    i === 1 ? "w-1/2" : "w-3/4",
                  )}
                />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Room body                                                                  */
/* -------------------------------------------------------------------------- */

function RoomBody({
  room,
  claims,
  playerId,
  isHost,
}: {
  room: RoomData;
  claims: ClaimItem[] | undefined;
  playerId: PlayerId | null; // null = spectator in a non-guess room
  isHost: boolean;
}) {
  if (claims === undefined) {
    return (
      <div className="mt-5 flex animate-rise items-center gap-2.5 rounded-2xl border border-line bg-surface px-5 py-4 text-sm text-muted">
        <Spinner className="h-4 w-4 text-accent" />
        Loading claims…
      </div>
    );
  }

  if (claims.length === 0) {
    return (
      <div className="mt-5 animate-rise rounded-2xl border border-line bg-surface p-8 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-line bg-surface-2 text-muted">
          <ReceiptIcon className="h-5 w-5" />
        </div>
        <h2 className="mt-3 text-base font-semibold tracking-tight text-fg">
          No checkable claims found
        </h2>
        <p className="mx-auto mt-1.5 max-w-sm text-sm leading-relaxed text-muted">
          We couldn't find any concrete factual claims in this source. Try
          pasting a longer excerpt or a different link.
        </p>
        <a href="#/" className={cx(buttonClasses("secondary", "md"), "mt-4")}>
          Try another source
        </a>
      </div>
    );
  }

  const activeClaim = room.activeClaimId
    ? (claims.find((claim) => claim._id === room.activeClaimId) ?? null)
    : null;
  const listClaims = activeClaim
    ? claims.filter((claim) => claim._id !== activeClaim._id)
    : claims;
  const hasUnrevealedReady = claims.some(
    (claim) => claim.status === "done" && !claim.revealed,
  );

  return (
    <div className="mt-5 space-y-4">
      {activeClaim && playerId && (
        <ActiveRoundCard
          key={activeClaim._id}
          room={room}
          claim={activeClaim}
          playerId={playerId}
          isHost={isHost}
        />
      )}

      {room.guessMode && !activeClaim && hasUnrevealedReady && (
        <p className="flex items-start gap-2 rounded-xl border border-line bg-surface/60 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
          <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          {isHost
            ? "Guess mode: start a round on any ready claim, then everyone votes before the evidence is revealed."
            : "Guess mode: waiting for the host to open voting on a claim."}
        </p>
      )}

      {listClaims.map((claim) => (
        <ClaimCard
          key={claim._id}
          claim={claim}
          room={room}
          playerId={playerId}
          isHost={isHost}
          roundActive={!!room.activeClaimId}
        />
      ))}

      {room.guessMode && playerId && (
        <Scoreboard roomId={room._id} playerId={playerId} />
      )}

      <ReceiptSummary
        room={room}
        claims={claims}
        activeClaimId={room.activeClaimId}
      />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Claim card                                                                 */
/* -------------------------------------------------------------------------- */

function MemoryBadge() {
  return (
    <span
      title="Supermemory matched this to a claim checked before, so its sources were reused instead of searching the web again. The AI still judged this exact wording."
      className="inline-flex items-center gap-1 rounded-full border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300"
    >
      <span aria-hidden="true">🧠</span>
      Seen before
    </span>
  );
}

function MockBadge() {
  return (
    <span
      title="No search API key was configured, so these results are deterministic demo data."
      className="inline-flex items-center rounded-md border border-dashed border-line-strong px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.1em] text-faint uppercase"
    >
      demo data
    </span>
  );
}

function ClaimCard({
  claim,
  room,
  playerId,
  isHost,
  roundActive,
}: {
  claim: ClaimItem;
  room: RoomData;
  playerId: PlayerId | null;
  isHost: boolean;
  roundActive: boolean;
}) {
  const startRound = useMutation(api.rooms.startRound);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStartRound() {
    if (busy || !playerId) return;
    setBusy(true);
    setError(null);
    try {
      await startRound({
        roomId: room._id,
        playerId,
        claimId: claim._id,
      });
    } catch (err) {
      reportError(err, "room");
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const revealed = claim.revealed;
  const tally = claim.tally;
  const showTally =
    revealed && tally && (room.guessMode || tallyTotal(tally) > 0);

  return (
    <article className="animate-rise rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-start gap-3.5">
        <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2 font-mono text-[11px] font-semibold text-muted">
          {claim.index + 1}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-relaxed font-medium text-fg sm:text-base">
            {claim.text}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {claim.status === "searching" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 px-2.5 py-1 text-xs text-muted">
                <Spinner className="h-3 w-3 text-accent" />
                Searching sources…
              </span>
            )}
            {claim.status === "error" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-700 dark:text-rose-300">
                <AlertIcon className="h-3 w-3" />
                Couldn't check this claim
              </span>
            )}
            {revealed && claim.label && <LabelPill label={claim.label} />}
            {claim.usedMock && <MockBadge />}
            {claim.fromMemory && <MemoryBadge />}
          </div>
        </div>
      </div>

      {claim.status === "searching" && (
        <div className="mt-4 space-y-2">
          <div className="skeleton h-3 w-[92%] rounded-full" />
          <div className="skeleton h-3 w-[68%] rounded-full" />
        </div>
      )}

      {claim.status === "error" && (
        <p className="mt-3 text-sm leading-relaxed text-muted">
          The search for this claim failed. The rest of the room is still
          working.
        </p>
      )}

      {revealed && claim.status === "done" && (
        <div className="mt-4 space-y-4">
          {claim.summary && (
            <p className="text-sm leading-relaxed text-muted">
              {claim.summary}
            </p>
          )}

          <EvidenceList evidence={claim.evidence} label={claim.label} />

          {showTally && tally && (
            <div className="space-y-2.5 rounded-xl border border-line bg-bg/40 p-3.5">
              {room.guessMode && <VoteLine tally={tally} />}
              <VoteSplit tally={tally} />
            </div>
          )}
        </div>
      )}

      {!revealed && claim.status === "done" && (
        <div className="mt-4">
          {isHost ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                size="sm"
                onClick={() => {
                  void handleStartRound();
                }}
                disabled={busy || roundActive}
              >
                {busy ? (
                  <>
                    <Spinner className="h-3.5 w-3.5" />
                    Starting…
                  </>
                ) : (
                  <>
                    <EyeIcon className="h-3.5 w-3.5" />
                    Start round
                  </>
                )}
              </Button>
              <span className="text-xs text-faint">
                {roundActive
                  ? "Another round is open — reveal it first."
                  : "Open voting on this claim for 60 seconds."}
              </span>
            </div>
          ) : (
            <p className="inline-flex items-center gap-1.5 text-xs text-muted">
              <LockIcon className="h-3.5 w-3.5" />
              {roundActive
                ? "A round is open above — cast your vote."
                : "Waiting for the host to open voting."}
            </p>
          )}

          {error && (
            <ErrorNotice
              message={error}
              className="mt-3"
              onDismiss={() => setError(null)}
            />
          )}
        </div>
      )}
    </article>
  );
}

function EvidenceList({
  evidence,
  label,
}: {
  evidence?: ClaimEvidence[];
  label?: ClaimLabel;
}) {
  if (!evidence || evidence.length === 0) {
    return (
      <p className="text-sm leading-relaxed text-muted">
        {label === "no_source"
          ? "No matching sources were found for this claim."
          : "No evidence excerpts were returned for this claim."}
      </p>
    );
  }

  return (
    <div>
      <h3 className="text-[11px] font-semibold tracking-[0.12em] text-faint uppercase">
        Evidence
      </h3>
      <ul className="mt-2.5 space-y-3.5">
        {evidence.map((item, index) => {
          const meta = STANCE_META[item.stance];
          return (
            <li
              key={`${item.url}-${index}`}
              className={cx("border-l-2 pl-3.5", meta.border)}
            >
              <blockquote className="text-[14.5px] leading-relaxed text-fg/90 italic">
                “{item.quote}”
              </blockquote>
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex max-w-full min-w-0 items-center gap-1 text-xs text-muted transition hover:text-accent"
                >
                  <span className="truncate font-medium text-fg/80 underline decoration-line-strong underline-offset-2 group-hover:text-accent">
                    {item.title || hostname(item.url)}
                  </span>
                  <span className="shrink-0 text-faint">
                    · {hostname(item.url)}
                  </span>
                  <ExternalIcon className="h-3 w-3 shrink-0" />
                </a>
                <span
                  className={cx(
                    "shrink-0 text-[10px] font-semibold tracking-[0.1em] uppercase",
                    meta.textCls,
                  )}
                >
                  {meta.text}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Active guess round                                                         */
/* -------------------------------------------------------------------------- */

function ActiveRoundCard({
  room,
  claim,
  playerId,
  isHost,
}: {
  room: RoomData;
  claim: ClaimItem;
  playerId: PlayerId;
  isHost: boolean;
}) {
  const castVote = useMutation(api.votes.cast);
  const revealNow = useMutation(api.rooms.revealNow);

  const remaining = useCountdown(room.revealAt);
  const [pendingChoice, setPendingChoice] = useState<VoteChoice | null>(null);
  const [casting, setCasting] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [revealingBusy, setRevealingBusy] = useState(false);
  const [revealError, setRevealError] = useState<string | null>(null);

  const myVote: VoteChoice | undefined = pendingChoice ?? claim.myVote;

  async function handleVote(choice: VoteChoice) {
    if (casting) return;
    setCasting(true);
    setVoteError(null);
    setPendingChoice(choice);
    try {
      await castVote({ claimId: claim._id, playerId, choice });
    } catch (err) {
      reportError(err, "vote");
      setPendingChoice(null);
      setVoteError(errorMessage(err));
    } finally {
      setCasting(false);
    }
  }

  async function handleRevealNow() {
    if (revealingBusy) return;
    setRevealingBusy(true);
    setRevealError(null);
    try {
      await revealNow({ roomId: room._id, playerId });
    } catch (err) {
      reportError(err, "reveal");
      setRevealError(errorMessage(err));
    } finally {
      setRevealingBusy(false);
    }
  }

  const urgent = remaining !== null && remaining <= 10_000;
  const revealing = remaining !== null && remaining <= 0;
  const progress =
    remaining === null
      ? 0
      : Math.min(100, Math.max(0, (remaining / 60_000) * 100));

  return (
    <section className="animate-rise rounded-2xl border-2 border-accent/50 bg-surface p-5 shadow-[0_0_0_4px_var(--c-accent-soft)] sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-2 rounded-full border border-accent/25 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
          <span className="animate-soft-pulse h-2 w-2 rounded-full bg-accent" />
          Guess round · Claim {claim.index + 1}
        </span>

        {remaining === null ? (
          <span className="text-xs font-medium text-muted">Voting open</span>
        ) : revealing ? (
          <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-accent">
            <Spinner className="h-3.5 w-3.5" />
            Revealing…
          </span>
        ) : (
          <span
            className={cx(
              "inline-flex items-center gap-1.5 font-mono text-2xl font-semibold tabular-nums",
              urgent ? "text-rose-500 dark:text-rose-400" : "text-fg",
            )}
            aria-label={`${Math.ceil((remaining ?? 0) / 1000)} seconds left`}
          >
            <ClockIcon
              className={cx(
                "h-4 w-4",
                urgent ? "text-rose-500 dark:text-rose-400" : "text-muted",
              )}
            />
            {formatCountdown(remaining ?? 0)}
          </span>
        )}
      </div>

      {remaining !== null && (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            className={cx(
              "h-full rounded-full transition-[width] duration-200 ease-linear",
              urgent ? "bg-rose-500" : "bg-accent",
            )}
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      <p className="mt-4 text-lg leading-snug font-semibold tracking-tight text-fg sm:text-xl">
        {claim.text}
      </p>

      <div className="mt-5 grid grid-cols-3 gap-2 sm:gap-3">
        {VOTE_OPTIONS.map((option) => {
          const selected = myVote === option.value;
          const OptionIcon = option.icon;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={selected}
              disabled={casting}
              onClick={() => {
                void handleVote(option.value);
              }}
              className={cx(
                "flex flex-col items-center justify-center gap-1.5 rounded-xl border-2 px-2 py-3.5 text-sm font-semibold transition-all duration-150 focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-surface focus-visible:outline-none disabled:cursor-wait disabled:opacity-60 sm:py-4",
                selected
                  ? option.selectedCls
                  : "border-line bg-surface-2/60 text-fg hover:border-line-strong hover:bg-surface-2",
              )}
            >
              <span className="flex items-center gap-1.5">
                <OptionIcon className="h-4 w-4" />
                {option.label}
                {selected && <CheckIcon className="h-3.5 w-3.5" />}
              </span>
              <span className="hidden text-[11px] font-normal text-muted sm:block">
                {option.sub}
              </span>
            </button>
          );
        })}
      </div>

      {voteError && (
        <ErrorNotice
          message={voteError}
          className="mt-4"
          onDismiss={() => setVoteError(null)}
        />
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-muted">
          <span className="inline-flex items-center gap-1.5">
            <UsersIcon className="h-4 w-4" />
            <span>
              <span className="font-semibold text-fg">{claim.votedCount}</span>{" "}
              of {room.players.length} voted
            </span>
          </span>
          {myVote && (
            <span className="ml-2 text-xs text-faint">
              · You voted {voteLabel(myVote)}
            </span>
          )}
        </div>

        {isHost && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              void handleRevealNow();
            }}
            disabled={revealingBusy}
          >
            {revealingBusy ? (
              <>
                <Spinner className="h-3.5 w-3.5" />
                Revealing…
              </>
            ) : (
              <>
                <EyeIcon className="h-3.5 w-3.5" />
                Reveal now
              </>
            )}
          </Button>
        )}
      </div>

      {revealError && (
        <ErrorNotice
          message={revealError}
          className="mt-3"
          onDismiss={() => setRevealError(null)}
        />
      )}

      <p className="mt-2.5 text-xs leading-relaxed text-faint">
        You can change your vote until the reveal. Evidence stays hidden until
        then.
      </p>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Receipt summary                                                            */
/* -------------------------------------------------------------------------- */

function Scoreboard({
  roomId,
  playerId,
}: {
  roomId: RoomData["_id"];
  playerId: PlayerId;
}) {
  const board = useQuery(api.votes.scoreboard, {
    roomId,
    viewerId: playerId,
  });
  if (!board || board.rounds === 0 || board.players.length === 0) return null;
  const top = board.players[0].correct;

  return (
    <section className="animate-rise overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.22em] text-muted uppercase">
          <span aria-hidden="true">🏆</span>
          Scoreboard
        </div>
        <span className="text-xs text-faint">
          {board.rounds} {board.rounds === 1 ? "round" : "rounds"} revealed
        </span>
      </div>
      <ol className="divide-y divide-line px-5">
        {board.players.map((player, i) => {
          const isMe = player.isMe;
          const leader = top > 0 && player.correct === top;
          return (
            <li key={player.key} className="flex items-center gap-3 py-3">
              <span className="w-5 shrink-0 font-mono text-xs text-faint">
                {i + 1}
              </span>
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-white"
                style={{ backgroundColor: player.color }}
              >
                {player.name.slice(0, 2).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">
                {player.name}
                {isMe && (
                  <span className="ml-1.5 text-xs text-faint">(you)</span>
                )}
                {leader && (
                  <span className="ml-1.5" aria-label="leader">
                    👑
                  </span>
                )}
              </span>
              <span className="font-mono text-sm text-fg tabular-nums">
                {player.correct}/{player.played}
                <span className="ml-1 font-sans text-xs text-faint">
                  correct
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="border-t border-line px-5 py-2.5 text-[11px] text-faint">
        A guess counts if True matches Supported, False matches Contested, or
        Unsure matches No source found.
      </p>
    </section>
  );
}

function ReceiptSummary({
  room,
  claims,
  activeClaimId,
}: {
  room: RoomData;
  claims: ClaimItem[];
  activeClaimId?: string;
}) {
  return (
    <section className="animate-rise overflow-hidden rounded-2xl border border-line bg-surface">
      <div className="flex items-center justify-between border-b border-dashed border-line-strong px-5 py-4">
        <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.22em] text-muted uppercase">
          <ReceiptIcon className="h-4 w-4 text-accent" />
          Receipt
        </div>
        <span className="font-mono text-xs tracking-wider text-faint">
          {room.code}
        </span>
      </div>

      <ul className="divide-y divide-dashed divide-line px-5">
        {claims.map((claim) => {
          const isActive = claim._id === activeClaimId && !claim.revealed;
          return (
            <li key={claim._id} className="flex items-start gap-3 py-3">
              <span className="w-5 shrink-0 pt-0.5 font-mono text-[11px] text-faint">
                {claim.index + 1}
              </span>
              <span className="line-clamp-2 min-w-0 flex-1 text-sm leading-snug text-fg/85">
                {claim.text}
              </span>
              <span className="shrink-0 pt-0.5">
                {claim.revealed && claim.label ? (
                  <LabelPill label={claim.label} size="sm" />
                ) : isActive ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-accent">
                    <span className="animate-soft-pulse h-1.5 w-1.5 rounded-full bg-accent" />
                    voting…
                  </span>
                ) : claim.status === "searching" ? (
                  <span className="text-[11px] text-faint">checking…</span>
                ) : claim.status === "error" ? (
                  <span className="text-[11px] text-rose-500">failed</span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] text-faint">
                    <LockIcon className="h-3 w-3" />
                    hidden
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="flex items-center justify-between gap-3 border-t border-dashed border-line-strong px-5 py-3 font-mono text-[11px] text-faint">
        <span>Show me the receipts.</span>
        <span>
          {claims.length} claim{claims.length === 1 ? "" : "s"}
        </span>
      </div>
    </section>
  );
}
