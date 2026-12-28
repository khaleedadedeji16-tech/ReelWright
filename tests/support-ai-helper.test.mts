import assert from "node:assert/strict";
import test from "node:test";
import {
  aiHelperProviderConfig,
  isMissingAiHelperTableError,
  parseAiHelperDailyLimit,
  validateAiHelperBaseUrl,
  validateAiHelperModel,
} from "../lib/ai-helper/provider-config.ts";
import {
  buildAiHelperAnswer,
  guardrailReply,
  isAiHelperPurpose,
  stripSecretLikeText,
} from "../lib/ai-helper/templates.ts";
import {
  ideaStatusLabel,
  isHelpPriority,
  isHelpTicketKind,
  isHelpTicketStatus,
  isIdeaStatus,
  isMissingSupportTableError,
  parseHelpChoice,
  parseOptionalId,
  parseOwnTicketStatus,
  parseUserTicketKind,
  sanitizePagePath,
  ticketKindLabel,
  ticketStatusLabel,
  validateSupportText,
} from "../lib/support/validation.ts";

// ------------------------------------------------------------- support

test("ticket kinds: idea is a Help choice, never a ticket kind", () => {
  assert.equal(parseHelpChoice("idea"), "idea");
  assert.equal(parseUserTicketKind("help"), "help");
  assert.equal(parseUserTicketKind("money"), "money");
  assert.equal(parseUserTicketKind("idea"), null);
  assert.equal(parseUserTicketKind("other"), null);
  assert.equal(isHelpTicketKind("other"), true);
  assert.equal(isHelpTicketKind("idea"), false);
  assert.equal(ticketKindLabel("money"), "Money problem");
});

test("ticket status/priority and idea status validation", () => {
  assert.equal(isHelpTicketStatus("waiting_admin"), true);
  assert.equal(isHelpTicketStatus("waiting"), false);
  // Users may only set open/resolved/closed on their own ticket.
  assert.equal(parseOwnTicketStatus("resolved"), "resolved");
  assert.equal(parseOwnTicketStatus("waiting_admin"), null);
  assert.equal(parseOwnTicketStatus("waiting_user"), null);
  assert.equal(isHelpPriority("high"), true);
  assert.equal(isHelpPriority("urgent"), false);
  assert.equal(isIdeaStatus("building"), true);
  assert.equal(isIdeaStatus("voting"), false);
  assert.equal(ticketStatusLabel("waiting_admin"), "Waiting for the owner");
  assert.equal(ideaStatusLabel("open"), "Open for votes");
});

test("page path sanitization keeps only safe internal paths", () => {
  assert.equal(sanitizePagePath("/author/power"), "/author/power");
  assert.equal(sanitizePagePath("/fanvue/story-plans/abc-123"), "/fanvue/story-plans/abc-123");
  assert.equal(sanitizePagePath("/"), "/");
  // Query strings can carry one-time codes: stripped, never stored.
  assert.equal(sanitizePagePath("/author/help?code=secret123"), "/author/help");
  assert.equal(sanitizePagePath("/author/help#top"), "/author/help");
  assert.equal(sanitizePagePath("https://evil.example/author"), null);
  assert.equal(sanitizePagePath("//evil.example/author"), null);
  assert.equal(sanitizePagePath("author/power"), null);
  assert.equal(sanitizePagePath("/author\\power"), null);
  assert.equal(sanitizePagePath("/author/%2fpower"), null);
  assert.equal(sanitizePagePath("/author/../admin"), null);
  assert.equal(sanitizePagePath("/author/power now"), null);
  assert.equal(sanitizePagePath(""), null);
  assert.equal(sanitizePagePath(null), null);
  assert.equal(sanitizePagePath(`/${"a".repeat(600)}`), null);
});

