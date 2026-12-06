const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const model = { stage: "greet", weather: "", feeling: "", afterState: "", nextTopic: "", color: "#df876f", strokes: [], activeStroke: null, counts: { shares: 0, weather: {}, modes: {} }, journeys: [], lastJourney: null, chatHistory: [], emotionRequestId: 0, urgent: false, audio: null, recognition: null, toastTimer: 0, scene: "sun", patterns: [], sequence: null, synth: null, fallbackTimer: 0, step: 0, videoUrl: "", localImageUrl: "", humStream: null, humAudio: null, humFrame: 0, humPoints: [] };
const canvas = $("#moodCanvas");
const ctx = canvas.getContext("2d");

function showToast(message) {
  const toast = $("#toast"); toast.textContent = message; toast.classList.add("show");
  clearTimeout(model.toastTimer); model.toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function setBuddy(state, message) {
  $("#buddyScene").dataset.state = state;
  $("#buddyLine").textContent = message;
  const islandBubble = $("#islandBuddyBubble");
  if (islandBubble) islandBubble.textContent = message;
}

const stageOrder = ["greet", "share", "understand", "relax", "followup", "done"];
function setStage(stage) {
  model.stage = stage;
  const index = stageOrder.indexOf(stage);
  $$("#journeySteps span").forEach((item) => {
    const position = stageOrder.indexOf(item.dataset.stage);
    item.classList.toggle("is-current", position === index);
    item.classList.toggle("is-done", position < index);
  });
}

const greetingLines = ["嗨，我是开心贝贝！", "见到你真好呀。", "今天不用急，我们慢慢来。", "准备好出发了吗？"];
function startGreeting() {
  const overlay = $("#greetingOverlay");
  const line = $("#greetingLine");
  let index = 0;
  const timer = setInterval(() => {
    index = (index + 1) % greetingLines.length;
    line.textContent = greetingLines[index];
  }, 2400);
  $("#greetingStart").addEventListener("click", () => {
    clearInterval(timer);
    overlay.classList.add("is-hidden");
    setStage("share");
    setBuddy("happy", "我们出发咯！先去心情小屋说说此刻的感受。");
    if (window.openIslandFeature) window.openIslandFeature("mood");
    else openShare("write");
  });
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
  const modeNames = { write: "写一写", voice: "说一说", draw: "画一画", hum: "编节奏", sing: "哼唱", weather: "选天气" };
  const mode = Object.entries(model.counts.modes).sort((a, b) => b[1] - a[1])[0];
  const recent = model.lastJourney || model.journeys[model.journeys.length - 1];
  $("#weatherSummary").textContent = recent?.feeling !== "未选择" && recent?.feeling ? recent.feeling : recent?.weather !== "未选择" && recent?.weather ? recent.weather : weather?.[0] || "—";
  $("#styleSummary").textContent = mode ? modeNames[mode[0]] : "—";
  $("#alertCard").hidden = !model.urgent;
  $("#exportSummary").disabled = !$("#summaryConsent").checked || model.journeys.length === 0;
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

function chooseFeeling(button) {
  model.feeling = button.dataset.feeling;
  $$('[data-feeling]').forEach((option) => option.classList.toggle("selected", option.dataset.feeling === model.feeling));
}

function chooseReflection(button, kind) {
  const value = kind === "after" ? "afterState" : "nextTopic";
  model[value] = button.dataset[kind];
  $$(`[data-${kind}]`).forEach((option) => option.classList.toggle("selected", option.dataset[kind] === model[value]));
}

function openShare(mode = "write") {
  const titles = { write: "此刻的心里，像什么天气？", voice: "你想先说哪一句？", draw: "如果心情有颜色，它会是什么样？", hum: "要不要敲一个自己的小节奏？", weather: "今天的心情天气是？" };
  $("#dialogTitle").textContent = titles[mode] || titles.write;
  $("#dialogPrompt").textContent = mode === "voice" ? "点一下语音输入，再慢慢说。浏览器语音服务如何处理音频，取决于浏览器的隐私设置；转写文字只留在本页。" : "写一句也好，只有几个字也好。这里不需要标准答案。";
  $("#shareText").value = ""; $("#charCount").textContent = "0 / 600";
  $("#shareDialog").dataset.mode = mode;
  $("#voiceStatus").textContent = "";
  $("#guardianAIConsent").checked = false;
  $("#emotionInsight").hidden = true;
  $("#shareChatReply").hidden = true; $("#shareChatReply").textContent = "";
  setStage("share");
  $("#shareDialog").showModal();
  if (mode === "voice") setTimeout(startDictation, 250);
}

function concernDetected(text) {
  return /(不想活|不想再活|自杀|伤害自己|伤害他人|想死|结束生命|活着没意思|没人需要我|马上会伤害)/i.test(text);
}

const islandWeatherByWeather = { 晴朗: "sunny", 多云: "cloudy", 下雨: "rain", 有风: "windy", 说不清: "cloudy" };
const islandWeatherByFeeling = { 难过: "rain", 疲惫: "rain", 担心: "rain", 生气: "windy", 轻松: "sunny", 开心: "sunny", 平静: "sunny", 混合: "cloudy", 说不清: "cloudy" };
function syncIslandWeather(feeling, weather) {
  const key = islandWeatherByWeather[weather] || islandWeatherByFeeling[feeling];
  if (key) window.setIslandWeather?.(key);
}

const comfortPool = ["playTune", "drawMore", "comfortChat", "breatheOpen", "tapRhythm", "generativeArtOpen", "imageOpen", "videoOpen", "appointmentOpen"];
const comfortPlans = {
  难过: ["playTune", "breatheOpen", "comfortChat"],
  疲惫: ["playTune", "breatheOpen", "comfortChat"],
  担心: ["breatheOpen", "playTune", "drawMore"],
  生气: ["breatheOpen", "tapRhythm", "playTune"],
  轻松: ["drawMore", "generativeArtOpen", "tapRhythm"],
  开心: ["drawMore", "generativeArtOpen", "tapRhythm"],
  平静: ["drawMore", "generativeArtOpen", "playTune"],
  混合: ["drawMore", "comfortChat", "playTune"],
  说不清: ["drawMore", "comfortChat", "playTune"]
};
const comfortWeatherPlans = {
  晴朗: ["drawMore", "generativeArtOpen", "playTune"],
  多云: ["playTune", "drawMore", "comfortChat"],
  下雨: ["playTune", "breatheOpen", "comfortChat"],
  有风: ["breatheOpen", "tapRhythm", "playTune"]
};
function applyComfortPlan(feeling, weather, preferredId) {
  let primary = comfortPlans[feeling] || comfortWeatherPlans[weather] || ["playTune", "drawMore", "comfortChat"];
  if (preferredId && !primary.includes(preferredId)) primary = [preferredId, ...primary].slice(0, 3);
  const groups = $$("#comfortDialog .comfort-choices");
  for (const id of primary) groups[0].append($("#" + id));
  for (const id of comfortPool) if (!primary.includes(id)) groups[1].append($("#" + id));
}
function hideComfortChoices() {
  $$(".comfort-choices, .comfort-group-title, #comfortMoreWrap, #comfortMoreToggle").forEach((node) => { node.hidden = true; });
}
function showComfortChoices() {
  $$(".comfort-choices, .comfort-group-title, #comfortMoreToggle").forEach((node) => { node.hidden = false; });
  $("#comfortMoreWrap").hidden = true;
  $("#comfortMoreToggle").textContent = "看看其他放松方式 ↓";
}

function recommendActivity(feeling, weather) {
  const map = {
    轻松: ["drawMore", "你选了轻松。想在心情画布上画几笔吗？也可以换别的活动。"],
    开心: ["drawMore", "你选了开心。可以在画布上留下一点颜色，也可以换一种体验。"],
    担心: ["playTune", "你选了担心。也许先听一段慢一点的音乐会比较舒服；不合适就选别的。"],
    难过: ["playTune", "你选了难过。可以先听一段柔和旋律，也可以画画、找老师聊聊。"],
    生气: ["tapRhythm", "你选了生气。要不要试试自己编个节奏？这只是一个可跳过的建议。"],
    疲惫: ["playTune", "你选了疲惫。可以先听一会儿柔和音乐，或什么都不做，安静待一会儿。"],
    说不清: ["drawMore", "还说不清也没关系。可以先在画布上随手画几笔，不需要解释它。"]
  };
  const weatherMap = { 晴朗: "drawMore", 多云: "tapRhythm", 下雨: "playTune", 有风: "tapRhythm", "说不清": "drawMore" };
  const suggestion = map[feeling];
  const recommended = suggestion?.[0] || weatherMap[weather] || "";
  applyComfortPlan(feeling, weather, recommended);
  $$(".comfort-choices button").forEach((button) => button.classList.toggle("recommended", button.id === recommended));
  return suggestion?.[1] || (weather ? `你选了「${weather}」天气。也许可以先试试${recommended === "playTune" ? "音乐" : recommended === "tapRhythm" ? "节奏" : "画布"}；也可以挑别的。` : "谢谢你把这一小片心情交给我。可以先听、画、做一段节奏，或找老师聊聊。" );
}

function submitShare() {
  const text = $("#shareText").value.trim();
  const mode = $("#shareDialog").dataset.mode || "write";
  if (!text && !model.weather && !model.feeling && mode !== "draw" && mode !== "hum" && mode !== "voice") {
    showToast("可以写一句，或者选个天气再分享"); return;
  }
  const danger = concernDetected(text);
  const aiConsent = $("#guardianAIConsent").checked;
  const chosenFeeling = model.feeling;
  const chosenWeather = model.weather;
  model.counts.shares += 1;
  model.counts.modes[mode] = (model.counts.modes[mode] || 0) + 1;
  if (chosenWeather) model.counts.weather[chosenWeather] = (model.counts.weather[chosenWeather] || 0) + 1;
  model.lastJourney = { feeling: chosenFeeling, weather: chosenWeather, mode, activity: "", completed: false };
  if (danger) model.urgent = true;
  model.weather = "";
  model.feeling = "";
  $$('[data-weather]').forEach((option) => option.classList.remove("selected"));
  $$('[data-feeling]').forEach((option) => option.classList.remove("selected"));
  $("#shareDialog").close();
  setStage("understand");
  syncIslandWeather(chosenFeeling, chosenWeather);
  if (danger) {
    setBuddy("support", "谢谢你告诉我。你现在不用一个人面对。");
    $("#comfortTitle").textContent = "谢谢你告诉我";
    $("#comfortCopy").textContent = "现在请先停一下，找身边的老师、家长或你信任的大人陪着你。如果你或别人马上有危险，请立刻告诉附近的大人并联系当地紧急服务。";
    hideComfortChoices();
    $("#musicSearchForm").hidden = true; $("#finishActivity").hidden = true;
    $(".dialog-later").textContent = "我会去找一位大人";
    $("#comfortDialog").showModal();
  } else {
    setBuddy("calm", "谢谢你分享这一小片心情。我们慢慢来。");
    $("#comfortTitle").textContent = "谢谢你愿意分享";
    $("#comfortCopy").textContent = recommendActivity(chosenFeeling, chosenWeather);
    $("#doubaoStatus").textContent = "";
    showComfortChoices();
    $("#finishActivity").hidden = false;
    $("#musicSearchForm").hidden = false;
    $("#musicResults").textContent = "";
    $(".dialog-later").textContent = "我想先安静一下";
    $("#comfortDialog").showModal();
  }
  $("#shareText").value = "";
  $("#musicSearchInput").value = "";
  $("#guardianAIConsent").checked = false;
  if (!danger && aiConsent && text) requestEmotionAnalysis(text);
  renderDashboard();
}

function closeDialog(dialog) { if (dialog.open) dialog.close(); }

async function readApiResponse(response) {
  try { return await response.json(); }
  catch { return { error: "当前页面没有运行后端 API。请在本机运行 npm start，或部署配置好的 API 服务。" }; }
}

function startDictation(textSelector = "#shareText", statusSelector = "#voiceStatus") {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) { $(statusSelector).textContent = "这个浏览器暂不支持语音输入，可以直接打字或涂画。"; return; }
  if (model.recognition) model.recognition.abort();
  const recognition = new SpeechRecognition(); model.recognition = recognition;
  recognition.lang = "zh-CN"; recognition.interimResults = true; recognition.continuous = false;
  recognition.onstart = () => { $(statusSelector).textContent = "正在听你说……"; setBuddy("listening", "我在听，你可以慢慢说。"); };
  recognition.onresult = (event) => {
    const text = [...event.results].map((result) => result[0].transcript).join("");
    const field = $(textSelector); field.value = text.slice(0, 600);
    const countSelector = textSelector === "#followupText" ? "#followupCharCount" : "#charCount";
    $(countSelector).textContent = `${field.value.length} / 600`;
  };
  recognition.onerror = () => { $(statusSelector).textContent = "没有听清也没关系，可以再试一次或打字。"; };
  recognition.onend = () => {
    if (model.recognition === recognition) model.recognition = null;
    if ($(statusSelector).textContent === "正在听你说……") $(statusSelector).textContent = "语音已转成文字，可以检查或修改。";
  };
  try { recognition.start(); } catch { $(statusSelector).textContent = "语音输入暂时无法启动，请稍后再试。"; }
}

function playTune() {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) { showToast("此设备暂不支持播放旋律"); return; }
  if (model.audio) { model.audio.close().catch(() => showToast("上一段旋律无法关闭，请刷新页面。")); }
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

const scenes = {
  sun: { bpm: 76, notes: ["C5", "G4", "A4"], patterns: [[0, 4], [2, 6], [0, 3, 5, 7]], label: "暖阳" },
  rain: { bpm: 68, notes: ["A4", "E4", "D5"], patterns: [[0, 3, 6], [2, 5], [1, 4, 7]], label: "雨点" },
  wind: { bpm: 84, notes: ["D5", "A4", "G4"], patterns: [[0, 5], [2, 6], [1, 3, 5, 7]], label: "微风" }
};

function renderSequencer() {
  const grid = $("#sequencer");
  const trackNames = ["✨", "♫", "·"];
  grid.innerHTML = model.patterns.map((steps, track) => `<div class="sequencer-row"><span class="sequencer-track" aria-hidden="true">${trackNames[track]}</span>${Array.from({ length: 8 }, (_, step) => `<button type="button" class="sequencer-cell${steps.includes(step) ? " on" : ""}" data-track="${track}" data-step="${step}" aria-label="第${track + 1}层第${step + 1}拍" aria-pressed="${steps.includes(step)}"></button>`).join("")}</div>`).join("");
  $$(".sequencer-cell", grid).forEach((cell) => cell.addEventListener("click", () => {
    const track = Number(cell.dataset.track), step = Number(cell.dataset.step), steps = model.patterns[track];
    model.patterns[track] = steps.includes(step) ? steps.filter((item) => item !== step) : [...steps, step].sort((a, b) => a - b);
    cell.classList.toggle("on", model.patterns[track].includes(step)); cell.setAttribute("aria-pressed", String(model.patterns[track].includes(step)));
  }));
}

function chooseScene(name) {
  if (!scenes[name]) return;
  model.scene = name; model.patterns = scenes[name].patterns.map((track) => [...track]);
  $("#tempoSlider").value = String(scenes[name].bpm); $("#tempoValue").value = String(scenes[name].bpm);
  if (model.sequence) window.Tone.Transport.bpm.rampTo(scenes[name].bpm, .15);
  if (model.fallbackTimer) { clearInterval(model.fallbackTimer); model.fallbackTimer = window.setInterval(() => { triggerFallbackNotes(model.step); $$(".sequencer-cell").forEach((cell) => cell.classList.toggle("playing", Number(cell.dataset.step) === model.step)); model.step = (model.step + 1) % 8; }, 30000 / scenes[name].bpm); }
  $$("[data-scene]").forEach((button) => button.classList.toggle("active", button.dataset.scene === name));
  renderSequencer();
}

function triggerFallbackNotes(step) {
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return;
  const audio = model.audio && model.audio.state !== "closed" ? model.audio : new AudioContext(); model.audio = audio;
  model.patterns.forEach((track, index) => {
    if (!track.includes(step)) return;
    const oscillator = audio.createOscillator(), gain = audio.createGain();
    oscillator.type = index === 0 ? "sine" : "triangle"; oscillator.frequency.value = [523.25, 392, 659.25][index];
    gain.gain.setValueAtTime(.0001, audio.currentTime); gain.gain.linearRampToValueAtTime(.035, audio.currentTime + .015); gain.gain.exponentialRampToValueAtTime(.001, audio.currentTime + .28);
    oscillator.connect(gain); gain.connect(audio.destination); oscillator.start(); oscillator.stop(audio.currentTime + .3);
  });
}

async function startSequence() {
  if (model.sequence || model.fallbackTimer) return;
  const bpm = Number($("#tempoSlider").value); $("#sequencePlay").disabled = true; $("#sequenceStop").disabled = false;
  $("#soundscapeStatus").textContent = `「${scenes[model.scene].label}」正在播放 · ${bpm} BPM`;
  if (window.Tone) {
    try {
      await window.Tone.start();
      model.synth ||= new window.Tone.PolySynth(window.Tone.Synth, { oscillator: { type: "sine" }, envelope: { attack: .025, decay: .18, sustain: .12, release: .28 } }).toDestination();
      window.Tone.Transport.stop(); window.Tone.Transport.cancel(); window.Tone.Transport.bpm.value = bpm;
      model.sequence = new window.Tone.Sequence((time, step) => {
        model.patterns.forEach((track, index) => { if (track.includes(step)) model.synth.triggerAttackRelease(scenes[model.scene].notes[index], "8n", time, .28); });
        window.Tone.Draw.schedule(() => {
          $$(".sequencer-cell").forEach((cell) => cell.classList.toggle("playing", Number(cell.dataset.step) === step));
        }, time);
      }, Array.from({ length: 8 }, (_, index) => index), "8n").start(0);
      window.Tone.Transport.start();
      return;
    } catch (error) {
      stopSequence(); $("#soundscapeStatus").textContent = "音频暂时无法启动，请再点一次播放。"; return;
    }
  }
  $("#soundscapeStatus").textContent = `「${scenes[model.scene].label}」正在播放 · 基础音色模式`;
  const tick = () => { triggerFallbackNotes(model.step); $$(".sequencer-cell").forEach((cell) => cell.classList.toggle("playing", Number(cell.dataset.step) === model.step)); model.step = (model.step + 1) % 8; };
  model.step = 0; tick(); model.fallbackTimer = window.setInterval(tick, 30000 / bpm);
}

function stopSequence() {
  if (model.sequence) { model.sequence.stop(); model.sequence.dispose(); model.sequence = null; window.Tone?.Transport.stop(); window.Tone?.Transport.cancel(); }
  if (model.fallbackTimer) { clearInterval(model.fallbackTimer); model.fallbackTimer = 0; }
  $("#sequencePlay").disabled = false; $("#sequenceStop").disabled = true;
  $("#soundscapeStatus").textContent = "点格子加音符，或直接播放一段轻柔声景。";
  $$(".sequencer-cell").forEach((cell) => cell.classList.remove("playing"));
}

function clearLocalImage() {
  if (model.localImageUrl) URL.revokeObjectURL(model.localImageUrl);
  model.localImageUrl = "";
  const preview = $("#localImagePreview"); preview.removeAttribute("src"); preview.hidden = true;
  $("#localImageFile").value = ""; $("#clearLocalImage").hidden = true;
}

function loadLocalImage(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 8 * 1024 * 1024) {
    event.target.value = ""; showToast("请选择 8 MB 以内的 JPG、PNG 或 WebP 图片。"); return;
  }
  if (model.localImageUrl) URL.revokeObjectURL(model.localImageUrl);
  model.localImageUrl = URL.createObjectURL(file);
  const preview = $("#localImagePreview"); preview.src = model.localImageUrl; preview.hidden = false;
  $("#clearLocalImage").hidden = false;
  if (model.lastJourney) model.lastJourney.activity = "本机图片查看";
}
function paintHumLine() {
  const canvas = $("#humCanvas"), context = canvas.getContext("2d"), width = canvas.width, height = canvas.height;
  context.clearRect(0, 0, width, height); context.fillStyle = "#fffaf2"; context.fillRect(0, 0, width, height);
  context.strokeStyle = "#efe7dc"; context.lineWidth = 1;
  for (const y of [height * .25, height * .5, height * .75]) { context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke(); }
  if (model.humPoints.length < 2) return;
  const points = model.humPoints.slice(-100), step = width / Math.max(points.length - 1, 1);
  const gradient = context.createLinearGradient(0, 0, width, height); gradient.addColorStop(0, "#e39476"); gradient.addColorStop(.52, "#9d8db5"); gradient.addColorStop(1, "#78a895");
  context.beginPath(); context.strokeStyle = gradient; context.lineWidth = 6; context.lineCap = "round"; context.lineJoin = "round";
  points.forEach((point, index) => { const x = index * step, y = height - 24 - point.pitch * (height - 48); if (index === 0) context.moveTo(x, y); else context.lineTo(x, y); }); context.stroke();
}

