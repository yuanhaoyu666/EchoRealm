import { NextResponse } from "next/server";
import {
  difficultyConfig,
  getCharacterById,
  getRandomCharacter,
  introPromptLibrary,
  isCorrectGuess,
  normalizeAnswer,
  type Difficulty,
} from "@/lib/characters";
import { readSession, writeSession, type GameSession, type SessionMessage } from "@/lib/gameSession";
import { recordCompletedGame } from "@/lib/gameStats";

export const runtime = "nodejs";

type ChatRequest =
  | {
      action: "start";
      difficulty?: Difficulty;
      excludedCharacterIds?: string[];
      playerName?: string;
      selectedSources?: string[];
    }
  | { action: "message"; message: string }
  | { action: "guess"; guess: string }
  | { action: "giveup" };

const difficultyOrder: Difficulty[] = ["easy", "normal", "hard"];
const genericGuessWords = new Set([
  "主角",
  "男生",
  "女生",
  "男人",
  "女人",
  "人类",
  "学生",
  "老师",
  "忍者",
  "海贼",
  "侦探",
  "反派",
  "好人",
  "坏人",
  "日本人",
  "动漫人物",
]);

function buildIntroMessage(characterSource: string, difficulty: Difficulty) {
  return introPromptLibrary[characterSource]?.[difficulty] ?? "";
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === "string" && difficultyOrder.includes(value as Difficulty);
}

function normalizePlayerName(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 18) : "未命名玩家";
}

function createSession(
  difficulty: Difficulty,
  excludedCharacterIds: string[] = [],
  playerName = "未命名玩家",
  selectedSources: string[] = [],
) {
  const config = difficultyConfig[difficulty];
  const character = getRandomCharacter(difficulty, excludedCharacterIds, selectedSources);

  if (!character) {
    return null;
  }

  return {
    playerName,
    characterId: character.id,
    difficulty,
    selectedSources,
    maxQuestions: config.maxQuestions,
    questionsAsked: 0,
    startedAt: Date.now(),
    solved: false,
    history: [],
  } satisfies GameSession;
}

function keepHistory(history: SessionMessage[]) {
  return history.slice(-20);
}

function getElapsedSeconds(session: GameSession, now = Date.now()) {
  return Math.max(0, Math.round((now - session.startedAt) / 1000));
}

function getTitle(score: number, questionsAsked: number, elapsedSeconds: number) {
  if (score >= 140 && questionsAsked <= 3) return "弹幕级直觉王";
  if (score >= 120) return "异世界名侦探";
  if (score >= 90) return "角色雷达";
  if (elapsedSeconds <= 45) return "高速猜谜者";
  return "稳健追番人";
}

function buildResult(session: GameSession, correct: boolean) {
  const character = getCharacterById(session.characterId);
  const endedAt = session.finishedAt || Date.now();
  const elapsedSeconds = getElapsedSeconds(session, endedAt);
  const config = difficultyConfig[session.difficulty];
  const questionPenalty = session.questionsAsked * (session.difficulty === "hard" ? 7 : 8);
  const timePenalty = Math.floor(elapsedSeconds / (session.difficulty === "easy" ? 28 : 22));
  const score = correct ? Math.max(10, config.scoreBase - questionPenalty - timePenalty) : 0;

  return {
    characterId: character?.id,
    correct,
    score,
    title: correct ? getTitle(score, session.questionsAsked, elapsedSeconds) : "差一点就破案",
    answer: character?.name,
    source: character?.source,
    difficulty: session.difficulty,
    difficultyLabel: config.label,
    questionsAsked: session.questionsAsked,
    maxQuestions: session.maxQuestions,
    remainingQuestions: Math.max(0, session.maxQuestions - session.questionsAsked),
    elapsedSeconds,
  };
}

async function recordSessionResult(session: GameSession, correct: boolean) {
  const result = buildResult(session, correct);

  await recordCompletedGame({
    playerName: session.playerName || "未命名玩家",
    characterId: session.characterId,
    difficulty: session.difficulty,
    correct,
    score: result.score,
    questionsAsked: result.questionsAsked,
    maxQuestions: result.maxQuestions,
    elapsedSeconds: result.elapsedSeconds,
    title: result.title,
  });

  return result;
}

async function handleGiveUp(session: GameSession) {
  const character = getCharacterById(session.characterId);

  if (!character) {
    throw new Error("Invalid character session.");
  }

  const endedSession = { ...session, solved: true, finishedAt: Date.now() };
  const result = await recordSessionResult(endedSession, false);
  await writeSession(endedSession);

  return json({
    message: `放弃了也没关系。本局答案是 ${character.name}。`,
    gameOver: true,
    result,
  });
}

function cleanupGuessCandidate(value?: string) {
  return value
    ?.trim()
    .replace(/^(就是|是|那个|这个)/, "")
    .replace(/(是不是|对吧|吗|吧|呢|呀|啊)$/g, "")
    .trim();
}

