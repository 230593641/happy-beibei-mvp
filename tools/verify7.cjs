const { chromium } = require("playwright-core");
const fs = require("fs");

const BASE = "http://127.0.0.1:4311";
const SHOT_DIR = "C:/Users/h/.codex/worktrees/hf-live/shots7";
fs.mkdirSync(SHOT_DIR, { recursive: true });

let failures = 0;
function check(name, ok, extra) {
  if (ok) console.log("PASS " + name);
  else { failures += 1; console.log("FAIL " + name + (extra ? " :: " + String(extra).slice(0, 240) : "")); }
}

async function serverRecordCount(page) {
  return page.evaluate(async () => {
    const response = await fetch("/api/guardian/records", { cache: "no-store" });
    const payload = await response.json();
    return (payload.records || []).length;
  });
}

async function waitReturnHome(page) {
  await page.waitForFunction(() => document.querySelector("#islandBuddyBubble").textContent.includes("贝贝回来啦"), null, { timeout: 60000 });
  await page.waitForTimeout(500);
}

async function travel(page, name) {
  await page.evaluate((place) => window.openIslandFeature(place), name);
  await page.waitForFunction(() => document.querySelector("#islandFeatureDialog").open || document.querySelector("#chatDialog").open, null, { timeout: 60000 });
}