function estimateHumPitch(buffer, sampleRate) {
  let energy = 0;
  for (const sample of buffer) energy += sample * sample;
  const rms = Math.sqrt(energy / buffer.length);
  if (rms < .012) return null;
  const minLag = Math.max(24, Math.floor(sampleRate / 1000)), maxLag = Math.min(280, Math.floor(sampleRate / 90), buffer.length >> 1);
  let bestLag = 0, bestScore = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    let score = 0;
    for (let i = 0; i < buffer.length - lag; i += 4) score += buffer[i] * buffer[i + lag];
    if (score > bestScore) { bestScore = score; bestLag = lag; }
  }
  if (!bestLag) return null;
  const frequency = sampleRate / bestLag;
  return Math.max(0, Math.min(1, (Math.log2(frequency) - Math.log2(90)) / (Math.log2(1000) - Math.log2(90))));
}

async function startHum() {
  if (!navigator.mediaDevices?.getUserMedia) { $("#humStatus").textContent = "当前页面无法使用麦克风。请在 localhost 或 HTTPS 页面打开，并确认浏览器支持。"; return; }
  $("#humStart").disabled = true; $("#humStatus").textContent = "正在请求麦克风权限……"; model.humPoints = []; paintHumLine();
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    if (!$("#humDialog").open) { stream.getTracks().forEach((track) => track.stop()); $("#humStart").disabled = false; return; }
    model.humStream = stream;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) throw new Error("当前设备不支持本地声音分析。");
    model.humAudio = new AudioContext();
    const source = model.humAudio.createMediaStreamSource(model.humStream), analyser = model.humAudio.createAnalyser();
    analyser.fftSize = 1024; source.connect(analyser);
    const samples = new Float32Array(analyser.fftSize), began = performance.now();
    $("#humStop").disabled = false; $("#humStatus").textContent = "开始吧，轻轻哼一段。声音不会被录制或上传。";
    const frame = () => {
      analyser.getFloatTimeDomainData(samples);
      const pitch = estimateHumPitch(samples, model.humAudio.sampleRate);
      if (pitch !== null) model.humPoints.push({ pitch });
      paintHumLine();
      if (performance.now() - began >= 8000) { stopHum(true); return; }
      model.humFrame = requestAnimationFrame(frame);
    };
    model.humFrame = requestAnimationFrame(frame);
  } catch (error) {
    stopHum(false); $("#humStatus").textContent = error.name === "NotAllowedError" ? "麦克风权限未开启。没关系，可以继续用文字、画画或节奏表达。" : error.message || "麦克风暂时无法启动。";
  }
}

