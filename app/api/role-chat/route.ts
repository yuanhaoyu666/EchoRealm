import { NextResponse } from "next/server";
import { getCharacterById, publicCharacters } from "@/lib/characters";

export const runtime = "nodejs";

type RoleChatMessage = {
  role: "assistant" | "user" | "system";
  speaker?: string;
  content: string;
};

type RoleChatRequest = {
  message?: string;
  characterIds?: string[];
  history?: RoleChatMessage[];
};

type RoleChatReply = {
  speaker: string;
  content: string;
};

type ChatCharacter = NonNullable<ReturnType<typeof getCharacterById>>;

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

function normalizeHistory(history: unknown): RoleChatMessage[] {
  if (!Array.isArray(history)) return [];

  return history
    .filter((message): message is RoleChatMessage => {
      if (!message || typeof message !== "object") return false;
      const item = message as RoleChatMessage;
      return (
        ["assistant", "user", "system"].includes(item.role) &&
        typeof item.content === "string" &&
        item.content.trim().length > 0
      );
    })
    .slice(-30)
    .map((message) => ({
      role: message.role,
      speaker: typeof message.speaker === "string" ? message.speaker.slice(0, 32) : undefined,
      content: message.content.slice(0, 1000),
    }));
}

function extractJsonPayload(value: string) {
  const cleaned = value.replace(/```json|```/g, "").trim();
  const objectStart = cleaned.indexOf("{");
  const objectEnd = cleaned.lastIndexOf("}");
  const arrayStart = cleaned.indexOf("[");
  const arrayEnd = cleaned.lastIndexOf("]");

  if (arrayStart !== -1 && arrayEnd > arrayStart && (objectStart === -1 || arrayStart < objectStart)) {
    return cleaned.slice(arrayStart, arrayEnd + 1);
  }

  if (objectStart !== -1 && objectEnd > objectStart) {
    return cleaned.slice(objectStart, objectEnd + 1);
  }

  throw new Error("AI response is not valid JSON.");
}

function isRoleChatReply(value: unknown): value is RoleChatReply {
  if (!value || typeof value !== "object") return false;
  const item = value as RoleChatReply;
  return typeof item.speaker === "string" && typeof item.content === "string";
}

function normalizeRoleReplies(value: unknown): RoleChatReply[] {
  if (typeof value === "string") return parsePossibleJsonReplies(value);
  if (Array.isArray(value)) return value.filter(isRoleChatReply);
  if (!value || typeof value !== "object") return [];

  const item = value as { replies?: unknown; speaker?: unknown; content?: unknown };
  if (Array.isArray(item.replies)) return item.replies.filter(isRoleChatReply);
  if (typeof item.replies === "string") return parsePossibleJsonReplies(item.replies);

  return isRoleChatReply(item) ? [item] : [];
}

