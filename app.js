const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];

const scenes = {
  sun: { bpm: 76, notes: ["C5", "G4", "A4"], patterns: [[0, 4], [2, 6], [0, 3, 5, 7]], label: "暖阳" },
  rain: { bpm: 68, notes: ["A4", "E4", "D5"], patterns: [[0, 3, 6], [2, 5], [1, 4, 7]], label: "雨点" },
  wind: { bpm: 84, notes: ["D5", "A4", "G4"], patterns: [[0, 5], [2, 6], [1, 3, 5, 7]], label: "微风" }
};

const model = {
  color: "#df876f",
  strokes: [],
  activeStroke: null,
  mood: "",
  chatHistory: [],
  urgent: false,
  audio: null,
  recognition: null,
  voiceChatRecognition: null,
  toastTimer: 0,
  scene: "sun",
  patterns: [],
  sequence: null,
  synth: null,
  fallbackTimer: 0,
  step: 0,
  lastSong: "",
  records: [],
  guardianRecords: [],
  greeted: false,
  entryConsent: false,
  pendingGuardian: false,
  backend: { chatReady: false, authRequired: false, authenticated: true }
};

const canvas = $("#moodCanvas");
const ctx = canvas.getContext("2d");

const colorNames = { "#df876f": "珊瑚橘", "#e8b94f": "阳光黄", "#78a895": "薄荷绿", "#8499c2": "云朵蓝", "#a48eb4": "晚霞紫" };
const weatherNames = { sunny: "晴朗", cloudy: "多云", rain: "下雨", windy: "有风" };
const moodWeather = { 开心: "sunny", 平静: "sunny", 轻松: "sunny", 担心: "cloudy", 说不清: "cloudy", 难过: "rain", 疲惫: "rain", 生气: "windy" };
const moodResponses = {
  开心: "看到你开心，我也跟着亮起来啦。愿意说说是什么让今天变甜的吗？",
  平静: "平平静静也很好。小岛现在是晴天，我们可以在这里多待一会儿。",
  轻松: "轻松的心情最适合慢慢走。要不要去涂鸦画室涂两笔？",
  担心: "有点担心呀。小岛起了云，我会陪着你。愿意说说在担心什么吗？",
  难过: "难过的时候，小岛也会下一会儿雨。我在这里陪你，不用急着好起来。",
  生气: "生气是很真实的感受。小岛起风了，要不要去节奏码头把劲儿敲出来？",
  疲惫: "累了就先歇一歇。小岛下起了小雨，我们可以只安静地待着。",
  说不清: "说不清也没关系。小岛是多云的，我们慢慢聊，想到什么说什么。"
};
const islandWeatherByWeather = { 晴朗: "sunny", 多云: "cloudy", 下雨: "rain", 有风: "windy", 说不清: "cloudy" };
const islandWeatherByFeeling = { 难过: "rain", 疲惫: "rain", 担心: "cloudy", 生气: "windy", 轻松: "sunny", 开心: "sunny", 平静: "sunny", 混合: "cloudy", 说不清: "cloudy" };
const kindLabels = { chat: "心情小屋对话", mood: "自选心情", draw: "画画分享", music: "音乐分享", rhythm: "节奏分享", analysis: "灯塔分析", alert: "需要关注", note: "备注" };
const supportReply = "谢谢你愿意告诉我这些。这句话我不会发给 AI。请现在就去找身边可信任的大人，或者拨打当地的紧急求助电话。我会一直在这里陪着你。";

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(model.toastTimer);
  model.toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setBuddy(message) {
  const bubble = $("#islandBuddyBubble");
  bubble.textContent = message;
  bubble.classList.remove("is-hidden");
}

function weatherLabel(state) {
  return weatherNames[state] || "晴朗";
}

function closeDialog(dialog) {
  if (dialog?.open) dialog.close();
}

function concernDetected(text) {
  return /(不想活|不想再活|自杀|伤害自己|伤害他人|想死|结束生命|活着没意思|没人需要我|马上会伤害)/i.test(text);
}

async function readApiResponse(response) {
  try { return await response.json(); }
  catch { return { error: "当前页面没有运行后端 API。请在本机运行 npm start，或部署配置好的 API 服务。" }; }
}

let cartoonVoice = null;
function pickCartoonVoice() {
  if (cartoonVoice) return cartoonVoice;
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const zhVoices = voices.filter((voice) => /^zh([-_]|$)/i.test(voice.lang));
  cartoonVoice = zhVoices.find((voice) => /xiaoxiao|xiaoyi|tingting|huihui|yaoyao|female|女/i.test(voice.name)) || zhVoices[0] || null;
  return cartoonVoice;
}
if (window.speechSynthesis?.addEventListener) {
  window.speechSynthesis.addEventListener("voiceschanged", () => { cartoonVoice = null; });
}

function speakText(text) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN";
  const voice = pickCartoonVoice();
  if (voice) utterance.voice = voice;
  // 音调抬高一点、语速轻快一点，更接近卡通动画配音的感觉
  utterance.pitch = 1.35;
  utterance.rate = 1.05;
  window.speechSynthesis.speak(utterance);
}

function syncIslandWeather(feeling, weather) {
  const state = islandWeatherByWeather[weather] || islandWeatherByFeeling[feeling] || "cloudy";
  window.setIslandWeather?.(state);
}