function stopHum(completed = false) {
  if (model.humFrame) cancelAnimationFrame(model.humFrame); model.humFrame = 0;
  model.humStream?.getTracks().forEach((track) => track.stop()); model.humStream = null;
  if (model.humAudio && model.humAudio.state !== "closed") model.humAudio.close(); model.humAudio = null;
  $("#humStart").disabled = false; $("#humStop").disabled = true; paintHumLine();
  if (completed) {
    if (model.lastJourney) model.lastJourney.activity = "哼唱声音线条";
    $("#humStatus").textContent = model.humPoints.length ? "这条线记录了声音的起伏，不代表任何情绪判断。" : "我没有听到清楚的音高也没关系，可以再试一次。";
  }
}

async function searchNetease(event) {
  event.preventDefault();
  const query = $("#musicSearchInput").value.trim(), results = $("#musicResults");
  if (!query) { results.textContent = "先输入歌名或音乐关键词。"; return; }
  results.textContent = "正在连接本机网易云音乐开源服务……";
  try {
    let response, service = null;
    try { const health = await fetch("/api/health", { cache: "no-store" }); if (health.ok) service = await health.json(); } catch { service = null; }
    const endpoint = service?.ok ? `/api/music/search?keywords=${encodeURIComponent(query)}` : `http://127.0.0.1:3000/search?keywords=${encodeURIComponent(query)}`;
    response = await fetch(endpoint);
    if (!response.ok) throw new Error("搜索服务暂不可用");
    const payload = await response.json(), songs = payload.result?.songs || payload.songs || [];
    results.replaceChildren();
    if (!songs.length) { results.textContent = "没有找到歌曲，可以换个关键词试试。"; return; }
    songs.slice(0, 5).forEach((song) => {
      const row = document.createElement("div"), title = document.createElement("b"), artist = document.createElement("span"), link = document.createElement("a");
      row.className = "music-result"; title.textContent = song.name || "未命名歌曲";
      artist.textContent = (song.artists || song.ar || []).map((item) => item.name).join("、");
      link.href = `https://music.163.com/#/song?id=${encodeURIComponent(song.id)}`; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "打开试听";
      link.addEventListener("click", () => { if (model.lastJourney) model.lastJourney.activity = "网易云音乐"; });
      row.append(title, artist, link); results.append(row);
    });
  } catch {
    results.textContent = "还没有连上音乐服务。演示时请先启动开源 NeteaseCloudMusicApi（本机 3000 端口）；也可以直接听贝贝原创旋律。";
  }
}

