require("dotenv").config();
const fs = require("fs");
const path = require("path");
const express = require("express");
const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");

const PORT = process.env.PORT || 8000;
const CONTROL_PIN = process.env.CONTROL_PIN || "mudar-pin-123";
const EBAH_GENERAL_WEBHOOK = process.env.EBAH_GENERAL_WEBHOOK || "";
const LUIZ_DISCORD_ID = process.env.LUIZ_DISCORD_ID || "397453152640696332";
const DOONY_LANGUAGE = "answer in english";

const TORN_KEY = process.env.TORN_API_KEY;
const ALERT_CHANNEL_ID = process.env.ALERT_CHANNEL_ID;
const BANKER_CHANNEL_ID = process.env.BANKER_CHANNEL_ID;
const ARMORY_CHANNEL_ID = process.env.ARMORY_CHANNEL_ID;
const RAFFLE_CHANNEL_ID = process.env.RAFFLE_CHANNEL_ID || ALERT_CHANNEL_ID;

const LINKS_FILE = path.join(__dirname, "links.json");
const RAFFLE_FILE = path.join(__dirname, "raffle.json");

// Bot state: "running" | "paused" | "stopped"
let botState = "running";
let client = null;
let monitorIntervals = [];
let lastActivityAt = null;

// ─── CACHE & WAR & TARGET ALERTS CONFIG ────────────────────────────────────
const CACHE_TTL_MS = 120 * 1000;
const apiCache = new Map();

const MAX_EASY_FF = 2.2;
const HOSPITAL_ALERT_SECONDS = 300;

// ─── RAFFLE & ITEM MARKET CONFIG ───────────────────────────────────────────
const RAFFLE_TICKET_COST = 200000; // $200k = 1 raf point
const ENABLE_CASH_RAFFLE_MONITOR = false; // Paused until vault/donation flow is verified in Torn
const ITEM_ALERT_COOLDOWN_MS = 6 * 3600 * 1000; // ~6 hours
const MARKET_PRICE_CACHE_TTL_MS = 15 * 60 * 1000;
const marketPriceCache = new Map();
let tornItemsCatalog = null;
let lastMissingItemAlert = 0;

// ─── OC MANAGER CONFIG ──────────────────────────────────────────────────────
const API_V2 = "https://api.torn.com/v2";
const CPR_WARN = 70;
const WEIGHT_HIGH = 25;
const MIN_PER_DIFF = 2;

const LEADERSHIP_POSITIONS = ["leader", "co-leader", "coleader"];
const LEADERSHIP_ROLES = new Set(["leader", "co-leader", "coleader", "co_leader"]);

const BANKER_POSITIONS = ["banker", "balance manager"];
const BANKER_ROLES = new Set(["banker", "balance", "bal", "balance_manager", "balance-manager"]);

const ARMORY_POSITIONS = ["armory", "armory manager", "quartermaster"];
const ARMORY_ROLES = new Set(["armory", "armory_manager", "armory-manager", "quartermaster"]);

