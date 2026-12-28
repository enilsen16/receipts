import { env } from "./_generated/server";
import { sleep } from "./heuristics";

// AssemblyAI pre-recorded speech-to-text: turn a podcast/video link into a
// transcript the normal claim pipeline can check.

const API = "https://api.assemblyai.com/v2/transcript";
// Only transcribe the first 15 minutes so one link can't drain free hours.
const MAX_AUDIO_MS = 15 * 60 * 1000;
const POLL_MS = 3000;
const MAX_WAIT_MS = 5 * 60 * 1000;

const MEDIA_EXT =
  /\.(mp3|m4a|wav|aac|flac|ogg|oga|opus|webm|mp4|m4v|mov|mkv|wma|aiff?|amr)$/i;

export function hasAssemblyAIKey(): boolean {
  return Boolean(env.ASSEMBLYAI_API_KEY);
}

/** True when the URL path ends in a common audio/video file extension. */
export function looksLikeMediaUrl(url: string): boolean {
  try {
    return MEDIA_EXT.test(new URL(url).pathname);
  } catch {
    return false;
  }
}

/** Cheap HEAD check for links without an extension (e.g. podcast CDNs). */
export async function isMediaContentType(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
    });
    const type = res.headers.get("content-type") ?? "";
    return /^(audio|video)\//i.test(type);
  } catch {
    return false;
  }
}

type Utterance = { speaker?: string; text?: string };
type Transcript = {
  id?: string;
  status?: string;
  text?: string | null;
  error?: string;
  utterances?: Utterance[] | null;
};

async function aai(path: string, init?: RequestInit): Promise<Transcript> {
  const key = env.ASSEMBLYAI_API_KEY;
  if (!key) throw new Error("ASSEMBLYAI_API_KEY is not set");
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      authorization: key,
      "content-type": "application/json",
      ...(init?.headers ?? {}),
    },
    signal: AbortSignal.timeout(20000),
  });
  const body = (await res.json().catch(() => ({}))) as Transcript;
  if (!res.ok) {
    throw new Error(body.error || `AssemblyAI HTTP ${res.status}`);
  }
  return body;
}

/** Transcribe a public audio/video URL. Returns "Speaker A: …" lines. */
export async function transcribeUrl(audioUrl: string): Promise<string> {
  const job = await aai("", {
    method: "POST",
    body: JSON.stringify({
      audio_url: audioUrl,
      speaker_labels: true,
      language_detection: true,
      audio_end_at: MAX_AUDIO_MS,
    }),
  });
  if (!job.id) throw new Error("AssemblyAI did not return a transcript id");

  const started = Date.now();
  while (Date.now() - started < MAX_WAIT_MS) {
    await sleep(POLL_MS);
    const t = await aai(`/${job.id}`);
    if (t.status === "error") {
      throw new Error(t.error || "Transcription failed");
    }
    if (t.status === "completed") {
      const lines = (t.utterances ?? [])
        .filter((u) => u.text?.trim())
        .map((u) => `Speaker ${u.speaker ?? "?"}: ${u.text!.trim()}`);
      const text = lines.length > 0 ? lines.join("\n\n") : (t.text ?? "");
      if (!text.trim()) throw new Error("No speech was found in that file.");
      return text;
    }
  }
  throw new Error("Transcription took too long. Try a shorter clip.");
}
