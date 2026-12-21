import { beforeEach, describe, expect, it, vi } from "vitest";

const { create } = vi.hoisted(() => {
  process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL ??= "http://127.0.0.1:9";
  process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY ??= "test-key";
  return { create: vi.fn() };
});

vi.mock("@workspace/integrations-anthropic-ai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@workspace/integrations-anthropic-ai")>();
  return { ...actual, anthropic: { messages: { create } } };
});
const { logger } = vi.hoisted(() => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));
vi.mock("../logger.js", () => ({ logger }));

const { Anthropic } = await import("@workspace/integrations-anthropic-ai");

function reply(model: string, stop_reason: string = "end_turn") {
  const usage = { input_tokens: 7600, output_tokens: 1100, cache_read_input_tokens: 2000, cache_creation_input_tokens: 0 };
  return { model, stop_reason, usage, content: [{ type: "text", text: `from ${model}` }] };
}
function apiError(status: number, message: string) {
  return Anthropic.APIError.generate(status, { error: { message } }, message, new Headers());
}

let createChatMessage: typeof import("../iqra-llm.js").createChatMessage;

beforeEach(async () => {
  create.mockReset();
  logger.info.mockReset();
  vi.resetModules(); // fresh "unavailable model" memory per test
  ({ createChatMessage } = await import("../iqra-llm.js"));
});

const params = { max_tokens: 100, messages: [{ role: "user" as const, content: "hi" }] };

describe("createChatMessage", () => {
  const haiku = () => createChatMessage(params, undefined, undefined, "haiku");

  it("answers with Claude Sonnet 5.5 by default, falling back to Sonnet 5 but never to Haiku", async () => {
    create.mockResolvedValueOnce(reply("claude-sonnet-5-5"));
    expect((await createChatMessage(params)).model).toBe("claude-sonnet-5-5");
    expect(create.mock.calls[0]![0]).toMatchObject({ model: "claude-sonnet-5-5", output_config: { effort: "low" } });

    create.mockReset();
    create.mockRejectedValue(apiError(529, "Overloaded"));
    await expect(createChatMessage(params)).rejects.toThrow("Overloaded");
    expect(create.mock.calls.map((call) => call[0].model)).toEqual(["claude-sonnet-5-5", "claude-sonnet-5"]);
  });

  it("asks Claude Haiku 5.5 first on the Haiku tier, at low effort", async () => {
    create.mockResolvedValueOnce(reply("claude-haiku-5-5"));
    const message = await haiku();
    expect(message.model).toBe("claude-haiku-5-5");
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0]).toMatchObject({ model: "claude-haiku-5-5", output_config: { effort: "low" } });
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ model: "claude-haiku-5-5", cache_read_input_tokens: 2000, output_tokens: 1100 }),
      "Answered with claude-haiku-5-5",
    );
  });

  it("falls back to Claude Sonnet 5.5 when Haiku 5.5 isn't offered, and remembers it", async () => {
    create
      .mockRejectedValueOnce(apiError(404, "model: claude-haiku-5-5"))
      .mockResolvedValueOnce(reply("claude-sonnet-5-5"))
      .mockResolvedValueOnce(reply("claude-sonnet-5-5"));
    expect((await haiku()).model).toBe("claude-sonnet-5-5");
    expect((await haiku()).model).toBe("claude-sonnet-5-5");
    expect(create.mock.calls.map((call) => call[0].model)).toEqual(["claude-haiku-5-5", "claude-sonnet-5-5", "claude-sonnet-5-5"]);
  });

  it("also falls back on a 400 that names the model (proxy-style rejection)", async () => {
    create
      .mockRejectedValueOnce(apiError(400, "Model claude-haiku-5-5 is not supported"))
      .mockResolvedValueOnce(reply("claude-sonnet-5-5"));
    expect((await haiku()).model).toBe("claude-sonnet-5-5");
  });

  it("retries a refusal on the fallback model", async () => {
    create.mockResolvedValueOnce(reply("claude-haiku-5-5", "refusal")).mockResolvedValueOnce(reply("claude-sonnet-5-5"));
    const message = await haiku();
    expect(message.model).toBe("claude-sonnet-5-5");
    expect(message.stop_reason).toBe("end_turn");
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info).toHaveBeenCalledWith(expect.objectContaining({ model: "claude-sonnet-5-5" }), "Answered with claude-sonnet-5-5");
  });

  it("turns thinking off in the way each model accepts", async () => {
    create
      .mockRejectedValueOnce(apiError(529, "Overloaded"))
      .mockRejectedValueOnce(apiError(529, "Overloaded"))
      .mockResolvedValueOnce(reply("claude-sonnet-5"));
    await haiku();
    expect(create.mock.calls.map((call) => [call[0].model, call[0].thinking?.type])).toEqual([
      ["claude-haiku-5-5", "disabled"],
      ["claude-sonnet-5-5", "between_tools"],
      ["claude-sonnet-5", "disabled"],
    ]);
  });

  it("sends without the thinking setting if the API rejects it, and remembers that", async () => {
    create
      .mockRejectedValueOnce(apiError(400, "thinking.type: unsupported value"))
      .mockResolvedValueOnce(reply("claude-haiku-5-5"))
      .mockResolvedValueOnce(reply("claude-haiku-5-5"));
    expect((await haiku()).model).toBe("claude-haiku-5-5");
    expect((await haiku()).model).toBe("claude-haiku-5-5");
    expect(create.mock.calls.map((call) => call[0].thinking?.type)).toEqual(["disabled", undefined, undefined]);
  });

  it("tries the next model when one is overloaded, and fails only when all are", async () => {
    create.mockRejectedValueOnce(apiError(529, "Overloaded")).mockResolvedValueOnce(reply("claude-sonnet-5-5"));
    expect((await haiku()).model).toBe("claude-sonnet-5-5");

    create.mockReset();
    create.mockRejectedValue(apiError(529, "Overloaded"));
    await expect(haiku()).rejects.toThrow("Overloaded");
    expect(create).toHaveBeenCalledTimes(3);
  });

  it("does not try other models after the user's request was cancelled", async () => {
    create.mockRejectedValueOnce(new Anthropic.APIUserAbortError());
    await expect(haiku()).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("tries the next model when a reply can't be read", async () => {
    const answer = JSON.stringify({ answer: "Yes [1].", framework: [], confidence: "high" });
    create
      .mockResolvedValueOnce({ ...reply("claude-sonnet-5-5"), content: [{ type: "text", text: '{"answer": "Yes "quoted" [1]"}' }] })
      .mockResolvedValueOnce({ ...reply("claude-sonnet-5"), content: [{ type: "text", text: answer }] });
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    expect((await generateLlmChatResponse("Is it Sunnah?", [])).result.answer).toBe("Yes [1].");
    expect(create).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(expect.objectContaining({ model: "claude-sonnet-5-5" }), expect.stringContaining("Unusable reply"));
  });

  it("tries the next model when a reply was cut off", async () => {
    const answer = JSON.stringify({ answer: "Yes.", framework: [] });
    create
      .mockResolvedValueOnce({ ...reply("claude-sonnet-5-5", "max_tokens"), content: [{ type: "text", text: answer }] })
      .mockResolvedValueOnce({ ...reply("claude-sonnet-5"), content: [{ type: "text", text: answer }] });
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    expect((await generateLlmChatResponse("q", [])).result.answer).toBe("Yes.");
  });

  it("surfaces an error when the last model is unavailable too", async () => {
    create
      .mockRejectedValueOnce(apiError(404, "model: claude-sonnet-5-5"))
      .mockRejectedValueOnce(apiError(404, "model: claude-sonnet-5 not found"));
    await expect(createChatMessage(params)).rejects.toThrow("claude-sonnet-5 not found");
    expect(create).toHaveBeenCalledTimes(2);
  });

});

