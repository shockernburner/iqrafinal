import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, PhoneOff, Square, Volume2 } from "lucide-react";
import { sendVoiceTurn, type ChatResponse } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { WavRecorder } from "@/lib/wav-recorder";

// The languages the server listens for (Google Speech-to-Text codes).
const LANGUAGES = [
  ["en-US", "English"],
  ["ar-SA", "العربية"],
  ["bn-BD", "বাংলা"],
  ["ur-PK", "اردو"],
  ["id-ID", "Bahasa Indonesia"],
  ["ms-MY", "Bahasa Melayu"],
  ["tr-TR", "Türkçe"],
  ["fr-FR", "Français"],
] as const;
const MAX_SECONDS = 60;

function defaultLanguage(): string {
  const lang = (typeof navigator !== "undefined" ? navigator.language : "en").slice(0, 2).toLowerCase();
  return LANGUAGES.find(([code]) => code.startsWith(lang))?.[0] ?? "en-US";
}

type Phase = "idle" | "recording" | "thinking" | "speaking";

export type VoiceAnswer = { transcript: string; answer: ChatResponse };

/**
 * A voice call: tap to speak, tap again to send. IQRA answers aloud, and each
 * answer is also added to the chat. Recordings are sent once and never stored.
 */
export function VoiceCall(props: {
  file: File | null;
  minutesLeft: number | null;
  onAnswered: (turn: VoiceAnswer) => Promise<void> | void;
  onError: (error: unknown) => void;
  onEnd: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [seconds, setSeconds] = useState(0);
  const [language, setLanguage] = useState(defaultLanguage);
  const [minutesLeft, setMinutesLeft] = useState(props.minutesLeft);
  const [callMinutes, setCallMinutes] = useState(0);
  const callId = useRef<string | null>(null);
  const recorder = useRef<WavRecorder | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const timer = useRef<number | null>(null);

  const stopTimer = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  };

  useEffect(
    () => () => {
      stopTimer();
      void recorder.current?.stop();
      audio.current?.pause();
    },
    [],
  );

  const send = async () => {
    stopTimer();
    const recording = await recorder.current?.stop();
    recorder.current = null;
    if (!recording || recording.seconds < 0.5) {
      setPhase("idle");
      return;
    }
    setPhase("thinking");
    try {
      const turn = await sendVoiceTurn({
        audio: recording.blob,
        language,
        ...(callId.current ? { callId: callId.current } : {}),
        ...(props.file ? { file: props.file } : {}),
      });
      callId.current = turn.callId;
      setMinutesLeft(turn.minutesLeft);
      setCallMinutes(turn.callMinutes);
      void props.onAnswered({ transcript: turn.transcript, answer: turn.answer });
      const bytes = Uint8Array.from(atob(turn.replyAudio), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }));
      const player = new Audio(url);
      audio.current = player;
      setPhase("speaking");
      player.onended = () => {
        URL.revokeObjectURL(url);
        setPhase("idle");
      };
      await player.play().catch(() => setPhase("idle"));
    } catch (error) {
      setPhase("idle");
      props.onError(error);
    }
  };

  const start = async () => {
    audio.current?.pause();
    try {
      const next = new WavRecorder();
      await next.start();
      recorder.current = next;
    } catch {
      props.onError(new Error("IQRA needs the microphone for a voice call. Please allow it in your browser."));
      return;
    }
    setSeconds(0);
    setPhase("recording");
    const startedAt = Date.now();
    timer.current = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(elapsed);
      if (elapsed >= MAX_SECONDS) void send();
    }, 250);
  };

  const label =
    phase === "recording"
      ? `Listening… ${seconds}s (tap to send)`
      : phase === "thinking"
        ? "Thinking — consulting the sources…"
        : phase === "speaking"
          ? "IQRA is answering (tap to ask again)"
          : "Tap to speak";

  return (
    <div className="max-w-3xl mx-auto rounded-xl border border-border bg-card p-4 flex flex-col items-center gap-3" data-testid="voice-call">
      <div className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground">
        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          disabled={phase !== "idle"}
          className="rounded-md border border-border bg-background px-2 py-1"
          aria-label="Language you will speak"
        >
          {LANGUAGES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
        <span data-testid="voice-minutes">
          {minutesLeft !== null && `${minutesLeft} min left`}
          {callMinutes > 0 && ` · this call ${callMinutes} min`}
        </span>
      </div>
      <Button
        size="icon"
        className="w-16 h-16 rounded-full"
        variant={phase === "recording" ? "destructive" : "default"}
        disabled={phase === "thinking"}
        onClick={() => void (phase === "recording" ? send() : start())}
        aria-label={phase === "recording" ? "Send question" : "Speak"}
        data-testid="button-voice-talk"
      >
        {phase === "thinking" ? (
          <Loader2 className="w-7 h-7 animate-spin" />
        ) : phase === "recording" ? (
          <Square className="w-6 h-6" />
        ) : phase === "speaking" ? (
          <Volume2 className="w-7 h-7" />
        ) : (
          <Mic className="w-7 h-7" />
        )}
      </Button>
      <p className="text-sm text-muted-foreground">{label}</p>
      {props.file && <p className="text-xs text-muted-foreground">Asking about {props.file.name}</p>}
      <p className="text-xs text-muted-foreground text-center">
        Billed in whole minutes for the time you speak and IQRA answers, at least 30 seconds a question. Recordings are never stored.
      </p>
      <Button variant="ghost" size="sm" onClick={props.onEnd} disabled={phase === "thinking"} data-testid="button-voice-end">
        <PhoneOff className="w-4 h-4 mr-2" /> End call
      </Button>
    </div>
  );
}