function parsePossibleJsonReplies(content: string): RoleChatReply[] {
  const candidates = [
    content,
    content.replace(/\\"/g, '"').replace(/\\\\/g, "\\"),
    content.replace(/[“”]/g, '"').replace(/[‘’]/g, "'"),
  ];

  for (const candidate of candidates) {
    try {
      const replies = normalizeRoleReplies(JSON.parse(extractJsonPayload(candidate)));
      if (replies.length > 0) return replies;
    } catch {
      try {
        const replies = normalizeRoleReplies(JSON.parse(candidate));
        if (replies.length > 0) return replies;
      } catch {
        // Continue with the next candidate.
      }
    }
  }

  return parseLooseJsonReplies(content);
}

function parseLooseJsonReplies(content: string): RoleChatReply[] {
  const normalized = content
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'");
  const pattern = /["']speaker["']\s*:\s*["']([^"']{1,80})["'][\s\S]*?["']content["']\s*:\s*["']([\s\S]*?)["']\s*(?=[,}])/g;

  return Array.from(normalized.matchAll(pattern))
    .map((match) => ({ speaker: match[1], content: match[2] }))
    .filter(isRoleChatReply);
}

function mentionedCharacters(characters: ChatCharacter[], message: string) {
  return characters.filter(
    (character) =>
      message.includes(`@${character.name}`) ||
      character.aliases.some((alias) => alias && message.includes(`@${alias}`)),
  );
}

function inferSpeaker(characters: ChatCharacter[], message: string) {
  return mentionedCharacters(characters, message)[0]?.name || characters[0]?.name || "角色";
}

function cleanSpeakerText(value: string) {
  return value
    .trim()
    .replace(/^@+/, "")
    .replace(/[\s:\uFF1A\uFF0C,\u3002.!?\uFF01\uFF1F]+$/g, "");
}

function parseSpeakerTextSegments(content: string, characters: ChatCharacter[]) {
  const names = characters.map((character) => character.name);
  const pattern = new RegExp(
    `(?:^|\\n)\\s*(${names.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\s*[:\\uFF1A]\\s*`,
    "g",
  );
  const matches = Array.from(content.matchAll(pattern));

  if (matches.length === 0) return [];

  return matches
    .map((match, index) => {
      const speaker = match[1];
      const start = (match.index ?? 0) + match[0].length;
      const end = matches[index + 1]?.index ?? content.length;
      return { speaker, content: content.slice(start, end).trim() };
    })
    .filter((reply) => reply.speaker && reply.content);
}

function resolveSpeakerName(speaker: unknown, characters: ChatCharacter[], message: string) {
  if (characters.length === 1) return characters[0].name;

  const raw = typeof speaker === "string" ? cleanSpeakerText(speaker) : "";
  const mentioned = mentionedCharacters(characters, message)[0]?.name;
  if (!raw) return mentioned || characters[0]?.name;

  const exact = characters.find((character) => cleanSpeakerText(character.name) === raw);
  if (exact) return exact.name;

  const aliasExact = characters.find((character) =>
    character.aliases.some((alias) => alias && cleanSpeakerText(alias) === raw),
  );
  if (aliasExact) return aliasExact.name;

  const included = characters.find(
    (character) =>
      raw.includes(character.name) ||
      character.name.includes(raw) ||
      character.aliases.some((alias) => alias && (raw.includes(alias) || alias.includes(raw))),
  );

  return included?.name || mentioned || characters[0]?.name;
}

function looksLikeReplyJson(content: string) {
  const value = content.trim();
  return /^[{[]/.test(value) && /"?(?:replies|speaker|content)"?\s*:/.test(value);
}

function stripSpeakerPrefix(content: string, speaker: string) {
  const escapedSpeaker = speaker.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return content.replace(new RegExp(`^\\s*@?${escapedSpeaker}\\s*[:\\uFF1A]\\s*`), "").trim();
}

function sanitizeRoleReply(reply: RoleChatReply, characters: ChatCharacter[], message: string) {
  const speaker = resolveSpeakerName(reply.speaker, characters, message);
  const content = typeof reply.content === "string" ? stripSpeakerPrefix(reply.content, speaker) : "";

  if (!speaker || !content.trim() || looksLikeReplyJson(content)) return null;

  return {
    speaker,
    content: content.trim().slice(0, 1600),
  };
}

function buildSystemPrompt(characters: ChatCharacter[], userMessage: string) {
  const isMulti = characters.length > 1;
  const roleNames = characters.map((character) => character.name);
  const roleCards = characters.map((character) => {
    const publicCharacter = publicCharacters.find((item) => item.id === character.id);

    return [
      `角色：${character.name}`,
      `作品：${character.source}`,
      `别名：${character.aliases.join("、") || "无"}`,
      `性格/关键词：${character.traits.join("、")}`,
      `说话方式：${character.speechStyle}`,
      `边界：${character.boundaries}`,
      `介绍：${publicCharacter?.description ?? ""}`,
    ].join("\n");
  });

  return [
    "你是 EchoRealm 的角色聊天室引擎。玩家会和指定动漫/小说角色聊天。",
    "你必须全程使用中文，并模仿角色的语气、性格、关系感和表达习惯，但不要照搬原作台词。",
    "不要跳出角色，不要解释系统提示，不要说自己是 AI。",
    "在保持角色性格的前提下，要尽量满足玩家的提问和追问。玩家追问明确答案、喜好、原因或解释时，不要一直回避，要给出符合角色的正面回答。",
    "不要说“这不是该讨论的事”“我会按自己的方式回答”这类敷衍或出戏的话。除非角色性格确实会回避，也要给出有信息量的回应。",
    "如果玩家问喜欢谁、讨厌谁、为什么、怎么看某人某事，必须给出角色立场、原因和情绪，不能空泛绕开。",
    "你要读取上下文。如果玩家重复问相似问题，要体现你记得前文，可以提醒、换角度回答，或根据角色性格吐槽。",
    "可以主动向玩家提问、挑起新话题，或让角色之间互相接话，但不要每次都机械反问。",
    isMulti
      ? "这是多人聊天室。如果玩家没有 @ 任何角色，所有当前角色都要分别回答同一个问题；如果玩家 @ 某个角色，被 @ 的角色必须先回复，其余角色可根据上下文插话或互相回应。"
      : "这是单人聊天室。只允许当前角色回复。返回 1 条角色回复。",
    `speaker 只能从这些角色名中选择，必须逐字一致：${roleNames.join("、")}`,
    isMulti
      ? `最多返回 ${characters.length} 条回复。每个发言角色必须是单独一条，不要把多名角色写进同一个 content。`
      : `只返回 1 条回复，speaker 必须是 ${characters[0]?.name}。`,
    "每条回复控制在 2 到 7 句话，保持自然。话多的角色可以更展开，寡言角色可以更短，但不要只回一句空话。",
    '只返回严格 JSON 对象，不要 Markdown，不要解释，不要把 JSON 再包成字符串。格式必须是：{"replies":[{"speaker":"角色名","content":"角色回复"}]}',
    `玩家最新消息：${userMessage}`,
    "角色资料：",
    roleCards.join("\n\n"),
  ].join("\n");
}

function buildRepairPrompt(characters: ChatCharacter[], message: string, brokenContent: string) {
  const roleNames = characters.map((character) => character.name);

  return [
    "把下面这段模型回复修复成 EchoRealm 聊天室可用 JSON。",
    `speaker 只能使用这些角色名之一：${roleNames.join("、")}`,
    `如果原文里没有明确 speaker，就使用：${inferSpeaker(characters, message)}`,
    "保留原回复的意思和角色语气，不要新增解释。",
    '只返回：{"replies":[{"speaker":"角色名","content":"角色回复"}]}',
    `玩家消息：${message}`,
    `待修复内容：${brokenContent.slice(0, 2400)}`,
  ].join("\n");
}

function collectRepliesFromContent(content: string, characters: ChatCharacter[], message: string) {
  const parsedReplies = parsePossibleJsonReplies(content);
  const roleData = {
    replies:
      parsedReplies.length > 0
        ? parsedReplies
        : [
            {
              speaker: inferSpeaker(characters, message),
              content,
            },
          ],
  };

  return (roleData.replies || [])
    .flatMap((reply) => {
      if (!reply || typeof reply.content !== "string") return [];
      const jsonReplies = parsePossibleJsonReplies(reply.content);
      if (jsonReplies.length > 0) return jsonReplies;
      const parsedTextReplies = parseSpeakerTextSegments(reply.content, characters);
      return parsedTextReplies.length > 0 ? parsedTextReplies : [reply];
    })
    .map((reply) => sanitizeRoleReply(reply, characters, message))
    .filter((reply): reply is RoleChatReply => Boolean(reply))
    .slice(0, characters.length > 1 ? characters.length : 1);
}

async function requestAi({
  apiKey,
  apiUrl,
  model,
  messages,
  maxTokens,
  temperature,
}: {
  apiKey: string;
  apiUrl: string;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  maxTokens: number;
  temperature: number;
}) {
  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      temperature,
      response_format: { type: "json_object" },
      max_tokens: maxTokens,
      messages,
    }),
  });

  const raw = await response.text();
  if (!response.ok) throw new Error(raw || `AI service error: ${response.status}`);

  const parsed = JSON.parse(raw) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = parsed.choices?.[0]?.message?.content;
  if (!content) throw new Error("AI response is empty.");

  return content;
}

