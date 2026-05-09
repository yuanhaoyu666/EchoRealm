import { cookies } from "next/headers";
import type { Difficulty } from "@/lib/characters";

export type SessionMessage = {
  role: "user" | "assistant";
  content: string;
};

export type GameSession = {
  playerName: string;
  characterId: string;
  difficulty: Difficulty;
  selectedSources?: string[];
  maxQuestions: number;
  questionsAsked: number;
  startedAt: number;
  finishedAt?: number;
  solved: boolean;
  history: SessionMessage[];
};

const COOKIE_NAME = "guess_anime_session";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array) {
  return Buffer.from(bytes)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(value: string) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return new Uint8Array(Buffer.from(normalized, "base64"));
}

async function getKey() {
  const secret =
    process.env.GAME_SECRET ||
    process.env.AI_API_KEY ||
    (process.env.NODE_ENV === "development" ? "local-development-game-secret" : undefined);

  if (!secret) {
    throw new Error("Missing GAME_SECRET or AI_API_KEY environment variable.");
  }

  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  return crypto.subtle.importKey("raw", digest, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptSession(session: GameSession) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getKey();
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(JSON.stringify(session)),
  );

  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(encrypted))}`;
}

export async function decryptSession(value?: string) {
  if (!value) return null;

  try {
    const [ivValue, payloadValue] = value.split(".");
    if (!ivValue || !payloadValue) return null;

    const key = await getKey();
    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64Url(ivValue) },
      key,
      fromBase64Url(payloadValue),
    );

    return JSON.parse(decoder.decode(decrypted)) as GameSession;
  } catch {
    return null;
  }
}

export async function readSession() {
  const cookieStore = await cookies();
  return decryptSession(cookieStore.get(COOKIE_NAME)?.value);
}

export async function writeSession(session: GameSession) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, await encryptSession(session), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60,
  });
}