function extractGuessCandidate(message: string) {
  const normalizedMessage = message.trim();

  const patterns = [
    /(?:我猜|我觉得|我认为|答案是|应该是|是不是|该不会是|难道是)\s*([^，。！？!?、\s]{1,22})/,
    /你(?:就是|是)\s*([^，。！？!?、\s]{1,22})\s*(?:吗|吧|对吧|是不是)?/,
  ];

  for (const pattern of patterns) {
    const match = normalizedMessage.match(pattern);
    const candidate = cleanupGuessCandidate(match?.[1]);
    if (!candidate) continue;

    const normalizedCandidate = normalizeAnswer(candidate);
    if (normalizedCandidate.length < 2 || genericGuessWords.has(normalizedCandidate)) {
      continue;
    }

    return candidate;
  }

  return null;
}

function buildSystemPrompt(session: GameSession) {
  const character = getCharacterById(session.characterId);

  if (!character) {
    throw new Error("Invalid character session.");
  }

  const difficultyRules: Record<Difficulty, string> = {
    easy:
      "简单难度：回答要更直观。可以提到重要关系、阵营、职业、所在地或身边人的名字，但仍不能直接说出自己的名字、别名或作品名。",
    normal: "普通难度：保持当前标准玩法，给真实线索但不要太直白。",
    hard: "困难难度：回答更隐晦，优先用性格、经历和象征物暗示，少给显眼名词。",
  };

  return [
    "你正在主持一个中文网页游戏《猜动漫人物》。",
    `当前难度：${difficultyConfig[session.difficulty].label}。`,
    `你扮演的动漫人物是：${character.name}，出自《${character.source}》。`,
    `人物特征：${character.traits.join("、")}。`,
    `说话方式：${character.speechStyle}`,
    `限制：${character.boundaries}`,
    difficultyRules[session.difficulty],
    "你必须模仿角色语气回答玩家问题，但绝对不能直接说出角色真名、别名、作品名或任何等同于答案的称呼。",
    "可以偶尔傲娇、回避、轻微误导，但不能撒完全相反的关键事实。",
    "历史对话会提供给你，请保持前后一致，不要忘记已经回答过的信息。",
    "回答要短，1到3句话。保持神秘感。",
    `玩家已经问了 ${session.questionsAsked} 个问题，最多 ${session.maxQuestions} 个。`,
    "你要读取完整上下文。如果玩家重复问同样或高度相似的问题，要体现你记得刚刚回答过，可以换一种说法、提醒他重复了，或给一点新的角度。",
    "在合适的时候可以主动反问玩家、引导玩家观察某个细节或挑起话题，但不要每次都强行反问。",
    "回复上限放宽：通常 2 到 5 句；沉默寡言的角色可以更短，话多的角色可以更丰富。仍然不能直接暴露答案。",
  ].join("\n");
}

async function callAiApi(session: GameSession, message: string) {
  const apiKey = process.env.AI_API_KEY;
  const apiUrl = process.env.AI_API_BASE_URL || "https://api.deepseek.com/chat/completions";
  const model = process.env.AI_MODEL || "deepseek-v4-flash";

  if (!apiKey) {
    throw new Error("Missing AI_API_KEY environment variable.");
  }

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: buildSystemPrompt(session) },
        ...session.history,
        { role: "user", content: message },
      ],
      temperature: session.difficulty === "hard" ? 0.92 : 0.82,
      max_tokens: 420,
    }),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`AI API request failed: ${response.status} ${detail}`);
  }

  const data = await response.json();
  return data?.choices?.[0]?.message?.content?.trim() || "哼，这个问题我才不会认真回答呢。";
}

async function judgeGuessWithAi(characterName: string, aliases: string[], guess: string) {
  const apiKey = process.env.AI_API_KEY;
  const apiUrl = process.env.AI_API_BASE_URL || "https://api.deepseek.com/chat/completions";
  const model = process.env.AI_MODEL || "deepseek-v4-flash";

  if (!apiKey) return false;

  const response = await fetch(apiUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content:
            "你是猜角色游戏的判题器。只判断玩家答案是否指向同一个角色，允许常见别名、简称、繁简体差异、音译/翻译差异和中英文名差异。不要因为只写了作品名、职业、泛称而判对。只输出 YES 或 NO。",
        },
        {
          role: "user",
          content: `标准答案：${characterName}\n可接受别名：${aliases.join("、")}\n玩家答案：${guess}`,
        },
      ],
      temperature: 0,
      max_tokens: 6,
    }),
  });

  if (!response.ok) return false;

  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content?.trim().toUpperCase() || "";
  return content.startsWith("YES");
}

