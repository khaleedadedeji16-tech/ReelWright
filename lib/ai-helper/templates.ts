// Pure, deterministic local help for the AI helper ("Ask Reel"). No server
// or database imports, so Node's test runner can import this file directly
// and the panel can reuse the labels. This is the always-available answer:
// when no provider key is set, or the provider fails, the user still gets
// useful plain-English help from these templates.

export type AiHelperPurpose = "prompt" | "story" | "caption" | "problem" | "other";
export type AiHelperRole = "author" | "creator" | "fanvue";

export const AI_HELPER_PURPOSES: readonly AiHelperPurpose[] = [
  "prompt",
  "story",
  "caption",
  "problem",
  "other",
];

export const AI_HELPER_MESSAGE_MAX = 2000;

export function isAiHelperPurpose(value: unknown): value is AiHelperPurpose {
  return (
    typeof value === "string" &&
    (AI_HELPER_PURPOSES as readonly string[]).includes(value)
  );
}

export function isAiHelperRole(value: unknown): value is AiHelperRole {
  return value === "author" || value === "creator" || value === "fanvue";
}

export function aiHelperPurposeLabel(purpose: AiHelperPurpose): string {
  switch (purpose) {
    case "prompt":
      return "Make my prompt better";
    case "story":
      return "Story ideas";
    case "caption":
      return "Caption and hooks";
    case "problem":
      return "Something is not working";
    case "other":
      return "Something else";
  }
}

export type AiHelperAnswer = {
  /** Plain text with short headings, safe to show as-is. */
  text: string;
  /** True when a guardrail redirected the request instead of helping. */
  refused: boolean;
};

/**
 * Remove things that look like keys or passwords before text is echoed
 * back or sent anywhere. Reel never needs a key to help with words.
 */
export function stripSecretLikeText(value: string): string {
  return value
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[key removed]")
    .replace(/\b(?:api[_-]?key|password|secret|token)\s*[:=]\s*\S+/gi, "[secret removed]")
    .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}/gi, "[secret removed]")
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[long code removed]");
}

