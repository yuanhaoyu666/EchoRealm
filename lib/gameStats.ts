import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { getDeployStore, getStore } from "@netlify/blobs";
import {
  characters,
  difficultyConfig,
  getCharacterById,
  worldSources,
  type Difficulty,
} from "@/lib/characters";

export type CompletedGameEvent = {
  id: string;
  createdAt: string;
  playerName: string;
  characterId: string;
  characterName: string;
  source: string;
  difficulty: Difficulty;
  difficultyLabel: string;
  correct: boolean;
  score: number;
  questionsAsked: number;
  maxQuestions: number;
  elapsedSeconds: number;
  title: string;
};

type StatsFile = {
  version: 1;
  events: CompletedGameEvent[];
};

export type AdminStats = {
  generatedAt: string;
  selectedPlayerName?: string;
  totalGames: number;
  wins: number;
  losses: number;
  winRate: number;
  averageScore: number;
  averageQuestions: number;
  averageElapsedSeconds: number;
  difficultyStats: Array<{
    difficulty: Difficulty;
    label: string;
    games: number;
    wins: number;
    winRate: number;
    characterCount: number;
  }>;
  catalogStats: {
    totalCharacters: number;
    totalSources: number;
    difficultyPools: Array<{
      difficulty: Difficulty;
      label: string;
      characterCount: number;
    }>;
    largestSources: Array<{
      source: string;
      count: number;
      icon: string;
    }>;
  };
  playerStats: Array<{
    playerName: string;
    games: number;
    wins: number;
    winRate: number;
    averageScore: number;
    averageElapsedSeconds: number;
    favoriteCharacter?: string;
  }>;
  characterStats: Array<{
    characterId: string;
    name: string;
    source: string;
    games: number;
    wins: number;
    winRate: number;
  }>;
  sourceStats: Array<{
    source: string;
    characterCount: number;
    games: number;
    wins: number;
    winRate: number;
  }>;
  dailyStats: Array<{
    date: string;
    games: number;
    wins: number;
  }>;
  recentGames: CompletedGameEvent[];
};

const STORE_NAME = "guess-game-stats";
const EVENTS_KEY = "events.json";
const MAX_EVENTS = 5000;
const LOCAL_DATA_FILE = path.join(process.cwd(), ".data", "game-stats.json");

function createId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function emptyStatsFile(): StatsFile {
  return { version: 1, events: [] };
}

function shouldUseNetlifyBlobs() {
  return Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT);
}

function getStatsStore() {
  if (process.env.CONTEXT === "production") {
    return getStore(STORE_NAME);
  }

  return getDeployStore(STORE_NAME);
}

async function readLocalStatsFile() {
  try {
    const raw = await readFile(LOCAL_DATA_FILE, "utf8");
    const parsed = JSON.parse(raw) as StatsFile;
    return { version: 1 as const, events: Array.isArray(parsed.events) ? parsed.events : [] };
  } catch {
    return emptyStatsFile();
  }
}

async function writeLocalStatsFile(stats: StatsFile) {
  await mkdir(path.dirname(LOCAL_DATA_FILE), { recursive: true });
  await writeFile(LOCAL_DATA_FILE, JSON.stringify(stats, null, 2), "utf8");
}

async function readStatsFile() {
  if (!shouldUseNetlifyBlobs()) {
    return readLocalStatsFile();
  }

  try {
    const stored = (await getStatsStore().get(EVENTS_KEY, { type: "json" })) as StatsFile | null;
    return stored?.events ? stored : emptyStatsFile();
  } catch {
    return readLocalStatsFile();
  }
}

async function writeStatsFile(stats: StatsFile) {
  if (!shouldUseNetlifyBlobs()) {
    await writeLocalStatsFile(stats);
    return;
  }

  try {
    await getStatsStore().setJSON(EVENTS_KEY, stats);
  } catch {
    await writeLocalStatsFile(stats);
  }
}

export async function recordCompletedGame(input: {
  playerName: string;
  characterId: string;
  difficulty: Difficulty;
  correct: boolean;
  score: number;
  questionsAsked: number;
  maxQuestions: number;
  elapsedSeconds: number;
  title: string;
}) {
  const character = getCharacterById(input.characterId);
  if (!character) return;

  const event: CompletedGameEvent = {
    id: createId(),
    createdAt: new Date().toISOString(),
    playerName: input.playerName || "未命名玩家",
    characterId: input.characterId,
    characterName: character.name,
    source: character.source,
    difficulty: input.difficulty,
    difficultyLabel: difficultyConfig[input.difficulty].label,
    correct: input.correct,
    score: input.score,
    questionsAsked: input.questionsAsked,
    maxQuestions: input.maxQuestions,
    elapsedSeconds: input.elapsedSeconds,
    title: input.title,
  };

  const stats = await readStatsFile();
  await writeStatsFile({
    version: 1,
    events: [event, ...stats.events].slice(0, MAX_EVENTS),
  });
}

function ratio(wins: number, total: number) {
  return total > 0 ? wins / total : 0;
}

function round(value: number, digits = 1) {
  const base = 10 ** digits;
  return Math.round(value * base) / base;
}

