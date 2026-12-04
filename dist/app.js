const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const model = { weather: "", color: "#df876f", strokes: [], activeStroke: null, counts: { shares: 0, weather: {}, modes: {} }, urgent: false, audio: null, recognition: null, toastTimer: 0 };
const canvas = $("#moodCanvas");
const ctx = canvas.getContext("2d");

function showToast(message) {
  const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(model.toastTimer); model.toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setBuddy(state, message) {
  $("#buddyScene").dataset.state = state;
  $("#buddyLine").textContent = message;
}

function setView(name) {
  const names = { home: "嗨，欢迎来到心情小岛", garden: "在创作里找到自己的节奏", grownups: "陪伴者观察卡" };
  for (const key of Object.keys(names)) $(`#${key}View`).hidden = key !== name;
  $$(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.view === name));
  $("#pageTitle").textContent = names[name];
  if (name === "grownups") renderDashboard();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderDashboard() {
  $("#shareCount").textContent = String(model.counts.shares);
  const weather = Object.entries(model.counts.weather).sort((a, b) => b[1] - a[1])[0];
  const modeNames = { write: "写一写", voice: "说一说", draw: "画一画", hum: "敲节奏", weather: "选天气" };
  const mode = Object.entries(model.counts.modes).sort((a, b) => b[1] - a[1])[0];
  $("#weatherSummary").textContent = weather ? weather[0] : "—";
  $("#styleSummary").textContent = mode ? modeNames[mode[0]] : "—";
  $("#alertCard").hidden = !model.urgent;
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const snapshot = model.strokes;
  canvas.width = Math.round(rect.width * ratio); canvas.height = Math.round(rect.height * ratio);
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  model.strokes = snapshot;
  paintCanvas();
}

function paintCanvas() {
  const rect = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, rect.width, rect.height);
  for (const stroke of model.strokes) {
    if (!stroke.points.length) continue;
    ctx.beginPath(); ctx.strokeStyle = stroke.color; ctx.lineWidth = stroke.width; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.moveTo(stroke.points[0].x * rect.width, stroke.points[0].y * rect.height);
    for (const point of stroke.points.slice(1)) ctx.lineTo(point.x * rect.width, point.y * rect.height);
    if (stroke.points.length === 1) { ctx.lineTo(stroke.points[0].x * rect.width + .1, stroke.points[0].y * rect.height + .1); }
    ctx.stroke();
  }
  $("#canvasHint").classList.toggle("hidden", model.strokes.length > 0);
  $("#undoDraw").disabled = model.strokes.length === 0;
}

function pointFor(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) };
}

function drawStart(event) {
  model.activeStroke = { color: model.color, width: 5, points: [pointFor(event)] };
  model.strokes.push(model.activeStroke); canvas.setPointerCapture(event.pointerId); paintCanvas();
}
function drawMove(event) { if (!model.activeStroke) return; model.activeStroke.points.push(pointFor(event)); paintCanvas(); }
function drawEnd() { model.activeStroke = null; }

function chooseWeather(button) {
  model.weather = button.dataset.weather;
  $$('[data-weather]').forEach((option) => option.classList.toggle("selected", option.dataset.weather === model.weather));
}

function openShare(mode = "write") {
  const titles = { write: "此刻的心里，像什么天气？", voice: "你想先说哪一句？", draw: "如果心情有颜色，它会是什么样？", hum: "要不要敲一个自己的小节奏？", weather: "今天的心情天气是？" };
  $("#dialogTitle").textContent = titles[mode] || titles.write;
  $("#dialogPrompt").textContent = mode === "voice" ? "点一下语音输入，再慢慢说。浏览器语音服务如何处理音频，取决于浏览器的隐私设置；转写文字只留在本页。" : "写一句也好，只有几个字也好。这里不需要标准答案。";
  $("#shareText").value = ""; $("#charCount").textContent = "0 / 600";
  $("#shareDialog").dataset.mode = mode;
  $("#voiceStatus").textContent = "";
  $("#shareDialog").showModal();
  if (mode === "voice") setTimeout(startDictation, 250);
}

function concernDetected(text) {
  return /(不想活|不想再活|自杀|伤害自己|伤害他人|想死|结束生命|活着没意思|没人需要我|马上会伤害)/i.test(text);
}

function submitShare() {
  const text = $("#shareText").value.trim();
  const mode = $("#shareDialog").dataset.mode || "write";
  if (!text && !model.weather && mode !== "draw" && mode !== "hum" && mode !== "voice") {
    showToast("可以写一句，或者选个天气再分享"); return;
  }
  const danger = concernDetected(text);
  model.counts.shares += 1;
  model.counts.modes[mode] = (model.counts.modes[mode] || 0) + 1;
  if (model.weather) model.counts.weather[model.weather] = (model.counts.weather[model.weather] || 0) + 1;
  if (danger) model.urgent = true;
  model.weather = "";
  $$('[data-weather]').forEach((option) => option.classList.remove("selected"));
  $("#shareDialog").close();
  if (danger) {
    setBuddy("support", "谢谢你告诉我。你现在不用一个人面对。");
    $("#comfortTitle").textContent = "谢谢你告诉我";
    $("#comfortCopy").textContent = "现在请先停一下，找身边的老师、家长或你信任的大人陪着你。如果你或别人马上有危险，请立刻告诉附近的大人并联系当地紧急服务。";
    $(".comfort-choices").hidden = true;
    $(".dialog-later").textContent = "我会去找一位大人";
    $("#comfortDialog").showModal();
  } else {
    setBuddy("calm", "谢谢你分享这一小片心情。我们慢慢来。");
    $("#comfortTitle").textContent = "谢谢你愿意分享";
    $("#comfortCopy").textContent = model.weather ? `你说今天像${model.weather}。有些感受需要慢一点，你可以选一种轻轻的方式陪自己待一会儿。` : "有些感受需要慢一点。你可以选一种轻轻的方式陪自己待一会儿。";
    $(".comfort-choices").hidden = false;
    $(".dialog-later").textContent = "我想先安静一下";
    $("#comfortDialog").showModal();
  }
  $("#shareText").value = "";
  renderDashboard();
}

