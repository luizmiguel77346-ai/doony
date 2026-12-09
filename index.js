require("dotenv").config();
const fs = require("fs");
const path = require("path");
const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const TORN_KEY = process.env.TORN_API_KEY;
const ALERT_CHANNEL_ID = process.env.ALERT_CHANNEL_ID;
const BANKER_CHANNEL_ID = process.env.BANKER_CHANNEL_ID;
const ARMORY_CHANNEL_ID = process.env.ARMORY_CHANNEL_ID;
const LINKS_FILE = path.join(__dirname, "links.json");

// ─── CACHE & WAR & TARGET ALERTS CONFIG ────────────────────────────────────
const CACHE_TTL_MS = 120 * 1000; // 120s cache for read-heavy commands
const apiCache = new Map();

const MAX_EASY_FF = 2.2;
const HOSPITAL_ALERT_SECONDS = 300;

// ─── OC MANAGER CONFIG (ported from Torn OC Manager v3.7.7) ──────────────────
const API_V2 = "https://api.torn.com/v2";
const CPR_WARN = 70;
const CPR_CRIT = 60;
const WEIGHT_HIGH = 25;
const MIN_PER_DIFF = 2;

// Leader e Co-leader herdam automaticamente acesso a Bank e Armory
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
  PluckingTheLotusPetal: { Robber1: 14.03, Hustler: 14.39, Robber2: 23.68, Muscle: 47.9 },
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
    const issues = [];
    const blockers = [];

    for (const sl of slots) {
      const uid = sl.user?.id ? String(sl.user.id) : null;
      const role = sl.position_info?.label || sl.position || "Unknown";
      const cpr = sl.checkpoint_pass_rate ?? null;
      const weight = getWeight(oc.name || "", role);
      const member = uid ? mInfo[uid] : null;
      const progress = sl.user?.progress ?? 100;

      if (uid) assignedIds.add(uid);

      if (!uid) {
        issues.push(`Open: **${role}**`);
      } else {
        if (member && isBlocked(member.status)) {
          issues.push(`🔴 **${member.name}** (${member.status})`);
          blockers.push({ name: member.name, status: member.status, desc: member.description });
        }
        if (cpr !== null && cpr < CPR_WARN) {
          const highRisk = weight !== null && weight >= WEIGHT_HIGH;
          issues.push(
            `${highRisk ? "🚨" : "⚠️"} **${member?.name || uid}** low CPR (**${cpr}%**) in ${role}${
              weight ? ` (${weight.toFixed(0)}% wt)` : ""
            }`
          );
        }
      }

      const req = sl.item_requirement;
      let itemStatus = null;
      if (req) {
        if (!uid) itemStatus = "needed";
        else if (req.is_available) itemStatus = "ok";
        else if (armory[String(req.id)]) {
          itemStatus = "armory";
          issues.push(`🏛 **${member?.name || uid}** needs item loaned from Armory`);
        } else {
          itemStatus = "missing";
          issues.push(`❌ **${member?.name || uid}** MISSING required item!`);
        }
      }

      slotDetails.push({ uid, name: member?.name || (uid ? `#${uid}` : "Open"), role, cpr, weight, progress, itemStatus });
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
      expiredAt: oc.expired_at ?? null,
      slots: slotDetails,
      issues,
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
      lastAction: m.last_action?.timestamp || 0,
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
              bsRaw: item.bs_estimate || 0,
              lastUpdated: item.last_updated || 0,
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
  if (!activeEntry) {
    return { active: false };
  }

  const [warId, warData] = activeEntry;
  const factionIds = Object.keys(warData.factions || {});
  const enemyFacId = factionIds.find((id) => id !== myFacId);

  if (!enemyFacId) {
    return { active: false };
  }

  const enemyFac = await fetchV1(`faction/${enemyFacId}?selections=basic`);
  if (enemyFac.error) throw new Error(enemyFac.error.error);

  const enemyMembers = Object.entries(enemyFac.members || {});
  const enemyIds = enemyMembers.map(([id]) => String(id));
  const ffStats = await fetchFFStats(enemyIds);

  const targets = enemyMembers.map(([id, m]) => {
    const uid = String(id);
    const scouter = ffStats[uid] || { ff: null, bsHuman: "?", bsRaw: 0 };
    const state = m.status?.state || "Unknown";
    const desc = m.status?.description || "";
    const lastAction = m.last_action?.status || "Offline";

    return {
      id: uid,
      name: m.name,
      level: m.level,
      state,
      desc,
      lastAction,
      ff: scouter.ff,
      bsHuman: scouter.bsHuman,
      bsRaw: scouter.bsRaw,
    };
  });

  targets.sort((a, b) => {
    const ffA = a.ff !== null ? a.ff : 999;
    const ffB = b.ff !== null ? b.ff : 999;
    return ffA - ffB;
  });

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

function startMonitors() {
  if (!ALERT_CHANNEL_ID) {
    console.log("WARNING: ALERT_CHANNEL_ID not set in .env. Automatic alerts disabled.");
    return;
  }

  setInterval(async () => {
    try {
      const data = await fetchV1("faction/?selections=chain");
      if (data.error || !data.chain) return;

      const { current, max, timeout, cooldown } = data.chain;
      if (current >= 10 && cooldown === 0 && timeout > 0 && timeout <= 90) {
        const now = Date.now();
        if (now - lastChainAlert > 60 * 1000) {
          lastChainAlert = now;
          const channel = await client.channels.fetch(ALERT_CHANNEL_ID);
          if (channel) {
            await channel.send(
              `🚨 **CHAIN IN DANGER!** Current: **${current}/${max}** — dropping in **${timeout}s**! Someone make a hit now!`
            );
          }
        }
      }
    } catch (err) {
      console.error("Chain monitor error:", err.message);
    }
  }, 30 * 1000);

  setInterval(async () => {
    try {
      const { stuckOCs, readyOCs, recruitingByDiff } = await analyzeFactionOCs();
      const channel = await client.channels.fetch(ALERT_CHANNEL_ID);
      if (!channel) return;

      for (const oc of stuckOCs) {
        if (!alertedStuck.has(oc.id)) {
          alertedStuck.add(oc.id);
          const blockerList = oc.blockers.map((b) => `**${b.name}** (${b.status})`).join(", ");
          await channel.send(
            `🚨 **STUCK OC (D${oc.difficulty}):** **${oc.name}** is 100% planned and ready, but blocked by: ${blockerList}!`
          );
        }
      }

      for (const oc of readyOCs) {
        if (!alertedReady.has(oc.id)) {
          alertedReady.add(oc.id);
          await channel.send(
            `✅ **OC READY (D${oc.difficulty}):** **${oc.name}** has all slots filled and is ready to execute!`
          );
        }
      }

      const lowDiffs = Object.entries(recruitingByDiff).filter(([, count]) => count < MIN_PER_DIFF);
      if (lowDiffs.length > 0 && Date.now() - lastSpawnWarn > 6 * 3600 * 1000) {
        lastSpawnWarn = Date.now();
        const summary = lowDiffs.map(([d, c]) => `D${d} (${c}/${MIN_PER_DIFF})`).join(", ");
        await channel.send(
          `⚠️ **OC Spawn Reminder:** Recruiting OCs below minimum threshold in: **${summary}**. Leadership should spawn more scenarios!`
        );
      }
    } catch (err) {
      console.error("OC 2.0 monitor error:", err.message);
    }
  }, 2 * 60 * 1000);

  setInterval(async () => {
    try {
      const war = await analyzeRankedWar();
      if (!war || !war.active) return;

      const channel = await client.channels.fetch(ALERT_CHANNEL_ID);
      if (!channel) return;

      const now = Math.floor(Date.now() / 1000);
      if (war.warInfo && war.warInfo.start > now) return;

      const easyTargets = war.targets.filter(
        (t) => t.ff !== null && t.ff <= MAX_EASY_FF
      );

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
  }, 45 * 1000);
}

// Reúne responsáveis por Bank ou Armory (incluindo Leader e Co-leader automaticamente)
function collectHandlers(membersMap, links, posKeywords, roleSet) {
  const matchedIds = new Set();

  for (const [tornId, m] of Object.entries(membersMap)) {
    const idStr = String(tornId);
    const pos = (m.position || "").toLowerCase();
    const regRole = (links[idStr]?.role || "").toLowerCase();

    const isLeadership =
      LEADERSHIP_POSITIONS.some((k) => pos === k || pos.includes("leader")) ||
      LEADERSHIP_ROLES.has(regRole);
    const byPos = posKeywords.some((k) => pos.includes(k));
    const byRole = roleSet.has(regRole);

    if (isLeadership || byPos || byRole) {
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
    const hint = isArmory ? "`!link <id>_armory`" : "`!link <id>_banker`";
    return message.reply(
      `⚠️ No faction members currently hold a ${category} or Leadership role in Torn or registered via ${hint}.`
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
      : (m?.position || "Member");

    if (linkInfo?.discordId) pings.push(`<@${linkInfo.discordId}>`);
    statusLines.push(`${icon} **${name} [${tornId}]** — *${roleLabel}* (${status})`);
  }

  const fallbackExample = isArmory ? "`!link <torn_id>_armory`" : "`!link <torn_id>_banker`";
  const pingText =
    pings.length > 0
      ? pings.join(" ")
      : `*(No handlers linked via ${fallbackExample} yet)*`;

  const embed = new EmbedBuilder()
    .setTitle(`${isArmory ? "🏛️" : "💸"} Faction ${requestType} Request`)
    .setDescription(
      `**Requested by:** ${message.author} (in <#${message.channel.id}>)\n` +
        `**Details:** ${details}\n\n` +
        `**${isArmory ? "Armory & Leadership" : "Bankers & Leadership"}:**\n${statusLines.join("\n")}`
    )
    .setColor(isArmory ? 0xe67e22 : 0x2ecc71);

  const configuredChannelId = isArmory
    ? (ARMORY_CHANNEL_ID || BANKER_CHANNEL_ID)
    : BANKER_CHANNEL_ID;

  let targetChannel = message.channel;
  let routedToDedicated = false;
  if (configuredChannelId) {
    try {
      const ch = await client.channels.fetch(configuredChannelId);
      if (ch) {
        targetChannel = ch;
        routedToDedicated = true;
      }
    } catch {
      // Fallback to current channel if channel is unreachable
    }
  }

  await targetChannel.send({
    content: `🔔 ${pingText} — **${requestType}** requested!`,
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
      .setTitle("💸 Help — Balance, Banking & Armory (`!help-bal`)")
      .setDescription(
        "• `!link <torn_id>` — Links your Torn ID to your Discord account.\n" +
          "• `!link <torn_id>_<role>` — Links your ID and registers your role (e.g., `!link 2985450_leader`, `_banker`, `_armory`).\n" +
          "• `!withdraw [details]` *(or `!withdrawal`)* — Sends a withdrawal request to Bankers & Leadership.\n" +
          "• `!bal [details]` *(or `!balance`)* — Requests a balance check or payout.\n" +
          "• `!armory [items]` *(or `!armoryreq`)* — Requests items or restock from Armory Managers & Leadership."
      )
      .setColor(0x2ecc71);
  }

  if (s === "war" || s === "wars" || s === "targets") {
    return new EmbedBuilder()
      .setTitle("⚔️ Help — Ranked War & Targets (`!help-war`)")
      .setDescription(
        "• `!war` — Lists all enemy members in the active Ranked War sorted by lowest Fair Fight (FF), with status, hospital timer, and FF Scouter estimates *(cached 120s)*.\n" +
          "• `!targets` *(or `!war okay`)* — Shows only enemy targets currently `Okay` to hit *(cached 120s)*."
      )
      .setColor(0xe74c3c);
  }

  if (s === "oc" || s === "ocs" || s === "crime" || s === "crimes") {
    return new EmbedBuilder()
      .setTitle("🕵️ Help — OC 2.0 (`!help-oc`)")
      .setDescription(
        "• `!oc` — Shows active OC 2.0 crimes, open slots, stuck OCs, free members, recruits, and counts per difficulty.\n" +
          "• `!ocfree` — Lists free eligible members (sorted longest since last OC) and separates Recruits.\n" +
          "• `!ocstats` — Shows win rate, total respect earned, and results by OC scenario."
      )
      .setColor(0xe8973f);
  }

  if (s === "misc" || s === "chain" || s === "fac" || s === "faction" || s === "player") {
    return new EmbedBuilder()
      .setTitle("⛓️ Help — Chain, Faction & Player (`!help-misc`)")
      .setDescription(
        "• `!chain` — Shows current chain count, multiplier, and time left.\n" +
          "• `!fac` — Quick summary of faction respect, total members, and online/hospital/traveling counts *(cached 120s)*.\n" +
          "• `!torn <id>` — Looks up basic player info by Torn ID *(cached 120s)*."
      )
      .setColor(0x3498db);
  }

  return new EmbedBuilder()
    .setTitle("🤖 Doony — Command Sectors")
    .setDescription(
      "Use a sector command for details:\n" +
        "• `!help-bal` — Balance, linking, withdrawals & armory\n" +
        "• `!help-war` — Ranked War & easy targets\n" +
        "• `!help-oc` — OC 2.0 dashboard, free members & stats\n" +
        "• `!help-misc` — Chain, faction summary & player lookup"
    )
    .setColor(0x9b59b6);
}

client.once("clientReady", async () => {
  await loadRoleWeights();
  console.log(`Logged in as ${client.user.tag} — OC 2.0, Cache & Ranked War Monitors active!`);
  startMonitors();
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;
  const content = message.content.trim();
  if (!content.startsWith("!") && !content.startsWith("/")) return;

  const args = content.slice(1).split(/\s+/);
  const rawFirst = args[0].toLowerCase();

  // Supports !help, !help-bal, !help bal, !help-war, !help war, etc.
  if (rawFirst === "help" || rawFirst.startsWith("help-") || rawFirst.startsWith("help_")) {
    let sector = "";
    if (rawFirst.startsWith("help-") || rawFirst.startsWith("help_")) {
      sector = rawFirst.slice(5);
    } else if (args[1]) {
      sector = args[1].replace(/^[-_]+/, "");
    }
    return message.reply({ embeds: [buildHelpEmbed(sector)] });
  }

  const cmd = rawFirst;

  // !link <torn_id> ou !link <torn_id>_<role> (ex: !link 2985450_leader)
  if (cmd === "link") {
    const rawParam = args[1] || "";
    const match = rawParam.match(/^(\d+)(?:_([a-zA-Z0-9_-]+))?$/);
    if (!match) {
      return message.reply(
        "Usage: `!link <torn_id>` or `!link <torn_id>_<role>` (example: `!link 2985450_leader`)"
      );
    }

    const tornId = match[1];
    const role = match[2] ? match[2].toLowerCase() : null;
    const links = loadLinks();
    const existing = links[tornId] || { discordId: null, role: null, tornName: null };

    let resolvedName = existing.tornName || message.member?.displayName || message.author.username;
    try {
      const userData = await fetchV1(`user/${tornId}?selections=basic`);
      if (userData && !userData.error && userData.name) {
        resolvedName = userData.name;
      }
    } catch {
      // Mantém fallback do nome caso a consulta externa falhe
    }

    const finalRole = role !== null ? role : existing.role;
    links[tornId] = {
      discordId: message.author.id,
      role: finalRole,
      tornName: resolvedName,
    };
    saveLinks(links);

    const displayTag = finalRole
      ? `**${resolvedName} - ${formatRoleLabel(finalRole)}**`
      : `**${resolvedName}**`;

    return message.reply(`✅ Linked Torn ID **[${tornId}]** to ${displayTag}!`);
  }

  if (cmd === "withdrawal" || cmd === "withdraw") {
    const details = args.slice(1).join(" ") || "No amount specified";
    return handleFactionPetition(message, "bank", "Withdrawal", details);
  }

  if (cmd === "balance" || cmd === "bal") {
    const details = args.slice(1).join(" ") || "Balance check / payout request";
    return handleFactionPetition(message, "bank", "Balance", details);
  }

  if (cmd === "armory" || cmd === "armoryreq") {
    const details = args.slice(1).join(" ") || "Armory item / restock request";
    return handleFactionPetition(message, "armory", "Armory", details);
  }

  if (cmd === "war" || cmd === "targets") {
    const onlyOkay =
      cmd === "targets" ||
      args[1]?.toLowerCase() === "okay" ||
      args[1]?.toLowerCase() === "targets";

    const cacheKey = `war:${onlyOkay ? "okay" : "all"}`;
    const cachedEmbed = getCached(cacheKey);
    if (cachedEmbed) {
      return message.reply({ embeds: [cachedEmbed] });
    }

    try {
      const war = await analyzeRankedWar();
      if (!war.active) {
        return message.reply("🕊️ No active or scheduled Ranked War found right now.");
      }

      const now = Math.floor(Date.now() / 1000);
      const isScheduled = war.warInfo.start > now;
      const statusBanner = isScheduled
        ? `⏳ Starts in **${fmtTime(war.warInfo.start - now)}**`
        : `⚔️ Score: **${war.myScore.toLocaleString()}** vs **${war.enemyScore.toLocaleString()}** (Target: ${war.warInfo.target.toLocaleString()})`;

      let list = war.targets;
      if (onlyOkay) {
        list = list.filter((t) => t.state === "Okay");
      }

      if (list.length === 0) {
        return message.reply(`No enemy members currently **Okay** in **${war.enemyName}**.`);
      }

      const lines = list.slice(0, 30).map((t) => {
        const stateIcon =
          t.state === "Okay"
            ? "🟢"
            : t.state === "Hospital"
            ? "🏥"
            : t.state === "Traveling" || t.state === "Abroad"
            ? "✈️"
            : "🔴";

        const ffStr = t.ff !== null ? `**${t.ff.toFixed(2)}**` : "`?`";
        const hospTimer =
          t.state === "Hospital" && t.desc
            ? ` *(${t.desc.replace("In hospital for ", "")})*`
            : "";

        return `${stateIcon} **[${t.name} [${t.id}]](https://www.torn.com/profiles.php?XID=${t.id})** (Lvl ${t.level}) — FF: ${ffStr} | Est: \`${t.bsHuman}\`${hospTimer}`;
      });

      const extraCount = list.length > 30 ? `\n*...and ${list.length - 30} more targets.*` : "";

      const embed = new EmbedBuilder()
        .setTitle(`⚔️ Ranked War vs ${war.enemyName} [${war.enemyId}]`)
        .setDescription(
          `${statusBanner}\n` +
            `**Showing:** ${onlyOkay ? "Available Targets (`Okay` only)" : `All Enemy Members (${war.targets.length})`} — Sorted by lowest FF\n\n` +
            lines.join("\n") +
            extraCount
        )
        .setColor(onlyOkay ? 0x2ecc71 : 0xe74c3c)
        .setFooter({ text: "FF & Estimates via FF Scouter (Proxy: Bot Owner) • Cached 120s" });

      setCached(cacheKey, embed);
      return message.reply({ embeds: [embed] });
    } catch (err) {
      return message.reply(`Ranked War Error: ${err.message}`);
    }
  }

  if (cmd === "oc") {
    try {
      const { activeOCs, stuckOCs, freeMembers, freeRecruits, recruitingByDiff, now } =
        await analyzeFactionOCs();

      if (activeOCs.length === 0) {
        return message.reply("No active Organised Crimes 2.0 found.");
      }

      const openSlotsCount = activeOCs.reduce(
        (acc, oc) => acc + oc.slots.filter((s) => !s.uid).length,
        0
      );
      const diffText =
        Object.keys(recruitingByDiff)
          .sort((a, b) => Number(a) - Number(b))
          .map((d) => `D${d}: ${recruitingByDiff[d]}`)
          .join(" · ") || "None";

      const ocBlocks = activeOCs.slice(0, 8).map((oc) => {
        const badge =
          stuckOCs.some((s) => s.id === oc.id)
            ? "🚨 STUCK"
            : oc.phase === "ready"
            ? "✅ READY"
            : oc.phase === "planning"
            ? "⏳ PLANNING"
            : "🔍 RECRUITING";

        const timer = oc.executesAt
          ? `Executes in **${fmtTime(oc.executesAt - now)}**`
          : oc.timeLeft > 0
          ? `~${fmtTime(oc.timeLeft)} left`
          : `${oc.slots.filter((s) => !s.uid).length} open slot(s)`;

        const slotLines = oc.slots
          .map((s) => {
            const cprStr = s.cpr !== null ? `${s.cpr}%` : "?";
            const wStr = s.weight !== null ? ` (${s.weight.toFixed(0)}% wt)` : "";
            const warn = s.cpr !== null && s.cpr < CPR_WARN && s.uid ? " ⚠️" : "";
            const item =
              s.itemStatus === "missing"
                ? " ❌Item"
                : s.itemStatus === "armory"
                ? " 🏛Armory"
                : "";
            return `• \`${s.role}\`: **${s.name}** — CPR: ${cprStr}${wStr}${warn}${item}`;
          })
          .join("\n");

        return `**${oc.name}** (D${oc.difficulty}) [${badge}] — ${timer}\n${slotLines}`;
      });

      const embed = new EmbedBuilder()
        .setTitle("⚔ Faction OC 2.0 Dashboard")
        .setDescription(
          `**Active:** ${activeOCs.length} | **Open Slots:** ${openSlotsCount} | **Stuck:** ${stuckOCs.length} | **Free Members:** ${freeMembers.length} *(+${freeRecruits.length} recruits)*\n` +
            `**Recruiting / Diff:** ${diffText}\n\n` +
            ocBlocks.join("\n\n")
        )
        .setColor(stuckOCs.length > 0 ? 0xe74c3c : 0xe8973f);

      return message.reply({ embeds: [embed] });
    } catch (err) {
      return message.reply(`OC 2.0 Error: ${err.message}`);
    }
  }

  if (cmd === "ocfree") {
    try {
      const { freeMembers, freeRecruits, now } = await analyzeFactionOCs();

      const memberLines = freeMembers.map((m) => {
        const lastOcStr = m.lastOc
          ? `Last OC: *${m.lastOc.name}* (${fmtTime(now - m.lastOc.executed_at)} ago)`
          : "*No OC record*";
        return `• **${m.name}** (${m.status}) — ${lastOcStr}`;
      });

      const recruitLines = freeRecruits.map((r) => `• ${r.name} *(Recruit — ineligible)*`);

      const embed = new EmbedBuilder()
        .setTitle(`👥 Available Members for OC (${freeMembers.length})`)
        .setDescription(
          (memberLines.length > 0 ? memberLines.join("\n") : "All eligible members are currently in an OC!") +
            (recruitLines.length > 0
              ? `\n\n**🚧 Recruits (${recruitLines.length}):**\n${recruitLines.join("\n")}`
              : "")
        )
        .setColor(0x5cbf7f);

      return message.reply({ embeds: [embed] });
    } catch (err) {
      return message.reply(`OC 2.0 Error: ${err.message}`);
    }
  }

  if (cmd === "ocstats") {
    try {
      const { crimes } = await analyzeFactionOCs();
      const completed = crimes.filter((oc) =>
        ["successful", "success", "failure", "failed", "expired"].includes(
          (oc.status || "").toLowerCase()
        )
      );

      if (completed.length === 0) {
        return message.reply("No completed OC history found yet.");
      }

      let succ = 0,
        fail = 0,
        exp = 0,
        totalRespect = 0;
      const byScenario = {};

      for (const oc of completed) {
        const st = (oc.status || "").toLowerCase();
        const name = oc.name || "Unknown";
        if (!byScenario[name]) byScenario[name] = { s: 0, f: 0, e: 0 };

        if (st.startsWith("suc")) {
          succ++;
          byScenario[name].s++;
          totalRespect += Number(oc.rewards?.respect || 0);
        } else if (st.startsWith("fail")) {
          fail++;
          byScenario[name].f++;
        } else {
          exp++;
          byScenario[name].e++;
        }
      }

      const rate = succ + fail > 0 ? Math.round((succ / (succ + fail)) * 100) : 0;
      const scenLines = Object.entries(byScenario)
        .sort((a, b) => b[1].s + b[1].f - (a[1].s + a[1].f))
        .slice(0, 10)
        .map(([name, c]) => {
          const r = c.s + c.f > 0 ? Math.round((c.s / (c.s + c.f)) * 100) : 0;
          return `• **${name}**: **${r}%** (${c.s}W / ${c.f}L / ${c.e}E)`;
        });

      const embed = new EmbedBuilder()
        .setTitle(`📊 OC Analytics (Last ${completed.length} Completed OCs)`)
        .setDescription(
          `**Overall Win Rate:** **${rate}%** (${succ}W / ${fail}L / ${exp}E)\n` +
            `**Total Respect Earned:** ⭐ **${totalRespect.toLocaleString()}**\n\n` +
            `**By Scenario:**\n${scenLines.join("\n")}`
        )
        .setColor(0xd9b85c);

      return message.reply({ embeds: [embed] });
    } catch (err) {
      return message.reply(`OC 2.0 Error: ${err.message}`);
    }
  }

  if (cmd === "chain") {
    const data = await fetchV1("faction/?selections=chain");
    if (data.error) return message.reply(`API Error: ${data.error.error}`);
    const c = data.chain;
    if (c.current === 0) return message.reply("No active chain at the moment.");
    return message.reply(
      `⛓️ **Chain:** ${c.current}/${c.max} | Multiplier: **${c.modifier}x** | Time left: **${c.timeout}s**`
    );
  }

  if (cmd === "fac") {
    const cachedText = getCached("fac:summary");
    if (cachedText) {
      return message.reply(cachedText);
    }

    const data = await fetchV1("faction/?selections=basic");
    if (data.error) return message.reply(`API Error: ${data.error.error}`);

    const members = Object.values(data.members || {});
    const online = members.filter((m) => m.last_action?.status === "Online").length;
    const hospital = members.filter((m) => m.status?.state === "Hospital").length;
    const traveling = members.filter((m) => m.status?.state === "Traveling").length;

    const replyText =
      `🏛️ **${data.name}** | Respect: **${data.respect.toLocaleString()}** | Members: **${members.length}** (🟢 ${online} online | 🏥 ${hospital} hospital | ✈️ ${traveling} traveling)`;
    setCached("fac:summary", replyText);
    return message.reply(replyText);
  }

  if (cmd === "torn") {
    const userId = args[1] || "";
    const cacheKey = `torn:${userId}`;
    const cachedText = getCached(cacheKey);
    if (cachedText) {
      return message.reply(cachedText);
    }

    const data = await fetchV1(`user/${userId}?selections=basic`);
    if (data.error) return message.reply(`API Error: ${data.error.error}`);

    const replyText =
      `**${data.name} [${data.player_id}]** — Level ${data.level} | Status: ${data.status?.description || "N/A"}`;
    setCached(cacheKey, replyText);
    return message.reply(replyText);
  }
});

client.login(process.env.DISCORD_TOKEN);