function addRecord(kind, text, meta = {}) {
  const record = { id: model.records.length + 1, time: new Date().toISOString(), kind, text, meta, synced: false };
  model.records.push(record);
  if (model.records.length > 200) model.records.splice(0, model.records.length - 200);
  if (kind === "mood" || kind === "note") {
    fetch("/api/guardian/record", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, text }) })
      .then((response) => { record.synced = response.ok; })
      .catch(() => { record.synced = false; });
  }
  return record;
}

function pickMood(mood) {
  if (!moodWeather[mood]) return;
  model.mood = mood;
  const state = moodWeather[mood];
  window.setIslandWeather?.(state);
  $$("[data-mood]").forEach((button) => button.classList.toggle("selected", button.dataset.mood === mood));
  const reply = moodResponses[mood];
  setBuddy(reply);
  speakText(reply);
  $("#moodCurrent").textContent = `你现在选的是「${mood}」，小岛是${weatherLabel(state)}。随时可以再改。`;
  addRecord("mood", `孩子自选心情：${mood}`);
  closeDialog($("#moodDialog"));
  showToast(`小岛的天气变成了${weatherLabel(state)}`);
}

const chatWelcome = "嗨，我是贝贝，乐润童心小岛上的美育伙伴。这里只聊你的心情，还有画画、听歌这些小事，想说多少都可以。此刻心里像什么天气？";
const localReplies = [
  "我听到你了。愿意再多说一点吗，我一直在听。",
  "谢谢你告诉我。这件事里最让你难受的是哪一部分？",
  "我在你身边。如果现在的心情是一种天气，它会是什么样子？",
  "这听起来真的不容易。你想让我安静陪着，还是一起想点让自己舒服一些的小事？"
];

function localChatReply(message) {
  return localReplies[message.length % localReplies.length];
}

function setChatStatus(message) {
  $("#chatStatus").textContent = message;
}

function appendChat(role, text) {
  const log = $("#chatLog");
  const bubble = document.createElement("div");
  bubble.className = role === "me" ? "chat-bubble me" : "chat-bubble bb";
  bubble.textContent = text;
  log.append(bubble);
  log.scrollTop = log.scrollHeight;
}

function openMoodChat() {
  const dialog = $("#chatDialog");
  if (!model.greeted) {
    appendChat("bb", chatWelcome);
    model.greeted = true;
  }
  if (!dialog.open) dialog.showModal();
  requestAnimationFrame(() => $("#chatInput")?.focus({ preventScroll: true }));
}

async function askBeibei(message, history) {
  if (!model.backend.chatReady) return { reply: localChatReply(message), local: true, notice: "豆包对话未配置，贝贝先用本地回应陪你。这条对话只保存在本页。" };
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history, guardianConsent: true })
    });
    const payload = await readApiResponse(response);
    if (!response.ok) throw new Error(payload.error || "豆包暂时不可用。");
    return { reply: payload.reply, local: false, notice: "贝贝回应你了，这段对话已同步到守护者小站。" };
  } catch (error) {
    const reason = error.message || "豆包暂时不可用。";
    return { reply: localChatReply(message), local: true, notice: `${reason}贝贝先在这里陪你说话，这条对话只保存在本页。` };
  }
}

async function sendChat({ speak = false } = {}) {
  const input = $("#chatInput");
  const message = input.value.trim().slice(0, 600);
  if (!message) { setChatStatus("先写一句，或者点语音说一句吧。"); return; }
  if (!$("#chatConsent").checked) {
    setChatStatus(model.backend.authenticated ? "请先勾选下面的授权，贝贝才能回应你。" : "需要先输入老师口令，并勾选授权，贝贝才能回应你。");
    return;
  }
  const history = model.chatHistory.slice(-6);
  input.value = "";
  appendChat("me", message);
  model.chatHistory.push({ role: "user", content: message });
  if (concernDetected(message)) {
    model.urgent = true;
    appendChat("bb", supportReply);
    setBuddy(supportReply);
    addRecord("alert", "心情小屋出现需要立即人工关注的表达，内容已在本地拦截且未发送给 AI。请老师尽快在现实中陪伴孩子。");
    setChatStatus("这条内容没有发送给豆包。请马上找身边可信任的大人陪伴。");
    speakText(supportReply);
    return;
  }
  setChatStatus("贝贝正在想怎么回应你……");
  const outcome = await askBeibei(message, history);
  model.chatHistory.push({ role: "assistant", content: outcome.reply });
  appendChat("bb", outcome.reply);
  setBuddy(outcome.reply);
  if (outcome.local) addRecord("chat", `孩子：${message}\n贝贝：${outcome.reply}`);
  setChatStatus(outcome.notice);
  if (speak) speakText(outcome.reply);
}

function beginVoiceDialog(button, onText) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { setChatStatus("这个浏览器暂不支持语音识别，可以打字和贝贝聊。"); return; }
  if (model.voiceChatRecognition) { model.voiceChatRecognition.abort(); return; }
  const recognition = new Recognition();
  model.voiceChatRecognition = recognition;
  recognition.lang = "zh-CN";
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  button.dataset.label ||= button.textContent;
  button.textContent = "■ 停止倾听";
  setChatStatus("贝贝在听，说完会把你的话发给贝贝并朗读回应。");
  recognition.onresult = (event) => onText(event.results[0][0].transcript);
  recognition.onerror = () => setChatStatus("这次没有听清，可以再说一次或打字。");
  recognition.onend = () => { model.voiceChatRecognition = null; button.textContent = button.dataset.label; };
  try { recognition.start(); } catch { setChatStatus("语音对话暂时无法启动，可以先打字。"); }
}

