/**
 * Google Cloud Speech-to-Text and Text-to-Speech, for voice calls. Audio is
 * passed through in memory: it is never written to disk, the database or storage.
 * Needs GOOGLE_CLOUD_API_KEY (a key allowed to use both APIs).
 */

const STT_URL = "https://speech.googleapis.com/v1p1beta1/speech:recognize";
const TTS_URL = "https://texttospeech.googleapis.com/v1/text:synthesize";
/** Google's quick (synchronous) recognition takes at most a minute of audio. */
export const MAX_RECORDING_SECONDS = 60;
const REPLY_SAMPLE_RATE = 16_000;

export class SpeechError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

export function speechConfigured(): boolean {
  return !!process.env.GOOGLE_CLOUD_API_KEY;
}

function apiKey(): string {
  const key = process.env.GOOGLE_CLOUD_API_KEY;
  if (!key) throw new SpeechError("Voice calls are not set up yet.", 501);
  return key;
}

export type Wav = { sampleRate: number; seconds: number };

/**
 * Reads a WAV file's header: the app records 16-bit mono PCM. Its length is
 * what the call is billed for, so it is measured here, not taken from the app.
 */
export function readWav(buffer: Buffer): Wav {
  const fail = () => {
    throw new SpeechError("The recording could not be read. Please try again.", 400);
  };
  if (buffer.length < 44 || buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") fail();
  let offset = 12;
  let format: { channels: number; sampleRate: number; bits: number; pcm: boolean } | null = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt " && body + 16 <= buffer.length) {
      format = {
        pcm: buffer.readUInt16LE(body) === 1,
        channels: buffer.readUInt16LE(body + 2),
        sampleRate: buffer.readUInt32LE(body + 4),
        bits: buffer.readUInt16LE(body + 14),
      };
    } else if (id === "data") {
      if (!format || !format.pcm || format.channels !== 1 || format.bits !== 16) fail();
      if (format!.sampleRate < 8000 || format!.sampleRate > 48_000) fail();
      const bytes = Math.min(size, buffer.length - body);
      return { sampleRate: format!.sampleRate, seconds: bytes / (format!.sampleRate * 2) };
    }
    offset = body + size + (size % 2);
  }
  return fail();
}

async function post(url: string, body: unknown, signal?: AbortSignal): Promise<Record<string, unknown>> {
  // The key goes in a header, so it never appears in a logged URL.
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey() },
    body: JSON.stringify(body),
    signal,
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const message = (json.error as { message?: string } | undefined)?.message ?? res.statusText;
    throw new SpeechError(`Google speech request failed (${res.status}): ${message}`, res.status === 400 ? 400 : 502);
  }
  return json;
}

/** Languages the call screen offers, as Speech-to-Text codes. */
export const CALL_LANGUAGES = ["en-US", "ar-SA", "bn-BD", "ur-PK", "id-ID", "ms-MY", "tr-TR", "fr-FR"] as const;

/** What the user said, and the language Google heard it in. */
export async function transcribe(
  wav: Buffer,
  sampleRate: number,
  language: string,
  signal?: AbortSignal,
): Promise<{ transcript: string; languageCode: string }> {
  const json = await post(
    STT_URL,
    {
      config: {
        encoding: "LINEAR16",
        sampleRateHertz: sampleRate,
        languageCode: language,
        // People often mix in English, so it is always listened for too.
        ...(language === "en-US" ? {} : { alternativeLanguageCodes: ["en-US"] }),
        enableAutomaticPunctuation: true,
      },
      audio: { content: wav.toString("base64") },
    },
    signal,
  );
  const results = (json.results ?? []) as Array<{ alternatives?: Array<{ transcript?: string }>; languageCode?: string }>;
  const transcript = results
    .map((result) => result.alternatives?.[0]?.transcript ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return { transcript, languageCode: results.find((result) => result.languageCode)?.languageCode ?? language };
}

/** Text-to-Speech has no voices for some regions IQRA hears; use the nearest one. */
export function voiceLanguage(languageCode: string): string {
  const lower = languageCode.toLowerCase();
  if (lower.startsWith("ar")) return "ar-XA";
  if (lower.startsWith("bn")) return "bn-IN";
  if (lower.startsWith("ur")) return "ur-IN";
  if (lower.startsWith("ms")) return "ms-MY";
  const [lang, region] = languageCode.split("-");
  return region ? `${lang!.toLowerCase()}-${region.toUpperCase()}` : languageCode;
}

/** The reply as speech: a 16-bit mono WAV, and how long it plays. */
export async function synthesize(text: string, languageCode: string, signal?: AbortSignal): Promise<{ wav: Buffer; seconds: number }> {
  const request = (code: string) =>
    post(
      TTS_URL,
      {
        input: { text },
        voice: { languageCode: code },
        audioConfig: { audioEncoding: "LINEAR16", sampleRateHertz: REPLY_SAMPLE_RATE },
      },
      signal,
    );
  let json: Record<string, unknown>;
  try {
    json = await request(voiceLanguage(languageCode));
  } catch (error) {
    // No voice for that language: English is better than silence.
    if (!(error instanceof SpeechError) || error.status !== 400) throw error;
    json = await request("en-US");
  }
  const wav = Buffer.from(String(json.audioContent ?? ""), "base64");
  return { wav, seconds: readWav(wav).seconds };
}