const FALLBACK_WEIGHTS = {
  MobMentality: { Looter1: 33.97, Looter2: 26.49, Looter3: 18.36, Looter4: 21.18 },
  PetProject: { Kidnapper: 30.93, Muscle: 32.63, Picklock: 36.44 },
  FirstAidAndAbet: { Picklock: 26.04, Decoy: 30.73, Pickpocket: 43.23 },
  CashMeIfYouCan: { Thief1: 54.18, Thief2: 28.04, Lookout: 17.78 },
  BestOfTheLot: { Picklock2: 20.73, CarThief: 19.53, Muscle: 43.68, Imitator: 16.06 },
  MarketForces: { Enforcer: 29.4, Negotiator: 27.23, Lookout: 16.37, Arsonist: 4.46, Muscle: 22.55 },
  SmokeAndWingMirrors: { CarThief: 50.9, Imitator: 27.11, Hustler1: 9.0, Hustler2: 13.0 },
  GaslightTheWay: { Imitator1: 9.39, Imitator2: 27.46, Imitator3: 41.32, Looter1: 9.39, Looter2: 0, Looter3: 12.42 },
  StageFright: { Enforcer: 15.67, Muscle1: 20.01, Muscle2: 2.66, Muscle3: 9.17, Lookout: 6.19, Sniper: 46.3 },
  SnowBlind: { Hustler: 48.41, Imitator: 34.57, Muscle1: 8.51, Muscle2: 8.51 },
  PluckingTheLotusPetal: { Robber1: 14.03, Hustler1: 14.39, Robber2: 23.68, Muscle: 47.9 },
  LeaveNoTrace: { Techie: 29.01, Negotiator: 34.13, Imitator: 36.86 },
  NoReserve: { CarThief: 30.51, Techie: 38.37, Engineer: 31.12 },
  CounterOffer: { Robber: 35.95, Looter: 7.0, Hacker: 12.13, Picklock: 16.54, Engineer: 28.39 },
  GuardianAngels: { Enforcer: 27.4, Hustler: 42.1, Engineer: 30.49 },
  HoneyTrap: { Enforcer: 26.98, Muscle1: 30.87, Muscle2: 42.15 },
  BiddingWar: { Robber1: 7.1, Driver: 12.54, Robber2: 22.87, Robber3: 31.67, Bomber1: 7.85, Bomber2: 17.97 },
  SneakyGitGrab: { Imitator: 17.54, Pickpocket: 50.83, Hacker: 14.48, Techie: 17.15 },
  BlastFromThePast: { Picklock1: 10.85, Hacker: 12.06, Engineer: 24.02, Bomber: 15.62, Muscle: 34.59, Picklock2: 2.87 },
  BreakTheBank: { Robber: 12.7, Muscle1: 13.52, Muscle2: 10.1, Thief1: 2.93, Muscle3: 31.65, Thief2: 29.1 },
  StackingTheDeck: { CatBurglar: 23.43, Driver: 2.96, Hacker: 25.44, Imitator: 48.17 },
  ClinicalPrecision: { Imitator: 43.32, CatBurglar: 18.94, Assassin: 16.06, Cleaner: 21.69 },
  ManifestCruelty: { Hacker: 16.32, Interrogator: 23.49, Reviver: 46.27, CatBurglar: 13.91 },
  LockStock: { Assassin: 40.27, Smuggler: 17.44, Hacker: 18.41, Muscle1: 11.94, Muscle2: 11.94 },
  AceInTheHole: { Imitator: 21.08, Muscle1: 18.3, Muscle2: 24.65, Hacker: 28.34, Driver: 7.63 },
  GoneFission: { Hijacker: 24.94, Engineer: 15.57, Pickpocket: 16.53, Imitator: 24.94, Bomber: 18.02 },
  HostileTakeover: { Hacker: 11.15, Engineer: 15.24, CatBurglar: 16.0, Kidnapper: 12.98, Negotiator: 23.95, Muscle: 20.67 },
  ClearedforTakeoff: { Imitator: 24.94, Techie: 11.32, Pickpocket: 12.03, Lookout: 8.37, Assassin: 18.16, Interrogator: 25.18 },
  CraneReaction: { Sniper: 40.74, Lookout: 16.62, Engineer: 8.29, Bomber: 15.89, Muscle1: 10.68, Muscle2: 7.78 },
  WindowOfOpportunity: { Engineer: 14.55, Looter1: 19.54, Looter2: 25.8, Muscle1: 23.09, Muscle2: 17.01 },
  ThouShaltNotSteal: { Thief: 12.4, Pickpocket: 37.86, Picklock: 49.75 },
  DishItOut: { Assassin: 37.34, Muscle: 25.24, Saboteur1: 14.64, Saboteur2: 8.91, Engineer: 13.87 },
};

let roleWeights = {};
let lastChainAlert = 0;
const alertedStuck = new Set();
const alertedReady = new Set();
const alertedLanding = new Set();
const alertedDischarge = new Set();
const alertedWarStarted = new Set();
let lastSpawnWarn = 0;

function getCached(key) {
  const entry = apiCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL_MS) {
    apiCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value) {
  apiCache.set(key, { timestamp: Date.now(), value });
}