function startChatVoice() {
  beginVoiceDialog($("#chatVoice"), (transcript) => {
    $("#chatInput").value = transcript;
    sendChat({ speak: true });
  });
}

async function checkAIBackend() {
  const consent = $("#chatConsent");
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    if (!response.ok) throw new Error("后端接口未部署");
    const health = await response.json();
    if (!health.ok) throw new Error("后端接口暂不可用");
    model.backend.authRequired = Boolean(health.authRequired);
    model.backend.chatReady = health.doubaoChatConfigured === true;
    if (!health.authRequired) {
      model.backend.authenticated = true;
    } else {
      const sessionResponse = await fetch("/api/session", { cache: "no-store" });
      const session = await readApiResponse(sessionResponse);
      model.backend.authenticated = Boolean(sessionResponse.ok && session.authenticated);
    }
  } catch {
    model.backend = { chatReady: false, authRequired: false, authenticated: true };
    consent.disabled = false;
    setChatStatus("当前页面没有 Node 后端 API。贝贝会用本地回应陪你聊，对话只保存在本页。");
    return;
  }
  if (!model.backend.authenticated) {
    consent.disabled = true;
    consent.checked = false;
    setChatStatus("公网体验需要老师口令。到守护者小站点「输入老师口令」后就可以和贝贝对话。");
    return;
  }
  consent.disabled = false;
  consent.checked = model.entryConsent === true;
  setChatStatus(model.backend.chatReady
    ? "豆包对话已就绪。勾选授权后就能发送，对话内容会同步到守护者小站。"
    : "豆包对话未配置：请在本机 .env 设置 API Key 和聊天 Endpoint ID。贝贝会先用本地回应陪你。");
}

async function submitAccessCode(event) {
  event.preventDefault();
  const code = $("#accessCode").value;
  const button = $("#accessSubmit");
  button.disabled = true;
  $("#accessStatus").textContent = "正在验证口令……";
  try {
    const response = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const payload = await readApiResponse(response);
    if (!response.ok) throw new Error(payload.error || "口令验证失败。");
    $("#accessCode").value = "";
    $("#accessStatus").textContent = "";
    closeDialog($("#accessDialog"));
    await checkAIBackend();
    if (model.pendingGuardian) {
      model.pendingGuardian = false;
      renderGuardian();
    }
  } catch (error) {
    $("#accessStatus").textContent = error.message || "口令验证失败。";
  } finally {
    button.disabled = false;
  }
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const snapshot = model.strokes;
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  model.strokes = snapshot;
  paintCanvas();
}

function paintCanvas() {
  const rect = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, rect.width, rect.height);
  for (const stroke of model.strokes) {
    if (!stroke.points.length) continue;
    ctx.beginPath();
    ctx.strokeStyle = stroke.color;
    ctx.lineWidth = stroke.width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.moveTo(stroke.points[0].x * rect.width, stroke.points[0].y * rect.height);
    for (const point of stroke.points.slice(1)) ctx.lineTo(point.x * rect.width, point.y * rect.height);
    if (stroke.points.length === 1) ctx.lineTo(stroke.points[0].x * rect.width + 0.1, stroke.points[0].y * rect.height + 0.1);
    ctx.stroke();
  }
  $("#canvasHint").classList.toggle("hidden", model.strokes.length > 0);
  $("#undoDraw").disabled = model.strokes.length === 0;
}

function pointFor(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
  };
}

function drawStart(event) {
  model.activeStroke = { color: model.color, width: 5, points: [pointFor(event)] };
  model.strokes.push(model.activeStroke);
  canvas.setPointerCapture(event.pointerId);
  paintCanvas();
}

function drawMove(event) {
  if (!model.activeStroke) return;
  model.activeStroke.points.push(pointFor(event));
  paintCanvas();
}

function drawEnd() {
  model.activeStroke = null;
}

function playTune() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) { showToast("此设备暂不支持播放旋律"); return; }
  if (model.audio) model.audio.close().catch(() => showToast("上一段旋律无法关闭，请刷新页面。"));
  const audio = new AudioContext();
  model.audio = audio;
  model.lastSong = "贝贝的暖阳旋律";
  const notes = [392, 440, 523.25, 440, 349.23, 392, 440, 523.25];
  const now = audio.currentTime;
  notes.forEach((frequency, index) => {
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now + index * 0.42);
    gain.gain.linearRampToValueAtTime(0.055, now + index * 0.42 + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.42 + 0.38);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start(now + index * 0.42);
    oscillator.stop(now + index * 0.42 + 0.4);
  });
  setBuddy("这段暖阳音符，是贝贝送给你的。听完可以把它分享给我。");
  showToast("原创暖阳旋律正在播放");
}

function renderMusicResults(payload) {
  const results = $("#musicResults");
  const songs = payload.result?.songs || payload.songs || [];
  results.replaceChildren();
  if (!songs.length) { results.textContent = "没有找到歌曲，可以换个关键词试试。"; return; }
  songs.slice(0, 5).forEach((song) => {
    const row = document.createElement("div");
    const title = document.createElement("b");
    const artist = document.createElement("span");
    const link = document.createElement("a");
    const name = song.name || "未命名歌曲";
    row.className = "music-result";
    title.textContent = name;
    artist.textContent = (song.artists || song.ar || []).map((item) => item.name).join("、");
    link.href = `https://music.163.com/#/song?id=${encodeURIComponent(song.id)}`;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "打开试听";
    link.addEventListener("click", () => { model.lastSong = `${name}${artist.textContent ? ` · ${artist.textContent}` : ""}`; });
    row.append(title, artist, link);
    results.append(row);
  });
}