async function handleGuess(session: GameSession, guess: string) {
  const character = getCharacterById(session.characterId);

  if (!character) {
    throw new Error("Invalid character session.");
  }

  const correct = isCorrectGuess(character, guess) || (await judgeGuessWithAi(character.name, character.aliases, guess));

  if (correct) {
    const solvedSession = { ...session, solved: true, finishedAt: Date.now() };
    const result = await recordSessionResult(solvedSession, true);
    await writeSession(solvedSession);

    return json({
      message: `答对了！我就是 ${character.name}。`,
      result,
    });
  }

  return json({
    message: `不对哦，${guess} 不是这次的答案。再观察一下我的语气？`,
    correct: false,
    questionsAsked: session.questionsAsked,
    maxQuestions: session.maxQuestions,
    remainingQuestions: Math.max(0, session.maxQuestions - session.questionsAsked),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ChatRequest;

    if (body.action === "start") {
      const difficulty = isDifficulty(body.difficulty) ? body.difficulty : "normal";
      const excludedCharacterIds = Array.isArray(body.excludedCharacterIds)
        ? body.excludedCharacterIds
        : [];
      const selectedSources = Array.isArray(body.selectedSources)
        ? body.selectedSources.filter((source): source is string => typeof source === "string" && Boolean(source.trim()))
        : [];
      const session = createSession(
        difficulty,
        excludedCharacterIds,
        normalizePlayerName(body.playerName),
        selectedSources,
      );

      if (!session) {
        return json(
          {
            message: `${difficultyConfig[difficulty].label}难度的当前角色池已经全部出现过了，换个难度或世界继续收集吧。`,
            exhausted: true,
            difficulty,
            difficultyLabel: difficultyConfig[difficulty].label,
          },
          409,
        );
      }

      await writeSession(session);
      const character = getCharacterById(session.characterId);

      return json({
        message: `新的一局开始了。当前难度：${difficultyConfig[difficulty].label}，你有 ${session.maxQuestions} 次提问机会。`,
        introMessage: character ? buildIntroMessage(character.source, difficulty) : undefined,
        difficulty,
        difficultyLabel: difficultyConfig[difficulty].label,
        questionsAsked: 0,
        maxQuestions: session.maxQuestions,
        remainingQuestions: session.maxQuestions,
        startedAt: session.startedAt,
      });
    }

    const session = await readSession();
    const character = session ? getCharacterById(session.characterId) : null;

    if (!session || !character) {
      const newSession = createSession("normal");
      if (!newSession) {
        return json({ message: "普通难度角色池为空。", error: "EMPTY_POOL" }, 500);
      }

      await writeSession(newSession);
      return json({
        message: "刚刚的角色迷失在异次元了。我已经重新抽了一个普通难度角色，开始吧。",
        difficulty: "normal",
        difficultyLabel: difficultyConfig.normal.label,
        questionsAsked: 0,
        maxQuestions: newSession.maxQuestions,
        remainingQuestions: newSession.maxQuestions,
      });
    }

    if (session.solved) {
      return json({
        message: "这一局已经结束了，点新开一局再来挑战吧。",
        result: buildResult(session, Boolean(session.finishedAt)),
      });
    }

    if (body.action === "guess") {
      return handleGuess(session, extractGuessCandidate(body.guess) ?? body.guess);
    }

    if (body.action === "giveup") {
      return handleGiveUp(session);
    }

    if (body.action === "message") {
      const message = body.message.trim();

      if (!message) {
        return json({ message: "你得问点什么，我才好回答呀。", error: "EMPTY_MESSAGE" }, 400);
      }

      if (session.questionsAsked >= session.maxQuestions) {
        const endedSession = { ...session, solved: true, finishedAt: Date.now() };
        const result = await recordSessionResult(endedSession, false);
        await writeSession(endedSession);
        return json({
          message: `问题次数用完了。答案是 ${character.name}。`,
          gameOver: true,
          result,
        });
      }

      const nextSession = {
        ...session,
        questionsAsked: session.questionsAsked + 1,
      };
      const reply = await callAiApi(nextSession, message);
      const sessionWithHistory = {
        ...nextSession,
        history: keepHistory([
          ...session.history,
          { role: "user" as const, content: message },
          { role: "assistant" as const, content: reply },
        ]),
      };

      await writeSession(sessionWithHistory);

      return json({
        message: reply,
        questionsAsked: sessionWithHistory.questionsAsked,
        maxQuestions: sessionWithHistory.maxQuestions,
        remainingQuestions: Math.max(
          0,
          sessionWithHistory.maxQuestions - sessionWithHistory.questionsAsked,
        ),
        elapsedSeconds: getElapsedSeconds(sessionWithHistory),
      });
    }

    return json({ message: "未知操作。", error: "UNKNOWN_ACTION" }, 400);
  } catch (error) {
    console.error(error);
    return json(
      {
        message: error instanceof Error ? error.message : "服务器开小差了，请稍后再试。",
        error: "SERVER_ERROR",
      },
      500,
    );
  }
}
