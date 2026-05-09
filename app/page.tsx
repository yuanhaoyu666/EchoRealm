"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Bot,
  CheckCircle2,
  Clock3,
  Flame,
  Gamepad2,
  History,
  Layers3,
  Medal,
  MessageCircle,
  RotateCcw,
  Search,
  SendHorizonal,
  Sparkles,
  Star,
  Swords,
  UserRound,
  X,
} from "lucide-react";
import { publicCharacters, worldSources } from "@/lib/characters";

type Difficulty = "easy" | "normal" | "hard";
type ViewMode = "game" | "play" | "chat" | "gallery" | "history";
type GameMode = "all" | "worlds";
type ChatRoomMode = "single" | "multi";
type ChatSetupStep = "mode" | "source" | "characters";
type PublicCharacter = (typeof publicCharacters)[number];

type Message = {
  id: string;
  role: "ai" | "user" | "system";
  content: string;
};

type RoleChatMessage = {
  id: string;
  role: "assistant" | "user" | "system";
  speaker?: string;
  content: string;
};

type SavedRoleChat = {
  id: string;
  title: string;
  mode: ChatRoomMode;
  characterIds: string[];
  messages: RoleChatMessage[];
  savedAt: string;
};

type RoleChatResponse = {
  replies?: Array<{
    speaker: string;
    content: string;
  }>;
  message?: string;
};

type HistoryDeleteRequest =
  | { type: "selected"; keys: string[]; count: number }
  | { type: "all"; count: number };

type SavedChatDeleteRequest = {
  id: string;
  title: string;
};

type Result = {
  characterId?: string;
  correct: boolean;
  score: number;
  title: string;
  answer?: string;
  source?: string;
  difficulty: Difficulty;
  difficultyLabel: string;
  questionsAsked: number;
  maxQuestions: number;
  remainingQuestions: number;
  elapsedSeconds: number;
};

type ApiResponse = {
  message: string;
  introMessage?: string;
  exhausted?: boolean;
  correct?: boolean;
  gameOver?: boolean;
  result?: Result;
  difficulty?: Difficulty;
  difficultyLabel?: string;
  questionsAsked?: number;
  maxQuestions?: number;
  remainingQuestions?: number;
  elapsedSeconds?: number;
};

type GameRecord = Result & {
  id: string;
  playerName: string;
  playedAt: string;
};

type PlayerStats = {
  playerName: string;
  records: GameRecord[];
};

const statsKey = "guess-anime-player-stats";
const savedRoleChatsKey = "guess-anime-saved-role-chats-v1";
const roleChatTypewriterSpeed = 44;
const introStoryLines = [
  "欢迎来到 EchoRealm。",
  "",
  "这里记录着无数来自不同世界的“回响”。",
  "",
  "你即将接触到的，",
  "可能是某位站在战场中央的人，",
  "也可能是某个早已被世界遗忘的名字。",
  "",
  "他们不会告诉你自己是谁。",
  "",
  "但语言、习惯、情绪，",
  "甚至一句不经意的话，",
  "都会暴露他们留下的痕迹。",
  "",
  "你可以向他们提问。",
  "观察他们的回答。",
  "也可以尝试，从那些碎片之中，",
  "拼凑出真正的身份。",
  "",
  "请记住——",
  "",
  "有些角色会坦率地回应你。",
  "有些角色则会沉默、回避，",
  "甚至故意将你引向错误的方向。",
  "",
  "每局游戏共有 10 次提问机会。",
  "",
  "而在聊天室中，",
  "不同世界的角色甚至会同时出现。",
  "",
  "也许此刻，",
  "某个人正在注视着你。",
  "",
  "那么——",
  "",
  "你准备好进入这些世界之间了吗？",
];

const gameRulesText = `【开始游戏】

进入游戏前，你可以选择：

- 全角色池随机
- 指定世界随机

指定世界模式下，可以自由选择一个或多个作品。
例如：
《火影忍者》《海贼王》《龙族》等。

系统会从你选择的世界中，
随机抽取一位隐藏角色。

————————————————

【游戏目标】

通过与角色对话，
在有限的问题次数内，
猜出对方真正的身份。

————————————————

【提问规则】

- 每局共有 10 次提问机会
- 你可以在提问区向角色询问问题
- AI 会以角色身份进行回答
- 回答会保留角色本身的性格与说话风格

不同难度下，
角色透露的信息会有所不同：

【简单】
角色回答会更加直观，
可能提到世界、同伴或相关人物。

【普通】
角色会正常回答，
需要通过细节进行推理。

【困难】
角色回答会更加隐晦，
甚至会故意误导你。

————————————————

【猜测规则】

你可以随时在“猜测区”输入答案。

- 猜测不会消耗提问次数
- 支持别名、简称、常见译名
- 即使名字不完全一致，
系统也会进行智能判断

例如：
“二柱子”、
“Sasuke”
等，也可能被判定为正确。

————————————————

【聊天室模式】

聊天室中，
你可以自由选择角色进行互动。

支持：
- 单角色聊天
- 多角色群聊
- 跨世界角色同时对话

当多个角色同时出现时，
他们甚至会互相回应彼此。

————————————————

【角色图鉴】

所有角色都会收录在图鉴中。

你可以：
- 按作品浏览角色
- 搜索角色名称与别名
- 查看角色介绍
- 查看已解锁角色

猜中过的角色会被点亮记录。

————————————————

请记住：

有时候，
真正暴露身份的，
并不是答案本身。

而是他们说话时，
那些下意识留下的痕迹。`;

const emptyStats: PlayerStats = {
  playerName: "",
  records: [],
};

const difficultyOptions: Array<{
  value: Difficulty;
  label: string;
  stars: number;
  questions: number;
  description: string;
}> = [
  { value: "easy", label: "简单", stars: 2, questions: 10, description: "回答更直观，适合收集图鉴" },
  { value: "normal", label: "普通", stars: 4, questions: 10, description: "人气混合池，标准挑战" },
  { value: "hard", label: "困难", stars: 5, questions: 10, description: "表达更隐晦，靠细节推断" },
];

function createId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const rest = Math.floor(seconds % 60)
    .toString()
    .padStart(2, "0");
  return `${minutes}:${rest}`;
}

function formatWinRate(wins: number, total: number) {
  if (total === 0) return "0%";
  return `${((wins / total) * 100).toFixed(1)}%`;
}

function getTodayKey(value = new Date()) {
  return value.toISOString().slice(0, 10);
}

function findPublicCharacterByRecord(record: Pick<GameRecord, "answer" | "characterId">) {
  return publicCharacters.find(
    (character) => character.id === record.characterId || character.name === record.answer,
  );
}

function loadStats(): PlayerStats {
  if (typeof window === "undefined") return emptyStats;

  try {
    const raw = window.localStorage.getItem(statsKey);
    if (!raw) return emptyStats;

    const parsed = JSON.parse(raw) as PlayerStats;
    return {
      playerName: typeof parsed.playerName === "string" ? parsed.playerName : "",
      records: Array.isArray(parsed.records)
        ? parsed.records.map((record) => ({
            ...record,
            playerName: record.playerName || parsed.playerName || "",
            characterId:
              record.characterId ||
              publicCharacters.find((character) => character.name === record.answer)?.id,
          }))
        : [],
    };
  } catch {
    return emptyStats;
  }
}

function saveStats(stats: PlayerStats) {
  window.localStorage.setItem(statsKey, JSON.stringify(stats));
}