async function searchNetease(event) {
  event?.preventDefault();
  const query = $("#musicSearchInput").value.trim();
  const results = $("#musicResults");
  if (!query) { results.textContent = "先输入歌名或音乐关键词。"; return; }
  results.textContent = "正在搜索……";
  const endpoints = [
    `/api/music/search?keywords=${encodeURIComponent(query)}`,
    `http://127.0.0.1:3000/search?keywords=${encodeURIComponent(query)}`
  ];
  let lastError = "";
  for (const endpoint of endpoints) {
    try {
      const response = await fetch(endpoint);
      if (response.status === 401) { lastError = "需要先输入老师口令，再回来搜歌。"; continue; }
      if (!response.ok) { lastError = "搜索服务暂时不可用。"; continue; }
      renderMusicResults(await response.json());
      return;
    } catch {
      lastError = endpoint.startsWith("/api") ? "页面后端没有连接。" : "本机网易云开源服务没有启动。";
    }
  }
  results.textContent = `${lastError}也可以先听听贝贝的原创旋律。`;
}

async function loadDailyMusic() {
  const note = $("#musicDailyNote");
  if (!note) return;
  note.textContent = "贝贝正在准备今日推荐……";
  try {
    const response = await fetch("/api/music/daily", { cache: "no-store" });
    const payload = await readApiResponse(response);
    if (!response.ok || !payload.ok) throw new Error(payload.error || "今日推荐暂时拿不到。");
    note.textContent = payload.mood
      ? `今日推荐 · 根据你最近的心情「${payload.mood}」，贝贝想送你「${payload.query}」这样的音乐，已经帮你搜好啦。`
      : `今日推荐 · 贝贝为你挑了「${payload.query}」，先听听看，也可以自己搜想听的歌。`;
    $("#musicSearchInput").value = payload.query;
    await searchNetease();
  } catch (error) {
    note.textContent = `${error.message || "今日推荐暂时拿不到。"}可以直接搜索想听的歌，或听贝贝的原创旋律。`;
  }
}

function renderSequencer() {
  const grid = $("#sequencer");
  const trackNames = ["✨", "♫", "·"];
  grid.innerHTML = model.patterns.map((steps, track) => `<div class="sequencer-row"><span class="sequencer-track" aria-hidden="true">${trackNames[track]}</span>${Array.from({ length: 8 }, (_, step) => `<button type="button" class="sequencer-cell${steps.includes(step) ? " on" : ""}" data-track="${track}" data-step="${step}" aria-label="第${track + 1}层第${step + 1}拍" aria-pressed="${steps.includes(step)}"></button>`).join("")}</div>`).join("");
  $$(".sequencer-cell", grid).forEach((cell) => cell.addEventListener("click", () => {
    const track = Number(cell.dataset.track);
    const step = Number(cell.dataset.step);
    const steps = model.patterns[track];
    model.patterns[track] = steps.includes(step) ? steps.filter((item) => item !== step) : [...steps, step].sort((a, b) => a - b);
    cell.classList.toggle("on", model.patterns[track].includes(step));
    cell.setAttribute("aria-pressed", String(model.patterns[track].includes(step)));
  }));
}

function chooseScene(name) {
  if (!scenes[name]) return;
  model.scene = name;
  model.patterns = scenes[name].patterns.map((track) => [...track]);
  $("#tempoSlider").value = String(scenes[name].bpm);
  $("#tempoValue").value = String(scenes[name].bpm);
  if (model.sequence) window.Tone.Transport.bpm.rampTo(scenes[name].bpm, 0.15);
  if (model.fallbackTimer) {
    clearInterval(model.fallbackTimer);
    model.fallbackTimer = window.setInterval(() => { triggerFallbackNotes(model.step); markPlayingStep(model.step); model.step = (model.step + 1) % 8; }, 30000 / scenes[name].bpm);
  }
  $$("[data-scene]").forEach((button) => button.classList.toggle("active", button.dataset.scene === name));
  renderSequencer();
}

function markPlayingStep(step) {
  $$(".sequencer-cell").forEach((cell) => cell.classList.toggle("playing", Number(cell.dataset.step) === step));
}

function triggerFallbackNotes(step) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const audio = model.audio && model.audio.state !== "closed" ? model.audio : new AudioContext();
  model.audio = audio;
  model.patterns.forEach((track, index) => {
    if (!track.includes(step)) return;
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = index === 0 ? "sine" : "triangle";
    oscillator.frequency.value = [523.25, 392, 659.25][index];
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.linearRampToValueAtTime(0.035, audio.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.28);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.3);
  });
}

async function startSequence() {
  if (model.sequence || model.fallbackTimer) return;
  const bpm = Number($("#tempoSlider").value);
  $("#sequencePlay").disabled = true;
  $("#sequenceStop").disabled = false;
  $("#soundscapeStatus").textContent = `「${scenes[model.scene].label}」正在播放 · ${bpm} BPM`;
  if (window.Tone) {
    try {
      await window.Tone.start();
      model.synth ||= new window.Tone.PolySynth(window.Tone.Synth, { oscillator: { type: "sine" }, envelope: { attack: 0.025, decay: 0.18, sustain: 0.12, release: 0.28 } }).toDestination();
      window.Tone.Transport.stop();
      window.Tone.Transport.cancel();
      window.Tone.Transport.bpm.value = bpm;
      model.sequence = new window.Tone.Sequence((time, step) => {
        model.patterns.forEach((track, index) => { if (track.includes(step)) model.synth.triggerAttackRelease(scenes[model.scene].notes[index], "8n", time, 0.28); });
        window.Tone.Draw.schedule(() => markPlayingStep(step), time);
      }, Array.from({ length: 8 }, (_, index) => index), "8n").start(0);
      window.Tone.Transport.start();
      return;
    } catch {
      stopSequence();
      $("#soundscapeStatus").textContent = "音频暂时无法启动，请再点一次播放。";
      return;
    }
  }
  $("#soundscapeStatus").textContent = `「${scenes[model.scene].label}」正在播放 · 基础音色模式`;
  const tick = () => { triggerFallbackNotes(model.step); markPlayingStep(model.step); model.step = (model.step + 1) % 8; };
  model.step = 0;
  tick();
  model.fallbackTimer = window.setInterval(tick, 30000 / bpm);
}

