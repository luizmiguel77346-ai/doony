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
      const member = uid ? mInfo[uid] : null;
      const progress = sl.user?.progress ?? 100;

      if (uid) assignedIds.add(uid);

      if (uid && member && isBlocked(member.status)) {
        blockers.push({ name: member.name, status: member.status, desc: member.description });
      }

      const req = sl.item_requirement;
      let itemStatus = null;
      if (req) {
        if (!uid) itemStatus = "needed";
        else if (req.is_available) itemStatus = "ok";
        else if (armory[String(req.id)]) itemStatus = "armory";
        else itemStatus = "missing";
      }

      slotDetails.push({
        uid,
        name: member?.name || (uid ? `#${uid}` : "Open"),
        role,
        cpr,
        weight,
        progress,
        itemStatus,
      });
    }

    const allFilled = slots.every((s) => s.user?.id);
    const allPlanned = slots.every((s) => (s.user?.progress ?? 100) >= 100);
    const executesAt =
      (oc.executed_at && oc.executed_at > now ? oc.executed_at : null) ??
      (oc.ready_at && oc.ready_at > now ? oc.ready_at : null);

    const parsedOc = {
      id: String(oc.id),
      name: oc.name || `OC #${oc.id}`,
      difficulty: oc.difficulty ?? "?",
      phase,
      executesAt,
      timeLeft: oc.time_left ?? null,
      slots: slotDetails,
      blockers,
      allFilled,
      allPlanned,
    };

    activeOCs.push(parsedOc);

    if (["planning", "ready", "blocked", "awaiting"].includes(phase) && allFilled && allPlanned && blockers.length > 0) {
      stuckOCs.push(parsedOc);
    } else if (phase === "ready" || (allFilled && allPlanned && blockers.length === 0)) {
      readyOCs.push(parsedOc);
    }
  }

  const freeMembers = [];
  const freeRecruits = [];
  for (const m of memberList) {
    const mid = String(m.id);
    if (m.is_in_oc || assignedIds.has(mid)) continue;
    const entry = {
      id: mid,
      name: m.name,
      status: m.status?.state || "Unknown",
      lastOc: lastOcMap[mid] || null,
    };
    if (isRecruit(m)) freeRecruits.push(entry);
    else freeMembers.push(entry);
  }

  freeMembers.sort((a, b) => (a.lastOc?.executed_at || 0) - (b.lastOc?.executed_at || 0));

  return { crimes, activeOCs, stuckOCs, readyOCs, freeMembers, freeRecruits, recruitingByDiff, now };
}

async function fetchFFStats(targetIds) {
  const statsMap = {};
  if (!targetIds || targetIds.length === 0) return statsMap;

  const chunkSize = 100;
  for (let i = 0; i < targetIds.length; i += chunkSize) {
    const chunk = targetIds.slice(i, i + chunkSize);
    const url = `https://ffscouter.com/api/v1/get-stats?key=${TORN_KEY}&targets=${chunk.join(",")}`;
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const data = await res.json();
      if (Array.isArray(data)) {
        for (const item of data) {
          if (item && item.player_id) {
            statsMap[String(item.player_id)] = {
              ff: item.fair_fight ?? null,
              bsHuman: item.bs_estimate_human || "N/A",
            };
          }
        }
      }
    } catch (err) {
      console.error("[FFScouter] Error fetching stats:", err.message);
    }
  }
  return statsMap;
}

async function analyzeRankedWar() {
  const myFac = await fetchV1("faction/?selections=basic");
  if (myFac.error) throw new Error(myFac.error.error);

  const myFacId = String(myFac.ID);
  const wars = Object.entries(myFac.ranked_wars || {});

  const activeEntry = wars.find(([, w]) => w.war && w.war.end === 0);
  if (!activeEntry) return { active: false };

  const [warId, warData] = activeEntry;
  const factionIds = Object.keys(warData.factions || {});
  const enemyFacId = factionIds.find((id) => id !== myFacId);
  if (!enemyFacId) return { active: false };

  const enemyFac = await fetchV1(`faction/${enemyFacId}?selections=basic`);
  if (enemyFac.error) throw new Error(enemyFac.error.error);

  const enemyMembers = Object.entries(enemyFac.members || {});
  const enemyIds = enemyMembers.map(([id]) => String(id));
  const ffStats = await fetchFFStats(enemyIds);

  const targets = enemyMembers.map(([id, m]) => {
    const uid = String(id);
    const scouter = ffStats[uid] || { ff: null, bsHuman: "?" };
    return {
      id: uid,
      name: m.name,
      level: m.level,
      state: m.status?.state || "Unknown",
      desc: m.status?.description || "",
      ff: scouter.ff,
      bsHuman: scouter.bsHuman,
    };
  });

  targets.sort((a, b) => (a.ff !== null ? a.ff : 999) - (b.ff !== null ? b.ff : 999));

  return {
    active: true,
    warId,
    warInfo: warData.war,
    myScore: warData.factions[myFacId]?.score ?? 0,
    enemyScore: warData.factions[enemyFacId]?.score ?? 0,
    enemyName: enemyFac.name,
    enemyId: enemyFacId,
    targets,
  };
}

function clearMonitors() {
  for (const id of monitorIntervals) clearInterval(id);
  monitorIntervals = [];
}