describe("answers in one call", () => {
  const chunk = (documentTitle: string, text: string) => ({ documentTitle, sectionHeading: null, pageNumber: 1, text, rank: 1 });
  const json = (body: Record<string, unknown>) => ({ ...reply("claude-sonnet-5-5"), content: [{ type: "text", text: JSON.stringify(body) }] });

  it("sends one request with no tools and nothing marked for caching", async () => {
    create.mockResolvedValueOnce(json({ answer: "Yes [1].", framework: ["Point [1]"] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    const given = [chunk("Book", "text")];
    const { result, chunks } = await generateLlmChatResponse("Is it Sunnah?", given);
    expect(result.answer).toBe("Yes [1].");
    expect(chunks).toEqual(given);
    expect(create).toHaveBeenCalledTimes(1);
    const params = create.mock.calls[0]![0];
    expect(params.tools).toBeUndefined();
    expect(typeof params.system).toBe("string");
    expect(JSON.stringify(params)).not.toContain("cache_control");
    expect(params.messages).toHaveLength(1);
    expect(params.messages[0].content).toContain('[1] From "Book"');
    expect(params.messages[0].content).toContain("USER QUESTION:\nIs it Sunnah?");
  });

  it("keeps the system prompt to about a thousand tokens", async () => {
    create.mockResolvedValueOnce(json({ answer: "ok", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", []);
    const system: string = create.mock.calls[0]![0].system;
    expect(system.length).toBeLessThan(5000);
    // The Board's structure and the verified-Arabic rule are still asked for.
    expect(system).toContain("**bold**");
    expect(system).toContain("the app adds the verified Arabic");
    expect(system).toContain("Never write Hadith Arabic from memory");
    expect(system).toContain('"otherFaith"');
  });

  it("caps the reply length only as a safety net", async () => {
    create.mockResolvedValueOnce(json({ answer: "ok", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", []);
    expect(create.mock.calls[0]![0].max_tokens).toBe(4096);
  });

  it("caches an attached file only, before the question", async () => {
    create.mockResolvedValueOnce(json({ answer: "ok", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    const block = { type: "image", source: { type: "base64", media_type: "image/png", data: "AA==" } } as const;
    await generateLlmChatResponse("What is this?", [], { attachment: { name: "a.png", block } });
    const content = create.mock.calls[0]![0].messages[0].content;
    expect(content[0]).toMatchObject({ type: "image", cache_control: { type: "ephemeral" } });
    expect(content[1]).toMatchObject({ type: "text" });
    expect(content[1].cache_control).toBeUndefined();
  });

  it("uses the tier's models", async () => {
    create.mockResolvedValueOnce({ ...json({ answer: "ok", framework: [] }), model: "claude-haiku-5-5" });
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", [], { tier: "haiku" });
    expect(create.mock.calls[0]![0].model).toBe("claude-haiku-5-5");
  });

  it("reads the scripture references and localized headings", async () => {
    create.mockResolvedValueOnce(
      json({
        answer: "Break the fast at sunset.",
        framework: [],
        scripture: [{ kind: "quran", surah: 2, ayahFrom: 187, ayahTo: 187, arabic: "", translation: "until the night", explanation: "Sunset ends it." }],
        scriptureHeading: "তথ্যসূত্র",
        hadithIntro: "বর্ণনা করেছেন",
        otherFaith: true,
      }),
    );
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    const { result } = await generateLlmChatResponse("q", []);
    expect(result.scripture).toEqual([
      { kind: "quran", surah: 2, ayahFrom: 187, ayahTo: 187, arabic: "", translation: "until the night", explanation: "Sunset ends it." },
    ]);
    expect(result.scriptureHeading).toBe("তথ্যসূত্র");
    expect(result.hadithIntro).toBe("বর্ণনা করেছেন");
    expect(result.otherFaith).toBe(true);
  });
});

describe("English search terms", () => {
  it("asks the smallest model, without effort settings, and returns one line of terms", async () => {
    create.mockResolvedValueOnce({
      model: "claude-haiku-4-5",
      stop_reason: "end_turn",
      usage: { input_tokens: 180, output_tokens: 20 },
      content: [{ type: "text", text: "barzakh soul\nafterlife  resurrection qiyamah" }],
    });
    const { englishSearchTerms } = await import("../iqra-llm.js");
    expect(await englishSearchTerms("বারযাখে মানুষ কীভাবে থাকে?")).toBe("barzakh soul afterlife resurrection qiyamah");
    const params = create.mock.calls[0]![0];
    expect(params.model).toBe("claude-haiku-4-5");
    expect(params.output_config).toBeUndefined();
    expect(create.mock.calls[0]![1].signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null instead of failing the answer when the call errors", async () => {
    create.mockRejectedValueOnce(apiError(529, "Overloaded"));
    const { englishSearchTerms } = await import("../iqra-llm.js");
    expect(await englishSearchTerms("বারযাখ কী?")).toBeNull();
  });
});

describe("costUsd", () => {
  it("prices a call at list prices, cache writes at 1.25x and reads at 0.1x input", async () => {
    const { costUsd } = await import("../iqra-llm.js");
    // 4k input and 1.2k output on Sonnet 5.5: $0.008 + $0.012.
    expect(costUsd("claude-sonnet-5-5", { input_tokens: 4000, output_tokens: 1200 })).toBe(0.02);
    expect(costUsd("claude-sonnet-5", { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 16000, cache_read_input_tokens: 10000 })).toBe(0.042);
    expect(costUsd("claude-haiku-4-5", { input_tokens: 300, output_tokens: 40 })).toBe(0.0005);
    expect(costUsd("some-other-model", { input_tokens: 1, output_tokens: 1 })).toBeNull();
  });

  it("is in the \"Answered with\" log line", async () => {
    create.mockResolvedValueOnce(reply("claude-sonnet-5-5"));
    await createChatMessage(params);
    // 7600 input, 2000 cache read, 1100 output: $0.0152 + $0.0004 + $0.011.
    expect(logger.info).toHaveBeenCalledWith(expect.objectContaining({ usd: 0.0266 }), "Answered with claude-sonnet-5-5");
  });
});

describe("trackCost", () => {
  it("adds up what the model calls inside it cost, and nothing outside it", async () => {
    const { trackCost, costUsd } = await import("../iqra-llm.js");
    create.mockResolvedValue(reply("claude-sonnet-5-5"));
    await createChatMessage(params); // outside: not counted
    const { result, usd } = await trackCost(async () => {
      await createChatMessage(params);
      return createChatMessage(params);
    });
    const one = costUsd("claude-sonnet-5-5", reply("claude-sonnet-5-5").usage)!;
    expect((result as { content: unknown[] }).content).toHaveLength(1);
    expect(usd).toBeCloseTo(2 * one, 6);
  });
});