function loadVideo(event) {
  const file = event.target.files?.[0], video = $("#videoPreview");
  if (!file) return;
  if (file.size > 100 * 1024 * 1024) { event.target.value = ""; $("#videoStatus").textContent = "视频请控制在 100 MB 以内，再在本机提取画面。"; return; }
  if (model.videoUrl) URL.revokeObjectURL(model.videoUrl);
  model.videoUrl = URL.createObjectURL(file); video.src = model.videoUrl; video.hidden = false;
  $("#captureFrame").disabled = true; $("#downloadFrame").hidden = true; $("#videoStatus").textContent = "视频已在本机打开，暂停到你喜欢的画面再提取。";
  video.onloadeddata = () => { $("#captureFrame").disabled = false; };
}

function captureVideoFrame() {
  const video = $("#videoPreview"), output = $("#videoFrame"), context = output.getContext("2d");
  if (!video.videoWidth || !video.videoHeight) { $("#videoStatus").textContent = "请先等待视频加载完成。"; return; }
  const scale = Math.min(1, 1600 / video.videoWidth, 1200 / video.videoHeight);
  output.width = Math.round(video.videoWidth * scale); output.height = Math.round(video.videoHeight * scale);
  context.drawImage(video, 0, 0, output.width, output.height);
  output.toBlob((blob) => {
    if (!blob) { $("#videoStatus").textContent = "画面提取失败，请换一个视频再试。"; return; }
    const link = $("#downloadFrame"); if (link.dataset.url) URL.revokeObjectURL(link.dataset.url);
    link.dataset.url = URL.createObjectURL(blob); link.href = link.dataset.url; link.hidden = false;
    $("#videoStatus").textContent = "画面已在本机提取完成，可以下载保存。";
    if (model.lastJourney) model.lastJourney.activity = "提取视频画面";
  }, "image/png");
}