function stopSequence() {
  if (model.sequence) {
    model.sequence.stop();
    model.sequence.dispose();
    model.sequence = null;
    window.Tone?.Transport.stop();
    window.Tone?.Transport.cancel();
  }
  if (model.fallbackTimer) { clearInterval(model.fallbackTimer); model.fallbackTimer = 0; }
  $("#sequencePlay").disabled = false;
  $("#sequenceStop").disabled = true;
  $("#soundscapeStatus").textContent = "点格子加音符，或直接播放一段轻柔声景。";
  $$(".sequencer-cell").forEach((cell) => cell.classList.remove("playing"));
}

const shareFallback = {
  draw: (detail) => `我收到你的画啦，${detail}。颜色里好像藏着你今天的心情，愿意跟我说说画的是什么吗？`,
  music: (detail) => `谢谢你把这首歌分给我，${detail}。听着它的时候，你心里是什么感觉呀？`,
  rhythm: (detail) => `我听到你的节奏啦，${detail}。这段节奏像你现在的心情吗，还是像你想去的地方？`
};

function showShareReply(reply, output) {
  output.textContent = `贝贝：${reply}`;
  const again = output.nextElementSibling;
  if (again?.matches?.(".share-chat-again")) again.hidden = false;
  setBuddy(reply);
  speakText(reply);
}