function startMonitors() {
  clearMonitors();
  if (!ALERT_CHANNEL_ID) return;

  // Chain monitor
  monitorIntervals.push(
    setInterval(async () => {
      if (botState !== "running" || !client?.isReady()) return;
      try {
        const data = await fetchV1("faction/?selections=chain");
        if (data.error || !data.chain) return;

        const { current, max, timeout, cooldown } = data.chain;
        if (current >= 10 && cooldown === 0 && timeout > 0 && timeout <= 90) {
          const now = Date.now();
          if (now - lastChainAlert > 60 * 1000) {
            lastChainAlert = now;
            const channel = await client.channels.fetch(ALERT_CHANNEL_ID);
            if (channel && botState === "running") {
              await channel.send(
                await translateToEnglish(
                  `🚨 **CHAIN IN DANGER!** Current: **${current}/${max}** — dropping in **${timeout}s**! Someone make a hit now!`
                )
              );
            }
          }
        }
      } catch (err) {
        console.error("Chain monitor error:", err.message);
      }
    }, 30 * 1000)
  );

  // OC 2.0 monitor
  monitorIntervals.push(
    setInterval(async () => {
      if (botState !== "running" || !client?.isReady()) return;
      try {
        const { activeOCs, stuckOCs, readyOCs, recruitingByDiff } = await analyzeFactionOCs();
        const channel = await client.channels.fetch(ALERT_CHANNEL_ID);
        if (!channel || botState !== "running") return;

        for (const oc of stuckOCs) {
          if (!alertedStuck.has(oc.id)) {
            alertedStuck.add(oc.id);
            const blockerList = oc.blockers.map((b) => `**${b.name}** (${b.status})`).join(", ");
            await channel.send(
              await translateToEnglish(
                `🚨 **STUCK OC (D${oc.difficulty}):** **${oc.name}** is 100% planned and ready, but blocked by: ${blockerList}!`
              )
            );
          }
        }

        for (const oc of readyOCs) {
          if (!alertedReady.has(oc.id)) {
            alertedReady.add(oc.id);
            await channel.send(
              await translateToEnglish(
                `✅ **OC READY (D${oc.difficulty}):** **${oc.name}** has all slots filled and is ready to execute!`
              )
            );
          }
        }

        const lowDiffs = Object.entries(recruitingByDiff).filter(([, count]) => count < MIN_PER_DIFF);
        if (lowDiffs.length > 0 && Date.now() - lastSpawnWarn > 6 * 3600 * 1000) {
          lastSpawnWarn = Date.now();
          const summary = lowDiffs.map(([d, c]) => `D${d} (${c}/${MIN_PER_DIFF})`).join(", ");
          await channel.send(
            await translateToEnglish(
              `⚠️ **OC Spawn Reminder:** Recruiting OCs below minimum threshold in: **${summary}**. Leadership should spawn more scenarios!`
            )
          );
        }

        const missingItemLines = [];
        for (const oc of activeOCs) {
          for (const s of oc.slots) {
            if (s.uid && (s.itemStatus === "armory" || s.itemStatus === "missing")) {
              const info =
                s.itemStatus === "armory"
                  ? "item available in **Armory** (borrow/grab)"
                  : "**no item in Armory** (needs to be sourced)";
              missingItemLines.push(`• **${s.name}** in **${oc.name}** (\`${s.role}\`) — ${info}`);
            }
          }
        }

        if (missingItemLines.length > 0 && Date.now() - lastMissingItemAlert > ITEM_ALERT_COOLDOWN_MS) {
          lastMissingItemAlert = Date.now();
          await channel.send(
            await translateToEnglish(
              `🎒 **OC ITEM CHECK (6h):** Assigned members missing required crime item:\n${missingItemLines.join("\n")}`
            )
          );
        }
      } catch (err) {
        console.error("OC 2.0 monitor error:", err.message);
      }
    }, 2 * 60 * 1000)
  );

  // Ranked War & Easy Targets monitor
  monitorIntervals.push(
    setInterval(async () => {
      if (botState !== "running" || !client?.isReady()) return;
      try {
        const war = await analyzeRankedWar();
        if (!war || !war.active) return;

        const channel = await client.channels.fetch(ALERT_CHANNEL_ID);
        if (!channel || botState !== "running") return;

        const now = Math.floor(Date.now() / 1000);
        if (war.warInfo && war.warInfo.start > now) return;

        const easyTargets = war.targets.filter((t) => t.ff !== null && t.ff <= MAX_EASY_FF);

        if (!alertedWarStarted.has(war.warId)) {
          alertedWarStarted.add(war.warId);
          const topEasy = easyTargets
            .slice(0, 10)
            .map(
              (t) =>
                `• **[${t.name} [${t.id}]](https://www.torn.com/profiles.php?XID=${t.id})** — FF: **${t.ff.toFixed(2)}** | Est: \`${t.bsHuman}\` (${t.state})`
            )
            .join("\n");

          await channel.send(
            `⚔️ **RANKED WAR STARTED vs ${war.enemyName}!**\n` +
              `🎯 **Easy Targets (FF <= ${MAX_EASY_FF}):**\n` +
              (topEasy || "*No targets under FF threshold found yet.*")
          );
        }

        for (const t of easyTargets) {
          const profileLink = `[${t.name} [${t.id}]](https://www.torn.com/profiles.php?XID=${t.id})`;
          const attackLink = `[ATTACK](https://www.torn.com/loader.php?sid=attack&user2ID=${t.id})`;
          const landingKey = `${war.warId}-${t.id}-land`;
          const hospKey = `${war.warId}-${t.id}-hosp`;

          if (t.state === "Okay" && !alertedLanding.has(landingKey)) {
            alertedLanding.add(landingKey);
            alertedDischarge.delete(hospKey);
            await channel.send(
              `🎯 **EASY TARGET LANDED / READY!** ${profileLink} (Lvl ${t.level}) — FF: **${t.ff.toFixed(2)}** | Est: \`${t.bsHuman}\` — ${attackLink}`
            );
          }

          if (t.state === "Hospital" && t.desc && !alertedDischarge.has(hospKey)) {
            const secLeft = parseHospSeconds(t.desc);
            if (secLeft > 0 && secLeft <= HOSPITAL_ALERT_SECONDS) {
              alertedDischarge.add(hospKey);
              alertedLanding.delete(landingKey);
              await channel.send(
                `🏥 **TARGET DISCHARGE IN ${fmtTime(secLeft)}!** ${profileLink} (Lvl ${t.level}) — FF: **${t.ff.toFixed(2)}** | Est: \`${t.bsHuman}\` — *${t.desc}* — ${attackLink}`
              );
            }
          }
        }
      } catch (err) {
        console.error("War target monitor error:", err.message);
      }
    }, 45 * 1000)
  );

  // Raffle monitor (Cash paused pending Torn vault check + ALL ARMORY DEPOSIT active)
  monitorIntervals.push(
    setInterval(async () => {
      if (botState !== "running" || !client?.isReady() || !RAFFLE_CHANNEL_ID) return;
      try {
        const raffle = loadRaffle();
        const [fundsRes, armoryNewsRes] = await Promise.all([
          ENABLE_CASH_RAFFLE_MONITOR
            ? fetchV1(`faction/?selections=fundsnews&from=${raffle.lastScanTimestamp}`)
            : Promise.resolve({}),
          fetchV1(`faction/?selections=armorynews&from=${raffle.lastScanTimestamp}`),
        ]);

        const channel = await client.channels.fetch(RAFFLE_CHANNEL_ID).catch(() => null);
        let changed = false;
        let maxTs = raffle.lastScanTimestamp;

        if (ENABLE_CASH_RAFFLE_MONITOR) {
          for (const [newsId, entry] of Object.entries(fundsRes?.fundsnews || {})) {
            const keyId = `fund_${newsId}`;
            if (raffle.processedNewsIds.includes(keyId)) continue;
            const ts = Number(entry.timestamp || 0);
            if (ts > maxTs) maxTs = ts;

            const clean = stripHtml(entry.news);
            const actor = parseNewsActor(entry.news);
            const moneyMatch = clean.match(/donated\s+\$([\d,]+)\s+to the faction/i);

            if (actor && moneyMatch) {
              const amount = parseInt(moneyMatch[1].replace(/,/g, ""), 10);
              if (amount > 0) {
                const { player, earnedPoints } = creditRaffleValue(raffle, actor.id, actor.name, amount);
                raffle.processedNewsIds.push(keyId);
                changed = true;

                if (channel && botState === "running") {
                  const rankInfo = convertRafRank(player.points);
                  const statusTxt =
                    earnedPoints > 0
                      ? `earned **+${earnedPoints} raf point(s)**! (Total: **${player.points} pts** · ${rankInfo.badge} | Pending: **$${player.pendingCash.toLocaleString()}**)`
                      : `accumulated **$${player.pendingCash.toLocaleString()} / $200,000** toward the next raf point! (Total: **${player.points} pts** · ${rankInfo.badge})`;
                  await channel.send(
                    await translateToEnglish(
                      `🎟️ **Raffle (Cash):** **${player.name} [${actor.id}]** donated **$${amount.toLocaleString()}** and ${statusTxt}`
                    )
                  );
                }
              }
            }
          }
        }

        for (const [newsId, entry] of Object.entries(armoryNewsRes?.armorynews || {})) {
          const keyId = `armory_${newsId}`;
          if (raffle.processedNewsIds.includes(keyId)) continue;
          const ts = Number(entry.timestamp || 0);
          if (ts > maxTs) maxTs = ts;

          const clean = stripHtml(entry.news);
          const actor = parseNewsActor(entry.news);

          // Matches faction armory news: "Sir_Donavat deposited 1x Xanax" / "Ryu_Shin_ deposited 200x Pepper Spray"
          const itemMatch = clean.match(
            /(?:deposited|donated|added|placed|put)\s+(\d+)\s*x?\s+(.+?)(?:\s+(?:into|to)\s+.+?'s\s+armory)?$/i
          );

          if (actor && itemMatch) {
            const qty = parseInt(itemMatch[1], 10);
            const itemName = itemMatch[2].trim();
            const unitPrice = await getMarketLowestPrice(null, itemName);
            const totalItemValue = unitPrice * qty;

            raffle.processedNewsIds.push(keyId);
            changed = true;

            if (totalItemValue > 0) {
              const { player, earnedPoints } = creditRaffleValue(
                raffle,
                actor.id,
                actor.name,
                totalItemValue
              );
              if (channel && botState === "running") {
                const rankInfo = convertRafRank(player.points);
                const statusTxt =
                  earnedPoints > 0
                    ? `earned **+${earnedPoints} raf point(s)**! (Total: **${player.points} pts** · ${rankInfo.badge} | Pending: **$${player.pendingCash.toLocaleString()}**)`
                    : `accumulated **$${player.pendingCash.toLocaleString()} / $200,000** toward the next raf point! (Total: **${player.points} pts** · ${rankInfo.badge})`;
                await channel.send(
                  await translateToEnglish(
                    `📦 **Raffle (All Armory Deposit):** **${player.name} [${actor.id}]** deposited **${qty}x ${itemName}** (~$${totalItemValue.toLocaleString()}) and ${statusTxt}`
                  )
                );
              }
            } else {
              console.log(`[Raffle Armory] Could not price "${itemName}" (qty ${qty}) for ${actor.name} [${actor.id}]`);
            }
          } else if (actor && /armory/i.test(clean)) {
            console.log(`[Raffle Armory] Unmatched armory log: "${clean}"`);
          }
        }

        if (changed || maxTs > raffle.lastScanTimestamp) {
          raffle.lastScanTimestamp = maxTs;
          saveRaffle(raffle);
        }
      } catch (err) {
        console.error("Raffle monitor error:", err.message);
      }
    }, 60 * 1000)
  );
}

function collectHandlers(membersMap, links, posKeywords, roleSet) {
  const matchedIds = new Set();
  for (const [tornId, m] of Object.entries(membersMap)) {
    const idStr = String(tornId);
    const pos = (m.position || "").toLowerCase();
    const regRole = (links[idStr]?.role || "").toLowerCase();
    const isLeadership =
      LEADERSHIP_POSITIONS.some((k) => pos === k || pos.includes("leader")) ||
      LEADERSHIP_ROLES.has(regRole);
    if (isLeadership || posKeywords.some((k) => pos.includes(k)) || roleSet.has(regRole)) {
      matchedIds.add(idStr);
    }
  }
  for (const [tornId, info] of Object.entries(links)) {
    const regRole = (info.role || "").toLowerCase();
    if (LEADERSHIP_ROLES.has(regRole) || roleSet.has(regRole)) {
      matchedIds.add(String(tornId));
    }
  }
  return matchedIds;
}

async function handleFactionPetition(message, category, requestType, details) {
  const data = await fetchV1("faction/?selections=basic");
  if (data.error) return message.reply(`API Error: ${data.error.error}`);

  const links = loadLinks();
  const membersMap = data.members || {};
  const isArmory = category === "armory";
  const handlerIds = isArmory
    ? collectHandlers(membersMap, links, ARMORY_POSITIONS, ARMORY_ROLES)
    : collectHandlers(membersMap, links, BANKER_POSITIONS, BANKER_ROLES);

  if (handlerIds.size === 0) {
    return message.reply(
      `⚠️ No faction members currently hold a ${category} or Leadership role in Torn or registered via \`!link\`.`
    );
  }

  const pings = [];
  const statusLines = [];
  for (const tornId of handlerIds) {
    const m = membersMap[tornId];
    const linkInfo = links[tornId];
    const status = m?.last_action?.status || "Offline";
    const icon = status === "Online" ? "🟢" : status === "Idle" ? "🟡" : "⚫";
    const name = m?.name || linkInfo?.tornName || `ID ${tornId}`;
    const roleLabel = linkInfo?.role
      ? `${m?.position || "Member"} • role: \`${formatRoleLabel(linkInfo.role)}\``
      : m?.position || "Member";
    if (linkInfo?.discordId) pings.push(`<@${linkInfo.discordId}>`);
    statusLines.push(`${icon} **${name} [${tornId}]** — *${roleLabel}* (${status})`);
  }

  const embed = new EmbedBuilder()
    .setTitle(`${isArmory ? "🏛️" : "💸"} Faction ${requestType} Request`)
    .setDescription(
      `**Requested by:** ${message.author} (in <#${message.channel.id}>)\n` +
        `**Details:** ${details}\n\n` +
        `**${isArmory ? "Armory & Leadership" : "Bankers & Leadership"}:**\n${statusLines.join("\n")}`
    )
    .setColor(isArmory ? 0xe67e22 : 0x2ecc71);

  const configuredChannelId = isArmory ? ARMORY_CHANNEL_ID || BANKER_CHANNEL_ID : BANKER_CHANNEL_ID;
  let targetChannel = message.channel;
  let routedToDedicated = false;
  if (configuredChannelId) {
    try {
      const ch = await client.channels.fetch(configuredChannelId);
      if (ch) {
        targetChannel = ch;
        routedToDedicated = true;
      }
    } catch {}
  }

  await targetChannel.send({
    content: `🔔 ${pings.length ? pings.join(" ") : ""} — **${requestType}** requested!`,
    embeds: [embed],
  });

  if (routedToDedicated && targetChannel.id !== message.channel.id) {
    return message.reply(`📨 **${requestType}** request sent to <#${targetChannel.id}>!`);
  }
}

function buildHelpEmbed(sector) {
  const s = (sector || "").toLowerCase();
  if (s === "bal" || s === "balance" || s === "bank" || s === "banking" || s === "armory") {
    return new EmbedBuilder()
      .setTitle("💸 Help — Balance, Banking & Armory")
      .setDescription(
        "• `!link <torn_id>` — Links your Torn ID.\n" +
          "• `!link <torn_id>_<role>` — Links ID & role (`_leader`, `_banker`, `_armory`).\n" +
          "• `!withdraw [details]` — Withdrawal request.\n" +
          "• `!bal [details]` — Balance check / payout.\n" +
          "• `!armory [items]` — Armory request."
      )
      .setColor(0x2ecc71);
  }
  if (s === "war" || s === "wars" || s === "targets") {
    return new EmbedBuilder()
      .setTitle("⚔️ Help — Ranked War & Targets")
      .setDescription("• `!war` — Enemy members sorted by lowest FF.\n• `!targets` — Only `Okay` targets.")
      .setColor(0xe74c3c);
  }
  if (s === "oc" || s === "ocs") {
    return new EmbedBuilder()
      .setTitle("🕵️ Help — OC 2.0")
      .setDescription("• `!oc` — Active OCs (shows CPR% & W%).\n• `!ocfree` — Available members.\n• `!ocstats` — Win rate & respect.")
      .setColor(0xe8973f);
  }
  return new EmbedBuilder()
    .setTitle("🤖 Doony — Command Sectors")
    .setDescription("• `!help-bal` • `!help-war` • `!help-oc` • `!raffle` • `!raftab` • `!myraf` • `!chain` • `!fac` • `!torn <id>`")
    .setColor(0x9b59b6);
}

function createDiscordClient() {
  const c = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.DirectMessages,
    ],
  });

  c.once("clientReady", async () => {
    await loadRoleWeights();
    lastActivityAt = new Date().toISOString();
    console.log(`[Doony] Logged in as ${c.user.tag}`);
    if (botState === "running") startMonitors();
  });

  c.on("messageCreate", async (message) => {
    if (botState !== "running") return;
    if (message.author.bot) return;
    const content = message.content.trim();
    if (!content.startsWith("!") && !content.startsWith("/")) return;

    lastActivityAt = new Date().toISOString();
    const args = content.slice(1).split(/\s+/);
    const rawFirst = args[0].toLowerCase();

    if (rawFirst === "help" || rawFirst.startsWith("help-") || rawFirst.startsWith("help_")) {
      let sector = "";
      if (rawFirst.startsWith("help-") || rawFirst.startsWith("help_")) sector = rawFirst.slice(5);
      else if (args[1]) sector = args[1].replace(/^[-_]+/, "");
      return message.reply({ embeds: [buildHelpEmbed(sector)] });
    }

    const cmd = rawFirst;

    if (cmd === "link") {
      const match = (args[1] || "").match(/^(\d+)(?:_([a-zA-Z0-9_-]+))?$/);
      if (!match) return message.reply("Usage: `!link <torn_id>` or `!link <torn_id>_<role>`");
      const tornId = match[1];
      const role = match[2] ? match[2].toLowerCase() : null;
      const links = loadLinks();
      const existing = links[tornId] || { discordId: null, role: null, tornName: null };
      let resolvedName = existing.tornName || message.member?.displayName || message.author.username;
      try {
        const userData = await fetchV1(`user/${tornId}?selections=basic`);
        if (userData && !userData.error && userData.name) resolvedName = userData.name;
      } catch {}
      const finalRole = role !== null ? role : existing.role;
      links[tornId] = { discordId: message.author.id, role: finalRole, tornName: resolvedName };
      saveLinks(links);
      const displayTag = finalRole ? `**${resolvedName} - ${formatRoleLabel(finalRole)}**` : `**${resolvedName}**`;
      return message.reply(`✅ Linked Torn ID **[${tornId}]** to ${displayTag}!`);
    }

    if (cmd === "withdrawal" || cmd === "withdraw") {
      return handleFactionPetition(message, "bank", "Withdrawal", args.slice(1).join(" ") || "No amount specified");
    }
    if (cmd === "balance" || cmd === "bal") {
      return handleFactionPetition(message, "bank", "Balance", args.slice(1).join(" ") || "Balance check / payout request");
    }
    if (cmd === "armory" || cmd === "armoryreq") {
      return handleFactionPetition(message, "armory", "Armory", args.slice(1).join(" ") || "Armory item / restock request");
    }

    if (cmd === "raftab") {
      const raffle = loadRaffle();
      const ranked = Object.entries(raffle.players)
        .map(([id, p]) => ({ id, ...p }))
        .filter((p) => (p.points || 0) > 0 || (p.pendingCash || 0) > 0)
        .sort((a, b) => (b.points || 0) - (a.points || 0) || (b.pendingCash || 0) - (a.pendingCash || 0));

      const lines = ranked.length
        ? ranked.slice(0, 25).map((p, idx) => {
            const medal = idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : `**#${idx + 1}**`;
            const rankInfo = convertRafRank(p.points || 0);
            return `${medal} **${p.name} [${p.id}]** — **${p.points || 0} raf pts** · ${rankInfo.badge}`;
          })
        : ["*No raffle participants recorded yet.*"];

      const embed = new EmbedBuilder()
        .setTitle("🏆 Raffle Rank Tab")
        .setDescription(
          `**Rank Converter:** \`1–9 pts\` = Bronze · \`10 pts\` = Silver · \`10 Silver\` = 1 Gold · \`10 Gold\` = 1 Platinum\n\n` +
            lines.join("\n")
        )
        .setColor(0xf59e0b);
      return message.reply({ embeds: [embed] });
    }

    if (cmd === "myraf" || cmd === "rafpoints") {
      const raffle = loadRaffle();
      const links = loadLinks();

      let matchedEntry = null;
      for (const [tornId, info] of Object.entries(links)) {
        if (info?.discordId === message.author.id) {
          const p = raffle.players[String(tornId)];
          matchedEntry = p
            ? { id: String(tornId), ...p }
            : {
                id: String(tornId),
                name: info.tornName || message.member?.displayName || message.author.username,
                points: 0,
                pendingCash: 0,
                totalDonatedValue: 0,
              };
          break;
        }
      }

      if (!matchedEntry) {
        const byNick = Object.entries(raffle.players).find(
          ([, p]) =>
            (p.name || "").toLowerCase() ===
            (message.member?.displayName || message.author.username).toLowerCase()
        );
        if (byNick) {
          matchedEntry = { id: byNick[0], ...byNick[1] };
        }
      }

      const pts = matchedEntry?.points || 0;
      const pending = matchedEntry?.pendingCash || 0;
      const rankInfo = convertRafRank(pts);

      const privateEmbed = new EmbedBuilder()
        .setTitle("🔒 Your Private Raffle Points & Rank")
        .setDescription(
          `**Player:** ${matchedEntry ? `${matchedEntry.name} [${matchedEntry.id}]` : message.author.username}\n` +
            `**Raf Points:** **${pts} pt(s)**\n` +
            `**Current Rank:** ${rankInfo.summary}\n` +
            `**Pending Toward Next Pt:** $${pending.toLocaleString()} / $200,000\n\n` +
            `*Scale: 1–9 pts = Bronze | 10 pts = Silver | 10 Silver = 1 Gold | 10 Gold = 1 Platinum*`
        )
        .setColor(0x3b82f6);

      try {
        await message.author.send({ embeds: [privateEmbed] });
        if (message.guild) {
          return message.reply("🔒 Sent your **Raf Points & Rank** privately in your DMs!");
        }
      } catch {
        return message.reply(
          "⚠️ I couldn't send you a DM. Please enable **Direct Messages from server members** and try again."
        );
      }
    }

    if (cmd === "raffle") {
      const raffle = loadRaffle();
      const entries = Object.entries(raffle.players)
        .map(([id, p]) => ({ id, ...p }))
        .filter((p) => p.points > 0 || p.pendingCash > 0)
        .sort((a, b) => b.points - a.points || b.pendingCash - a.pendingCash);

      const totalPoints = entries.reduce((sum, p) => sum + (p.points || 0), 0);
      const xanaxPot = Math.floor(totalPoints / 10);

      const lines = entries.length
        ? entries
            .map((p) => {
              const rankInfo = convertRafRank(p.points || 0);
              return `• **${p.name} [${p.id}]** — **${p.points} raf pt(s)** · ${rankInfo.badge} *(pending: $${(p.pendingCash || 0).toLocaleString()} / $200,000)*`;
            })
            .join("\n")
        : "*No donations recorded yet.*";

      const embed = new EmbedBuilder()
        .setTitle("🎟️ Faction Xanax Raffle")
        .setDescription(
          `**Total Raf Points:** ${totalPoints} (minimum: 5)\n` +
            `**Current Pot:** **${xanaxPot} Xanax** *(+1 Xanax per 10 pts)*\n\n` +
            lines
        )
        .setColor(0xf1c40f);
      return message.reply({ embeds: [embed] });
    }

    if (cmd === "raffle-draw") {
      const raffle = loadRaffle();
      const pool = [];
      for (const [id, p] of Object.entries(raffle.players)) {
        for (let i = 0; i < (p.points || 0); i++) {
          pool.push({ id, name: p.name, points: p.points });
        }
      }
      if (pool.length < 5) {
        return message.reply(`⚠️ Minimum of **5 raf points** required to draw (current: **${pool.length}**).`);
      }
      const winner = pool[Math.floor(Math.random() * pool.length)];
      const xanaxPot = Math.floor(pool.length / 10);
      return message.reply(
        `🎉 **RAFFLE WINNER:** **${winner.name} [${winner.id}]** (${winner.points} of ${pool.length} raf points) — Prize: **${xanaxPot} Xanax**!`
      );
    }

    if (cmd === "raffle-reset") {
      const raffle = loadRaffle();
      raffle.players = {};
      saveRaffle(raffle);
      return message.reply("🔄 Raffle leaderboard has been reset!");
    }

    if (cmd === "war" || cmd === "targets") {
      const onlyOkay = cmd === "targets" || ["okay", "targets"].includes(args[1]?.toLowerCase());
      const cacheKey = `war:${onlyOkay ? "okay" : "all"}`;
      const cachedEmbed = getCached(cacheKey);
      if (cachedEmbed) return message.reply({ embeds: [cachedEmbed] });

      try {
        const war = await analyzeRankedWar();
        if (!war.active) return message.reply("🕊️ No active or scheduled Ranked War found right now.");
        const now = Math.floor(Date.now() / 1000);
        const statusBanner =
          war.warInfo.start > now
            ? `⏳ Starts in **${fmtTime(war.warInfo.start - now)}**`
            : `⚔️ Score: **${war.myScore.toLocaleString()}** vs **${war.enemyScore.toLocaleString()}** (Target: ${war.warInfo.target.toLocaleString()})`;

        let list = onlyOkay ? war.targets.filter((t) => t.state === "Okay") : war.targets;
        if (list.length === 0) return message.reply(`No enemy members currently **Okay** in **${war.enemyName}**.`);

        const lines = list.slice(0, 30).map((t) => {
          const icon = t.state === "Okay" ? "🟢" : t.state === "Hospital" ? "🏥" : t.state === "Traveling" || t.state === "Abroad" ? "✈️" : "🔴";
          const ffStr = t.ff !== null ? `**${t.ff.toFixed(2)}**` : "`?`";
          const hospTimer = t.state === "Hospital" && t.desc ? ` *(${t.desc.replace("In hospital for ", "")})*` : "";
          return `${icon} **[${t.name} [${t.id}]](https://www.torn.com/profiles.php?XID=${t.id})** (Lvl ${t.level}) — FF: ${ffStr} | Est: \`${t.bsHuman}\`${hospTimer}`;
        });

        const embed = new EmbedBuilder()
          .setTitle(`⚔️ Ranked War vs ${war.enemyName} [${war.enemyId}]`)
          .setDescription(`${statusBanner}\n\n${lines.join("\n")}`)
          .setColor(onlyOkay ? 0x2ecc71 : 0xe74c3c);
        setCached(cacheKey, embed);
        return message.reply({ embeds: [embed] });
      } catch (err) {
        return message.reply(`Ranked War Error: ${err.message}`);
      }
    }

    if (cmd === "oc") {
      try {
        const { activeOCs, stuckOCs, freeMembers, freeRecruits, recruitingByDiff, now } = await analyzeFactionOCs();
        if (!activeOCs.length) return message.reply("No active Organised Crimes 2.0 found.");
        const openSlotsCount = activeOCs.reduce((acc, oc) => acc + oc.slots.filter((s) => !s.uid).length, 0);
        const diffText = Object.keys(recruitingByDiff).sort((a, b) => Number(a) - Number(b)).map((d) => `D${d}: ${recruitingByDiff[d]}`).join(" · ") || "None";

        const ocBlocks = activeOCs.slice(0, 8).map((oc) => {
          const badge = stuckOCs.some((s) => s.id === oc.id) ? "🚨 STUCK" : oc.phase === "ready" ? "✅ READY" : oc.phase === "planning" ? "⏳ PLANNING" : "🔍 RECRUITING";
          const timer = oc.executesAt ? `Executes in **${fmtTime(oc.executesAt - now)}**` : oc.timeLeft > 0 ? `~${fmtTime(oc.timeLeft)} left` : `${oc.slots.filter((s) => !s.uid).length} open slot(s)`;

          const slotLines = oc.slots.map((s) => {
            const cprStr = s.cpr !== null ? `${s.cpr}%` : "?%";
            const wStr = s.weight !== null ? `${Math.round(s.weight)}%` : "?%";
            const isRisky = s.uid && s.cpr !== null && s.cpr < CPR_WARN && (s.weight ?? 0) >= WEIGHT_HIGH;
            const itemFlag =
              s.itemStatus === "armory"
                ? " 📦 *(Armory)*"
                : s.itemStatus === "missing"
                ? " ❌ *(No item)*"
                : "";
            return `• \`${s.role}\`: **${s.name}** — CPR: **${cprStr}** | W: **${wStr}**${isRisky ? " ⚠️" : ""}${itemFlag}`;
          }).join("\n");

          return `**${oc.name}** (D${oc.difficulty}) [${badge}] — ${timer}\n${slotLines}`;
        });

        const embed = new EmbedBuilder()
          .setTitle("⚔ Faction OC 2.0 Dashboard")
          .setDescription(`**Active:** ${activeOCs.length} | **Open Slots:** ${openSlotsCount} | **Stuck:** ${stuckOCs.length} | **Free:** ${freeMembers.length} (+${freeRecruits.length} recruits)\n**Recruiting:** ${diffText}\n\n${ocBlocks.join("\n\n")}`)
          .setColor(stuckOCs.length > 0 ? 0xe74c3c : 0xe8973f);
        return message.reply({ embeds: [embed] });
      } catch (err) {
        return message.reply(`OC 2.0 Error: ${err.message}`);
      }
    }

    if (cmd === "ocfree") {
      try {
        const { freeMembers, freeRecruits, now } = await analyzeFactionOCs();
        const memberLines = freeMembers.map((m) => `• **${m.name}** (${m.status}) — ${m.lastOc ? `Last OC: *${m.lastOc.name}* (${fmtTime(now - m.lastOc.executed_at)} ago)` : "*No OC record*"}`);
        const recruitLines = freeRecruits.map((r) => `• ${r.name} *(Recruit — ineligible)*`);
        const embed = new EmbedBuilder()
          .setTitle(`👥 Available Members for OC (${freeMembers.length})`)
          .setDescription((memberLines.length ? memberLines.join("\n") : "All eligible members are in an OC!") + (recruitLines.length ? `\n\n**🚧 Recruits (${recruitLines.length}):**\n${recruitLines.join("\n")}` : ""))
          .setColor(0x5cbf7f);
        return message.reply({ embeds: [embed] });
      } catch (err) {
        return message.reply(`OC 2.0 Error: ${err.message}`);
      }
    }

    if (cmd === "ocstats") {
      try {
        const { crimes } = await analyzeFactionOCs();
        const completed = crimes.filter((oc) => ["successful", "success", "failure", "failed", "expired"].includes((oc.status || "").toLowerCase()));
        if (!completed.length) return message.reply("No completed OC history found yet.");
        let succ = 0, fail = 0, exp = 0, totalRespect = 0;
        for (const oc of completed) {
          const st = (oc.status || "").toLowerCase();
          if (st.startsWith("suc")) { succ++; totalRespect += Number(oc.rewards?.respect || 0); }
          else if (st.startsWith("fail")) fail++;
          else exp++;
        }
        const rate = succ + fail > 0 ? Math.round((succ / (succ + fail)) * 100) : 0;
        return message.reply(`📊 **OC Stats (${completed.length}):** Win rate **${rate}%** (${succ}W / ${fail}L / ${exp}E) | Respect: ⭐ **${totalRespect.toLocaleString()}**`);
      } catch (err) {
        return message.reply(`OC 2.0 Error: ${err.message}`);
      }
    }

    if (cmd === "chain") {
      const data = await fetchV1("faction/?selections=chain");
      if (data.error) return message.reply(`API Error: ${data.error.error}`);
      const c = data.chain;
      if (!c || c.current === 0) return message.reply("No active chain at the moment.");
      return message.reply(`⛓️ **Chain:** ${c.current}/${c.max} | Multiplier: **${c.modifier}x** | Time left: **${c.timeout}s**`);
    }

    if (cmd === "fac") {
      const cachedText = getCached("fac:summary");
      if (cachedText) return message.reply(cachedText);
      const data = await fetchV1("faction/?selections=basic");
      if (data.error) return message.reply(`API Error: ${data.error.error}`);
      const members = Object.values(data.members || {});
      const online = members.filter((m) => m.last_action?.status === "Online").length;
      const hospital = members.filter((m) => m.status?.state === "Hospital").length;
      const traveling = members.filter((m) => m.status?.state === "Traveling").length;
      const replyText = `🏛️ **${data.name}** | Respect: **${data.respect.toLocaleString()}** | Members: **${members.length}** (🟢 ${online} online | 🏥 ${hospital} hospital | ✈️ ${traveling} traveling)`;
      setCached("fac:summary", replyText);
      return message.reply(replyText);
    }

    if (cmd === "torn") {
      const userId = args[1] || "";
      const cacheKey = `torn:${userId}`;
      const cachedText = getCached(cacheKey);
      if (cachedText) return message.reply(cachedText);
      const data = await fetchV1(`user/${userId}?selections=basic`);
      if (data.error) return message.reply(`API Error: ${data.error.error}`);
      const replyText = `**${data.name} [${data.player_id}]** — Level ${data.level} | Status: ${data.status?.description || "N/A"}`;
      setCached(cacheKey, replyText);
      return message.reply(replyText);
    }
  });

  return c;
}

