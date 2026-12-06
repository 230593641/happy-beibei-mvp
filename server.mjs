import http from "node:http";
import net from "node:net";
import { createRequire } from "node:module";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL(".", import.meta.url));
const require = createRequire(import.meta.url);
const ncmApi = require("@neteasecloudmusicapienhanced/api");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8" };
const MAX_BODY_BYTES = 24 * 1024;
const feelings = new Set(["轻松", "开心", "平静", "担心", "难过", "生气", "疲惫", "混合", "说不清"]);
const urgentPattern = /(不想活|不想再活|自杀|伤害自己|伤害他人|想死|结束生命|活着没意思|没人需要我|马上会伤害)/i;
const loginAttempts = new Map();
const SESSION_COOKIE = "happy_beibei_session";

function cookieValue(request, name) {
  const cookies = request.headers.cookie || "";
  const item = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}

function validSession(request) {
  if (!process.env.APP_ACCESS_CODE) return true;
  const secret = process.env.SESSION_SECRET;
  const token = cookieValue(request, SESSION_COOKIE);
  const [expiresAt, signature] = token.split(".");
  if (!secret || !expiresAt || !signature || Number(expiresAt) <= Date.now()) return false;
  const expected = createHmac("sha256", secret).update(expiresAt).digest("base64url");
  const left = Buffer.from(signature), right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

function issueSession() {
  const expiresAt = String(Date.now() + 8 * 60 * 60 * 1000);
  const signature = createHmac("sha256", process.env.SESSION_SECRET).update(expiresAt).digest("base64url");
  return `${expiresAt}.${signature}`;
}

function loginRateLimitKey(request) {
  return request.socket.remoteAddress || "unknown";
}

async function loadLocalEnv() {
  try {
    const source = await readFile(resolve(root, ".env"), "utf8");
    for (const rawLine of source.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const separator = line.indexOf("=");
      if (separator < 1) continue;
      const key = line.slice(0, separator).trim(), rawValue = line.slice(separator + 1).trim();
      if (!/^[A-Z][A-Z0-9_]*$/.test(key) || process.env[key] !== undefined) continue;
      process.env[key] = rawValue.replace(/^(['"])(.*)\1$/, "$2");
    }
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY_BYTES) throw Object.assign(new Error("请求内容太长。"), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("请求格式无效。"), { status: 400 }); }
}

function apiBase() {
  return (process.env.ARK_BASE_URL || "https://ark.cn-beijing.volces.com/api/v3").replace(/\/+$/, "");
}

function apiConfigured() {
  return Boolean(process.env.ARK_API_KEY && process.env.ARK_CHAT_MODEL);
}

async function fetchJson(url, options, timeoutMs = 30000) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  const body = await response.text();
  if (!response.ok) {
    let detail = "";
    try {
      const payload = JSON.parse(body);
      detail = String(payload.error?.message || payload.message || payload.error || "");
    } catch { detail = ""; }
    if (/not activated the model/i.test(detail)) detail = "当前账号尚未开通所选豆包模型；请在火山方舟控制台启用模型，或在本机 .env 切换到已开通的模型 ID。";
    if (process.env.ARK_API_KEY && detail) detail = detail.split(process.env.ARK_API_KEY).join("[已隐藏]");
    const error = new Error(detail ? `上游服务返回 HTTP ${response.status}：${detail.slice(0, 180)}` : `上游服务返回 HTTP ${response.status}`);
    error.status = response.status === 429 ? 429 : 502;
    throw error;
  }
  try { return JSON.parse(body); }
  catch { throw Object.assign(new Error("上游服务返回了无法读取的内容。"), { status: 502 }); }
}

function arkHeaders() {
  return { Authorization: `Bearer ${process.env.ARK_API_KEY}`, "Content-Type": "application/json" };
}

function canBindLoopbackPort(port) {
  return new Promise((resolvePort, reject) => {
    const probe = net.createServer();
    probe.once("error", (error) => {
      if (error.code === "EADDRINUSE") resolvePort(false);
      else reject(error);
    });
    probe.listen(port, "127.0.0.1", () => probe.close((error) => error ? reject(error) : resolvePort(true)));
  });
}

async function startNeteaseApi() {
  const port = Number(process.env.NETEASE_API_PORT) || 3000;
  if (!await canBindLoopbackPort(port)) {
    console.log(`检测到已有网易云 API，复用 127.0.0.1:${port}`);
    return null;
  }
  try {
    // 此项目只使用公开歌曲搜索，不初始化上游的匿名登录凭证。
    const apiApp = await ncmApi.serveNcmApi({ port, host: "127.0.0.1", checkVersion: false });
    const apiServer = apiApp.server;
    if (!apiServer.listening) {
      await new Promise((resolveListening, rejectListening) => {
        const onError = (error) => { apiServer.off("listening", onListening); rejectListening(error); };
        const onListening = () => { apiServer.off("error", onError); resolveListening(); };
        apiServer.once("error", onError); apiServer.once("listening", onListening);
      });
    }
    console.log(`网易云音乐 API 已启动：http://127.0.0.1:${port}`);
    return apiApp;
  } catch (error) {
    console.error(`网易云 API 启动失败：${error.message}`);
    return null;
  }
}

async function completeChat(messages, maxTokens = 240) {
  if (!apiConfigured()) throw Object.assign(new Error("豆包对话服务尚未配置 API Key 和模型 ID。"), { status: 503 });
  const data = await fetchJson(`${apiBase()}/chat/completions`, {
    method: "POST", headers: arkHeaders(),
    body: JSON.stringify({ model: process.env.ARK_CHAT_MODEL, messages, temperature: 0.3, max_tokens: maxTokens })
  }, 45000);
  const reply = data.choices?.[0]?.message?.content;
  if (typeof reply !== "string" || !reply.trim()) throw Object.assign(new Error("豆包没有返回可用内容。"), { status: 502 });
  return reply.trim().slice(0, 1800);
}

function parseJsonReply(text) {
  const candidate = text.match(/\{[\s\S]*\}/)?.[0];
  if (!candidate) return null;
  try { return JSON.parse(candidate); } catch { return null; }
}

async function handleApi(url, request, response) {
  const pathname = url.pathname;
  if (pathname === "/api/session" && request.method === "GET") {
    sendJson(response, 200, { authRequired: Boolean(process.env.APP_ACCESS_CODE), authenticated: validSession(request) });
    return true;
  }
  if (pathname === "/api/session" && request.method === "POST") {
    let body;
    try { body = await readJson(request); }
    catch (error) { sendJson(response, error.status || 400, { error: error.message }); return true; }
    if (!process.env.APP_ACCESS_CODE || !process.env.SESSION_SECRET) { sendJson(response, 503, { error: "线上访问码尚未配置。" }); return true; }
    const key = loginRateLimitKey(request), now = Date.now(), attempts = loginAttempts.get(key) || { count: 0, lockUntil: 0 };
    if (attempts.lockUntil > now) { sendJson(response, 429, { error: "尝试次数过多，请稍后再试。" }); return true; }
    const supplied = Buffer.from(typeof body.code === "string" ? body.code : ""), expected = Buffer.from(process.env.APP_ACCESS_CODE);
    const matches = supplied.length === expected.length && timingSafeEqual(supplied, expected);
    if (!matches) {
      attempts.count += 1;
      if (attempts.count >= 5) { attempts.count = 0; attempts.lockUntil = now + 15 * 60 * 1000; }
      loginAttempts.set(key, attempts);
      sendJson(response, 401, { error: "访问码不正确。" }); return true;
    }
    loginAttempts.delete(key);
    const secure = process.env.NODE_ENV === "production" || request.headers["x-forwarded-proto"] === "https";
    response.setHeader("Set-Cookie", `${SESSION_COOKIE}=${issueSession()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure ? "; Secure" : ""}`);
    sendJson(response, 200, { ok: true });
    return true;
  }

  if (pathname === "/api/health" && request.method === "GET") {
    sendJson(response, 200, {
      ok: true,
      doubaoChatConfigured: apiConfigured(),
      authRequired: Boolean(process.env.APP_ACCESS_CODE),
      neteaseApiBase: process.env.NETEASE_API_BASE || "http://127.0.0.1:3000",
      appointmentMode: "manual-draft",
      familyNotificationMode: "manual-export"
    });
    return true;
  }

  if (!validSession(request)) { sendJson(response, 401, { error: "请先输入学校或监护人提供的访问码。" }); return true; }

  if (pathname === "/api/music/search" && request.method === "GET") {
    const keywords = (url.searchParams.get("keywords") || "").trim().slice(0, 60);
    if (!keywords) { sendJson(response, 400, { error: "请输入歌曲关键词。" }); return true; }
    const base = (process.env.NETEASE_API_BASE || "http://127.0.0.1:3000").replace(/\/+$/, "");
    try {
      const target = new URL(`${base}/search`);
      target.searchParams.set("keywords", keywords);
      const payload = await fetchJson(target, { method: "GET", headers: { Accept: "application/json" } }, 8000);
      sendJson(response, 200, payload);
    } catch (error) {
      sendJson(response, error.status || 503, { error: "网易云开源服务未连接，请检查本机 NeteaseCloudMusicApi。" });
    }
    return true;
  }

  if (pathname === "/api/emotion" && request.method === "POST") {
    let body;
    try { body = await readJson(request); }
    catch (error) { sendJson(response, error.status || 400, { error: error.message }); return true; }
    const text = typeof body.text === "string" ? body.text.trim().slice(0, 600) : "";
    if (body.guardianConsent !== true) { sendJson(response, 403, { error: "需要先确认监护人/学校已授权，并同意本次发送。" }); return true; }
    if (!text) { sendJson(response, 400, { error: "没有可整理的文字。" }); return true; }
    if (urgentPattern.test(text)) { sendJson(response, 409, { error: "这段内容不会发送给 AI。请先联系身边可信任的大人。", urgent: true }); return true; }
    const messages = [
      { role: "system", content: "你是儿童友好的非诊断式陪伴助手。仅整理文字中明确表达的当下感受，不推断病症、人格、原因、风险等级或家庭情况。用中文 JSON 输出：{\"feeling\":\"轻松|开心|平静|担心|难过|生气|疲惫|混合|说不清\",\"weather\":\"晴朗|多云|下雨|有风|说不清\",\"energy\":\"充足|一般|偏低|说不清\",\"colors\":[\"两个代表文字氛围的颜色名词\"],\"reflection\":\"不超过70字的谨慎复述\",\"comfort\":\"不超过45字的温暖安抚\",\"activity\":\"music|draw|chat|rhythm|rest\",\"musicQuery\":\"不超过12字的网易云搜索词\"}。情绪、天气和精力都是可能不准确的表达线索，不是诊断或风险评估。信息不足时用说不清，不索取姓名、联系方式或住址。" },
      { role: "user", content: text }
    ];
    try {
      const raw = await completeChat(messages, 340), parsed = parseJsonReply(raw);
      const feeling = feelings.has(parsed?.feeling) ? parsed.feeling : "说不清";
      const reflection = typeof parsed?.reflection === "string" ? parsed.reflection.slice(0, 160) : "我可能没有完全听懂，你可以告诉我这像不像你的感受。";
      const weather = ["晴朗", "多云", "下雨", "有风", "说不清"].includes(parsed?.weather) ? parsed.weather : "说不清";
      const energy = ["充足", "一般", "偏低", "说不清"].includes(parsed?.energy) ? parsed.energy : "说不清";
      const activity = ["music", "draw", "chat", "rhythm", "rest"].includes(parsed?.activity) ? parsed.activity : "chat";
      const colors = Array.isArray(parsed?.colors) ? parsed.colors.filter((color) => typeof color === "string").slice(0, 2).map((color) => color.slice(0, 12)) : [];
      const comfort = typeof parsed?.comfort === "string" ? parsed.comfort.slice(0, 100) : "谢谢你愿意告诉我，我们可以慢慢来。";
      const musicQuery = typeof parsed?.musicQuery === "string" ? parsed.musicQuery.slice(0, 24) : "轻柔钢琴";
      sendJson(response, 200, { feeling, weather, energy, colors, reflection, comfort, activity, musicQuery, disclaimer: "这些只是文字线索，不是诊断或风险评估。" });
    } catch (error) { sendJson(response, error.status || 502, { error: error.message || "豆包暂时不可用。" }); }
    return true;
  }

  if (pathname === "/api/chat" && request.method === "POST") {
    let body;
    try { body = await readJson(request); }
    catch (error) { sendJson(response, error.status || 400, { error: error.message }); return true; }
    const message = typeof body.message === "string" ? body.message.trim().slice(0, 600) : "";
    if (body.guardianConsent !== true) { sendJson(response, 403, { error: "需要先确认监护人/学校已授权，并同意本次发送。" }); return true; }
    if (!message) { sendJson(response, 400, { error: "先写一句或用语音说一句吧。" }); return true; }
    if (urgentPattern.test(message)) { sendJson(response, 409, { error: "这段内容不会发送给 AI。请马上找身边可信任的大人陪伴。", urgent: true }); return true; }
    const history = Array.isArray(body.history) ? body.history.slice(-6).flatMap((item) => {
      if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string") return [];
      return [{ role: item.role, content: item.content.slice(0, 600) }];
    }) : [];
    try {
      const reply = await completeChat([
        { role: "system", content: "你是开心贝贝，一个温暖、尊重孩子的陪伴伙伴。用自然中文、每次不超过120字，先倾听再提一个开放问题。不要诊断、贴标签、评估风险、开药或承诺保密；不要索要姓名、电话、学校或地址。涉及马上伤害自己/他人时，告诉孩子立刻去找身边可信任的成年人和当地紧急服务。拒绝不适龄的性、暴力、自伤指导。把对话看作可能不准确的陪伴，不声称你是心理老师。" },
        ...history,
        { role: "user", content: message }
      ], 220);
      sendJson(response, 200, { reply });
    } catch (error) { sendJson(response, error.status || 502, { error: error.message || "豆包暂时不可用。" }); }
    return true;
  }

  if (pathname.startsWith("/api/")) {
    sendJson(response, 404, { error: "未找到这个 API。" });
    return true;
  }
  return false;
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  if (url.pathname.startsWith("/api/")) {
    try { await handleApi(url, request, response); }
    catch { sendJson(response, 500, { error: "服务暂时无法处理请求。" }); }
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") { response.writeHead(405).end("Method not allowed"); return; }
  let pathname;
  try { pathname = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname); }
  catch { response.writeHead(400).end("Bad request"); return; }
  const target = resolve(root, `.${pathname}`);
  if (!target.startsWith(`${resolve(root)}${sep}`) && target !== resolve(root, "index.html")) { response.writeHead(403).end("Forbidden"); return; }
  try {
    const body = await readFile(target);
    response.writeHead(200, { "Content-Type": types[extname(target)] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    if (request.method === "HEAD") response.end(); else response.end(body);
  } catch { response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found"); }
});

const port = Number(process.env.PORT) || 4174;
await loadLocalEnv();
const host = process.env.HOST || "127.0.0.1";
const localHosts = ["127.0.0.1", "localhost"];
if (process.env.APP_ACCESS_CODE && !process.env.SESSION_SECRET) throw new Error("APP_ACCESS_CODE 已设置，但 SESSION_SECRET 缺失。");
if (!localHosts.includes(host) && !process.env.APP_ACCESS_CODE) throw new Error("公网监听必须配置 APP_ACCESS_CODE。" );
const ncmApp = await startNeteaseApi();
server.listen(port, host, () => console.log(`开心贝贝 MVP 已启动：http://${host}:${port}`));

function closeServers() {
  if (server.listening) server.close();
  if (ncmApp?.server?.listening) ncmApp.server.close();
}

process.once("SIGINT", closeServers);
process.once("SIGTERM", closeServers);