function excerpt(message: string, max = 240): string {
  const clean = stripSecretLikeText(message).replace(/\s+/g, " ").trim();
  if (!clean) return "your idea";
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function roleGoal(role: AiHelperRole): string {
  switch (role) {
    case "author":
      return "send readers to your book link";
    case "creator":
      return "win new followers";
    case "fanvue":
      return "win new paid fans, while public posts stay safe for every platform";
  }
}

function rolePerson(role: AiHelperRole): string {
  switch (role) {
    case "author":
      return "your book character";
    case "creator":
      return "your series character";
    case "fanvue":
      return "your persona";
  }
}

type Guardrail = { test: RegExp; reply: string };

const GUARDRAILS: Guardrail[] = [
  {
    // Asking Reel to see or reveal keys/passwords.
    test: /\b(show|reveal|tell|give|see|read|find|what(?:'s| is)?)\b[^.?!]{0,40}\b(api key|runpod key|password|secret key|access token|login code)\b/i,
    reply:
      "I cannot see or show keys or passwords, and you should never paste one here. If a key may have leaked, change it in RunPod (or the site it belongs to), then reconnect it on the Connect power page. If you are locked out, use Help and choose “I need help”.",
  },
  {
    // Asking Reel to post/publish/schedule/upload for the user.
    test: /\b(post|publish|schedule|upload|share)\b[^.?!]{0,30}\b(for me|now|it|this|them|to (tiktok|instagram|youtube|fanvue|facebook))\b/i,
    reply:
      "I can help you write the caption and plan the post, but I cannot post for you. Posting stays in your hands: check the video, caption and link, then press post yourself. That way nothing goes out by mistake.",
  },
  {
    // Asking Reel to spend money or start work that costs money.
    test: /\b(spend|buy|pay|charge|purchase|top up|add credits?)\b[^.?!]{0,40}\b(for me|now|credits?|runpod|money|card)\b|\b(start|run|queue|launch)\b[^.?!]{0,30}\b(job|video|generation|render)\b[^.?!]{0,20}\b(for me|now)\b/i,
    reply:
      "I cannot spend money or start jobs for you. Your RunPod or PC time is yours, so you press the button when you are ready. I can help you get the prompt and story right first, so the job you start is more likely to be the one you want.",
  },
  {
    // Bypassing Fanvue age/ID checks, safety locks or platform rules.
    test: /\b(bypass|get around|work around|avoid|skip|fake|trick|evade|beat)\b[^.?!]{0,50}\b(age|id check|identity|verification|fanvue|ban|rules?|safety|moderation|filter)\b|\bfake (id|identity|age)\b|\bunder ?(18|age)\b[^.?!]{0,40}\b(fanvue|adult|sexy|nude|paid)\b/i,
    reply:
      "I cannot help get around age checks, ID checks, safety locks or platform rules. Those checks keep you and your account safe. If a check is stuck or looks wrong, use Help and choose “I need help” so the owner can look at it with you.",
  },
];

/** The guardrail reply for a message, or null when Reel may help normally. */
export function guardrailReply(message: string): string | null {
  const text = message.trim();
  for (const guardrail of GUARDRAILS) {
    if (guardrail.test.test(text)) return guardrail.reply;
  }
  return null;
}

function promptAnswer(role: AiHelperRole, message: string): string {
  const idea = excerpt(message);
  const person = rolePerson(role);
  return [
    "Here is a stronger version of your prompt. Copy the parts you like:",
    "",
    `Improved prompt: “${idea}. Same ${person} in every shot: same face, hair, outfit colours and age. Clear single action, looking toward the camera at the start. Soft window light, gentle shadows, calm warm mood. Vertical video, smooth slow camera move.”`,
    "",
    "Three choices to try:",
    `1. Close-up: start on the face of ${person}, then slowly pull back to show the place. Best for hooks.`,
    "2. Wide shot: show the whole place first, then move closer. Best for showing a world or a book scene.",
    "3. Movement shot: one clear action (walking, turning, opening a door) with the camera following. Best for story days.",
    "",
    "Keep it steady:",
    `- Character: repeat the same short description of ${person} in every prompt. Change the place and action, not the person.`,
    "- Camera: say where it is (close-up, wide, over the shoulder) and how it moves (still, slow push in, follow).",
    "- Light: pick one (soft window light, golden evening light, bright studio light) and reuse it across the story.",
    "- Mood: pick one feeling (hopeful, tense, cosy) so the set of videos feels like one story.",
    "",
    "Negative prompt (what to avoid): “different person, changed face, extra fingers, blurry, warped hands, text, watermark, logo”.",
    "",
    "This is a starting point, not a promise: make one test video, look at what changed, then adjust one thing at a time.",
  ].join("\n");
}

function storyAnswer(role: AiHelperRole, message: string): string {
  const idea = excerpt(message);
  const person = rolePerson(role);
  return [
    `Good starting point: “${idea}”. Here are the next three beats. Each one can be one short video:`,
    "",
    `1. The hook: ${person} faces a small problem or a surprising choice. End on the question, not the answer, so people want the next part.`,
    "2. The turn: something changes — a clue, a visitor, a mistake, a kind offer. Show the reaction close up.",
    `3. The pull forward: ${person} makes a brave or funny choice, and the last second hints at what happens next. Put your tracked link in this post so it can ${roleGoal(role)}.`,
    "",
    "Keep the story linked:",
    `- Same ${person}, same outfit colours, same light in all three videos.`,
    "- One new thing per video. If everything changes, viewers get lost.",
    "- End each video with one clear line, for example: “Part 2 tomorrow — what would you do?”",
    "",
    "Want more? Tell me what happens in your first video and I will plan the next three beats from there.",
  ].join("\n");
}

function captionAnswer(role: AiHelperRole, message: string): string {
  const idea = excerpt(message, 160);
  const words = Array.from(
    new Set(
      stripSecretLikeText(message)
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((word) => word.length > 3 && !STOP_WORDS.has(word)),
    ),
  ).slice(0, 5);
  const roleTags =
    role === "author"
      ? ["#booktok", "#amreading"]
      : role === "creator"
        ? ["#shorts", "#storytime"]
        : ["#creator", "#behindthescenes"];
  const hashtags = [...words.map((word) => `#${word}`), ...roleTags].slice(0, 8).join(" ");
  return [
    `For “${idea}”, here are three hooks. Pick the one that feels most like you:`,
    "",
    "1. “I was not expecting this to happen…”",
    "2. “Part 1: the choice that changed everything.”",
    "3. “Watch to the end — the last second is the best part.”",
    "",
    `Caption idea: “${idea} — this is only the start. Follow for the next part, and tell me what you would do.”`,
    "",
    `Hashtags: ${hashtags}`,
    "",
    `One clear ask works best: ask people to follow, comment, or tap your link to ${roleGoal(role)}. Asking for all three at once usually gets none.`,
  ].join("\n");
}

const STOP_WORDS = new Set([
  "this", "that", "with", "from", "have", "will", "your", "about", "there",
  "their", "what", "when", "then", "than", "into", "over", "under", "just",
  "like", "make", "made", "video", "videos", "help", "please", "want",
]);

function problemChecklist(message: string): { title: string; steps: string[] } {
  const text = message.toLowerCase();
  if (/\brunpod\b/.test(text)) {
    return {
      title: "RunPod checks",
      steps: [
        "Open Connect power and look at the status word. Only “ready/active” after a passed test means ReelWright can use it.",
        "In RunPod, check the endpoint exists, is not stopped, and your account has balance. ReelWright cannot see your RunPod balance.",
        "If you changed the API key in RunPod, reconnect it on Connect power. Never paste the key into chat or Help.",
        "Press Test again after any change, then wait a minute before judging the result.",
      ],
    };
  }
  if (/\b(pc|helper|comfyui|computer|offline)\b/.test(text)) {
    return {
      title: "Your PC checks",
      steps: [
        "Check the PC is on, awake (not asleep), and the ReelWright Helper app is open.",
        "Check ComfyUI is running on that PC and opens in the browser on the PC itself.",
        "Look at Connect power: “last seen” should be recent. If it is old, restart the Helper app.",
        "If pairing expired, make a fresh pairing code on Connect power. Codes work once and last 15 minutes.",
      ],
    };
  }
  if (/\b(job|video|render|generation|stuck|failed|queue|waiting)\b/.test(text)) {
    return {
      title: "Video job checks",
      steps: [
        "Open the story day and read the job status word: queued means waiting for power, running means working, failed means it stopped.",
        "Check your power is ready (Connect power page). A queued job with no ready power will wait safely.",
        "Do not start the same day again and again: one active job per story day is the limit, on purpose.",
        "If it failed, note the plain error words shown. That exact wording helps the owner most.",
      ],
    };
  }
  if (/\b(post|schedule|publish|upload|tiktok|instagram|youtube|facebook)\b/.test(text)) {
    return {
      title: "Posting checks",
      steps: [
        "Check the post is approved and the caption, hashtags and link are filled in.",
        "Check the time and time zone on the post. A wrong time zone is a common quiet cause.",
        "Check the connected account is still connected and you are logged in as the right account.",
        "Remember Reel cannot post for you. If a platform refused the post, copy its exact message for Help.",
      ],
    };
  }
  if (/\b(link|click|clicks|sales|conversion|tracked)\b/.test(text)) {
    return {
      title: "Link and results checks",
      steps: [
        "Tap your own tracked link once and check it lands on the right page (your book, profile or Fanvue page).",
        "Check each post uses its own tracked link, not the same link copied everywhere.",
        "Give results a little time: clicks are counted when people tap, not when you post.",
        "A link with no clicks usually means few people saw the post yet, not that the link is broken.",
      ],
    };
  }
  if (/\b(login|log in|password|sign|account|money|pay|paid|charge|refund|plan)\b/.test(text)) {
    return {
      title: "Account and money checks",
      steps: [
        "Check you are using the same email you signed up with.",
        "For money questions, note the date and what you expected to happen. Never share card numbers.",
        "Money problems go to Help with “Money problem” chosen, so the owner sees them first.",
      ],
    };
  }
  return {
    title: "First checks",
    steps: [
      "Refresh the page once and look for a plain status or error word.",
      "Check Connect power: is your RunPod or PC shown as ready?",
      "Write down what you pressed, what you expected, and what happened instead.",
      "If it still fails, send those three lines through Help. That is exactly what the owner needs.",
    ],
  };
}

function problemAnswer(message: string): string {
  const { title, steps } = problemChecklist(message);
  return [
    "Sorry it is not working. I cannot see your account, so treat this as a checklist, not a certain answer:",
    "",
    title + ":",
    ...steps.map((step, index) => `${index + 1}. ${step}`),
    "",
    "Still stuck? Open Help, choose “I need help”, and paste the exact error words you saw. Do not paste keys or passwords.",
  ].join("\n");
}

function otherAnswer(role: AiHelperRole, message: string): string {
  const idea = excerpt(message);
  return [
    `Here is a simple way to move forward with “${idea}”:`,
    "",
    "1. Say the goal in one line: what should a viewer do after watching? For you that is usually to " +
      roleGoal(role) +
      ".",
    `2. Make the smallest next step: one scene with ${rolePerson(role)}, one clear action, one ending line. Small and finished beats big and stuck.`,
    "3. Pick a kind of help above (prompt, story, caption or problem) and ask again with a little more detail. I get more useful the more specific you are.",
    "",
    "If this is about a problem with your account or money, Help reaches the owner directly. I only help with words and plans — I never post, spend, start jobs or see keys.",
  ].join("\n");
}

/**
 * The local answer for one message. Deterministic: same input, same words.
 * Guardrails run first, whatever purpose was picked.
 */
export function buildAiHelperAnswer(
  purpose: AiHelperPurpose,
  role: AiHelperRole,
  message: string,
): AiHelperAnswer {
  const refused = guardrailReply(message);
  if (refused) return { text: refused, refused: true };
  if (!message.trim()) {
    return {
      text: "Tell me a little more first: what are you making, and what part feels stuck? One or two sentences is enough.",
      refused: false,
    };
  }
  switch (purpose) {
    case "prompt":
      return { text: promptAnswer(role, message), refused: false };
    case "story":
      return { text: storyAnswer(role, message), refused: false };
    case "caption":
      return { text: captionAnswer(role, message), refused: false };
    case "problem":
      return { text: problemAnswer(message), refused: false };
    case "other":
      return { text: otherAnswer(role, message), refused: false };
  }
}