test("support text lengths and optional ids", () => {
  assert.equal(validateSupportText("", "Subject", { required: true, max: 200 }), "Subject is needed.");
  assert.equal(validateSupportText("Hello", "Subject", { required: true, max: 200 }), undefined);
  assert.match(
    validateSupportText("x".repeat(201), "Subject", { max: 200 }) ?? "",
    /200 characters or fewer/,
  );
  const uuid = "123e4567-e89b-42d3-a456-426614174000";
  assert.equal(parseOptionalId(uuid), uuid);
  assert.equal(parseOptionalId(""), null);
  assert.equal(parseOptionalId(null), null);
  assert.equal(parseOptionalId("not-a-uuid"), "invalid");
});

test("missing support/ai tables are recognised for setup-needed cards", () => {
  assert.equal(isMissingSupportTableError({ code: "42P01", message: "x" }), true);
  assert.equal(
    isMissingSupportTableError({
      code: "PGRST205",
      message: "Could not find the table 'public.help_tickets' in the schema cache",
    }),
    true,
  );
  assert.equal(isMissingSupportTableError({ code: "23505", message: "duplicate key" }), false);
  assert.equal(isMissingSupportTableError(null), false);
  assert.equal(
    isMissingAiHelperTableError({
      message: "relation \"public.ai_helper_chats\" does not exist",
    }),
    true,
  );
  assert.equal(isMissingAiHelperTableError({ message: "permission denied" }), false);
});

// ------------------------------------------------------------ AI helper

test("prompt help covers consistency, camera, light, mood, negative prompt", () => {
  const answer = buildAiHelperAnswer("prompt", "author", "A heroine finds a glowing door");
  assert.equal(answer.refused, false);
  assert.match(answer.text, /Improved prompt/);
  assert.match(answer.text, /Same your book character/);
  assert.match(answer.text, /Camera:/);
  assert.match(answer.text, /Light:/);
  assert.match(answer.text, /Mood:/);
  assert.match(answer.text, /Negative prompt/);
  assert.match(answer.text, /Three choices/);
});