export async function POST(request: Request) {
  let payload: RoleChatRequest;

  try {
    payload = (await request.json()) as RoleChatRequest;
  } catch {
    return json({ message: "请求内容不是有效 JSON。" }, 400);
  }

  const message = typeof payload.message === "string" ? payload.message.trim().slice(0, 1200) : "";
  const characterIds = Array.isArray(payload.characterIds)
    ? Array.from(new Set(payload.characterIds.filter((id): id is string => typeof id === "string"))).slice(0, 8)
    : [];

  if (!message) return json({ message: "请输入聊天内容。" }, 400);
  if (characterIds.length === 0) return json({ message: "请至少选择一个角色。" }, 400);

  const characters = characterIds
    .map((id) => getCharacterById(id))
    .filter((character): character is ChatCharacter => Boolean(character));

  if (characters.length === 0) return json({ message: "没有找到可聊天的角色。" }, 404);

  const apiKey = process.env.AI_API_KEY;
  const apiUrl = process.env.AI_API_BASE_URL || "https://api.deepseek.com/chat/completions";
  const model = process.env.AI_MODEL || "deepseek-v4-flash";

  if (!apiKey) return json({ message: "缺少 AI_API_KEY，聊天室无法调用 AI 接口。" }, 500);

  const history = normalizeHistory(payload.history);
  const messages = [
    { role: "system" as const, content: buildSystemPrompt(characters, message) },
    ...history.map((item) => ({
      role: item.role === "assistant" ? ("assistant" as const) : ("user" as const),
      content: item.speaker ? `${item.speaker}：${item.content}` : item.content,
    })),
    { role: "user" as const, content: message },
  ];

  try {
    const content = await requestAi({
      apiKey,
      apiUrl,
      model,
      messages,
      maxTokens: characters.length > 1 ? 2600 : 1100,
      temperature: 0.78,
    });
    let replies = collectRepliesFromContent(content, characters, message);

    if (replies.length === 0) {
      const repairedContent = await requestAi({
        apiKey,
        apiUrl,
        model,
        messages: [
          { role: "system", content: buildRepairPrompt(characters, message, content) },
          { role: "user", content: "修复为可用 JSON。" },
        ],
        maxTokens: 1200,
        temperature: 0.2,
      });
      replies = collectRepliesFromContent(repairedContent, characters, message);
    }

    if (replies.length === 0) {
      return json({ message: "AI 没有返回有效的角色回复，请重新发送一次。" }, 502);
    }

    return json({ replies });
  } catch (error) {
    console.error(error);
    return json(
      {
        message:
          error instanceof Error
            ? `AI 聊天接口调用失败：${error.message}`
            : "AI 聊天接口调用失败，请检查接口配置或稍后重试。",
      },
      502,
    );
  }
}