function prepareAppointment() {
  const note = $("#appointmentNeed").value.trim() || "我想找一位老师聊聊，方便时请问问我。";
  const card = $("#appointmentNote"); card.hidden = false;
  card.textContent = `可以把这句话告诉班主任、家长或学校心理老师：“${note}（我希望${$("#appointmentTime").value}聊聊）”。本原型没有发送预约。`;
  if (model.lastJourney) model.lastJourney.activity = "准备联系心理老师";
}

function speakResponse() {
  speakText($("#comfortCopy").textContent);
}

function speakText(text) {
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { showToast("这个浏览器暂不支持语音朗读，可以看屏幕上的文字。"); return; }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "zh-CN"; utterance.rate = .92; window.speechSynthesis.speak(utterance);
}

function speakPhase(label) {
  if (!$("#breatheVoice").checked || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(label);
  utterance.lang = "zh-CN"; utterance.rate = 0.75;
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
      state.step = 0; state.cycle += 1;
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

function renderEmotionInsight(payload) {
  const panel = $("#emotionInsight");
  panel.replaceChildren();
  const chips = [payload.feeling && `心情线索 · ${payload.feeling}`, payload.weather && `天气 · ${payload.weather}`, payload.energy && `精力 · ${payload.energy}`, ...(payload.colors || []).map((color) => `颜色 · ${color}`)].filter(Boolean);
  for (const text of chips) {
    const chip = document.createElement("span");
    chip.textContent = text;
    panel.append(chip);
  }
  panel.hidden = chips.length === 0;
  const activityButtons = { music: "#playTune", draw: "#drawMore", chat: "#comfortChat", rhythm: "#tapRhythm", rest: "#finishActivity" };
  applyComfortPlan(payload.feeling, payload.weather, activityButtons[payload.activity]?.slice(1));
  syncIslandWeather(payload.feeling, payload.weather);
  $$(".comfort-choices button").forEach((button) => button.classList.remove("recommended"));
  $(activityButtons[payload.activity])?.classList.add("recommended");
  if (payload.musicQuery) $("#musicSearchInput").value = payload.musicQuery;
}

async function requestEmotionAnalysis(text) {
  const requestId = ++model.emotionRequestId, journey = model.lastJourney;
  $("#doubaoStatus").textContent = "正在请豆包整理这段文字的感受线索……";
  try {
    const response = await fetch("/api/emotion", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, guardianConsent: true }) });
    const payload = await readApiResponse(response);
    if (requestId !== model.emotionRequestId || model.lastJourney !== journey) return;
    if (!response.ok) throw Object.assign(new Error(payload.error || "豆包暂时不可用。"), { urgent: payload.urgent });
    if (journey) journey.insight = { feeling: payload.feeling, weather: payload.weather, energy: payload.energy, colors: payload.colors, activity: payload.activity };
    const selfChoice = journey?.feeling;
    $("#comfortCopy").textContent = selfChoice
      ? `你自己选了「${selfChoice}」。${payload.reflection}${payload.comfort} 这可能猜错了，你觉得哪个更像你？`
      : `${payload.reflection}${payload.comfort} 这可能猜错了，你觉得像你吗？`;
    renderEmotionInsight(payload);
    $("#doubaoStatus").textContent = "AI线索仅供你确认，不是诊断或风险评估。";
  } catch (error) {
    if (requestId !== model.emotionRequestId) return;
    if (error.urgent) {
      model.urgent = true; hideComfortChoices(); $("#musicSearchForm").hidden = true; $("#finishActivity").hidden = true;
      $("#comfortTitle").textContent = "请先找一位可信任的大人"; $("#comfortCopy").textContent = error.message;
      setBuddy("support", "谢谢你告诉我。请先去找身边可信任的大人。" ); renderDashboard();
    }
    $("#doubaoStatus").textContent = error.message || "豆包暂不可用；内容没有发送成功。";
  }
}

async function sendAIChat({ speak = false } = {}) {
  const message = $("#followupText").value.trim();
  if (!$("#guardianChatConsent").checked) { $("#chatStatus").textContent = "请先确认监护人/学校已授权，并同意本次发送。"; return; }
  if (!message) { $("#chatStatus").textContent = "先写一句或用语音说一句吧。"; return; }
  if (concernDetected(message)) { $("#chatStatus").textContent = "这段内容不会发送给 AI。请马上找身边可信任的大人陪伴。"; model.urgent = true; renderDashboard(); return; }
  const button = $("#sendAIChat"); button.disabled = true; $("#chatStatus").textContent = "贝贝正在认真听……";
  try {
    const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, history: model.chatHistory.slice(-6), guardianConsent: true }) });
    const payload = await readApiResponse(response);
    if (!response.ok) throw Object.assign(new Error(payload.error || "豆包暂时不可用。"), { urgent: payload.urgent });
    model.chatHistory.push({ role: "user", content: message }, { role: "assistant", content: payload.reply }); model.chatHistory = model.chatHistory.slice(-6);
    $("#chatReply").textContent = payload.reply; $("#chatReply").hidden = false; $("#chatStatus").textContent = "回复仅留在本页内存；每轮发送都需要你主动点击。";
    if (speak) speakText(payload.reply);
  } catch (error) {
    $("#chatStatus").textContent = error.message || "豆包暂不可用；内容没有发送成功。";
    if (error.urgent) { model.urgent = true; setBuddy("support", "谢谢你告诉我。请先去找身边可信任的大人。" ); renderDashboard(); }
  } finally { button.disabled = false; }
}

function beginVoiceDialog(button, statusSelector, onText) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) { $(statusSelector).textContent = "这个浏览器暂不支持语音识别，可以打字和贝贝聊。"; return; }
  if (model.voiceChatRecognition) { model.voiceChatRecognition.abort(); return; }
  const recognition = new Recognition();
  model.voiceChatRecognition = recognition;
  recognition.lang = "zh-CN"; recognition.interimResults = false; recognition.maxAlternatives = 1;
  button.dataset.label ||= button.textContent;
  button.textContent = "■ 停止倾听";
  $(statusSelector).textContent = "贝贝在听，说完会为你朗读回应。";
  recognition.onresult = (event) => onText(event.results[0][0].transcript);
  recognition.onerror = () => { $(statusSelector).textContent = "这次没有听清，可以再说一次或打字。"; };
  recognition.onend = () => { model.voiceChatRecognition = null; button.textContent = button.dataset.label; };
  recognition.start();
}

function startVoiceChat() {
  if (!$("#guardianChatConsent").checked) { $("#chatStatus").textContent = "请先确认监护人/学校已授权，并同意本次发送。"; return; }
  beginVoiceDialog($("#voiceChatStart"), "#chatStatus", (transcript) => {
    $("#followupText").value = transcript;
    $("#followupCharCount").textContent = `${transcript.length} / 600`;
    sendAIChat({ speak: true });
  });
}