function aggregateBy<T extends string, Base extends { games: number; wins: number }>(
  events: CompletedGameEvent[],
  getKey: (event: CompletedGameEvent) => T,
  createBase: (key: T) => Base,
) {
  const map = new Map<T, Base>();

  for (const event of events) {
    const key = getKey(event);
    const item = map.get(key) ?? createBase(key);
    item.games += 1;
    item.wins += event.correct ? 1 : 0;
    map.set(key, item);
  }

  return Array.from(map.values()).sort((a, b) => b.games - a.games);
}

export async function getAdminStats(playerName?: string): Promise<AdminStats> {
  const { events: allEvents } = await readStatsFile();
  const normalizedPlayerName = playerName?.trim();
  const events = normalizedPlayerName
    ? allEvents.filter((event) => event.playerName === normalizedPlayerName)
    : allEvents;
  const totalGames = events.length;
  const wins = events.filter((event) => event.correct).length;
  const scoreTotal = events.reduce((sum, event) => sum + event.score, 0);
  const questionTotal = events.reduce((sum, event) => sum + event.questionsAsked, 0);
  const elapsedTotal = events.reduce((sum, event) => sum + event.elapsedSeconds, 0);

  const difficultyStats = (Object.keys(difficultyConfig) as Difficulty[]).map((difficulty) => {
    const games = events.filter((event) => event.difficulty === difficulty);
    const difficultyWins = games.filter((event) => event.correct).length;

    return {
      difficulty,
      label: difficultyConfig[difficulty].label,
      games: games.length,
      wins: difficultyWins,
      winRate: round(ratio(difficultyWins, games.length) * 100),
      characterCount: characters.length,
    };
  });

  const catalogStats = {
    totalCharacters: characters.length,
    totalSources: worldSources.length,
    difficultyPools: (Object.keys(difficultyConfig) as Difficulty[]).map((difficulty) => ({
      difficulty,
      label: difficultyConfig[difficulty].label,
      characterCount: characters.length,
    })),
    largestSources: worldSources.slice(0, 12),
  };

  const characterCountBySource = new Map(
    worldSources.map((source) => [source.source, source.count] as const),
  );

  const playerStats = aggregateBy(
    allEvents,
    (event) => event.playerName || "未命名玩家",
    (name) => ({
      playerName: name,
      games: 0,
      wins: 0,
      scoreTotal: 0,
      elapsedTotal: 0,
      characterCounts: new Map<string, number>(),
      winRate: 0,
      averageScore: 0,
      averageElapsedSeconds: 0,
      favoriteCharacter: undefined as string | undefined,
    }),
  )
    .map((item) => {
      const playerEvents = allEvents.filter(
        (event) => (event.playerName || "未命名玩家") === item.playerName,
      );

      for (const event of playerEvents) {
        item.scoreTotal += event.score;
        item.elapsedTotal += event.elapsedSeconds;
        item.characterCounts.set(
          event.characterName,
          (item.characterCounts.get(event.characterName) ?? 0) + 1,
        );
      }

      const favoriteCharacter = Array.from(item.characterCounts.entries()).sort(
        (a, b) => b[1] - a[1],
      )[0]?.[0];

      return {
        playerName: item.playerName,
        games: item.games,
        wins: item.wins,
        winRate: round(ratio(item.wins, item.games) * 100),
        averageScore: item.games ? round(item.scoreTotal / item.games) : 0,
        averageElapsedSeconds: item.games ? round(item.elapsedTotal / item.games) : 0,
        favoriteCharacter,
      };
    })
    .slice(0, 30);

  const characterStats = aggregateBy(
    events,
    (event) => event.characterId,
    (characterId) => {
      const character = characters.find((item) => item.id === characterId);
      return {
        characterId,
        name: character?.name ?? characterId,
        source: character?.source ?? "",
        games: 0,
        wins: 0,
        winRate: 0,
      };
    },
  )
    .map((item) => ({ ...item, winRate: round(ratio(item.wins, item.games) * 100) }))
    .slice(0, 12);

  const sourceStats = aggregateBy(
    events,
    (event) => event.source,
    (source) => ({
      source,
      characterCount: characterCountBySource.get(source) ?? 0,
      games: 0,
      wins: 0,
      winRate: 0,
    }),
  )
    .map((item) => ({ ...item, winRate: round(ratio(item.wins, item.games) * 100) }))
    .sort((a, b) => b.games - a.games || b.characterCount - a.characterCount)
    .slice(0, 20);

  const dailyStats = aggregateBy(
    events,
    (event) => event.createdAt.slice(0, 10),
    (date) => ({ date, games: 0, wins: 0 }),
  )
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14);

  return {
    generatedAt: new Date().toISOString(),
    selectedPlayerName: normalizedPlayerName,
    totalGames,
    wins,
    losses: totalGames - wins,
    winRate: round(ratio(wins, totalGames) * 100),
    averageScore: totalGames ? round(scoreTotal / totalGames) : 0,
    averageQuestions: totalGames ? round(questionTotal / totalGames) : 0,
    averageElapsedSeconds: totalGames ? round(elapsedTotal / totalGames) : 0,
    catalogStats,
    difficultyStats,
    playerStats,
    characterStats,
    sourceStats,
    dailyStats,
    recentGames: events.slice(0, 20),
  };
}

export function hasAdminAccess(token?: string | null) {
  const expected = process.env.ADMIN_TOKEN || "chen070418";
  return token === expected;
}