function normLoose(s) {
  return (s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+v\d+$/i, "")
    .replace(/[^a-z0-9]/g, "");
}

function formatRoleLabel(role) {
  if (!role) return "";
  return String(role)
    .replace(/[_-]+/g, " ")
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

async function translateToEnglish(text) {
  if (!text || !String(text).trim()) return text;
  if (!DOONY_LANGUAGE.toLowerCase().includes("english")) return text;
  try {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=pt|en`;
    const res = await fetch(url);
    if (!res.ok) return text;
    const data = await res.json();
    const translated = data?.responseData?.translatedText;
    if (translated && !translated.toUpperCase().includes("MYMEMORY WARNING")) {
      return translated;
    }
    return text;
  } catch {
    return text;
  }
}

async function loadRoleWeights() {
  for (const [ocName, roles] of Object.entries(FALLBACK_WEIGHTS)) {
    roleWeights[normLoose(ocName)] = Object.fromEntries(
      Object.entries(roles).map(([r, w]) => [normLoose(r), w])
    );
  }
  try {
    const res = await fetch("https://tornprobability.com:3000/api/GetRoleWeights");
    if (res.ok) {
      const live = await res.json();
      for (const [ocName, roles] of Object.entries(live)) {
        roleWeights[normLoose(ocName)] = Object.fromEntries(
          Object.entries(roles || {}).map(([r, w]) => [normLoose(r), w])
        );
      }
      console.log("[OCM] Loaded live role weights (" + Object.keys(live).length + " scenarios).");
    }
  } catch {
    console.log("[OCM] Using built-in fallback role weights.");
  }
}

function getWeight(ocName, roleName) {
  return roleWeights[normLoose(ocName)]?.[normLoose(roleName)] ?? null;
}

function fmtTime(seconds) {
  if (seconds <= 0) return "0s";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return d + "d " + h + "h " + m + "m";
  if (h > 0) return h + "h " + m + "m";
  return m + "m";
}

function parseHospSeconds(desc) {
  if (!desc) return 0;
  const minMatch = desc.match(/(\d+)\s*min/i);
  const secMatch = desc.match(/(\d+)\s*sec/i);
  const mins = minMatch ? parseInt(minMatch[1], 10) : 0;
  const secs = secMatch ? parseInt(secMatch[1], 10) : 0;
  return mins * 60 + secs;
}

function isBlocked(status) {
  const s = (status || "").toLowerCase();
  return ["hospital", "jail", "traveling", "abroad"].includes(s);
}

function isRecruit(member) {
  const pos = (member?.faction?.position || member?.position || "").toLowerCase().trim();
  const rank = (member?.rank || "").toLowerCase().trim();
  return pos === "recruit" || rank === "recruit";
}

function loadLinks() {
  if (!fs.existsSync(LINKS_FILE)) return {};
  try {
    const raw = JSON.parse(fs.readFileSync(LINKS_FILE, "utf8"));
    const normalized = {};
    for (const [tornId, val] of Object.entries(raw || {})) {
      if (typeof val === "string") {
        normalized[String(tornId)] = { discordId: val, role: null, tornName: null };
      } else if (val && typeof val === "object") {
        normalized[String(tornId)] = {
          discordId: val.discordId || null,
          role: val.role || null,
          tornName: val.tornName || null,
        };
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

function saveLinks(links) {
  fs.writeFileSync(LINKS_FILE, JSON.stringify(links, null, 2));
}

function loadRaffle() {
  if (!fs.existsSync(RAFFLE_FILE)) {
    return {
      processedNewsIds: [],
      players: {},
      lastScanTimestamp: Math.floor(Date.now() / 1000) - 300,
    };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(RAFFLE_FILE, "utf8"));
    return {
      processedNewsIds: Array.isArray(parsed.processedNewsIds) ? parsed.processedNewsIds : [],
      players: parsed.players && typeof parsed.players === "object" ? parsed.players : {},
      lastScanTimestamp: Number(parsed.lastScanTimestamp || Math.floor(Date.now() / 1000) - 300),
    };
  } catch {
    return {
      processedNewsIds: [],
      players: {},
      lastScanTimestamp: Math.floor(Date.now() / 1000) - 300,
    };
  }
}

function saveRaffle(data) {
  if (data.processedNewsIds.length > 800) {
    data.processedNewsIds = data.processedNewsIds.slice(-800);
  }
  fs.writeFileSync(RAFFLE_FILE, JSON.stringify(data, null, 2));
}

function convertRafRank(points) {
  const pts = Math.max(0, Math.floor(Number(points) || 0));
  if (pts <= 0) {
    return {
      tier: "Unranked",
      badge: "⚪ Unranked",
      platinum: 0,
      gold: 0,
      silver: 0,
      bronze: 0,
      summary: "Unranked",
    };
  }
  if (pts < 10) {
    return {
      tier: "Bronze",
      badge: "🥉 Bronze",
      platinum: 0,
      gold: 0,
      silver: 0,
      bronze: pts,
      summary: `🥉 Bronze (${pts} pts)`,
    };
  }

  const silverTotal = Math.floor(pts / 10);
  const bronzeRem = pts % 10;
  const platinum = Math.floor(silverTotal / 100);
  const gold = Math.floor((silverTotal % 100) / 10);
  const silverRem = silverTotal % 10;

  let tier = "Silver";
  let badge = "🥈 Silver";
  if (platinum > 0) {
    tier = "Platinum";
    badge = "💎 Platinum";
  } else if (gold > 0) {
    tier = "Gold";
    badge = "🥇 Gold";
  }

  const parts = [];
  if (platinum > 0) parts.push(`${platinum} Platinum`);
  if (gold > 0) parts.push(`${gold} Gold`);
  if (silverRem > 0) parts.push(`${silverRem} Silver`);
  if (bronzeRem > 0) parts.push(`${bronzeRem} Bronze`);

  return {
    tier,
    badge,
    platinum,
    gold,
    silver: silverTotal,
    bronze: bronzeRem,
    summary: `${badge} (${parts.join(" · ")})`,
  };
}

function creditRaffleValue(raffle, playerId, playerName, dollarValue) {
  const pid = String(playerId);
  if (!raffle.players[pid]) {
    raffle.players[pid] = {
      name: playerName || `ID ${pid}`,
      points: 0,
      pendingCash: 0,
      totalDonatedValue: 0,
    };
  }
  const p = raffle.players[pid];
  if (playerName) p.name = playerName;

  const cleanAmount = Math.max(0, Math.floor(Number(dollarValue) || 0));
  p.totalDonatedValue += cleanAmount;
  p.pendingCash += cleanAmount;

  const earnedPoints = Math.floor(p.pendingCash / RAFFLE_TICKET_COST);
  if (earnedPoints > 0) {
    p.points += earnedPoints;
    p.pendingCash = p.pendingCash % RAFFLE_TICKET_COST;
  }

  return { player: p, earnedPoints };
}

function stripHtml(html) {
  return (html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parseNewsActor(newsHtml) {
  const match = (newsHtml || "").match(/XID=(\d+)["'][^>]*>([^<]+)<\/a>/i);
  if (match) return { id: match[1], name: match[2].trim() };
  return null;
}

async function fetchV1(endpoint) {
  const sep = endpoint.includes("?") ? "&" : "?";
  const res = await fetch(`https://api.torn.com/${endpoint}${sep}key=${TORN_KEY}&comment=DoonyBot`);
  return res.json();
}

async function fetchV2(endpoint) {
  const sep = endpoint.includes("?") ? "&" : "?";
  const res = await fetch(`${API_V2}${endpoint}${sep}key=${TORN_KEY}&comment=DoonyBot`);
  return res.json();
}

async function resolveItemIdByName(itemName) {
  if (!itemName) return null;
  if (!tornItemsCatalog) {
    const res = await fetchV1("torn/?selections=items");
    if (res && !res.error && res.items) {
      tornItemsCatalog = res.items;
    }
  }
  if (!tornItemsCatalog) return null;
  const target = itemName.toLowerCase().trim();
  for (const [id, info] of Object.entries(tornItemsCatalog)) {
    if ((info.name || "").toLowerCase().trim() === target) return String(id);
  }
  return null;
}

async function getMarketLowestPrice(itemId, itemName = "") {
  let resolvedId = itemId ? String(itemId) : null;
  if (!resolvedId && itemName) {
    resolvedId = await resolveItemIdByName(itemName);
    if (!resolvedId && /s$/i.test(itemName)) {
      resolvedId = await resolveItemIdByName(itemName.replace(/s$/i, ""));
    }
  }
  if (!resolvedId) return 0;

  const cached = marketPriceCache.get(resolvedId);
  if (cached && Date.now() - cached.timestamp < MARKET_PRICE_CACHE_TTL_MS) {
    return cached.price;
  }

  try {
    const data = await fetchV2(`/market?selections=itemmarket&id=${resolvedId}&offset=0`);
    const price = data?.itemmarket?.listings?.[0]?.price;
    if (typeof price === "number" && price >= 1) {
      marketPriceCache.set(resolvedId, { price, timestamp: Date.now() });
      return price;
    }
  } catch {}

  if (tornItemsCatalog?.[resolvedId]?.market_value) {
    const fallbackPrice = Number(tornItemsCatalog[resolvedId].market_value) || 0;
    marketPriceCache.set(resolvedId, { price: fallbackPrice, timestamp: Date.now() });
    return fallbackPrice;
  }

  return 0;
}

async function analyzeFactionOCs() {
  const [crimesRes, membersRes, armoryRes] = await Promise.all([
    fetchV2("/faction?selections=crimes,basic"),
    fetchV2("/faction?selections=members"),
    fetchV2("/faction?selections=armory").catch(() => ({})),
  ]);

  if (crimesRes.error) throw new Error(crimesRes.error.error);
  if (membersRes.error) throw new Error(membersRes.error.error);

  const now = Math.floor(Date.now() / 1000);
  const crimes = Object.values(crimesRes.crimes || {});
  const memberList = Object.values(membersRes.members || {});

  const armory = {};
  for (const item of Object.values(armoryRes.armory || {})) {
    const id = String(item.id || item.ID || "");
    if (id) armory[id] = (armory[id] || 0) + (item.quantity || item.qty || 1);
  }

  const mInfo = {};
  for (const m of memberList) {
    mInfo[String(m.id)] = {
      id: String(m.id),
      name: m.name,
      status: m.status?.state || "Unknown",
      description: m.status?.description || "",
      recruit: isRecruit(m),
      lastAction: m.last_action?.timestamp || 0,
      lastStatus: m.last_action?.status || "Offline",
    };
  }

  const ACTIVE = new Set(["recruiting", "planning", "ready", "blocked", "awaiting"]);
  const assignedIds = new Set();
  const activeOCs = [];
  const stuckOCs = [];
  const readyOCs = [];
  const recruitingByDiff = {};
  const lastOcMap = {};

  for (const oc of crimes) {
    if (!oc || typeof oc !== "object") continue;
    const phase = (oc.status || "").toLowerCase();
    const slots = Array.isArray(oc.slots) ? oc.slots : Object.values(oc.slots || {});

    if (oc.executed_at) {
      for (const sl of slots) {
        const uid = sl.user?.id ? String(sl.user.id) : null;
        if (uid && (!lastOcMap[uid] || oc.executed_at > lastOcMap[uid].executed_at)) {
          lastOcMap[uid] = { name: oc.name, executed_at: oc.executed_at };
        }
      }
    }

    if (!ACTIVE.has(phase)) continue;

    if (phase === "recruiting") {
      const diff = String(oc.difficulty ?? "?");
      recruitingByDiff[diff] = (recruitingByDiff[diff] || 0) + 1;
    }

    const slotDetails = [];
    const blockers = [];

    for (const sl of slots) {
      const uid = sl.user?.id ? String(sl.user.id) : null;
      const role = sl.position_info?.label || sl.position || "Unknown";
      const cpr = sl.checkpoint_pass_rate ?? null;
      const weight = getWeight(oc.name || "", role);