async function sendShareChat(message) {
  const reply = $("#shareChatReply");
  if (!$("#guardianAIConsent").checked) { reply.hidden = false; reply.textContent = "请先勾选监护人/学校授权，再和贝贝语音对话。"; return; }
  if (!message) return;
  if (concernDetected(message)) {
    model.urgent = true; renderDashboard();
    reply.hidden = false; reply.textContent = "这段内容不会发送给 AI。请马上找身边可信任的大人陪伴。";
    return;
  }
  reply.hidden = false; reply.textContent = "贝贝正在认真听……";
  try {
    const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message, history: model.chatHistory.slice(-6), guardianConsent: true }) });
    const payload = await readApiResponse(response);
    if (!response.ok) throw Object.assign(new Error(payload.error || "豆包暂时不可用。"), { urgent: payload.urgent });
    model.chatHistory.push({ role: "user", content: message }, { role: "assistant", content: payload.reply }); model.chatHistory = model.chatHistory.slice(-6);
    reply.textContent = payload.reply;
    speakText(payload.reply);
  } catch (error) {
    reply.textContent = error.message || "豆包暂不可用；内容没有发送成功。";
    if (error.urgent) { model.urgent = true; setBuddy("support", "谢谢你告诉我。请先去找身边可信任的大人。"); renderDashboard(); }
  }
}

function startShareVoiceChat() {
  beginVoiceDialog($("#shareVoiceChat"), "#voiceStatus", (transcript) => {
    $("#shareText").value = transcript;
    $("#charCount").textContent = `${transcript.length} / 600`;
    sendShareChat(transcript);
  });
}

function artRandom(index) {
  const value = Math.sin((model.artSeed + index) * 12.9898) * 43758.5453;
  return value - Math.floor(value);
}

function paintGenerativeArt(timestamp = 0) {
  const dialog = $("#generativeArtDialog");
  if (!dialog.open) return;
  const canvas = $("#generativeArtCanvas"), context = canvas.getContext("2d");
  const palettes = {
    sun: ["#fff4d7", "#f4bb86", "#e9927e", "#9cc7a5"],
    sea: ["#e2f4f2", "#85c5cd", "#81a9c8", "#c3d9b0"],
    dream: ["#eee9f8", "#b7a7d4", "#879bc6", "#edb4b6"]
  };
  const colors = palettes[model.artTheme || "sun"];
  const time = timestamp * 0.00045;
  const gradient = context.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, colors[0]); gradient.addColorStop(1, "#fffaf0");
  context.fillStyle = gradient; context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = "multiply";
  for (let index = 0; index < 9; index += 1) {
    const x = artRandom(index * 4) * canvas.width + Math.sin(time + index) * 34;
    const y = artRandom(index * 4 + 1) * canvas.height + Math.cos(time * 0.8 + index) * 28;
    const radius = 100 + artRandom(index * 4 + 2) * 170;
    const blob = context.createRadialGradient(x, y, 4, x, y, radius);
    blob.addColorStop(0, `${colors[1 + (index % 3)]}88`); blob.addColorStop(1, `${colors[1 + (index % 3)]}00`);
    context.fillStyle = blob; context.beginPath(); context.arc(x, y, radius, 0, Math.PI * 2); context.fill();
  }
  context.globalCompositeOperation = "source-over";
  for (let line = 0; line < 7; line += 1) {
    context.beginPath();
    for (let x = -20; x <= canvas.width + 20; x += 12) {
      const y = canvas.height * (0.22 + line * 0.085) + Math.sin(x * 0.009 + time * 2 + line) * (24 + line * 4);
      if (x === -20) context.moveTo(x, y); else context.lineTo(x, y);
    }
    context.strokeStyle = `${colors[1 + (line % 3)]}72`; context.lineWidth = 2 + (line % 2); context.lineCap = "round"; context.stroke();
  }
  for (let dot = 0; dot < 36; dot += 1) {
    const x = artRandom(100 + dot * 2) * canvas.width;
    const y = artRandom(101 + dot * 2) * canvas.height + Math.sin(time * 2 + dot) * 6;
    context.fillStyle = dot % 3 ? "#fff9e9aa" : "#d5a95288";
    context.beginPath(); context.arc(x, y, 2 + artRandom(dot + 200) * 5, 0, Math.PI * 2); context.fill();
  }
  context.fillStyle = "#5d6f66"; context.font = "26px sans-serif"; context.textAlign = "center";
  context.fillText("这一刻，颜色也在慢慢呼吸", canvas.width / 2, canvas.height - 44);
  model.artAnimation = requestAnimationFrame(paintGenerativeArt);
}

function startGenerativeArt() {
  if (model.lastJourney) model.lastJourney.activity = "生成心情动态画";
  model.artSeed = Math.floor(Math.random() * 1000) + 1;
  cancelAnimationFrame(model.artAnimation);
  $("#generativeArtDialog").showModal();
  paintGenerativeArt();
}

function downloadGenerativeArt() {
  $("#generativeArtCanvas").toBlob((blob) => {
    if (!blob) return;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = "开心贝贝-心情生成画.png"; link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }, "image/png");
}


async function checkAIBackend() {
  try {
    const response = await fetch("/api/health", { cache: "no-store" });
    if (!response.ok) throw new Error("后端接口未部署");
    const health = await response.json();
    if (!health.ok) throw new Error("后端接口暂不可用");
    if (health.authRequired) {
      const sessionResponse = await fetch("/api/session", { cache: "no-store" });
      const session = await readApiResponse(sessionResponse);
      if (!sessionResponse.ok || !session.authenticated) {
        $("#guardianAIConsent").disabled = true; $("#guardianChatConsent").disabled = true; $("#sendAIChat").disabled = true;
        $("#aiTextStatus").textContent = "公网体验需要老师或监护人提供的访问码。";
        $("#aiChatStatus").textContent = "请先输入陪伴者访问码。";
        if (!$("#accessDialog").open) $("#accessDialog").showModal();
        return;
      }
      if ($("#accessDialog").open) $("#accessDialog").close();
    }
    const chatReady = health.doubaoChatConfigured === true;
    $("#guardianAIConsent").disabled = !chatReady; $("#guardianChatConsent").disabled = !chatReady; $("#sendAIChat").disabled = !chatReady;
    $("#aiTextStatus").textContent = chatReady ? "豆包对话已配置；仅在监护人/学校授权且你逐次同意时发送。" : "豆包对话未配置：请在本机 .env 设置 API Key 和聊天 Endpoint ID。";
    $("#aiChatStatus").textContent = chatReady ? "每次点击才发送；对话只保存在本页内存。" : "豆包对话未配置，暂时只能使用本地回顾。";
  } catch {
    $("#guardianAIConsent").disabled = true; $("#guardianChatConsent").disabled = true; $("#sendAIChat").disabled = true;
    $("#aiTextStatus").textContent = "当前页面没有 Node 后端 API；公网静态站点不能直接调用豆包。";
    $("#aiChatStatus").textContent = "当前页面没有 Node 后端 API；本地运行 npm start 后才可启用。";
  }
}