function loadSavedRoleChats(): SavedRoleChat[] {
  if (typeof window === "undefined") return [];

  try {
    const raw = window.localStorage.getItem(savedRoleChatsKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedRoleChat[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveSavedRoleChats(records: SavedRoleChat[]) {
  window.localStorage.setItem(savedRoleChatsKey, JSON.stringify(records.slice(0, 30)));
}

function getUsedCharacterIds(stats: PlayerStats, difficulty?: Difficulty) {
  return Array.from(
    new Set(
      stats.records
        .filter((record) => !difficulty || record.difficulty === difficulty)
        .map((record) => record.characterId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
}

function getRecordKey(record: Pick<GameRecord, "answer" | "characterId">) {
  return record.characterId || record.answer || "";
}

async function sendRequest(payload: object) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const raw = await response.text();
  const data = raw ? (JSON.parse(raw) as ApiResponse) : null;

  if (!response.ok) {
    throw new Error(data?.message || `?????HTTP ${response.status}`);
  }

  if (!data) {
    throw new Error("????????????????");
  }

  return data;
}

async function sendRoleChatRequest(payload: object) {
  const response = await fetch("/api/role-chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const raw = await response.text();
  const data = raw ? (JSON.parse(raw) as RoleChatResponse) : null;

  if (!response.ok) {
    throw new Error(data?.message || `角色聊天室请求失败：HTTP ${response.status}`);
  }

  if (!data) {
    throw new Error("角色聊天室没有返回内容。");
  }

  return data;
}

function TypewriterText({ text, speed = 34 }: { text: string; speed?: number }) {
  const [visibleLength, setVisibleLength] = useState(0);

  useEffect(() => {
    if (!text) return;

    const timer = window.setInterval(() => {
      setVisibleLength((current) => {
        if (current >= text.length) {
          window.clearInterval(timer);
          return current;
        }

        return current + 1;
      });
    }, speed);

    return () => window.clearInterval(timer);
  }, [speed, text]);

  return <>{text.slice(0, visibleLength)}</>;
}

function getRoleReplyDelay(text: string) {
  return Math.min(Math.max(text.length * roleChatTypewriterSpeed + 900, 1800), 12000);
}

export default function Home() {
  const [viewMode, setViewMode] = useState<ViewMode>("game");
  const [introAccepted, setIntroAccepted] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [questionInput, setQuestionInput] = useState("");
  const [guessInput, setGuessInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const [difficultyLabel, setDifficultyLabel] = useState("普通");
  const [difficultySelectorOpen, setDifficultySelectorOpen] = useState(false);
  const [gameMode, setGameMode] = useState<GameMode>("all");
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [worldSelectorOpen, setWorldSelectorOpen] = useState(false);
  const [gallerySource, setGallerySource] = useState<string | null>(null);
  const [gallerySearch, setGallerySearch] = useState("");
  const [selectedGalleryCharacter, setSelectedGalleryCharacter] = useState<PublicCharacter | null>(null);
  const [selectedHistoryKeys, setSelectedHistoryKeys] = useState<string[]>([]);
  const [pendingHistoryDelete, setPendingHistoryDelete] = useState<HistoryDeleteRequest | null>(null);
  const [historyDifficulty, setHistoryDifficulty] = useState<Difficulty>("normal");
  const [historySelectionMode, setHistorySelectionMode] = useState(false);
  const [questionsAsked, setQuestionsAsked] = useState(0);
  const [maxQuestions, setMaxQuestions] = useState(10);
  const [remainingQuestions, setRemainingQuestions] = useState(10);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [stats, setStats] = useState<PlayerStats>(emptyStats);
  const [nameInput, setNameInput] = useState("");
  const [chatRoomMode, setChatRoomMode] = useState<ChatRoomMode | null>(null);
  const [chatSetupStep, setChatSetupStep] = useState<ChatSetupStep>("mode");
  const [chatSource, setChatSource] = useState<string | null>(null);
  const [chatSources, setChatSources] = useState<string[]>([]);
  const [chatSourceSearch, setChatSourceSearch] = useState("");
  const [chatCharacterIds, setChatCharacterIds] = useState<string[]>([]);
  const [chatCharacterSearch, setChatCharacterSearch] = useState("");
  const [chatStarted, setChatStarted] = useState(false);
  const [chatMessages, setChatMessages] = useState<RoleChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [savedRoleChats, setSavedRoleChats] = useState<SavedRoleChat[]>([]);
  const [activeSavedChatId, setActiveSavedChatId] = useState<string | null>(null);
  const [chatExitPromptOpen, setChatExitPromptOpen] = useState(false);
  const [savedChatsOpen, setSavedChatsOpen] = useState(false);
  const [pendingSavedChatDelete, setPendingSavedChatDelete] = useState<SavedChatDeleteRequest | null>(null);
  const [gameRulesOpen, setGameRulesOpen] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);
  const chatMessagesRef = useRef<HTMLDivElement>(null);

  const gameStarted = Boolean(startedAt);
  const gameEnded = Boolean(result);
  const activeDifficulty = difficultyOptions.find((option) => option.value === difficulty);
  const activeModeLabel =
    gameMode === "all"
      ? "全角色随机"
      : selectedSources.length > 0
        ? `指定世界随机 · 已选 ${selectedSources.length} 个世界`
        : "未选择世界";
  const totalGames = stats.records.length;
  const totalWins = stats.records.filter((record) => record.correct).length;
  const totalScore = stats.records.reduce((sum, record) => sum + record.score, 0);
  const level = Math.max(1, Math.floor(totalScore / 500) + 1);
  const currentLevelXp = totalScore % 500;
  const todayKey = getTodayKey();
  const todayRecords = stats.records.filter((record) => record.playedAt.slice(0, 10) === todayKey);
  const todayWins = todayRecords.filter((record) => record.correct).length;
  const quickWins = todayRecords.filter((record) => record.correct && record.questionsAsked <= 5).length;
  const hardWins = todayRecords.filter(
    (record) => record.correct && record.difficulty === "hard",
  ).length;
  const completedAchievements =
    Number(todayWins >= 1) + Number(todayWins >= 3) + Number(quickWins >= 1) + Number(hardWins >= 1);
  const recentRecords = stats.records.slice(0, 5);
  const encounteredRecords = useMemo(() => {
    const seen = new Set<string>();

    return stats.records.filter((record) => {
      if (record.difficulty !== historyDifficulty) return false;
      const key = getRecordKey(record);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [historyDifficulty, stats.records]);
  const totalHistoryRecords = stats.records.length;
  const historyRecordCounts = useMemo(
    () => ({
      easy: stats.records.filter((record) => record.difficulty === "easy").length,
      normal: stats.records.filter((record) => record.difficulty === "normal").length,
      hard: stats.records.filter((record) => record.difficulty === "hard").length,
    }),
    [stats.records],
  );
  const selectedHistorySet = useMemo(() => new Set(selectedHistoryKeys), [selectedHistoryKeys]);
  const usedCharacterIds = useMemo(() => new Set(getUsedCharacterIds(stats)), [stats]);
  const historyDifficultyOption = difficultyOptions.find((option) => option.value === historyDifficulty);
  const guessedCharacterIds = useMemo(
    () =>
      new Set(
        stats.records
          .filter((record) => record.correct)
          .map((record) => record.characterId)
          .filter((id): id is string => Boolean(id)),
      ),
    [stats],
  );
  const progress = useMemo(
    () => Math.round((questionsAsked / Math.max(1, maxQuestions)) * 100),
    [maxQuestions, questionsAsked],
  );
  const galleryStats = {
    guessed: guessedCharacterIds.size,
    total: publicCharacters.length,
    used: usedCharacterIds.size,
  };
  const sourceSummaries = useMemo(
    () =>
      worldSources.map((world) => ({
        ...world,
        guessed: publicCharacters.filter(
          (character) => character.source === world.source && guessedCharacterIds.has(character.id),
        ).length,
        used: publicCharacters.filter(
          (character) => character.source === world.source && usedCharacterIds.has(character.id),
        ).length,
      })),
    [guessedCharacterIds, usedCharacterIds],
  );
  const filteredGalleryCharacters = useMemo(() => {
    const statusRank = (id: string) => {
      if (guessedCharacterIds.has(id)) return 0;
      if (usedCharacterIds.has(id)) return 1;
      return 2;
    };
    const keyword = gallerySearch.trim().toLowerCase();

    return publicCharacters
      .filter((character) => (keyword ? true : !gallerySource || character.source === gallerySource))
      .filter((character) => {
        if (!keyword) return true;
        return [character.name, character.source, ...character.aliases, ...character.traits, ...character.hints]
          .join(" ")
          .toLowerCase()
          .includes(keyword);
      })
      .sort((a, b) => statusRank(a.id) - statusRank(b.id) || a.no - b.no);
  }, [gallerySearch, gallerySource, guessedCharacterIds, usedCharacterIds]);
  const selectedGalleryWorld = sourceSummaries.find((world) => world.source === gallerySource);
  const activeChatSources = useMemo(
    () => (chatRoomMode === "multi" ? chatSources : chatSource ? [chatSource] : []),
    [chatRoomMode, chatSource, chatSources],
  );
  const chatSelectedWorld = sourceSummaries.find((world) => world.source === chatSource);
  const filteredChatSourceSummaries = useMemo(() => {
    const keyword = chatSourceSearch.trim().toLowerCase();
    if (!keyword) return sourceSummaries;
    return sourceSummaries.filter((world) => world.source.toLowerCase().includes(keyword));
  }, [chatSourceSearch, sourceSummaries]);
  const chatCharactersForSource = useMemo(
    () => {
      const keyword = chatCharacterSearch.trim().toLowerCase();

      return publicCharacters
        .filter((character) => !chatSource || character.source === chatSource)
        .filter((character) => {
          if (!keyword) return true;
          return [character.name, character.source, ...character.aliases, ...character.traits]
            .join(" ")
            .toLowerCase()
            .includes(keyword);
        });
    },
    [chatCharacterSearch, chatSource],
  );
  const chatSelectedCharacters = useMemo(
    () =>
      chatCharacterIds
        .map((id) => publicCharacters.find((character) => character.id === id))
        .filter((character): character is PublicCharacter => Boolean(character)),
    [chatCharacterIds],
  );
  const chatMentionStart = chatInput.lastIndexOf("@");
  const chatMentionText =
    chatMentionStart >= 0 ? chatInput.slice(chatMentionStart + 1) : "";
  const chatMentionActive =
    chatRoomMode === "multi" && chatMentionStart >= 0 && !/\s/.test(chatMentionText);
  const chatMentionCandidates = useMemo(() => {
    const keyword = chatMentionText.trim().toLowerCase();

    if (!chatMentionActive) return [];

    return chatSelectedCharacters
      .filter((character) =>
        [character.name, ...character.aliases].join(" ").toLowerCase().includes(keyword),
      )
      .slice(0, 6);
  }, [chatMentionActive, chatMentionText, chatSelectedCharacters]);
  const savedRoleChatsForCurrentSelection = savedRoleChats;
  const resultCharacter = result ? findPublicCharacterByRecord(result) : null;
  const chatSetupView = (
    <section className="chat-setup-panel" aria-label="聊天室设置">
      <header className="arena-header">
        <div>
          <div className="eyebrow">
            <Bot size={16} />
            聊天室（测试版）
          </div>
          <p>
            {chatSetupStep === "mode"
              ? "选择单人或多人聊天，再指定作品和角色。"
              : chatSetupStep === "source"
                ? "先选择番剧或小说，下一步再挑选具体角色。"
                : "选择你想对话的角色，多人模式可以一次选择多个。"}
          </p>
        </div>
      </header>

      <div className="chat-step-bar" aria-label="聊天室步骤">
        <span className={chatSetupStep === "mode" ? "active" : ""}>模式</span>
        <span className={chatSetupStep === "source" ? "active" : ""}>作品</span>
        <span className={chatSetupStep === "characters" ? "active" : ""}>角色</span>
      </div>

      {chatSetupStep === "mode" && (
        <>
          <div className="chat-choice-grid">
            <button type="button" className="chat-choice-card" onClick={() => chooseChatMode("single")}>
              <MessageCircle size={26} />
              <strong>单人</strong>
              <span>和一个指定角色进行沉浸式对话。</span>
            </button>
            <button type="button" className="chat-choice-card" onClick={() => chooseChatMode("multi")}>
              <Bot size={26} />
              <strong>多人</strong>
              <span>选择多个角色，支持 @ 指定角色。</span>
            </button>
          </div>
          <button
            className="saved-chat-toggle"
            type="button"
            onClick={() => setSavedChatsOpen((current) => !current)}
            disabled={savedRoleChats.length === 0}
          >
            聊天记录
            <span>{savedRoleChats.length} 条</span>
          </button>
          {savedChatsOpen && savedRoleChatsForCurrentSelection.length > 0 && (
            <section className="saved-chat-list" aria-label="已保存聊天室记录">
              {savedRoleChatsForCurrentSelection.map((record) => (
                <div className="saved-chat-row" key={record.id}>
                  <button type="button" onClick={() => resumeSavedChat(record)}>
                    <span>{record.title}</span>
                    <small>{new Date(record.savedAt).toLocaleString()}</small>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingSavedChatDelete({ id: record.id, title: record.title })}
                    aria-label="删除聊天记录"
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
            </section>
          )}
        </>
      )}

      {chatSetupStep === "source" && (
        <>
          <div className="chat-setup-toolbar">
            <button type="button" onClick={() => setChatSetupStep("mode")}>
              返回模式
            </button>
            <strong>{chatRoomMode === "single" ? "单人聊天室" : "多人聊天室"}</strong>
            {chatRoomMode === "multi" && <span>已选 {chatSelectedCharacters.length} 个角色</span>}
          </div>
          <div className="chat-character-search">
            <Search size={18} />
            <input
              value={chatSourceSearch}
              onChange={(event) => setChatSourceSearch(event.target.value)}
              placeholder="搜索番剧 / 小说 / 作品名"
            />
          </div>
          <div className="world-grid setup-worlds chat-source-grid" aria-label="选择聊天室作品">
            {filteredChatSourceSummaries.map((world) => (
              <button
                key={world.source}
                className={chatSources.includes(world.source) ? "selected" : ""}
                type="button"
                onClick={() => chooseChatSource(world.source)}
              >
                <span className="world-icon">{world.icon}</span>
                <strong>{world.source}</strong>
                <small>{world.count} 人</small>
              </button>
            ))}
          </div>
        </>
      )}

      {chatSetupStep === "characters" && (
        <>
          <div className="chat-setup-toolbar">
            <button type="button" onClick={() => setChatSetupStep("source")}>
              返回作品
            </button>
            <strong>{chatSelectedWorld?.source || chatSource}</strong>
            <span>
              已选 {chatSelectedCharacters.length}
              {chatRoomMode === "single" ? " / 1" : ""}
            </span>
          </div>
          <div className="chat-character-search">
            <Search size={18} />
            <input
              value={chatCharacterSearch}
              onChange={(event) => setChatCharacterSearch(event.target.value)}
              placeholder="搜索角色名字、别名或关键词"
            />
          </div>
          {chatSelectedCharacters.length > 0 && (
            <div className="selected-chat-characters">
              {chatSelectedCharacters.map((character) => (
                <span key={character.id}>
                  {character.name}
                  <button type="button" onClick={() => toggleChatCharacter(character.id)}>
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="chat-character-grid" aria-label="选择聊天室角色" onWheel={handleInternalWheel}>
            {chatCharactersForSource.map((character) => (
              <button
                key={character.id}
                type="button"
                className={`chat-character-card ${
                  chatCharacterIds.includes(character.id) ? "selected" : ""
                }`}
                onClick={() => toggleChatCharacter(character.id)}
              >
                <span className="gallery-avatar">{character.name.slice(0, 1)}</span>
                <strong>{character.name}</strong>
                <small>{character.traits.slice(0, 3).join(" / ")}</small>
              </button>
            ))}
          </div>
          <button
            className="start-interaction-button"
            type="button"
            onClick={startChatRoom}
            disabled={chatSelectedCharacters.length === 0}
          >
            <SendHorizonal size={20} />
            开始
          </button>
          {chatRoomMode === "multi" && (
            <button
              className="secondary-action full-width"
              type="button"
              onClick={() => {
                setChatCharacterSearch("");
                setChatSetupStep("source");
              }}
            >
              选择其他番剧/小说角色
            </button>
          )}
        </>
      )}
    </section>
  );
  const chatRoomView = (
    <section className="chat-room-layout" aria-label="角色聊天室">
      <header className="chat-room-header">
        <div>
          <div className="eyebrow">
            <Bot size={16} />
            角色聊天室（测试版）
          </div>
          <p>
            {chatSelectedCharacters.map((character) => `@${character.name}`).join(" ")}
          </p>
        </div>
        <button className="secondary-action" type="button" onClick={() => setChatExitPromptOpen(true)}>
          退出聊天室
        </button>
      </header>

      <div className="chat-room-main">
        <aside className="chat-roster" aria-label="已选择角色">
          <span>当前角色</span>
          {chatSelectedCharacters.map((character) => (
            <button
              className="chat-roster-chip"
              key={character.id}
              type="button"
              onClick={() => insertChatMention(character.name)}
            >
              <span className="gallery-avatar">{character.name.slice(0, 1)}</span>
              <div>
                <strong>{character.name}</strong>
                <small>{character.source}</small>
              </div>
            </button>
          ))}
        </aside>

        <section className="chat-room-panel" aria-label="聊天内容">
          <div className="chat-room-messages" ref={chatMessagesRef}>
            {chatMessages.map((message) => (
              <div className={`message-row ${message.role === "user" ? "user" : message.role}`} key={message.id}>
                <div className="avatar">
                  {message.role === "user" ? <UserRound size={18} /> : <Bot size={18} />}
                </div>
                <div className="bubble">
                  {message.speaker && <strong className="speaker-name">{message.speaker}</strong>}
                  {message.role === "assistant" ? (
                    <TypewriterText text={message.content} speed={roleChatTypewriterSpeed} />
                  ) : (
                    message.content
                  )}
                </div>
              </div>
            ))}
            {chatLoading && (
              <div className="message-row assistant">
                <div className="avatar">
                  <Bot size={18} />
                </div>
                <div className="bubble typing">角色正在回复...</div>
              </div>
            )}
          </div>
          <form className="composer chat-room-composer" onSubmit={handleChatSubmit}>
            <label htmlFor="role-chat-input">对话</label>
            <input
              id="role-chat-input"
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder={
                chatRoomMode === "multi"
                  ? "输入内容，或用 @角色名 指定某个角色"
                  : "输入你想和角色说的话"
              }
              disabled={chatLoading}
            />
            {chatMentionCandidates.length > 0 && (
              <div className="mention-suggestions" role="listbox" aria-label="@角色提示">
                {chatMentionCandidates.map((character) => (
                  <button
                    key={character.id}
                    type="button"
                    onClick={() => insertChatMention(character.name)}
                  >
                    @{character.name}
                  </button>
                ))}
              </div>
            )}
            <button type="submit" disabled={chatLoading || !chatInput.trim()} aria-label="发送聊天室消息">
              <SendHorizonal size={22} />
            </button>
          </form>
        </section>
      </div>
    </section>
  );
  const playView = (
    <section className="play-layout" aria-label="游戏页面">
      <div className="play-main">
        <header className="arena-header play-header">
          <div>
            <div className="eyebrow">
              <Flame size={16} />
              游戏页面
            </div>
            <p>剩余提问次数：{remainingQuestions} / {maxQuestions}</p>
          </div>
          <div className="difficulty-readout" aria-label="当前难度">
            <span>难度</span>
            <div>
              {Array.from({ length: 5 }).map((_, index) => (
                <Star
                  key={index}
                  size={16}
                  fill={index < (activeDifficulty?.stars ?? 4) ? "currentColor" : "none"}
                />
              ))}
            </div>
            <strong>{difficultyLabel}</strong>
          </div>
        </header>

        <div className="character-stage">
          <div className="mystery-card">
            <div className="mystery-silhouette" aria-hidden="true">
              <span>?</span>
            </div>
            <div>
              <h2>神秘角色已登场</h2>
              <p>{activeModeLabel} · {activeDifficulty?.description}</p>
            </div>
          </div>
          <div className="progress-card">
            <span>提问进度</span>
            <strong>{questionsAsked}/{maxQuestions}</strong>
            <div className="progress-track">
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>

        <section className="chat-panel play-chat" aria-label="聊天区域">
          <div className="messages" ref={messagesRef}>
            {messages.map((message) => (
              <div className={`message-row ${message.role}`} key={message.id}>
                <div className="avatar">
                  {message.role === "user" ? <UserRound size={18} /> : <Bot size={18} />}
                </div>
                <div className="bubble">
                  {message.role === "ai" ? <TypewriterText text={message.content} /> : message.content}
                </div>
              </div>
            ))}
            {loading && (
              <div className="message-row ai">
                <div className="avatar">
                  <Bot size={18} />
                </div>
                <div className="bubble typing">正在进入角色...</div>
              </div>
            )}
          </div>

          <div className="composer-stack">
            <form className="composer composer-question" onSubmit={handleQuestionSubmit}>
              <label htmlFor="question-input">提问区</label>
              <input
                id="question-input"
                value={questionInput}
                onChange={(event) => setQuestionInput(event.target.value)}
                placeholder={gameEnded ? "这一局结束了" : "没头绪可以让角色给点线索哦"}
                disabled={loading || gameEnded || !gameStarted}
              />
              <button
                type="submit"
                disabled={loading || gameEnded || !gameStarted || !questionInput.trim()}
                aria-label="发送问题"
              >
                <SendHorizonal size={22} />
              </button>
            </form>

            <form className="composer composer-guess" onSubmit={handleGuessSubmit}>
              <label htmlFor="guess-input">猜测区</label>
              <input
                id="guess-input"
                value={guessInput}
                onChange={(event) => setGuessInput(event.target.value)}
                placeholder={gameEnded ? "这一局结束了" : "提交答案：支持别名、简称和常见译名"}
                disabled={loading || gameEnded || !gameStarted}
              />
              <button
                type="submit"
                disabled={loading || gameEnded || !gameStarted || !guessInput.trim()}
                aria-label="提交猜测"
              >
                <CheckCircle2 size={22} />
              </button>
            </form>
          </div>
        </section>
      </div>

      <aside className="play-tools">
        <section className="side-card compact">
          <div className="metric">
            <Clock3 size={18} />
            <span>本局用时</span>
            <strong>{formatTime(result?.elapsedSeconds ?? elapsedSeconds)}</strong>
          </div>
          <button className="reset-button" type="button" onClick={() => startGame(difficulty)} disabled={loading}>
            <RotateCcw size={18} />
            新开一局
          </button>
          <button
            className="giveup-button"
            type="button"
            onClick={handleGiveUp}
            disabled={loading || gameEnded || !gameStarted}
          >
            <Swords size={18} />
            放弃并看答案
          </button>
          <button className="secondary-action full-width" type="button" onClick={exitToHome} disabled={loading}>
            退出
          </button>
        </section>
      </aside>
    </section>
  );

  const recordResult = useCallback((nextResult: Result) => {
    const record: GameRecord = {
      ...nextResult,
      id: createId(),
      playerName: stats.playerName,
      playedAt: new Date().toISOString(),
    };

    setStats((current) => {
      const nextStats = {
        playerName: current.playerName,
        records: [record, ...current.records].slice(0, 120),
      };
      saveStats(nextStats);
      return nextStats;
    });
  }, [stats.playerName]);

  async function startGame(
    nextDifficulty: Difficulty = difficulty,
    playerNameOverride?: string,
  ) {
    const storedStats = loadStats();
    const activePlayerName = playerNameOverride || stats.playerName || storedStats.playerName;
    const mergedStats = {
      playerName: activePlayerName,
      records: [...stats.records, ...storedStats.records],
    };

    if (!activePlayerName) return;
    if (gameMode === "worlds" && selectedSources.length === 0) {
      setMessages([
        {
          id: createId(),
          role: "system",
          content: "指定世界随机需要先选择至少一个世界。",
        },
      ]);
      return;
    }

    setLoading(true);
    setResult(null);
    setElapsedSeconds(0);
    setQuestionInput("");
    setGuessInput("");
    setViewMode("play");

    try {
      const data = await sendRequest({
        action: "start",
        difficulty: nextDifficulty,
        playerName: activePlayerName,
        selectedSources: gameMode === "worlds" ? selectedSources : [],
        excludedCharacterIds: getUsedCharacterIds(mergedStats, nextDifficulty),
      });
      setDifficulty(data.difficulty ?? nextDifficulty);
      setDifficultyLabel(data.difficultyLabel ?? "普通");
      setQuestionsAsked(data.questionsAsked ?? 0);
      setMaxQuestions(data.maxQuestions ?? 10);
      setRemainingQuestions(data.remainingQuestions ?? 10);
      setStartedAt(Date.now());
      setMessages([
        {
          id: createId(),
          role: "ai",
          content: data.introMessage || "这一局已经抽好角色了。你可以先问世界观、身份、能力或关系，但我不会直接自报家门。",
        },
        { id: createId(), role: "system", content: data.message },
      ]);
    } catch (error) {
      setMessages([
        {
          id: createId(),
          role: "system",
          content: error instanceof Error ? error.message : "新开一局失败了。",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function acceptIntro() {
    setIntroAccepted(true);
  }

  function chooseChatMode(mode: ChatRoomMode) {
    setChatRoomMode(mode);
    setChatSetupStep("source");
    setChatSource(null);
    setChatSources([]);
    setChatSourceSearch("");
    setChatCharacterIds([]);
    setChatCharacterSearch("");
    setChatStarted(false);
    setChatMessages([]);
  }

  function chooseChatSource(source: string) {
    if (chatRoomMode === "multi") {
      setChatSource(source);
      setChatSources((current) => (current.includes(source) ? current : [...current, source]));
      setChatSourceSearch("");
      setChatCharacterSearch("");
      setChatSetupStep("characters");
      return;
    }

    setChatSource(source);
    setChatSources([source]);
    setChatSetupStep("characters");
    setChatCharacterIds([]);
    setChatCharacterSearch("");
  }

  function toggleChatCharacter(characterId: string) {
    if (chatRoomMode === "single") {
      setChatCharacterIds([characterId]);
      return;
    }

    setChatCharacterIds((current) =>
      current.includes(characterId)
        ? current.filter((id) => id !== characterId)
        : [...current, characterId],
    );
  }

  function startChatRoom() {
    if (chatSelectedCharacters.length === 0) return;

    setActiveSavedChatId(null);
    setChatStarted(true);
    setViewMode("chat");
    setChatMessages([
      {
        id: createId(),
        role: "system",
        content:
          chatRoomMode === "multi"
            ? `已进入多人聊天室。你可以直接聊天，也可以 @${chatSelectedCharacters[0]?.name} 指定角色。`
            : `已进入 ${chatSelectedCharacters[0]?.name} 的聊天室。`,
      },
      {
        id: createId(),
        role: "assistant",
        speaker: chatSelectedCharacters[0]?.name,
        content:
          chatRoomMode === "multi"
            ? "人都到了。你先说吧，我们会按你的话题接下去。"
            : "我在。有什么想聊的，直接说就好。",
      },
    ]);
  }

  function exitChatRoom() {
    setChatStarted(false);
    setChatMessages([]);
    setChatInput("");
    setChatLoading(false);
    setChatExitPromptOpen(false);
    setChatRoomMode(null);
    setChatSetupStep("mode");
    setChatSource(null);
    setChatSources([]);
    setChatSourceSearch("");
    setChatCharacterIds([]);
    setChatCharacterSearch("");
    setActiveSavedChatId(null);
    setViewMode("game");
  }

  function saveCurrentChat() {
    if (chatSelectedCharacters.length === 0 || chatMessages.length === 0) return;

    const recordId = activeSavedChatId || createId();
    const record: SavedRoleChat = {
      id: recordId,
      title: chatSelectedCharacters.map((character) => character.name).join("、"),
      mode: chatRoomMode ?? (chatSelectedCharacters.length > 1 ? "multi" : "single"),
      characterIds: chatSelectedCharacters.map((character) => character.id),
      messages: chatMessages,
      savedAt: new Date().toISOString(),
    };

    setSavedRoleChats((current) => {
      const withoutCurrent = current.filter((item) => item.id !== recordId);
      const nextRecords = [record, ...withoutCurrent].slice(0, 30);
      saveSavedRoleChats(nextRecords);
      return nextRecords;
    });
    setActiveSavedChatId(recordId);
  }

  function saveAndExitChatRoom() {
    saveCurrentChat();
    exitChatRoom();
  }

  function resumeSavedChat(record: SavedRoleChat) {
    const characters = record.characterIds
      .map((id) => publicCharacters.find((character) => character.id === id))
      .filter((character): character is PublicCharacter => Boolean(character));

    if (characters.length === 0) return;

    setChatRoomMode(record.mode);
    setChatCharacterIds(characters.map((character) => character.id));
    setChatSources(Array.from(new Set(characters.map((character) => character.source))));
    setChatSource(characters[0].source);
    setChatMessages(record.messages);
    setActiveSavedChatId(record.id);
    setChatInput("");
    setChatLoading(false);
    setChatStarted(true);
    setViewMode("chat");
  }

  function deleteSavedChat(recordId: string) {
    setSavedRoleChats((current) => {
      const nextRecords = current.filter((record) => record.id !== recordId);
      saveSavedRoleChats(nextRecords);
      return nextRecords;
    });
    if (activeSavedChatId === recordId) {
      setActiveSavedChatId(null);
    }
  }

  function confirmDeleteSavedChat() {
    if (!pendingSavedChatDelete) return;
    deleteSavedChat(pendingSavedChatDelete.id);
    setPendingSavedChatDelete(null);
  }

  function insertChatMention(characterName: string) {
    setChatInput((current) => {
      const mentionStart = current.lastIndexOf("@");
      const mentionText = mentionStart >= 0 ? current.slice(mentionStart + 1) : "";

      if (mentionStart >= 0 && !/\s/.test(mentionText)) {
        return `${current.slice(0, mentionStart)}@${characterName} `;
      }

      return `${current}${current.endsWith(" ") || !current ? "" : " "}@${characterName} `;
    });
  }

  async function handleChatSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = chatInput.trim();
    if (!value || chatLoading || chatSelectedCharacters.length === 0) return;

    setChatInput("");
    setChatLoading(true);
    const userMessage: RoleChatMessage = { id: createId(), role: "user", content: value };
    setChatMessages((current) => [...current, userMessage]);

    try {
      const data = await sendRoleChatRequest({
        message: value,
        characterIds: chatSelectedCharacters.map((character) => character.id),
        history: chatMessages.slice(-30).map(({ role, speaker, content }) => ({
          role,
          speaker,
          content,
        })),
      });

      const replies = data.replies?.length
        ? data.replies
        : [{ speaker: chatSelectedCharacters[0].name, content: data.message || "我听到了，继续说。" }];

      for (let index = 0; index < replies.length; index += 1) {
        const reply = replies[index];
        if (index > 0) {
          const previousReply = replies[index - 1];
          await new Promise((resolve) =>
            window.setTimeout(resolve, getRoleReplyDelay(previousReply.content)),
          );
        }
        setChatMessages((current) => [
          ...current,
          {
            id: createId(),
            role: "assistant" as const,
            speaker: reply.speaker,
            content: reply.content,
          },
        ]);
      }
    } catch (error) {
      setChatMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "system",
          content: error instanceof Error ? error.message : "聊天室回复失败，请稍后再试。",
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  useEffect(() => {
    const initialStats = loadStats();
    setStats(initialStats);
    setSavedRoleChats(loadSavedRoleChats());
    setMessages([
      {
        id: createId(),
        role: "system",
        content: "先选择随机模式、世界范围和难度，然后点击新开一局开始。",
      },
    ]);
  }, []);

  useEffect(() => {
    if (!startedAt || gameEnded) return;

    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.round((Date.now() - startedAt) / 1000));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [gameEnded, startedAt]);

  useEffect(() => {
    const messagesElement = messagesRef.current;
    if (!messagesElement) return;

    messagesElement.scrollTo({
      top: messagesElement.scrollHeight,
      behavior: "smooth",
    });
  }, [messages]);

  useEffect(() => {
    const messagesElement = chatMessagesRef.current;
    if (!messagesElement) return;

    messagesElement.scrollTo({
      top: messagesElement.scrollHeight,
      behavior: "smooth",
    });
  }, [chatMessages, chatLoading]);

  async function handleQuestionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = questionInput.trim();
    if (!value || loading || gameEnded || !gameStarted) return;

    setQuestionInput("");
    setLoading(true);
    setMessages((current) => [...current, { id: createId(), role: "user", content: value }]);

    try {
      const data = await sendRequest({ action: "message", message: value });
      setQuestionsAsked(data.questionsAsked ?? data.result?.questionsAsked ?? questionsAsked);
      setMaxQuestions(data.maxQuestions ?? data.result?.maxQuestions ?? maxQuestions);
      setRemainingQuestions(
        data.remainingQuestions ?? data.result?.remainingQuestions ?? remainingQuestions,
      );
      setElapsedSeconds(data.elapsedSeconds ?? data.result?.elapsedSeconds ?? elapsedSeconds);

      if (data.result) {
        setResult(data.result);
        recordResult(data.result);
      }

      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: data.result ? "system" : "ai",
          content: data.result ? `${data.message} 本局称号：${data.result.title}。` : data.message,
        },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "system",
          content: error instanceof Error ? error.message : "提问失败了，请稍后再试。",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function handleGuessSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = guessInput.trim();
    if (!value || loading || gameEnded || !gameStarted) return;

    setGuessInput("");
    setLoading(true);
    setMessages((current) => [...current, { id: createId(), role: "user", content: "我猜是：" + value }]);

    try {
      const data = await sendRequest({ action: "guess", guess: value });
      setQuestionsAsked(data.questionsAsked ?? data.result?.questionsAsked ?? questionsAsked);
      setMaxQuestions(data.maxQuestions ?? data.result?.maxQuestions ?? maxQuestions);
      setRemainingQuestions(
        data.remainingQuestions ?? data.result?.remainingQuestions ?? remainingQuestions,
      );
      setElapsedSeconds(data.elapsedSeconds ?? data.result?.elapsedSeconds ?? elapsedSeconds);

      if (data.result) {
        setResult(data.result);
        recordResult(data.result);
      }

      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: data.result ? "system" : "ai",
          content: data.result ? `${data.message} 本局称号：${data.result.title}。` : data.message,
        },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "system",
          content: error instanceof Error ? error.message : "提交答案失败了，请稍后再试。",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }
  async function handleGiveUp() {
    if (loading || gameEnded || !gameStarted) return;

    setLoading(true);
    setMessages((current) => [
      ...current,
      { id: createId(), role: "user", content: "我放弃，本局直接公布答案吧。" },
    ]);

    try {
      const data = await sendRequest({ action: "giveup" });

      if (data.result) {
        setQuestionsAsked(data.result.questionsAsked);
        setMaxQuestions(data.result.maxQuestions);
        setRemainingQuestions(data.result.remainingQuestions);
        setElapsedSeconds(data.result.elapsedSeconds);
        setResult(data.result);
        recordResult(data.result);
      }

      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "system",
          content: data.result ? `${data.message} 本局称号：${data.result.title}。` : data.message,
        },
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          id: createId(),
          role: "system",
          content: error instanceof Error ? error.message : "放弃操作失败了。",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleNameSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const playerName = nameInput.trim().slice(0, 18);
    if (!playerName) return;

    setStats((current) => {
      const nextStats = {
        ...current,
        playerName,
        records: current.records.map((record) => ({
          ...record,
          playerName: record.playerName || playerName,
        })),
      };
      saveStats(nextStats);
      return nextStats;
    });
  }

  function selectDifficulty(nextDifficulty: Difficulty) {
    setDifficulty(nextDifficulty);
    setDifficultyLabel(difficultyOptions.find((option) => option.value === nextDifficulty)?.label ?? "普通");
    setDifficultySelectorOpen(false);
  }

  function exitToHome() {
    setResult(null);
    setStartedAt(null);
    setElapsedSeconds(0);
    setSelectedSources([]);
    setWorldSelectorOpen(false);
    setGameMode("all");
    setQuestionInput("");
    setGuessInput("");
    setMessages([
      {
        id: createId(),
        role: "system",
        content: "先选择随机模式、世界范围和难度，然后点击开始交互。",
      },
    ]);
    setViewMode("game");
  }

  function toggleSelectedSource(source: string) {
    setSelectedSources((current) =>
      current.includes(source)
        ? current.filter((item) => item !== source)
        : [...current, source],
    );
  }

  function clearSelectedSources() {
    setSelectedSources([]);
  }

  function toggleHistoryKey(key: string) {
    setSelectedHistoryKeys((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key],
    );
  }

  function deleteHistoryByKeys(keys: string[]) {
    const keySet = new Set(keys.filter(Boolean));
    if (keySet.size === 0) return;
    setPendingHistoryDelete({ type: "selected", keys: Array.from(keySet), count: keySet.size });
  }

  function confirmHistoryDelete() {
    if (!pendingHistoryDelete) return;

    setStats((current) => {
      const keySet =
        pendingHistoryDelete.type === "selected" ? new Set(pendingHistoryDelete.keys) : null;
      const nextStats = {
        ...current,
        records:
          pendingHistoryDelete.type === "all"
            ? current.records.filter((record) => record.difficulty !== historyDifficulty)
            : current.records.filter(
                (record) =>
                  record.difficulty !== historyDifficulty || !keySet?.has(getRecordKey(record)),
              ),
      };
      saveStats(nextStats);
      return nextStats;
    });
    if (pendingHistoryDelete.type === "selected") {
      const keySet = new Set(pendingHistoryDelete.keys);
      setSelectedHistoryKeys((current) => current.filter((key) => !keySet.has(key)));
    } else {
      setSelectedHistoryKeys([]);
    }
    setHistorySelectionMode(false);
    setPendingHistoryDelete(null);
  }

  function deleteAllHistory() {
    if (encounteredRecords.length === 0) return;
    setPendingHistoryDelete({ type: "all", count: encounteredRecords.length });
  }

  function handleInternalWheel(event: React.WheelEvent<HTMLDivElement>) {
    const element = event.currentTarget;
    const canScroll = element.scrollHeight > element.clientHeight;
    if (!canScroll) return;

    element.scrollTop += event.deltaY;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <main className="game-shell">
      <div className="background-overlay" />
      {viewMode === "play" ? (
        playView
      ) : viewMode === "chat" && chatStarted ? (
        chatRoomView
      ) : (
      <section className="game-layout" aria-label="猜动漫人物游戏">
        <aside className="nav-panel">
          <div className="brand">
            <span className="brand-mark">
              <Sparkles size={26} />
            </span>
            <div>
              <h1>EchoRealm</h1>
              <p>Character Echoes</p>
            </div>
          </div>

          <nav className="nav-list" aria-label="游戏导航">
            <button
              className={`nav-item ${viewMode === "game" ? "active" : ""}`}
              type="button"
              onClick={() => setViewMode("game")}
            >
              <MessageCircle size={20} />
              <span>
                开始游戏
                <small>Start Game</small>
              </span>
            </button>
            <button
              className={`nav-item ${viewMode === "chat" ? "active" : ""}`}
              type="button"
              onClick={() => setViewMode("chat")}
            >
              <Bot size={20} />
              <span>
                聊天室（测试版）
                <small>Role Chat</small>
              </span>
            </button>
            <button
              className={`nav-item ${viewMode === "gallery" ? "active" : ""}`}
              type="button"
              onClick={() => setViewMode("gallery")}
            >
              <BookOpen size={20} />
              <span>
                角色图鉴
                <small>{galleryStats.guessed} / {galleryStats.total}</small>
              </span>
            </button>
            <button
              className={`nav-item ${viewMode === "history" ? "active" : ""}`}
              type="button"
              onClick={() => setViewMode("history")}
            >
              <History size={20} />
              <span>
                历史记录
                <small>{totalHistoryRecords} 条</small>
              </span>
            </button>
          </nav>

          <div className="profile-strip">
            <span>总游戏</span>
            <strong>{totalGames}</strong>
            <span>胜率</span>
            <strong>{formatWinRate(totalWins, totalGames)}</strong>
          </div>
        </aside>

        <section className="arena-panel">
          {viewMode === "chat" ? (
            chatSetupView
          ) : viewMode === "gallery" ? (
            <section className="gallery-panel" aria-label="角色图鉴">
              <header className="arena-header">
                <div>
                  <div className="eyebrow">
                    <BookOpen size={16} />
                    角色图鉴
                  </div>
                  <p>
                    数据库共 {galleryStats.total} 位角色，已猜中 {galleryStats.guessed} 位，已出现 {galleryStats.used} 位。
                  </p>
                </div>
              </header>

              <div className="gallery-search">
                <Search size={18} />
                <input
                  value={gallerySearch}
                  onChange={(event) => {
                    setGallerySearch(event.target.value);
                    if (event.target.value.trim()) {
                      setGallerySource(null);
                    }
                  }}
                  placeholder="在全角色中搜索角色、别名、世界或关键词"
                />
              </div>

              <div className="gallery-main">
              {gallerySearch.trim() ? (
                <>
                  <div className="gallery-subheader">
                    <strong>搜索结果</strong>
                    <span>{filteredGalleryCharacters.length} 位角色</span>
                  </div>
                  <div className="gallery-grid character-list" onWheel={handleInternalWheel}>
                    {filteredGalleryCharacters.map((character) => (
                        <button
                          className={`gallery-card ${
                            guessedCharacterIds.has(character.id)
                              ? "guessed"
                              : usedCharacterIds.has(character.id)
                                ? "seen"
                                : ""
                          }`}
                          key={character.id}
                          type="button"
                          onClick={() => setSelectedGalleryCharacter(character)}
                        >
                          <div className="gallery-avatar">
                            {character.name.slice(0, 1)}
                          </div>
                          <div>
                            <strong>
                              {character.name}
                            </strong>
                            <span>{character.source}</span>
                          </div>
                        </button>
                    ))}
                  </div>
                </>
              ) : gallerySource ? (
                <>
                  <div className="gallery-subheader">
                    <button type="button" onClick={() => setGallerySource(null)}>
                      返回世界
                    </button>
                    <strong>{selectedGalleryWorld?.source}</strong>
                    <span>{selectedGalleryWorld?.count} 位角色</span>
                  </div>
                  <div className="gallery-grid character-list" onWheel={handleInternalWheel}>
                    {filteredGalleryCharacters.map((character) => (
                        <button
                          className={`gallery-card ${
                            guessedCharacterIds.has(character.id)
                              ? "guessed"
                              : usedCharacterIds.has(character.id)
                                ? "seen"
                                : ""
                          }`}
                          key={character.id}
                          type="button"
                          onClick={() => setSelectedGalleryCharacter(character)}
                        >
                          <div className="gallery-avatar">
                            {character.name.slice(0, 1)}
                          </div>
                          <div>
                            <strong>
                              {character.name}
                            </strong>
                            <span>{character.source}</span>
                          </div>
                        </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="world-grid gallery-worlds" aria-label="图鉴世界分类">
                  {sourceSummaries.map((world) => (
                    <button
                      key={world.source}
                      type="button"
                      onClick={() => setGallerySource(world.source)}
                    >
                      <span className="world-icon">{world.icon}</span>
                      <strong>{world.source}</strong>
                      <small>{world.count} 人 · 已猜中 {world.guessed}</small>
                    </button>
                  ))}
                </div>
              )}
              </div>
            </section>
          ) : viewMode === "history" ? (
            <section className="gallery-panel" aria-label="历史记录">
              <header className="arena-header">
                <div>
                  <div className="eyebrow">
                    <History size={16} />
                    历史记录
                  </div>
                  <p>
                    当前查看{historyDifficultyOption?.label ?? "普通"}难度。这个难度历史中的角色，不会在同难度再次出现。
                  </p>
                </div>
              </header>

              <div className="history-difficulty-tabs" aria-label="历史难度筛选">
                {difficultyOptions.map((option) => (
                  <button
                    className={historyDifficulty === option.value ? "selected" : ""}
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setHistoryDifficulty(option.value);
                      setSelectedHistoryKeys([]);
                      setHistorySelectionMode(false);
                    }}
                  >
                    <strong>{option.label}</strong>
                    <span>{historyRecordCounts[option.value]} 条</span>
                  </button>
                ))}
              </div>

              <div className="history-actions">
                {historySelectionMode ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setSelectedHistoryKeys(encounteredRecords.map(getRecordKey).filter(Boolean))}
                      disabled={encounteredRecords.length === 0}
                    >
                      全选
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedHistoryKeys([]);
                        setHistorySelectionMode(false);
                      }}
                    >
                      取消选择
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteHistoryByKeys(selectedHistoryKeys)}
                      disabled={selectedHistoryKeys.length === 0}
                    >
                      删除
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setHistorySelectionMode(true)}
                    disabled={encounteredRecords.length === 0}
                  >
                    选择
                  </button>
                )}
                <button
                  className="danger-action"
                  type="button"
                  onClick={deleteAllHistory}
                  disabled={encounteredRecords.length === 0}
                >
                  全部删除
                </button>
              </div>

              <div className="history-page-grid" onWheel={handleInternalWheel}>
                {encounteredRecords.length === 0 ? (
                  <p className="empty-state">遇到过的角色会收纳在这里。</p>
                ) : (
                  encounteredRecords.map((record) => {
                    const character = findPublicCharacterByRecord(record);
                    const recordKey = getRecordKey(record);

                    return (
                      <button
                        className={`history-character-card ${historySelectionMode ? "selecting" : ""} ${
                          selectedHistorySet.has(recordKey) ? "selected" : ""
                        }`}
                        key={record.id}
                        type="button"
                        onClick={() => {
                          if (historySelectionMode) {
                            toggleHistoryKey(recordKey);
                            return;
                          }
                          if (character) setSelectedGalleryCharacter(character);
                        }}
                        disabled={!character && !historySelectionMode}
                      >
                        {historySelectionMode && (
                          <input
                            type="checkbox"
                            checked={selectedHistorySet.has(recordKey)}
                            onChange={() => toggleHistoryKey(recordKey)}
                            onClick={(event) => event.stopPropagation()}
                            aria-label={`选择${record.answer || character?.name || "角色"}`}
                          />
                        )}
                        <span className={record.correct ? "history-status win" : "history-status lose"}>
                          {record.correct ? <CheckCircle2 size={18} /> : <X size={18} />}
                        </span>
                        <span className="gallery-avatar">{character?.name.slice(0, 1) || "?"}</span>
                        <span>
                          <strong>{record.answer || character?.name || "未知角色"}</strong>
                          <small>{record.source || character?.source}</small>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
          ) : (
            <>
              <header className="arena-header">
                <div>
                  <div className="eyebrow">
                    <Flame size={16} />
                    {gameStarted && !gameEnded ? "游戏进行中" : "开局设置"}
                  </div>
                  <p>
                    {gameStarted
                      ? `剩余提问次数：${remainingQuestions} / ${maxQuestions}`
                      : "先选择模式、世界和难度，再开始本局。"}
                  </p>
                </div>
                <div className="difficulty-readout" aria-label="当前难度">
                  <span>难度</span>
                  <div>
                    {Array.from({ length: 5 }).map((_, index) => (
                      <Star
                        key={index}
                        size={16}
                        fill={index < (activeDifficulty?.stars ?? 4) ? "currentColor" : "none"}
                      />
                    ))}
                  </div>
                  <strong>{difficultyLabel}</strong>
                </div>
              </header>

              <section className="setup-panel" aria-label="开局模式">
                <div className="mode-tabs">
                  <button
                    className={gameMode === "all" ? "selected" : ""}
                    type="button"
                    onClick={() => {
                      setGameMode("all");
                      setWorldSelectorOpen(false);
                    }}
                    disabled={loading}
                  >
                    <Layers3 size={18} />
                    <strong>全角色池随机</strong>
                    <span>{publicCharacters.length} 人</span>
                  </button>
                  <button
                    className={gameMode === "worlds" ? "selected" : ""}
                    type="button"
                    onClick={() => {
                      setGameMode("worlds");
                      setWorldSelectorOpen((current) => (gameMode === "worlds" ? !current : true));
                    }}
                    disabled={loading}
                  >
                    <BookOpen size={18} />
                    <strong>指定世界随机</strong>
                    <span>{selectedSources.length || "可多选"} 个世界</span>
                  </button>
                </div>

                {gameMode === "worlds" && worldSelectorOpen && (
                  <>
                  {selectedSources.length > 0 && (
                    <div className="selected-worlds-toolbar">
                      <span>已选 {selectedSources.length} 个世界</span>
                      <button type="button" onClick={clearSelectedSources} disabled={loading}>
                        清空
                      </button>
                    </div>
                  )}
                  <div className="world-grid setup-worlds" aria-label="选择世界">
                    {sourceSummaries.map((world) => (
                      <button
                        key={world.source}
                        className={selectedSources.includes(world.source) ? "selected" : ""}
                        type="button"
                        onClick={() => toggleSelectedSource(world.source)}
                        disabled={loading}
                      >
                        <span className="world-icon">{world.icon}</span>
                        <strong>{world.source}</strong>
                        <small>{world.count} 人</small>
                      </button>
                    ))}
                  </div>
                  </>
                )}
              </section>

              <section className="difficulty-picker" aria-label="选择难度">
                <button
                  className={`difficulty-toggle ${difficulty ? "selected" : ""}`}
                  type="button"
                  onClick={() => setDifficultySelectorOpen((current) => !current)}
                  disabled={loading}
                >
                  <Star size={18} />
                  <strong>难度</strong>
                  <span>{difficultyLabel} · {activeDifficulty?.questions ?? 10} 问</span>
                </button>

                {difficultySelectorOpen && (
                  <div className="difficulty-tabs">
                    {difficultyOptions.map((option) => (
                      <button
                        key={option.value}
                        className={option.value === difficulty ? "selected" : ""}
                        type="button"
                        onClick={() => selectDifficulty(option.value)}
                        disabled={loading}
                      >
                        <strong>{option.label}</strong>
                        <span>{option.questions} 问</span>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <button
                className="start-interaction-button"
                type="button"
                onClick={() => startGame(difficulty)}
                disabled={loading || (gameMode === "worlds" && selectedSources.length === 0)}
              >
                <Gamepad2 size={20} />
                开始游戏
              </button>

              <div className="character-stage">
                <div className="mystery-card">
                  <div className="mystery-silhouette" aria-hidden="true">
                    <span>?</span>
                  </div>
                  <div>
                    <h2>神秘角色已登场</h2>
                    <p>{activeModeLabel} · {activeDifficulty?.description}</p>
                  </div>
                </div>
                <button className="rules-card" type="button" onClick={() => setGameRulesOpen(true)}>
                  <span>游戏玩法说明</span>
                  <strong>查看规则</strong>
                  <small>提问、猜测、图鉴与聊天室</small>
                </button>
              </div>

            </>
          )}
        </section>

        <aside className="info-panel">
          <section className="player-card">
            <div className="player-avatar">{stats.playerName ? stats.playerName.slice(0, 1) : "玩"}</div>
            <div>
              <strong>{stats.playerName || "未命名玩家"}</strong>
              <span>Lv.{level}</span>
            </div>
            <div className="level-bar">
              <span style={{ width: `${(currentLevelXp / 500) * 100}%` }} />
            </div>
            <small>{currentLevelXp} / 500 XP</small>
          </section>

          <section className="side-card">
            <div className="card-title">
              <Medal size={18} />
              今日成就
              <strong>{completedAchievements} / 4</strong>
            </div>
            <div className="achievement-row">
              <span>完成游戏</span>
              <strong>{todayRecords.length} / 1</strong>
            </div>
            <div className="achievement-row">
              <span>游戏胜利</span>
              <strong>{todayWins} / 3</strong>
            </div>
            <div className="achievement-row">
              <span>5问内猜中</span>
              <strong>{quickWins} / 1</strong>
            </div>
            <div className="achievement-row">
              <span>困难胜利</span>
              <strong>{hardWins} / 1</strong>
            </div>
          </section>

          <section className="side-card">
            <div className="card-title">
              <History size={18} />
              最近 5 个角色
            </div>
            {recentRecords.length === 0 ? (
              <p className="empty-state">完成一局后，这里会显示你的真实战绩。</p>
            ) : (
              recentRecords.map((item) => (
                <div className="history-row" key={item.id}>
                  <div>
                    <strong>{item.answer}</strong>
                    <span>{item.source}</span>
                  </div>
                  <small className={item.correct ? "win" : "lose"}>
                    {item.correct ? "胜利" : "失败"}
                  </small>
                  <small>
                    {item.difficultyLabel} · {item.questionsAsked}问 · {formatTime(item.elapsedSeconds)}
                  </small>
                </div>
              ))
            )}
          </section>

        </aside>
      </section>
      )}

      {result && (
        <section className="result-backdrop" aria-label="本局结算">
          <div className="result-panel">
            <div className="result-icon">
              <Gamepad2 size={32} />
            </div>
            <p className="result-kicker">{result.correct ? "挑战成功" : "挑战结束"}</p>
            <h2>{result.title}</h2>
            <div className="result-score">{result.score}</div>
            <div className="result-grid">
              <span>答案</span>
              <strong>{result.answer}</strong>
              <span>出处</span>
              <strong>{result.source}</strong>
              <span>难度</span>
              <strong>{result.difficultyLabel}</strong>
              <span>提问</span>
              <strong>{result.questionsAsked} / {result.maxQuestions}</strong>
              <span>用时</span>
              <strong>{formatTime(result.elapsedSeconds)}</strong>
            </div>
            {resultCharacter && (
              <article className="answer-character-card">
                <div className="gallery-avatar large">{resultCharacter.name.slice(0, 1)}</div>
                <div>
                  <p className="result-kicker">{resultCharacter.source}</p>
                  <h3>{resultCharacter.name}</h3>
                  <p>{resultCharacter.description}</p>
                </div>
              </article>
            )}
            <div className="result-actions">
              <button className="primary-action" type="button" onClick={() => startGame(difficulty)}>
                再来一局
              </button>
              <button className="secondary-action" type="button" onClick={exitToHome}>
                退出
              </button>
            </div>
          </div>
        </section>
      )}

      {pendingHistoryDelete && (
        <section
          className="history-delete-backdrop"
          aria-label="确认删除历史记录"
          onClick={() => setPendingHistoryDelete(null)}
        >
          <article className="history-delete-panel" onClick={(event) => event.stopPropagation()}>
            <div className="result-icon danger-icon">
              <History size={32} />
            </div>
            <p className="result-kicker">删除历史记录</p>
            <h2>{pendingHistoryDelete.type === "all" ? "删除全部记录？" : "删除选中记录？"}</h2>
            <p>
              将删除 {historyDifficultyOption?.label ?? ""} 难度下的 {pendingHistoryDelete.count}{" "}
              条历史记录。删除后不会影响其他难度。
            </p>
            <div className="history-delete-actions">
              <button className="secondary-action" type="button" onClick={() => setPendingHistoryDelete(null)}>
                取消
              </button>
              <button className="danger-confirm-action" type="button" onClick={confirmHistoryDelete}>
                确认删除
              </button>
            </div>
          </article>
        </section>
      )}

      {chatExitPromptOpen && (
        <section
          className="history-delete-backdrop"
          aria-label="退出聊天室"
          onClick={() => setChatExitPromptOpen(false)}
        >
          <article className="history-delete-panel" onClick={(event) => event.stopPropagation()}>
            <div className="result-icon">
              <Bot size={32} />
            </div>
          <p className="result-kicker">聊天室（测试版）</p>
            <h2>要保存这次聊天吗？</h2>
            <p>保存后可以从聊天室入口重新打开这段记录。</p>
            <div className="chat-exit-actions">
              <button className="secondary-action" type="button" onClick={() => setChatExitPromptOpen(false)}>
                取消
              </button>
              <button className="secondary-action" type="button" onClick={exitChatRoom}>
                直接退出
              </button>
              <button className="danger-confirm-action" type="button" onClick={saveAndExitChatRoom}>
                保存并退出
              </button>
            </div>
          </article>
        </section>
      )}

      {pendingSavedChatDelete && (
        <section
          className="history-delete-backdrop"
          aria-label="删除聊天记录"
          onClick={() => setPendingSavedChatDelete(null)}
        >
          <article className="history-delete-panel" onClick={(event) => event.stopPropagation()}>
            <div className="result-icon danger-icon">
              <X size={32} />
            </div>
            <p className="result-kicker">聊天记录</p>
            <h2>删除这段聊天？</h2>
            <p>将删除“{pendingSavedChatDelete.title}”的聊天记录。删除后无法恢复。</p>
            <div className="history-delete-actions">
              <button className="secondary-action" type="button" onClick={() => setPendingSavedChatDelete(null)}>
                取消
              </button>
              <button className="danger-confirm-action" type="button" onClick={confirmDeleteSavedChat}>
                确认删除
              </button>
            </div>
          </article>
        </section>
      )}

      {gameRulesOpen && (
        <section
          className="rules-backdrop"
          aria-label="游戏玩法说明"
          onClick={() => setGameRulesOpen(false)}
        >
          <article className="rules-panel" onClick={(event) => event.stopPropagation()}>
            <button
              className="modal-close"
              type="button"
              onClick={() => setGameRulesOpen(false)}
              aria-label="关闭游戏玩法说明"
            >
              <X size={18} />
            </button>
            <p className="result-kicker">EchoRealm</p>
            <h2>游戏玩法说明</h2>
            <div className="rules-scroll">
              {gameRulesText.split("\n").map((line, index) =>
                line ? <p key={`${line}-${index}`}>{line}</p> : <span key={`blank-${index}`} />,
              )}
            </div>
          </article>
        </section>
      )}

      {selectedGalleryCharacter && (
        <section
          className="character-modal-backdrop"
          aria-label="角色介绍"
          onClick={() => setSelectedGalleryCharacter(null)}
        >
          <article className="character-modal" onClick={(event) => event.stopPropagation()}>
            <button
              className="modal-close"
              type="button"
              onClick={() => setSelectedGalleryCharacter(null)}
              aria-label="关闭角色介绍"
            >
              <X size={18} />
            </button>
            <div className="gallery-avatar large">
              {guessedCharacterIds.has(selectedGalleryCharacter.id) ? <CheckCircle2 size={28} /> : "?"}
            </div>
            <p className="result-kicker">{selectedGalleryCharacter.source}</p>
            <h2>{selectedGalleryCharacter.name}</h2>
            <p>{selectedGalleryCharacter.description}</p>
            <div className="trait-row">
              {selectedGalleryCharacter.traits.map((trait) => (
                <span key={trait}>{trait}</span>
              ))}
            </div>
          </article>
        </section>
      )}

      {!introAccepted && (
        <section className="intro-backdrop" aria-label="游戏介绍">
          <article className="intro-panel">
            <div className="result-icon">
              <Sparkles size={32} />
            </div>
            <p className="result-kicker">EchoRealm</p>
            <h2>游戏介绍</h2>
            <div className="intro-typewriter">
              {introStoryLines.map((line, index) =>
                line ? (
                  <p className="intro-line" key={`${line}-${index}`}>
                    {line}
                  </p>
                ) : (
                  <span className="intro-line-spacer" aria-hidden="true" key={`spacer-${index}`} />
                ),
              )}
            </div>
            <button
              className="primary-action"
              type="button"
              onClick={acceptIntro}
            >
              确定
            </button>
          </article>
        </section>
      )}

      {introAccepted && !stats.playerName && (
        <section className="name-backdrop" aria-label="创建玩家">
          <form className="name-panel" onSubmit={handleNameSubmit}>
            <div className="result-icon">
              <Sparkles size={32} />
            </div>
            <p className="result-kicker">首次进入</p>
            <h2>取一个玩家名字</h2>
            <p>后续战绩会按这个名字保存，方便区分不同玩家的数据。</p>
            <input
              autoFocus
              value={nameInput}
              onChange={(event) => setNameInput(event.target.value)}
              maxLength={18}
              placeholder="例如：动漫迷小明"
            />
            <button className="primary-action" type="submit" disabled={!nameInput.trim()}>
              开始收集角色
            </button>
          </form>
        </section>
      )}
    </main>
  );
}