async function applyBotState(targetState) {
  botState = targetState;
  lastActivityAt = new Date().toISOString();

  if (targetState === "running") {
    if (!client) {
      client = createDiscordClient();
      await client.login(process.env.DISCORD_TOKEN);
    }
    startMonitors();
    return "Doony ONLINE (running).";
  }

  if (targetState === "paused") {
    clearMonitors();
    return "Doony PAUSED (commands and alerts suspended).";
  }

  if (targetState === "stopped") {
    clearMonitors();
    if (client) {
      await client.destroy();
      client = null;
    }
    return "Doony STOPPED (offline on Discord; web panel active).";
  }
}

async function sendWebhook(content) {
  if (!EBAH_GENERAL_WEBHOOK) {
    throw new Error("EBAH_GENERAL_WEBHOOK is not configured in .env.");
  }
  const res = await fetch(EBAH_GENERAL_WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!res.ok) throw new Error(`Webhook returned HTTP ${res.status}`);
}

// ─── MOBILE WEB PANEL ──────────────────────────────────────────────────────
const app = express();
app.use(express.json());

app.get("/health", (req, res) => {
  res.status(200).json({ ok: true, state: botState });
});

app.get("/", (req, res) => {
  res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0" />
  <title>Doony Mobile Switch</title>
  <style>
    * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
    body { margin: 0; background: #0f1117; color: #f3f4f6; padding: 18px; display: flex; justify-content: center; }
    .box { width: 100%; max-width: 420px; background: #181b24; border: 1px solid #2a2f3d; border-radius: 16px; padding: 20px; }
    h1 { margin: 0 0 6px; font-size: 20px; }
    .sub { color: #9ca3af; font-size: 13px; margin-bottom: 16px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700; background: #262b38; margin-bottom: 14px; }
    label { display: block; font-size: 12px; color: #cbd5e1; margin-top: 10px; margin-bottom: 4px; }
    input, textarea { width: 100%; padding: 11px 12px; border-radius: 10px; border: 1px solid #30374a; background: #10131a; color: #fff; font-size: 15px; }
    textarea { min-height: 76px; resize: vertical; }
    .grid { display: grid; grid-template-columns: 1fr; gap: 10px; margin-top: 14px; }
    button { width: 100%; padding: 13px; border: none; border-radius: 11px; font-size: 15px; font-weight: 700; cursor: pointer; }
    .on { background: #22c55e; color: #052e16; }
    .pause { background: #eab308; color: #1c1917; }
    .off { background: #ef4444; color: #fff; }
    .report { background: #3b82f6; color: #fff; }
    .help { background: #a855f7; color: #fff; }
    .log { margin-top: 14px; background: #0d0f14; border: 1px solid #252b3b; border-radius: 10px; padding: 12px; font-size: 13px; color: #d1d5db; white-space: pre-wrap; min-height: 54px; }
  </style>
</head>
<body>
  <div class="box">
    <h1>🤖 Doony Switch</h1>
    <div class="sub">Mobile control • No code or tokens exposed</div>
    <div class="badge" id="statusBadge">Status: loading...</div>

    <label for="pin">Maintenance PIN (for On / Pause / Off)</label>
    <input id="pin" type="password" placeholder="Enter PIN" autocomplete="current-password" />

    <div class="grid">
      <button class="on" onclick="setState('running')">Bot on</button>
      <button class="pause" onclick="setState('paused')">Bot pause</button>
      <button class="off" onclick="setState('stopped')">Bot off</button>
    </div>

    <label for="who">Your name / nick</label>
    <input id="who" type="text" placeholder="e.g. OWWS Member" />

    <label for="msg">Bug description / question for Gemmie</label>
    <textarea id="msg" placeholder="e.g. !war command issue or config question..."></textarea>

    <div class="grid">
      <button class="report" onclick="sendReport()">Report issues (ping Luiz in #general)</button>
      <button class="help" onclick="sendHelp()">Help (call Gemmie in OWWS channel)</button>
    </div>

    <div class="log" id="log">Ready.</div>
  </div>

  <script>
    const logEl = document.getElementById("log");
    const badgeEl = document.getElementById("statusBadge");

    async function refreshStatus() {
      try {
        const r = await fetch("/api/status");
        const d = await r.json();
        badgeEl.textContent = "Current status: " + d.state.toUpperCase();
      } catch {
        badgeEl.textContent = "Current status: unavailable";
      }
    }

    async function setState(state) {
      const pin = document.getElementById("pin").value;
      logEl.textContent = "Updating state...";
      const r = await fetch("/api/state", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-pin": pin },
        body: JSON.stringify({ state })
      });
      const d = await r.json();
      logEl.textContent = d.error ? "❌ " + d.error : "✅ " + d.message;
      refreshStatus();
    }

    async function sendReport() {
      const who = document.getElementById("who").value.trim() || "Member";
      const issue = document.getElementById("msg").value.trim();
      if (!issue) return (logEl.textContent = "⚠️ Write the issue before sending.");
      logEl.textContent = "Sending report to #general...";
      const r = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-pin": pin },
        body: JSON.stringify({ who, issue })
      });
      const d = await r.json();
      logEl.textContent = d.error ? "❌ " + d.error : "✅ " + d.message;
    }

    async function sendHelp() {
      const who = document.getElementById("who").value.trim() || "Member";
      const question = document.getElementById("msg").value.trim();
      if (!question) return (logEl.textContent = "⚠️ Write your question before calling Gemmie.");
      logEl.textContent = "Calling Gemmie in the OWWS channel...";
      const r = await fetch("/api/help", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ who, question })
      });
      const d = await r.json();
      logEl.textContent = d.error ? "❌ " + d.error : "✅ " + d.message;
    }

    refreshStatus();
  </script>
</body>
</html>`);
});

app.get("/api/status", (req, res) => {
  res.json({ state: botState, lastActivityAt });
});

app.post("/api/state", async (req, res) => {
  const pin = req.headers["x-pin"];
  if (!pin || pin !== CONTROL_PIN) {
    return res.status(401).json({ error: "Invalid PIN." });
  }
  const { state } = req.body || {};
  if (!["running", "paused", "stopped"].includes(state)) {
    return res.status(400).json({ error: "Invalid state." });
  }
  try {
    const message = await applyBotState(state);
    res.json({ ok: true, state: botState, message });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/report", async (req, res) => {
  const { who, issue } = req.body || {};
  if (!issue) return res.status(400).json({ error: "Empty description." });
  try {
    await sendWebhook(
      `🛠️ **[DOONY ISSUE REPORT]** <@${LUIZ_DISCORD_ID}>\n**By:** ${who || "Member"}\n**Issue:** ${issue}`
    );
    res.json({ ok: true, message: "Report sent to #general in E. B. A. H.'s server!" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/help", async (req, res) => {
  const { who, question } = req.body || {};
  if (!question) return res.status(400).json({ error: "Empty question." });
  try {
    const targetWebhook = process.env.OWWS_HELP_WEBHOOK || EBAH_GENERAL_WEBHOOK;
    if (!targetWebhook) throw new Error("No webhook configured in .env");

    await fetch(targetWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: `[Doony Support — ${who || "Member"}] ${question}` }),
    });
    res.json({ ok: true, message: "Request sent to the specialist in the OWWS channel!" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, async () => {
  console.log(`[Web Switch] Listening on port ${PORT}`);
  try {
    await applyBotState("running");
  } catch (err) {
    console.error("[Doony] Initial start error:", err.message);
  }
});