async function submitAccessCode(event) {
  event.preventDefault();
  const code = $("#accessCode").value;
  const button = $("#accessSubmit"); button.disabled = true; $("#accessStatus").textContent = "正在验证访问码……";
  try {
    const response = await fetch("/api/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const payload = await readApiResponse(response);
    if (!response.ok) throw new Error(payload.error || "访问码验证失败。");
    $("#accessCode").value = ""; $("#accessDialog").close(); await checkAIBackend();
  } catch (error) { $("#accessStatus").textContent = error.message || "访问码验证失败。"; }
  finally { button.disabled = false; }
}

function finishActivity() {
  if (model.lastJourney && !model.lastJourney.activity) model.lastJourney.activity = "安静休息";
  model.chatHistory = []; $("#guardianChatConsent").checked = false; $("#chatReply").hidden = true; $("#chatReply").textContent = "";
  closeDialog($("#comfortDialog"));
  setStage("followup");
  setBuddy("calm", "刚才那一小段时间，辛苦你照顾自己啦。还想和我说点什么吗？");
  $("#followupDialog").showModal();
}

function finishSession() {
  const afterText = $("#followupText").value.trim();
  const selectedAfter = model.afterState;
  if (concernDetected(afterText)) model.urgent = true;
  if (model.lastJourney) {
    model.journeys.push({ feeling: model.lastJourney.feeling || "未选择", weather: model.lastJourney.weather || "未选择", mode: model.lastJourney.mode, activity: model.lastJourney.activity || "未选择", after: model.afterState || "未选择", next: model.nextTopic || "未选择", completed: true });
    model.lastJourney.completed = true;
  }
  $("#followupText").value = ""; $("#followupCharCount").textContent = "0 / 600";
  model.chatHistory = []; $("#guardianChatConsent").checked = false;
  model.afterState = ""; model.nextTopic = "";
  $$('[data-after], [data-next]').forEach((button) => button.classList.remove("selected"));
  closeDialog($("#followupDialog")); renderDashboard();
  setStage("done");
  if (model.urgent) {
    setBuddy("support", "谢谢你告诉我。请先去找身边可信任的大人。" );
    $("#comfortTitle").textContent = "请先找一位可信任的大人";
    $("#comfortCopy").textContent = "现在请不要一个人待着。去找老师、家长或你信任的大人陪着你；如果有人马上有危险，请立刻联系附近成人和当地紧急服务。";
    hideComfortChoices(); $("#musicSearchForm").hidden = true; $("#finishActivity").hidden = true; $("#comfortDialog").showModal();
  } else {
    const encouragement = { 好一些: "听到你说好一些，真为你开心。谢谢你认真照顾自己的感受。", 差不多: "没有明显变化也可以，能停下来陪自己一会儿已经很好。", 还想有人陪: "希望有人陪的时候，可以把这句话告诉身边可信任的大人。", 说不清: "说不清也没关系，你的感受不需要马上有答案。" };
    const message = encouragement[selectedAfter] || "今天的小小旅程完成啦。谢谢你愿意照顾自己的心情。";
    model.lastJourney = null; setBuddy("happy", message); showToast(message);
    window.setIslandWeather?.(selectedAfter === "好一些" ? "sunny" : "cloudy", { rainbow: selectedAfter === "好一些" });
  }
}

function exportSummary() {
  if (!$("#summaryConsent").checked || !model.journeys.length) return;
  const modeNames = { write: "写字", voice: "语音", draw: "涂画", hum: "节奏", sing: "哼唱" };
  const lines = ["开心贝贝 · 脱敏陪伴卡", "本摘要由孩子同意后手动生成；不含聊天原文、录音和画作。", "", ...model.journeys.map((journey, index) => `${index + 1}. 自选心情：${journey.feeling}；天气：${journey.weather}；表达方式：${modeNames[journey.mode] || journey.mode}；体验活动：${journey.activity}；体验后感受：${journey.after}；下次想：${journey.next}${journey.insight ? `；孩子已查看的线索：${journey.insight.feeling}/${journey.insight.weather}/精力${journey.insight.energy}` : ""}`), "", "本原型没有自动发送功能。请由孩子与可信任的成年人一起决定是否转交。"];
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "开心贝贝-脱敏陪伴卡.txt"; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000); $("#summaryStatus").textContent = "陪伴卡已下载；请和孩子一起决定是否转交。";
}