(async () => {
  const browser = await chromium.launch({ channel: "msedge", headless: true, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const consoleErrors = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => consoleErrors.push(String(error)));

  await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector("#islandLoadState.is-ready", { timeout: 120000 });
  check("island-ready", true);
  await page.screenshot({ path: SHOT_DIR + "/0-island.png" });

  await page.waitForSelector("#consentDialog[open]", { timeout: 8000 });
  const startDisabled = await page.evaluate(() => document.querySelector("#consentStart").disabled);
  check("consent-start-disabled-initially", startDisabled === true);
  await page.evaluate(() => { const a = document.querySelector("#consentStudent"); a.checked = true; a.dispatchEvent(new Event("change")); });
  await page.evaluate(() => { const b = document.querySelector("#consentGuardian"); b.checked = true; b.dispatchEvent(new Event("change")); });
  await page.screenshot({ path: SHOT_DIR + "/0a-consent.png" });
  await page.evaluate(() => document.querySelector("#consentStart").click());
  await page.waitForFunction(() => !document.querySelector("#consentDialog").open, null, { timeout: 8000 });
  const consented = await page.evaluate(() => ({ entry: window.__bb.model.entryConsent, ls: localStorage.getItem("\u4E50\u6DA6\u7AE5\u5FC3-\u77E5\u60C5\u540C\u610F-v1") }));
  check("entry-consent-recorded", consented.entry === true && consented.ls === "yes", JSON.stringify(consented));

  const corners = await page.evaluate(() => {
    const visible = (sel) => { const node = document.querySelector(sel); return !!node && node.offsetParent !== null; };
    return { mood: visible("#moodOpen"), restart: visible("#restartOpen") };
  });
  check("corners-visible", corners.mood && corners.restart, JSON.stringify(corners));

  const legacy = await page.evaluate(() => ["#journeySteps", "#greetingOverlay", "#shareDialog", "#comfortDialog", "#videoDialog", "#humDialog", "#generativeArtDialog", "#followupDialog", ".island-art-tools"].filter((sel) => document.querySelector(sel)));
  check("legacy-removed", legacy.length === 0, legacy.join(","));

  await page.evaluate(() => document.querySelector("#moodOpen").click());
  await page.waitForSelector("#moodDialog[open]", { timeout: 5000 });
  await page.evaluate(() => document.querySelector('[data-mood="难过"]').click());
  await page.waitForTimeout(800);
  const moodState = await page.evaluate(() => ({ current: document.querySelector("#moodCurrent").textContent, mood: window.__bb.model.mood, open: document.querySelector("#moodDialog").open }));
  check("pick-mood-weather", moodState.mood === "难过" && moodState.current.includes("难过") && !moodState.open, JSON.stringify(moodState));

  await travel(page, "mood");
  const chatOpened = await page.evaluate(() => ({ chat: document.querySelector("#chatDialog").open, feature: document.querySelector("#islandFeatureDialog").open }));
  check("travel-mood-opens-chat", chatOpened.chat && !chatOpened.feature, JSON.stringify(chatOpened));
  const welcome = await page.evaluate(() => document.querySelector("#chatLog").textContent);
  check("chat-welcome", welcome.includes("乐润童心"), welcome.slice(0, 80));

  const autoConsent = await page.evaluate(() => document.querySelector("#chatConsent").checked);
  check("chat-consent-auto-from-entry", autoConsent === true, "checked=" + autoConsent);
  await page.evaluate(() => { document.querySelector("#chatConsent").checked = false; document.querySelector("#chatInput").value = "今天心里有点下雨"; document.querySelector("#chatSend").click(); });
  await page.waitForTimeout(500);
  const gated = await page.evaluate(() => ({ status: document.querySelector("#chatStatus").textContent, mine: document.querySelectorAll("#chatLog .chat-bubble.me").length }));
  check("chat-consent-gate", gated.mine === 0 && gated.status.length > 0, JSON.stringify(gated));

  await page.evaluate(() => { document.querySelector("#chatConsent").checked = true; document.querySelector("#chatSend").click(); });
  await page.waitForFunction(() => document.querySelectorAll("#chatLog .chat-bubble.bb").length >= 2, null, { timeout: 20000 });
  const chat = await page.evaluate(() => ({ history: window.__bb.model.chatHistory.length, status: document.querySelector("#chatStatus").textContent }));
  check("chat-send-local-reply", chat.history === 2 && chat.status.includes("本页"), JSON.stringify(chat));
  await page.screenshot({ path: SHOT_DIR + "/1-chat.png" });

  await page.evaluate(() => document.querySelector("#chatDialog").close());
  await waitReturnHome(page);

  await travel(page, "music");
  const musicPlace = await page.evaluate(() => {
    const body = document.querySelector("#islandFeatureBody");
    return body.contains(document.querySelector("#musicHousePanel")) && body.contains(document.querySelector("#musicSearchForm"));
  });
  check("music-panel-in-dialog", musicPlace === true);
  await page.waitForFunction(() => document.querySelector("#musicDailyNote").textContent.length > 5, null, { timeout: 25000 });
  const music = await page.evaluate(async () => {
    const r1 = await fetch("/api/music/daily", { cache: "no-store" });
    const p1 = await r1.json().catch(() => ({}));
    const r2 = await fetch("/api/music/search?keywords=" + encodeURIComponent("晴天"), { cache: "no-store" });
    return { dailyStatus: r1.status, dailyOk: p1.ok, query: p1.query, searchStatus: r2.status, note: document.querySelector("#musicDailyNote").textContent };
  });
  check("music-daily-api", music.dailyStatus === 200 && music.dailyOk === true && Boolean(music.query), JSON.stringify(music));
  check("music-search-no-session-gate", music.searchStatus !== 401 && music.searchStatus !== 403, "status=" + music.searchStatus);
  check("music-daily-note-shown", music.note.length > 5, music.note.slice(0, 120));
  await page.screenshot({ path: SHOT_DIR + "/1a-music.png" });
  await page.evaluate(() => document.querySelector("#islandBack").click());
  await page.waitForFunction(() => !document.querySelector("#islandFeatureDialog").open, null, { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector("#musicHousePanel").hidden, null, { timeout: 60000 });
  await waitReturnHome(page);

  await travel(page, "lighthouse");
  const lhPlace = await page.evaluate(() => {
    const body = document.querySelector("#islandFeatureBody");
    const panel = document.querySelector("#lighthousePanel");
    return { inBody: body.contains(panel), hidden: panel.hidden, title: document.querySelector("#islandFeatureTitle").textContent };
  });
  check("lighthouse-panel-in-dialog", lhPlace.inBody && !lhPlace.hidden && lhPlace.title.includes("灯塔"), JSON.stringify(lhPlace));
  await page.waitForFunction(() => !document.querySelector("#lighthouseInsight").hidden, null, { timeout: 30000 });
  const lh = await page.evaluate(() => ({ insight: document.querySelector("#lighthouseInsight").textContent, status: document.querySelector("#lighthouseStatus").textContent }));
  check("lighthouse-auto-analysis", lh.insight.includes("心情线索") && lh.status.length > 0, JSON.stringify(lh));
  await page.screenshot({ path: SHOT_DIR + "/2-lighthouse.png" });

  await page.evaluate(() => document.querySelector("#islandBack").click());
  await page.waitForFunction(() => !document.querySelector("#islandFeatureDialog").open, null, { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector("#lighthousePanel").hidden, null, { timeout: 60000 });
  await waitReturnHome(page);

  const baseline = await serverRecordCount(page);
  await travel(page, "art");
  const art = await page.evaluate(() => {
    const body = document.querySelector("#islandFeatureBody");
    return { inBody: body.contains(document.querySelector("#createZone")), artTools: !!document.querySelector(".island-art-tools"), share: !!document.querySelector("#shareCanvas") };
  });
  check("art-zone-clean", art.inBody && !art.artTools && art.share, JSON.stringify(art));
  await page.evaluate(() => { window.__bb.model.strokes.push({ color: "#7db8b5", points: [[20, 30], [90, 120], [160, 60]] }); document.querySelector("#shareCanvas").click(); });
  await page.waitForFunction(() => { const node = document.querySelector("#drawShareReply"); return node && !node.hidden && node.textContent.length > 4; }, null, { timeout: 30000 });
  const shared = await serverRecordCount(page);
  check("share-draw-to-guardian", shared === baseline + 1, "baseline=" + baseline + " after=" + shared);
  await page.screenshot({ path: SHOT_DIR + "/3-art-share.png" });

  const againShown = await page.evaluate(() => {
    const btn = document.querySelector("#drawShareReply").nextElementSibling;
    return Boolean(btn) && btn.matches(".share-chat-again") && !btn.hidden;
  });
  check("share-chat-again-visible", againShown === true);
  await page.evaluate(() => document.querySelector("#drawShareReply").nextElementSibling.click());
  await page.waitForSelector("#chatDialog[open]", { timeout: 6000 });
  check("share-chat-again-opens-chat", true);
  await page.screenshot({ path: SHOT_DIR + "/3b-chat-again.png" });
  await page.evaluate(() => document.querySelector("#chatDialog").close());
  await page.waitForTimeout(400);

  await page.evaluate(() => document.querySelector("#islandBack").click());
  await page.waitForFunction(() => !document.querySelector("#islandFeatureDialog").open, null, { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector("#panelSource").contains(document.querySelector("#createZone")), null, { timeout: 60000 });
  await waitReturnHome(page);

  await travel(page, "observatory");
  await page.waitForFunction(() => document.querySelector("#guardianStatus").textContent.includes("已读取服务器"), null, { timeout: 30000 });
  const guardian = await page.evaluate(() => ({ inBody: document.querySelector("#islandFeatureBody").contains(document.querySelector("#grownupsView")), rows: document.querySelectorAll("#guardianRecords .guardian-record").length, lockHidden: document.querySelector("#guardianLock").hidden, status: document.querySelector("#guardianStatus").textContent }));
  check("guardian-records-from-server", guardian.inBody && guardian.rows >= 1 && guardian.lockHidden, JSON.stringify(guardian));
  await page.screenshot({ path: SHOT_DIR + "/4-guardian.png" });

  await page.evaluate(() => document.querySelector("#islandBack").click());
  await page.waitForFunction(() => !document.querySelector("#islandFeatureDialog").open, null, { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector("#grownupsView").hidden, null, { timeout: 60000 });
  await waitReturnHome(page);

  await page.evaluate(() => document.querySelector("#restartOpen").click());
  await page.waitForSelector("#restartDialog[open]", { timeout: 5000 });
  await page.evaluate(() => document.querySelector("#restartConfirm").click());
  await page.waitForTimeout(1500);
  const restarted = await page.evaluate(() => ({ mood: window.__bb.model.mood, history: window.__bb.model.chatHistory.length, strokes: window.__bb.model.strokes.length, chatLog: document.querySelector("#chatLog").children.length, moodCurrent: document.querySelector("#moodCurrent").textContent, insightHidden: document.querySelector("#lighthouseInsight").hidden, consent: document.querySelector("#chatConsent").checked, againHidden: [...document.querySelectorAll(".share-chat-again")].every((b) => b.hidden), dailyNote: document.querySelector("#musicDailyNote").textContent }));
  check("restart-clears-state", restarted.mood === "" && restarted.history === 0 && restarted.strokes === 0 && restarted.chatLog === 0 && restarted.moodCurrent.includes("还没有选过") && restarted.insightHidden && restarted.consent === true && restarted.againHidden && restarted.dailyNote === "", JSON.stringify(restarted));
  await page.screenshot({ path: SHOT_DIR + "/5-after-restart.png" });

  console.log("console-errors: " + consoleErrors.length);
  for (const item of consoleErrors.slice(0, 8)) console.log("  " + item.slice(0, 160));
  await browser.close();
  console.log(failures === 0 ? "ALL-GREEN" : "FAILURES=" + failures);
  process.exit(failures === 0 ? 0 : 1);
})().catch((error) => { console.error("SCRIPT-ERROR", error); process.exit(2); });