async function shareWithBeibei(type, detail, outputSelector) {
  const output = $(outputSelector);
  output.hidden = false;
  output.textContent = "贝贝正在看你的分享……";
  try {
    const response = await fetch("/api/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, detail }) });
    const payload = await readApiResponse(response);
    if (!response.ok) throw new Error(payload.error || "贝贝暂时收不到这条分享。");
    showShareReply(payload.reply, output);
    showToast("已经分享给贝贝，这条记录也进了守护者小站");
  } catch (error) {
    const reply = shareFallback[type](detail);
    showShareReply(reply, output);
    addRecord(type, `本机演示 · ${detail}\n贝贝的话：${reply}`);
    showToast(error.message || "贝贝暂时收不到，这条分享先留在本页");
  }
}

function shareDraw() {
  if (!model.strokes.length) { showToast("先画几笔，再分享给贝贝吧"); return; }
  const used = [...new Set(model.strokes.map((stroke) => colorNames[stroke.color] || stroke.color))];
  const detail = `这幅画共有 ${model.strokes.length} 笔，用到了${used.join("、")}`;
  shareWithBeibei("draw", detail, "#drawShareReply");
}

function shareMusic() {
  const song = model.lastSong || "贝贝的暖阳旋律";
  shareWithBeibei("music", `我正在听${song}`, "#musicShareReply");
}

function shareRhythm() {
  const scene = scenes[model.scene];
  const beats = model.patterns
    .map((track, index) => (track.length ? `第${index + 1}层在第${track.map((step) => step + 1).join("、")}拍` : ""))
    .filter(Boolean)
    .join("，");
  const detail = `「${scene.label}」声景，速度 ${$("#tempoSlider").value} BPM${beats ? `，${beats}有音符` : "，还没有点亮格子"}`;
  shareWithBeibei("rhythm", detail, "#rhythmShareReply");
}

function paintLighthouse(chips, summary) {
  const panel = $("#lighthouseInsight");
  panel.replaceChildren();
  for (const chipText of chips.filter(Boolean)) {
    const chip = document.createElement("span");
    chip.textContent = chipText;
    panel.append(chip);
  }
  const text = document.createElement("p");
  text.className = "lighthouse-summary";
  text.textContent = summary;
  panel.append(text);
  panel.hidden = false;
}

function collectLighthouseText() {
  const parts = [];
  if (model.mood) parts.push(`孩子自选心情：${model.mood}。`);
  const said = model.chatHistory.filter((item) => item.role === "user").map((item) => item.content);
  if (said.length) parts.push(`孩子在心情小屋说过：${said.join(" ")}`);
  const shared = model.records.filter((record) => ["draw", "music", "rhythm"].includes(record.kind)).map((record) => record.text.split("\n")[0]);
  if (shared.length) parts.push(`孩子分享了：${shared.join("；")}`);
  return parts.join(" ").slice(0, 600);
}

async function runLighthouseAnalysis() {
  const status = $("#lighthouseStatus");
  const text = collectLighthouseText();
  if (!text) {
    $("#lighthouseInsight").hidden = true;
    status.textContent = "还没有可以整理的线索。先在左上角选一个心情，或者去心情小屋和贝贝说一句话，再回到灯塔。";
    return;
  }
  status.textContent = "灯塔正在温柔地整理这些线索……";
  try {
    const response = await fetch("/api/emotion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, guardianConsent: true }) });
    const payload = await readApiResponse(response);
    if (!response.ok) throw Object.assign(new Error(payload.error || "豆包暂时不可用。"), { urgent: payload.urgent });
    paintLighthouse(
      [`心情线索 · ${payload.feeling}`, `天气 · ${payload.weather}`, `精力 · ${payload.energy}`, ...(payload.colors || []).map((color) => `颜色 · ${color}`)],
      `${payload.reflection}${payload.comfort} 这可能猜错了，你觉得哪个更像你？`
    );
    if (payload.musicQuery) $("#musicSearchInput").value = payload.musicQuery;
    syncIslandWeather(payload.feeling, payload.weather);
    status.textContent = "整理好了，结果已经同步到守护者小站。这些只是文字线索，不是诊断。";
  } catch (error) {
    if (error.urgent) {
      model.urgent = true;
      $("#lighthouseInsight").hidden = true;
      addRecord("alert", "陪伴灯塔出现需要立即人工关注的表达，内容已拦截且未发送给 AI。请老师尽快在现实中陪伴孩子。");
      status.textContent = "这段内容不会发送给 AI。请马上找身边可信任的大人陪伴。";
      setBuddy("谢谢你告诉我。请先去找身边可信任的大人，我会一直在这里。");
      return;
    }
    const mood = model.mood || "说不清";
    const state = moodWeather[mood] || "cloudy";
    paintLighthouse(
      [`心情线索 · ${mood}`, `天气 · ${weatherLabel(state)}`, "精力 · 说不清"],
      moodResponses[mood] || "我在听，你随时可以多说一点。"
    );
    syncIslandWeather(mood, weatherLabel(state));
    addRecord("analysis", `陪伴灯塔本地整理 · 心情线索：${mood}，天气：${weatherLabel(state)}。（豆包不可用，未发送给 AI）`);
    status.textContent = `${error.message || "豆包暂时不可用。"}灯塔先用你选过的心情做了本地整理，这条线索只保存在本页。`;
  }
}

function formatRecordTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function renderGuardianStats(records) {
  $("#recordCount").textContent = String(records.length);
  const moods = records.filter((record) => record.kind === "mood");
  $("#moodSummary").textContent = moods.length ? moods[0].text.replace("孩子自选心情：", "") : (model.mood || "—");
  const alertCount = records.filter((record) => record.kind === "alert").length + (model.urgent ? 1 : 0);
  $("#alertSummary").textContent = alertCount ? `${alertCount} 条` : "无";
  $("#alertCard").hidden = alertCount === 0;
}

function paintGuardianRecords(records) {
  model.guardianRecords = records;
  const list = $("#guardianRecords");
  list.replaceChildren();
  if (!records.length) {
    const empty = document.createElement("p");
    empty.className = "guardian-empty";
    empty.textContent = "还没有记录。孩子选过心情、和贝贝聊过天或分享过作品之后，这里会出现线索。";
    list.append(empty);
  }
  for (const record of records) {
    const row = document.createElement("article");
    const time = document.createElement("time");
    const badge = document.createElement("span");
    const body = document.createElement("p");
    row.className = "guardian-record";
    row.dataset.kind = record.kind;
    time.textContent = formatRecordTime(record.time);
    badge.className = "guardian-record-kind";
    badge.textContent = kindLabels[record.kind] || record.kind;
    body.textContent = record.text;
    row.append(time, badge, body);
    list.append(row);
  }
  renderGuardianStats(records);
}

async function renderGuardian() {
  const status = $("#guardianStatus");
  const lock = $("#guardianLock");
  status.textContent = "正在读取守护者小站的记录……";
  try {
    const response = await fetch("/api/guardian/records", { cache: "no-store" });
    const payload = await readApiResponse(response);
    if (response.status === 401) {
      lock.hidden = false;
      $("#guardianLockNote").textContent = payload.error || "守护者小站需要老师口令，请输入后再查看记录。";
      paintGuardianRecords([]);
      status.textContent = "需要老师口令才能查看。";
      return;
    }
    if (!response.ok) throw new Error(payload.error || "暂时读不到记录。");
    lock.hidden = true;
    paintGuardianRecords(payload.records || []);
    status.textContent = `已读取服务器上的 ${(payload.records || []).length} 条记录。记录保存在服务器内存，服务重启后会清空。`;
  } catch (error) {
    lock.hidden = true;
    paintGuardianRecords([...model.records].reverse());
    status.textContent = `${error.message || "暂时读不到服务器记录。"}下面是本机演示数据。`;
  }
}

function exportSummary() {
  const records = model.guardianRecords.length ? model.guardianRecords : [...model.records].reverse();
  if (!records.length) { $("#summaryStatus").textContent = "还没有可导出的记录。"; return; }
  const lines = [
    "乐润童心 · 守护者小站陪伴记录",
    `导出时间：${new Date().toLocaleString("zh-CN")}`,
    "记录来自孩子自选的心情、心情小屋的对话、陪伴灯塔的默认分析，以及孩子主动分享的画、音乐和节奏。",
    "",
    ...records.map((record, index) => `${index + 1}. [${formatRecordTime(record.time)}] ${kindLabels[record.kind] || record.kind}｜${record.text.replace(/\s*\n\s*/g, " / ")}`),
    "",
    "这些只是文字线索，不是诊断或风险评估。请由老师与孩子、监护人一起决定如何使用。"
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "开心贝贝-守护者小站陪伴记录.txt";
  link.download = "乐润童心-守护者小站陪伴记录.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  $("#summaryStatus").textContent = `已导出 ${records.length} 条记录。`;
}

function prepareAppointment() {
  const need = $("#appointmentNeed").value.trim() || "我想找一位老师聊聊，方便时请问问我。";
  const when = $("#appointmentTime").value;
  const card = $("#appointmentNote");
  card.hidden = false;
  card.textContent = `可以把这句话告诉班主任、家长或学校心理老师：“${need}（我希望${when}聊聊）”。本原型没有发送预约。`;
  addRecord("note", `孩子想联系可信任的大人：${need}（希望${when}聊聊）。本原型没有发送预约。`);
}

function speakPhase(label) {
  if (!$("#breatheVoice").checked || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(label);
  utterance.lang = "zh-CN";
  utterance.rate = 0.75;
  window.speechSynthesis.speak(utterance);
}

const breathePhases = [["吸气", "inhale"], ["屏住", "hold-in"], ["呼气", "exhale"], ["停一停", "hold-out"]];

function startBreathing() {
  stopBreathing();
  model.breathe = { step: 0, cycle: 0, timer: 0 };
  $("#breatheStart").hidden = true;
  $("#breatheProgress").textContent = "第 0 / 4 轮";
  const tick = () => {
    const state = model.breathe;
    if (!state) return;
    const [label, phaseClass] = breathePhases[state.step];
    $("#breathePhase").textContent = label;
    $("#breatheCircle").className = "breathe-circle " + phaseClass;
    speakPhase(label);
    state.step += 1;
    if (state.step >= breathePhases.length) {
      state.step = 0;
      state.cycle += 1;
      $("#breatheProgress").textContent = `第 ${state.cycle} / 4 轮`;
      if (state.cycle >= 4) { completeBreathing(); return; }
    }
    state.timer = setTimeout(tick, 4000);
  };
  tick();
}

function completeBreathing() {
  stopBreathing();
  $("#breathePhase").textContent = "做得很好";
  $("#breatheProgress").textContent = "4 轮完成啦。有没有比刚才松一点点？";
  $("#breatheStart").hidden = true;
  $("#breatheDone").hidden = false;
  addRecord("note", "孩子完成了 4 轮箱式呼吸练习。");
  speakPhase("做得很好，有没有比刚才松一点点？");
}

function stopBreathing() {
  if (model.breathe?.timer) clearTimeout(model.breathe.timer);
  model.breathe = null;
  $("#breatheCircle").className = "breathe-circle";
  $("#breathePhase").textContent = "准备好了吗";
  $("#breatheStart").hidden = false;
  $("#breatheDone").hidden = true;
}

function restartAll() {
  stopSequence();
  stopBreathing();
  model.voiceChatRecognition?.abort?.();
  model.voiceChatRecognition = null;
  model.recognition?.abort?.();
  model.recognition = null;
  if (model.audio && model.audio.state !== "closed") model.audio.close().catch(() => {});
  model.audio = null;
  window.speechSynthesis?.cancel();
  model.color = "#df876f";
  model.strokes = [];
  model.activeStroke = null;
  model.mood = "";
  model.chatHistory = [];
  model.urgent = false;
  model.lastSong = "";
  model.greeted = false;
  model.records = [];
  model.step = 0;
  paintCanvas();
  $$(".swatch").forEach((item, index) => item.classList.toggle("active", index === 0));
  $("#chatLog").replaceChildren();
  $("#chatInput").value = "";
  $("#chatConsent").checked = model.entryConsent === true;
  for (const selector of ["#drawShareReply", "#musicShareReply", "#rhythmShareReply"]) {
    const node = $(selector);
    node.textContent = "";
    node.hidden = true;
  }
  $$(".share-chat-again").forEach((button) => { button.hidden = true; });
  $("#musicDailyNote").textContent = "";
  $("#musicSearchInput").value = "";
  $("#musicResults").replaceChildren();
  $("#lighthouseInsight").replaceChildren();
  $("#lighthouseInsight").hidden = true;
  $("#lighthouseStatus").textContent = "";
  $("#moodCurrent").textContent = "还没有选过心情，小岛现在是晴朗的。";
  $$("[data-mood]").forEach((button) => button.classList.remove("selected"));
  $("#appointmentNeed").value = "";
  $("#appointmentNote").hidden = true;
  $("#summaryConsent").checked = false;
  $("#exportSummary").disabled = true;
  $("#summaryStatus").textContent = "记录保存在服务器内存中，服务重启后会清空。";
  paintGuardianRecords([]);
  $("#guardianStatus").textContent = "";
  chooseScene("sun");
  for (const dialog of $$("dialog")) closeDialog(dialog);
  window.setIslandWeather?.("sunny");
  window.returnToIsland?.();
  checkAIBackend();
  setBuddy("我们重新出发啦。小岛又是晴天，想去哪里都可以。");
  showToast("已清空本页内容，重新开始");
}

const ENTRY_CONSENT_KEY = "乐润童心-知情同意-v1";

function setupEntryConsent() {
  const dialog = $("#consentDialog");
  if (!dialog) return;
  const student = $("#consentStudent");
  const guardian = $("#consentGuardian");
  const start = $("#consentStart");
  const sync = () => { start.disabled = !(student.checked && guardian.checked); };
  student.addEventListener("change", sync);
  guardian.addEventListener("change", sync);
  start.addEventListener("click", () => {
    localStorage.setItem(ENTRY_CONSENT_KEY, "yes");
    model.entryConsent = true;
    const chatConsent = $("#chatConsent");
    if (!chatConsent.disabled) chatConsent.checked = true;
    closeDialog(dialog);
    setBuddy("欢迎你来到乐润童心美育心情小岛，想去哪里都可以。");
  });
  if (localStorage.getItem(ENTRY_CONSENT_KEY) === "yes") {
    model.entryConsent = true;
    student.checked = true;
    guardian.checked = true;
    sync();
  } else {
    dialog.showModal();
  }
}

function bindEvents() {
  for (const button of $$("[data-close]")) button.addEventListener("click", () => closeDialog(button.closest("dialog")));
  for (const dialog of $$("dialog")) dialog.addEventListener("click", (event) => { if (event.target === dialog) closeDialog(dialog); });
  for (const button of $$("[data-open-chat]")) button.addEventListener("click", () => openMoodChat());

  $("#moodOpen").addEventListener("click", () => $("#moodDialog").showModal());
  $("#restartOpen").addEventListener("click", () => $("#restartDialog").showModal());
  $("#restartConfirm").addEventListener("click", restartAll);
  $("#restartCancel").addEventListener("click", () => closeDialog($("#restartDialog")));
  for (const button of $$("[data-mood]")) button.addEventListener("click", () => pickMood(button.dataset.mood));

  $("#chatSend").addEventListener("click", () => sendChat({ speak: true }));
  $("#chatInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendChat({ speak: true }); }
  });
  $("#chatVoice").addEventListener("click", startChatVoice);
  $("#chatBreathe").addEventListener("click", () => { stopBreathing(); $("#breatheDialog").showModal(); });
  $("#chatDialog").addEventListener("close", () => {
    model.voiceChatRecognition?.abort?.();
    model.voiceChatRecognition = null;
    window.speechSynthesis?.cancel();
  });
  $("#breatheStart").addEventListener("click", startBreathing);
  $("#breatheDone").addEventListener("click", () => closeDialog($("#breatheDialog")));
  $("#breatheDialog").addEventListener("close", () => { stopBreathing(); window.speechSynthesis?.cancel(); });

  for (const swatch of $$(".swatch")) swatch.addEventListener("click", () => {
    model.color = swatch.dataset.color;
    $$(".swatch").forEach((item) => item.classList.toggle("active", item === swatch));
  });
  canvas.addEventListener("pointerdown", drawStart);
  canvas.addEventListener("pointermove", drawMove);
  canvas.addEventListener("pointerup", drawEnd);
  canvas.addEventListener("pointercancel", drawEnd);
  $("#undoDraw").addEventListener("click", () => { model.strokes.pop(); paintCanvas(); });
  $("#clearDraw").addEventListener("click", () => { model.strokes = []; paintCanvas(); });
  $("#shareCanvas").addEventListener("click", shareDraw);

  $("#musicShareButton").addEventListener("click", shareMusic);
  $("#musicSearchForm").addEventListener("submit", searchNetease);

  for (const button of $$("[data-scene]")) button.addEventListener("click", () => chooseScene(button.dataset.scene));
  $("#tempoSlider").addEventListener("input", (event) => {
    const bpm = Number(event.target.value);
    $("#tempoValue").value = String(bpm);
    if (model.sequence) window.Tone.Transport.bpm.rampTo(bpm, 0.08);
    if (model.fallbackTimer) {
      clearInterval(model.fallbackTimer);
      model.fallbackTimer = window.setInterval(() => { triggerFallbackNotes(model.step); markPlayingStep(model.step); model.step = (model.step + 1) % 8; }, 30000 / bpm);
    }
  });
  $("#sequencePlay").addEventListener("click", startSequence);
  $("#sequenceStop").addEventListener("click", stopSequence);
  $("#rhythmDialog").addEventListener("close", stopSequence);
  $("#shareRhythm").addEventListener("click", shareRhythm);

  $("#lighthouseRefresh").addEventListener("click", runLighthouseAnalysis);
  $("#appointmentOpen").addEventListener("click", () => {
    $("#appointmentNeed").value = "";
    $("#appointmentNote").hidden = true;
    $("#appointmentDialog").showModal();
  });
  $("#appointmentPrepare").addEventListener("click", prepareAppointment);

  $("#guardianLockButton").addEventListener("click", () => { model.pendingGuardian = true; $("#accessDialog").showModal(); });
  $("#accessForm").addEventListener("submit", submitAccessCode);
  $("#accessDialog").addEventListener("close", () => { $("#accessCode").value = ""; $("#accessStatus").textContent = ""; });
  $("#summaryConsent").addEventListener("change", () => { $("#exportSummary").disabled = !$("#summaryConsent").checked; });
  $("#exportSummary").addEventListener("click", exportSummary);

  window.addEventListener("resize", resizeCanvas);
}

window.openMoodChat = openMoodChat;
window.resizeCanvas = resizeCanvas;
window.playTune = playTune;
window.loadDailyMusic = loadDailyMusic;
window.renderGuardian = renderGuardian;
window.runLighthouseAnalysis = runLighthouseAnalysis;
window.openRhythm = () => {
  if (!model.patterns.length) chooseScene(model.scene);
  $("#rhythmDialog").showModal();
};
window.__bb = { model, addRecord, pickMood, openMoodChat, sendChat, shareDraw, shareMusic, shareRhythm, runLighthouseAnalysis, renderGuardian, restartAll, loadDailyMusic, searchNetease };

bindEvents();
chooseScene("sun");
resizeCanvas();
paintGuardianRecords([]);
setupEntryConsent();
checkAIBackend();
