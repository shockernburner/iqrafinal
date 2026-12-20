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

  it("sends the system prompt with a cache marker for the answer call", async () => {
    create.mockResolvedValueOnce({
      ...reply("claude-haiku-5-5"),
      content: [{ type: "text", text: JSON.stringify({ answer: "ok", framework: [], sourceLinks: [], confidence: "high" }) }],
    });
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("What are the rights of neighbors?", []).catch(() => undefined);
    const system = create.mock.calls[0]![0].system;
    expect(Array.isArray(system)).toBe(true);
    expect(system[0]).toMatchObject({ type: "text", cache_control: { type: "ephemeral" } });
    expect(system[0].text.length).toBeGreaterThan(5000);
  });
});

describe("answers with one optional library search", () => {
  const chunk = (documentTitle: string, text: string) => ({ documentTitle, sectionHeading: null, pageNumber: 1, text, rank: 1 });
  const json = (body: Record<string, unknown>) => ({ ...reply("claude-haiku-5-5"), content: [{ type: "text", text: JSON.stringify(body) }] });
  const toolCall = (queries: unknown) => ({
    ...reply("claude-haiku-5-5", "tool_use"),
    content: [
      { type: "text", text: "Let me check the library." },
      { type: "tool_use", id: "toolu_1", name: "search_library", input: { queries } },
    ],
  });

  it("answers in one call when the model doesn't search", async () => {
    create.mockResolvedValueOnce(json({ answer: "Yes [1].", framework: ["Point [1]"] }));
    const search = vi.fn();
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    const given = [chunk("Book", "text")];
    const { result, chunks } = await generateLlmChatResponse("q", given, { search });
    expect(result.answer).toBe("Yes [1].");
    expect(chunks).toEqual(given);
    expect(search).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0]![0].tools[0].name).toBe("search_library");
  });

  it("runs the model's queries, numbers the new excerpts after the first ones, then must answer", async () => {
    create
      .mockResolvedValueOnce(toolCall(["iddah faskh", "conversion marriage", "zaynab abu al-as", "a fourth"]))
      .mockResolvedValueOnce(json({ answer: "It depends [2].", framework: [] }));
    const search = vi.fn().mockResolvedValue([chunk("Fiqh us-Sunnah", "found text")]);
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    const { result, chunks } = await generateLlmChatResponse("q", [chunk("Book", "first")], { search });

    expect(search).toHaveBeenCalledWith(["iddah faskh", "conversion marriage", "zaynab abu al-as"]);
    expect(result.answer).toBe("It depends [2].");
    expect(chunks.map((c) => c.documentTitle)).toEqual(["Book", "Fiqh us-Sunnah"]);
    const second = create.mock.calls[1]![0];
    expect(second.tool_choice).toEqual({ type: "none" });
    expect(second.messages).toHaveLength(3);
    const toolResult = second.messages[2].content[0];
    expect(toolResult).toMatchObject({ type: "tool_result", tool_use_id: "toolu_1" });
    expect(toolResult.content).toContain('[2] From "Fiqh us-Sunnah"');
  });

  it("caches the question and its excerpts when it may search, so the second call reads them from cache", async () => {
    create.mockResolvedValueOnce(toolCall(["more"])).mockResolvedValueOnce(json({ answer: "Done.", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", [chunk("Book", "first")], { search: vi.fn().mockResolvedValue([]) });
    const [first, second] = create.mock.calls.map((call) => call[0]);
    expect(first.messages[0].content[0]).toMatchObject({ type: "text", cache_control: { type: "ephemeral" } });
    expect(first.messages[0].content[0].text).toContain("USER QUESTION:\nq");
    expect(second.messages[0]).toEqual(first.messages[0]);
  });

  it("sends a plain question when it can't search", async () => {
    create.mockResolvedValueOnce(json({ answer: "Yes.", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", []);
    expect(typeof create.mock.calls[0]![0].messages[0].content).toBe("string");
  });

  it("uses the tier's models for both calls", async () => {
    create.mockResolvedValueOnce(toolCall(["more"])).mockResolvedValueOnce(json({ answer: "Done.", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", [], { search: vi.fn().mockResolvedValue([]), tier: "haiku" });
    expect(create.mock.calls.map((call) => call[0].model)).toEqual(["claude-haiku-5-5", "claude-haiku-5-5"]);
  });

  it("reminds the model, after the search results, to reply with only the JSON", async () => {
    create.mockResolvedValueOnce(toolCall(["more"])).mockResolvedValueOnce(json({ answer: "Done.", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", [], { search: vi.fn().mockResolvedValue([]) });
    const content = create.mock.calls[1]![0].messages[2].content;
    expect(content.at(-1)).toMatchObject({ type: "text" });
    expect(content.at(-1).text).toContain("ONLY the JSON object");
  });

  it("answers again without the tool when both models reply in prose after searching", async () => {
    const prose = { ...reply("claude-sonnet-5-5"), content: [{ type: "text", text: "Staking is permissible when..." }] };
    create
      .mockResolvedValueOnce(toolCall(["staking"]))
      .mockResolvedValueOnce(prose)
      .mockResolvedValueOnce({ ...prose, model: "claude-sonnet-5" })
      .mockResolvedValueOnce(json({ answer: "It depends [2].", framework: [] }));
    const search = vi.fn().mockResolvedValue([chunk("Fiqh us-Sunnah", "found text")]);
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    const { result, chunks } = await generateLlmChatResponse("q", [chunk("Book", "first")], { search });
    expect(result.answer).toBe("It depends [2].");
    expect(chunks.map((c) => c.documentTitle)).toEqual(["Book", "Fiqh us-Sunnah"]);
    const last = create.mock.calls[3]![0];
    expect(last.tools).toBeUndefined();
    expect(last.messages[0].content).toContain('[2] From "Fiqh us-Sunnah"'); // every excerpt found
  });

  it("tells the model when the search found nothing new", async () => {
    create.mockResolvedValueOnce(toolCall(["nothing"])).mockResolvedValueOnce(json({ answer: "From what I have.", framework: [] }));
    const { generateLlmChatResponse } = await import("../iqra-llm.js");
    await generateLlmChatResponse("q", [], { search: vi.fn().mockResolvedValue([]) });
    expect(create.mock.calls[1]![0].messages[2].content[0].content).toContain("No further passages found");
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

describe("English search terms for non-English questions", () => {
  it("detects questions written in a non-Latin script", async () => {
    const { needsEnglishSearchTerms } = await import("../iqra-llm.js");
    expect(needsEnglishSearchTerms("বারযাখে মানুষ কীভাবে থাকে?")).toBe(true);
    expect(needsEnglishSearchTerms("ما هو البرزخ؟")).toBe(true);
    expect(needsEnglishSearchTerms("What is barzakh?")).toBe(false);
    expect(needsEnglishSearchTerms("Qu'est-ce que la prière à la mosquée ?")).toBe(false);
  });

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