function closeDialog(dialog) { if (dialog.open) dialog.close(); }

function startDictation() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) { $("#voiceStatus").textContent = "这个浏览器暂不支持语音输入，可以直接打字或涂画。"; return; }
  if (model.recognition) model.recognition.abort();
  const recognition = new SpeechRecognition(); model.recognition = recognition;
  recognition.lang = "zh-CN"; recognition.interimResults = true; recognition.continuous = false;
  recognition.onstart = () => { $("#voiceStatus").textContent = "正在听你说……"; setBuddy("listening", "我在听，你可以慢慢说。"); };
  recognition.onresult = (event) => {
    const text = [...event.results].map((result) => result[0].transcript).join("");
    $("#shareText").value = text.slice(0, 600); $("#charCount").textContent = `${$("#shareText").value.length} / 600`;
  };
  recognition.onerror = () => { $("#voiceStatus").textContent = "没有听清也没关系，可以再试一次或打字。"; };
  recognition.onend = () => { if ($("#voiceStatus").textContent === "正在听你说……") $("#voiceStatus").textContent = "语音已转成文字，检查后再分享。"; };
  try { recognition.start(); } catch { $("#voiceStatus").textContent = "语音输入暂时无法启动，请稍后再试。"; }
}

function playTune() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) { showToast("此设备暂不支持播放旋律"); return; }
  if (model.audio) { model.audio.close().catch(() => {}); }
  const audio = new AudioContext(); model.audio = audio;
  const notes = [392, 440, 523.25, 440, 349.23, 392, 440, 523.25];
  const now = audio.currentTime;
  notes.forEach((frequency, index) => {
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.type = "sine"; oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, now + index * .42); gain.gain.linearRampToValueAtTime(.055, now + index * .42 + .05); gain.gain.exponentialRampToValueAtTime(.001, now + index * .42 + .38);
    oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(now + index * .42); oscillator.stop(now + index * .42 + .4);
  });
  setBuddy("happy", "这段暖阳音符，是贝贝送给你的。");
  showToast("原创暖阳旋律正在播放");
}

function tapBeat() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  const orb = $("#rhythmOrb"); orb.classList.remove("pulse"); void orb.offsetWidth; orb.classList.add("pulse");
  if (AudioContext) {
    const audio = new AudioContext(), oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.type = "sine"; oscillator.frequency.value = 190 + Math.random() * 65;
    gain.gain.setValueAtTime(.09, audio.currentTime); gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .13);
    oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(); oscillator.stop(audio.currentTime + .14); oscillator.onended = () => audio.close();
  }
}

function bindEvents() {
  $$("[data-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
  $$("[data-scroll]").forEach((button) => button.addEventListener("click", () => { setView("home"); setTimeout(() => $("#" + button.dataset.scroll).scrollIntoView({ behavior: "smooth" }), 30); }));
  $$("[data-mode]").forEach((button) => button.addEventListener("click", () => openShare(button.dataset.mode)));
  $("#startShare").addEventListener("click", () => openShare("write"));
  $$("[data-weather]").forEach((button) => button.addEventListener("click", () => chooseWeather(button)));
  $$("[data-close]").forEach((button) => button.addEventListener("click", () => closeDialog(button.closest("dialog"))));
  $$("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => { if (event.target === dialog) closeDialog(dialog); }));
  $("#shareText").addEventListener("input", (event) => { $("#charCount").textContent = `${event.target.value.length} / 600`; });
  $("#submitShare").addEventListener("click", submitShare);
  $("#dictateButton").addEventListener("click", startDictation);
  $$(".swatch").forEach((button) => button.addEventListener("click", () => { model.color = button.dataset.color; $$(".swatch").forEach((swatch) => swatch.classList.toggle("active", swatch === button)); }));
  canvas.addEventListener("pointerdown", drawStart); canvas.addEventListener("pointermove", drawMove); canvas.addEventListener("pointerup", drawEnd); canvas.addEventListener("pointercancel", drawEnd);
  $("#undoDraw").addEventListener("click", () => { model.strokes.pop(); paintCanvas(); });
  $("#clearDraw").addEventListener("click", () => { model.strokes = []; paintCanvas(); });
  $("#shareCanvas").addEventListener("click", () => { if (!model.strokes.length) { showToast("先画一笔也可以"); return; } openShare("draw"); });
  $("#playTune").addEventListener("click", playTune); $("#musicOpen").addEventListener("click", playTune);
  $("#drawMore").addEventListener("click", () => { closeDialog($("#comfortDialog")); setView("home"); $("#createZone").scrollIntoView({ behavior: "smooth" }); });
  const openRhythm = () => $("#rhythmDialog").showModal();
  $("#tapRhythm").addEventListener("click", () => { closeDialog($("#comfortDialog")); openRhythm(); });
  $("#rhythmOpen").addEventListener("click", openRhythm);
  $$("[data-beat]").forEach((button) => button.addEventListener("click", tapBeat));
  window.addEventListener("resize", resizeCanvas);
}

$("#dateLabel").textContent = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(new Date()) + " · 给心情一点空间";
bindEvents();
resizeCanvas();