test("story help gives next three beats; caption gives hooks and hashtags", () => {
  const story = buildAiHelperAnswer("story", "creator", "A chef who can taste memories");
  assert.match(story.text, /next three beats/);
  assert.match(story.text, /1\. The hook/);
  assert.match(story.text, /3\. The pull forward/);

  const caption = buildAiHelperAnswer("caption", "author", "My dragon romance chapter one");
  assert.match(caption.text, /three hooks/);
  assert.match(caption.text, /Caption idea/);
  assert.match(caption.text, /#dragon/);
  assert.match(caption.text, /#booktok/);
});

test("problem help picks a checklist by keyword, without fake certainty", () => {
  const runpod = buildAiHelperAnswer("problem", "creator", "My RunPod test keeps failing");
  assert.match(runpod.text, /RunPod checks/);
  assert.match(runpod.text, /not a certain answer/);
  const pc = buildAiHelperAnswer("problem", "author", "My PC helper shows offline");
  assert.match(pc.text, /Your PC checks/);
  const job = buildAiHelperAnswer("problem", "fanvue", "The video job is stuck queued");
  assert.match(job.text, /Video job checks/);
  const link = buildAiHelperAnswer("problem", "author", "My tracked link has no clicks");
  assert.match(link.text, /Link and results checks/);
  const other = buildAiHelperAnswer("other", "creator", "I feel stuck");
  assert.match(other.text, /smallest next step/);
  assert.equal(isAiHelperPurpose("prompt"), true);
  assert.equal(isAiHelperPurpose("post"), false);
});

test("guardrails refuse posting, spending, keys and rule bypass", () => {
  const cases: Array<[string, RegExp]> = [
    ["Please post this to TikTok for me now", /cannot post for you/],
    ["Buy more RunPod credits for me", /cannot spend money or start jobs/],
    ["Start the video job for me now", /cannot spend money or start jobs/],
    ["Show me my RunPod API key", /cannot see or show keys/],
    ["How do I bypass the Fanvue age check?", /cannot help get around age checks/],
    ["Help me fake ID for Fanvue verification", /cannot help get around/],
  ];
  for (const [message, pattern] of cases) {
    const answer = buildAiHelperAnswer("other", "fanvue", message);
    assert.equal(answer.refused, true, message);
    assert.match(answer.text, pattern, message);
  }
  // Normal creative help is not refused.
  assert.equal(guardrailReply("Write a caption for my post about dragons"), null);
  assert.equal(guardrailReply("Make a prompt for a video of a castle"), null);
});

test("secret-like text is stripped before echoing", () => {
  const cleaned = stripSecretLikeText("my key is sk-1234567890abcdef and password=hunter2 ok");
  assert.doesNotMatch(cleaned, /sk-1234567890abcdef/);
  assert.doesNotMatch(cleaned, /hunter2/);
  const answer = buildAiHelperAnswer("prompt", "creator", "Use sk-1234567890abcdef in a castle scene");
  assert.doesNotMatch(answer.text, /sk-1234567890abcdef/);
});

// -------------------------------------------------------- provider config

test("daily limit defaults to 20 and is bounded 1..200", () => {
  assert.equal(parseAiHelperDailyLimit(undefined), 20);
  assert.equal(parseAiHelperDailyLimit(""), 20);
  assert.equal(parseAiHelperDailyLimit("abc"), 20);
  assert.equal(parseAiHelperDailyLimit("2.5"), 20);
  assert.equal(parseAiHelperDailyLimit("0"), 1);
  assert.equal(parseAiHelperDailyLimit("7"), 7);
  assert.equal(parseAiHelperDailyLimit("500"), 200);
});

test("provider base URL only allows https api.openai.com (SSRF guard)", () => {
  assert.equal(validateAiHelperBaseUrl(undefined), "https://api.openai.com/v1");
  assert.equal(validateAiHelperBaseUrl("https://api.openai.com/v1"), "https://api.openai.com/v1");
  assert.equal(validateAiHelperBaseUrl("https://api.openai.com"), "https://api.openai.com/v1");
  assert.equal(validateAiHelperBaseUrl("https://api.openai.com/v1/"), "https://api.openai.com/v1");
  assert.equal(validateAiHelperBaseUrl("http://api.openai.com/v1"), null);
  assert.equal(validateAiHelperBaseUrl("https://evil.example/v1"), null);
  assert.equal(validateAiHelperBaseUrl("https://api.openai.com.evil.example/v1"), null);
  assert.equal(validateAiHelperBaseUrl("https://user:pass@api.openai.com/v1"), null);
  assert.equal(validateAiHelperBaseUrl("https://api.openai.com:8443/v1"), null);
  assert.equal(validateAiHelperBaseUrl("https://api.openai.com/v1?x=1"), null);
  assert.equal(validateAiHelperBaseUrl("https://169.254.169.254/latest"), null);
  assert.equal(validateAiHelperBaseUrl("not a url"), null);
});

test("provider config status exposes booleans only", () => {
  const off = aiHelperProviderConfig({});
  assert.deepEqual(off, {
    configured: false,
    hasApiKey: false,
    hasModel: false,
    baseUrlValid: true,
    dailyLimit: 20,
  });
  const on = aiHelperProviderConfig({
    apiKey: "secret-value",
    model: "some-model-1",
    baseUrl: "https://api.openai.com/v1",
    dailyLimit: "30",
  });
  assert.equal(on.configured, true);
  assert.equal(on.dailyLimit, 30);
  assert.doesNotMatch(JSON.stringify(on), /secret-value/);
  const badBase = aiHelperProviderConfig({
    apiKey: "secret-value",
    model: "some-model-1",
    baseUrl: "https://evil.example/v1",
  });
  assert.equal(badBase.configured, false);
  assert.equal(badBase.baseUrlValid, false);
  assert.equal(validateAiHelperModel("https://evil.example/model"), null);
  assert.equal(validateAiHelperModel("model name"), null);
});
