import { describe, it, expect, vi, afterEach } from "vitest";
import { readWav, synthesize, transcribe, voiceLanguage } from "../google-speech.js";

/** A silent 16-bit mono WAV of this length. */
function silentWav(seconds: number, sampleRate = 16_000): Buffer {
  const data = Math.round(seconds * sampleRate) * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + data, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(data, 40);
  return Buffer.concat([header, Buffer.alloc(data)]);
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GOOGLE_CLOUD_API_KEY;
});

describe("reading the recording", () => {
  it("measures a WAV's length from its own data, which is what a call is billed for", () => {
    expect(readWav(silentWav(12.5))).toEqual({ sampleRate: 16_000, seconds: 12.5 });
    expect(readWav(silentWav(2, 48_000)).seconds).toBe(2);
  });

  it("refuses anything that isn't 16-bit mono PCM", () => {
    expect(() => readWav(Buffer.from("not audio at all, really not"))).toThrow();
    const stereo = silentWav(1);
    stereo.writeUInt16LE(2, 22);
    expect(() => readWav(stereo)).toThrow();
  });
});

describe("Google speech", () => {
  it("picks a voice Text-to-Speech has for the language heard", () => {
    expect(voiceLanguage("ar-sa")).toBe("ar-XA");
    expect(voiceLanguage("bn-BD")).toBe("bn-IN");
    expect(voiceLanguage("en-us")).toBe("en-US");
  });

  it("sends the key in a header, not the URL, and joins what was heard", async () => {
    process.env.GOOGLE_CLOUD_API_KEY = "secret";
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ results: [{ alternatives: [{ transcript: "Is music" }], languageCode: "en-us" }, { alternatives: [{ transcript: " allowed?" }] }] })),
    );
    vi.stubGlobal("fetch", fetchMock);
    expect(await transcribe(silentWav(1), 16_000, "ar-SA")).toEqual({ transcript: "Is music allowed?", languageCode: "en-us" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("secret");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("secret");
    expect(JSON.parse(init.body as string).config).toMatchObject({ languageCode: "ar-SA", alternativeLanguageCodes: ["en-US"] });
  });

  it("speaks English when Google has no voice for the language", async () => {
    process.env.GOOGLE_CLOUD_API_KEY = "secret";
    const audio = silentWav(3).toString("base64");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: "no voice" } }), { status: 400 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ audioContent: audio })));
    vi.stubGlobal("fetch", fetchMock);
    const reply = await synthesize("Salam", "xx-YY");
    expect(reply.seconds).toBe(3);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body).voice.languageCode).toBe("en-US");
  });
});