function bindEvents() {
  $$("[data-view]").forEach((button) => button.addEventListener("click", () => setView(button.dataset.view)));
  $$("[data-scroll]").forEach((button) => button.addEventListener("click", () => { setView("home"); setTimeout(() => $("#" + button.dataset.scroll).scrollIntoView({ behavior: "smooth" }), 30); }));
  $$("[data-mode]").forEach((button) => button.addEventListener("click", () => {
    if (button.dataset.mode === "hum") openRhythm();
    else if (button.dataset.mode === "sing") $("#humDialog").showModal();
    else openShare(button.dataset.mode);
  }));
  $("#startShare").addEventListener("click", () => openShare("write"));
  $$("[data-weather]").forEach((button) => button.addEventListener("click", () => chooseWeather(button)));
  $$("[data-feeling]").forEach((button) => button.addEventListener("click", () => chooseFeeling(button)));
  $$("[data-close]").forEach((button) => button.addEventListener("click", () => closeDialog(button.closest("dialog"))));
  $$("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => { if (event.target === dialog) closeDialog(dialog); }));
  $("#accessForm").addEventListener("submit", submitAccessCode);
  $("#accessDialog").addEventListener("close", () => { $("#accessCode").value = ""; });
  [$("#shareDialog"), $("#followupDialog")].forEach((dialog) => dialog.addEventListener("close", () => {
    if (model.recognition) { model.recognition.abort(); model.recognition = null; }
    model.voiceChatRecognition?.abort();
  }));
  $("#comfortDialog").addEventListener("close", () => window.speechSynthesis?.cancel());
  $("#shareText").addEventListener("input", (event) => { $("#charCount").textContent = `${event.target.value.length} / 600`; });
  $("#submitShare").addEventListener("click", submitShare);
  $("#dictateButton").addEventListener("click", startDictation);
  $("#shareVoiceChat").addEventListener("click", startShareVoiceChat);
  $("#shareGoDraw").addEventListener("click", () => {
    closeDialog($("#shareDialog"));
    if (window.openIslandFeature) window.openIslandFeature("art");
    else { setView("home"); setTimeout(() => $("#createZone").scrollIntoView({ behavior: "smooth" }), 30); }
  });
  $("#shareGoHum").addEventListener("click", () => { closeDialog($("#shareDialog")); $("#humDialog").showModal(); });
  $("#comfortChat").addEventListener("click", finishActivity);
  $("#comfortMoreToggle").addEventListener("click", () => {
    const wrap = $("#comfortMoreWrap");
    wrap.hidden = !wrap.hidden;
    $("#comfortMoreToggle").textContent = wrap.hidden ? "看看其他放松方式 ↓" : "收起 ↑";
  });
  $("#breatheOpen").addEventListener("click", () => { stopBreathing(); $("#breatheDialog").showModal(); });
  $("#breatheStart").addEventListener("click", startBreathing);
  $("#breatheDone").addEventListener("click", () => {
    if (model.lastJourney) model.lastJourney.activity = "箱式呼吸";
    closeDialog($("#breatheDialog"));
    finishActivity();
  });
  $("#breatheDialog").addEventListener("close", () => { stopBreathing(); window.speechSynthesis?.cancel(); });
  ["#playTune", "#drawMore", "#tapRhythm", "#generativeArtOpen", "#imageOpen", "#videoOpen", "#appointmentOpen", "#breatheOpen"].forEach((selector) => $(selector).addEventListener("click", () => setStage("relax")));
  $$(".swatch").forEach((button) => button.addEventListener("click", () => { model.color = button.dataset.color; $$(".swatch").forEach((swatch) => swatch.classList.toggle("active", swatch === button)); }));
  canvas.addEventListener("pointerdown", drawStart); canvas.addEventListener("pointermove", drawMove); canvas.addEventListener("pointerup", drawEnd); canvas.addEventListener("pointercancel", drawEnd);
  $("#undoDraw").addEventListener("click", () => { model.strokes.pop(); paintCanvas(); });
  $("#clearDraw").addEventListener("click", () => { model.strokes = []; paintCanvas(); });
  $("#shareCanvas").addEventListener("click", () => { if (!model.strokes.length) { showToast("先画一笔也可以"); return; } openShare("draw"); });
  $("#playTune").addEventListener("click", () => { if (model.lastJourney) model.lastJourney.activity = "贝贝原创旋律"; playTune(); }); $("#musicOpen").addEventListener("click", playTune);
  $("#drawMore").addEventListener("click", () => {
    if (model.lastJourney) model.lastJourney.activity = "继续在画布创作";
    closeDialog($("#comfortDialog"));
    if (window.openIslandFeature) window.openIslandFeature("art");
    else { setView("home"); setTimeout(() => $("#createZone").scrollIntoView({ behavior: "smooth" }), 30); }
  });
  $("#imageOpen").addEventListener("click", () => { clearLocalImage(); $("#imageDialog").showModal(); });
  $("#generativeArtOpen").addEventListener("click", startGenerativeArt);
  $("#regenerateArt").addEventListener("click", () => { model.artSeed += 37; });
  $("#downloadGenerativeArt").addEventListener("click", downloadGenerativeArt);
  $$("[data-art-theme]").forEach((button) => button.addEventListener("click", () => {
    model.artTheme = button.dataset.artTheme;
    $$("[data-art-theme]").forEach((option) => option.classList.toggle("active", option === button));
  }));
  $("#generativeArtDialog").addEventListener("close", () => cancelAnimationFrame(model.artAnimation));
  $("#localImageFile").addEventListener("change", loadLocalImage);
  $("#clearLocalImage").addEventListener("click", clearLocalImage);
  $("#imageDialog").addEventListener("close", clearLocalImage);
  const openRhythm = () => { if (!model.patterns.length) chooseScene(model.scene); $("#rhythmDialog").showModal(); };
  $("#tapRhythm").addEventListener("click", () => { if (model.lastJourney) model.lastJourney.activity = "自编节奏"; closeDialog($("#comfortDialog")); openRhythm(); });
  $("#rhythmOpen").addEventListener("click", openRhythm);
  $$("[data-scene]").forEach((button) => button.addEventListener("click", () => chooseScene(button.dataset.scene)));
  $("#tempoSlider").addEventListener("input", (event) => {
    const bpm = Number(event.target.value); $("#tempoValue").value = String(bpm);
    if (model.sequence) window.Tone.Transport.bpm.rampTo(bpm, .08);
    if (model.fallbackTimer) { clearInterval(model.fallbackTimer); model.fallbackTimer = window.setInterval(() => { triggerFallbackNotes(model.step); $$(".sequencer-cell").forEach((cell) => cell.classList.toggle("playing", Number(cell.dataset.step) === model.step)); model.step = (model.step + 1) % 8; }, 30000 / bpm); }
  });
  $("#sequencePlay").addEventListener("click", startSequence); $("#sequenceStop").addEventListener("click", stopSequence);
  $("#rhythmDialog").addEventListener("close", stopSequence);
  $("#finishActivity").addEventListener("click", finishActivity);
  $("#musicSearchForm").addEventListener("submit", searchNetease);
  $("#videoOpen").addEventListener("click", () => $("#videoDialog").showModal());
  $("#videoFile").addEventListener("change", loadVideo); $("#captureFrame").addEventListener("click", captureVideoFrame);
  $("#videoDialog").addEventListener("close", () => {
    $("#videoPreview").pause(); if (model.videoUrl) URL.revokeObjectURL(model.videoUrl); model.videoUrl = "";
    if ($("#downloadFrame").dataset.url) URL.revokeObjectURL($("#downloadFrame").dataset.url);
    $("#downloadFrame").hidden = true; $("#videoPreview").hidden = true; $("#videoFile").value = "";
  });
  $("#appointmentOpen").addEventListener("click", () => { $("#appointmentNeed").value = ""; $("#appointmentNote").hidden = true; $("#appointmentDialog").showModal(); });
  $("#appointmentPrepare").addEventListener("click", prepareAppointment);
  $("#speakResponse").addEventListener("click", speakResponse);
  $("#humStart").addEventListener("click", startHum); $("#humStop").addEventListener("click", () => stopHum(true));
  $("#humDialog").addEventListener("close", () => stopHum(false));
  $("#followupDictate").addEventListener("click", () => startDictation("#followupText", "#followupVoiceStatus"));
  $("#voiceChatStart").addEventListener("click", startVoiceChat);
  $("#sendAIChat").addEventListener("click", sendAIChat);
  $("#followupText").addEventListener("input", (event) => { $("#followupCharCount").textContent = `${event.target.value.length} / 600`; });
  $$("[data-after]").forEach((button) => button.addEventListener("click", () => chooseReflection(button, "after")));
  $$("[data-next]").forEach((button) => button.addEventListener("click", () => chooseReflection(button, "next")));
  $("#finishSession").addEventListener("click", finishSession);
  $("#summaryConsent").addEventListener("change", renderDashboard); $("#exportSummary").addEventListener("click", exportSummary);
  window.addEventListener("resize", resizeCanvas);
  $("#followupDialog").addEventListener("close", () => { model.voiceChatRecognition?.abort(); window.speechSynthesis?.cancel(); });
  window.openShare = openShare; window.renderDashboard = renderDashboard; window.resizeCanvas = resizeCanvas; window.playTune = playTune; window.openRhythm = openRhythm; window.openGenerativeArt = startGenerativeArt;
}

$("#dateLabel").textContent = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" }).format(new Date()) + " · 给心情一点空间";
bindEvents();
resizeCanvas();
setTimeout(() => setBuddy("idle", "嗨，我是开心贝贝。今天不用急着做选择，想说、想画、想听歌都可以。"), 500);
checkAIBackend();
startGreeting();
