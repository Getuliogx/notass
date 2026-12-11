const BACKEND_URL = "https://notass.onrender.com";
let ws = null;
let currentMovie = null;

// ========== CONFIGURAÇÕES (vêm dos campos do widget; estes são os padrões) ==========
const DEFAULT_TIERS = [
  "9|OBRA-PRIMA|#ffd700",
  "7.5|ÓTIMO|#2ecc71",
  "6|BOM|#8bc34a",
  "4.5|MEDIANO|#ff9800",
  "3|RUIM|#ff5722",
  "0|PÉSSIMO|#e53935"
].join("\n");

const settings = {
  durationMinutes: 5,          // 0 = sem limite de tempo
  showCountdown: true,
  promptText: "Mande sua nota de 0 a 10!",
  closedText: "Votação encerrada!",
  noVotesText: "SEM VOTOS",
  tiers: parseTiers(DEFAULT_TIERS)
};

function parseTiers(raw) {
  const tiers = String(raw || "")
    .split("\n")
    .map((line) => line.split("|").map((s) => s.trim()))
    .filter((p) => p.length >= 2 && p[1] !== "" && !isNaN(parseFloat(p[0].replace(",", "."))))
    .map((p) => ({
      min: parseFloat(p[0].replace(",", ".")),
      text: p[1],
      color: p[2] || "#ffd700"
    }));
  tiers.sort((a, b) => b.min - a.min);
  return tiers.length ? tiers : parseTiers(DEFAULT_TIERS);
}

window.addEventListener("onWidgetLoad", function (obj) {
  const f = (obj.detail && obj.detail.fieldData) || {};
  if (f.durationMinutes !== undefined && f.durationMinutes !== "") {
    settings.durationMinutes = Math.max(0, Number(f.durationMinutes) || 0);
  }
  if (f.showCountdown !== undefined) settings.showCountdown = !!f.showCountdown;
  if (f.promptText) settings.promptText = f.promptText;
  if (f.closedText) settings.closedText = f.closedText;
  if (f.noVotesText) settings.noVotesText = f.noVotesText;
  if (f.tiers) settings.tiers = parseTiers(f.tiers);
  tick(true);
});

// ========== TIMER DA VOTAÇÃO ==========
const SESSION_KEY = "ratingSession";
let session = null; // { key, start }
let wasClosed = false;

function movieKey(m) {
  return [m.title, m.year, m.poster].join("|");
}

function loadSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch (e) { return null; }
}

function saveSession() {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch (e) {}
}

function startSession() {
  session = { key: movieKey(currentMovie), start: Date.now() };
  wasClosed = false;
  saveSession();
}

// Reaproveita o início salvo se for o mesmo filme (evita reiniciar o tempo ao recarregar o widget)
function syncSession(isNewMovie) {
  if (!currentMovie) return;
  if (isNewMovie) return startSession();
  if (!session) session = loadSession();
  if (!session || session.key !== movieKey(currentMovie)) startSession();
}

function isClosed() {
  if (!currentMovie || !session || settings.durationMinutes <= 0) return false;
  return Date.now() - session.start >= settings.durationMinutes * 60000;
}

function formatTime(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(s / 60)).padStart(2, "0") + ":" + String(s % 60).padStart(2, "0");
}

function updatePrompt() {
  const el = document.getElementById("prompt");
  if (!el) return;
  if (isClosed()) {
    el.textContent = settings.closedText;
  } else if (session && settings.durationMinutes > 0 && settings.showCountdown) {
    const left = settings.durationMinutes * 60000 - (Date.now() - session.start);
    el.textContent = `${settings.promptText}  ⏱ ${formatTime(left)}`;
  } else {
    el.textContent = settings.promptText;
  }
}

function tick(force) {
  if (!currentMovie) return;
  const closed = isClosed();
  if (closed !== wasClosed || force === true) {
    wasClosed = closed;
    renderRatings();
  }
  updatePrompt();
}

setInterval(tick, 1000);

// ========== CINEFY ==========
const CINEFY_CHANNEL = "carolinaporto";
const CINEFY_CHANNEL_ID = "d81e634a-3ab1-4217-bf35-94e8d3c5250a"; // do seu arquivo
let cinefySocket = null;

function connectCinefy() {
  // Pusher da Cinefy (mesmo que o seu chat usa)
  const pusherUrl = "wss://ws-sa1.pusher.com/app/69544a8f3c11bd825651?protocol=7&client=js&version=8.4.0&flash=false";
  
  cinefySocket = new WebSocket(pusherUrl);

  cinefySocket.onopen = () => {
    console.log("[Cinefy] Conectado");
    // Subscribe no chatroom
    cinefySocket.send(JSON.stringify({
      event: "pusher:subscribe",
      data: { channel: "chatroom." + CINEFY_CHANNEL_ID }
    }));
  };

  cinefySocket.onmessage = (event) => {
    try {
      const payload = JSON.parse(event.data);
      
      if (payload.event === "App\\Events\\ChatMessageEvent" || payload.event === "client-chat-message") {
        const data = typeof payload.data === "string" ? JSON.parse(payload.data) : payload.data;
        handleCinefyMessage(data);
      }
    } catch (e) {}
  };

  cinefySocket.onclose = () => {
    console.log("[Cinefy] Desconectado. Reconectando em 5s...");
    setTimeout(connectCinefy, 5000);
  };
}

function handleCinefyMessage(data) {
  if (!currentMovie || isClosed()) return;

  const sender = data.sender || data.user || data.author || data.message?.sender || data.message?.user || {};
  const messageText = data.content || data.message?.content || data.message?.message || (typeof data.message === "string" ? data.message : "") || "";
  const text = String(messageText).trim().toLowerCase();
  const username = String(sender.username || sender.slug || sender.login || data.username || data.userName || "").trim().toLowerCase();
  const displayName = sender.displayName || sender.display_name || sender.username || sender.name || data.displayName || username;

  if (!text || !username) return;

  let score = null;

  if (/^\d+(\.\d+)?$/.test(text)) {
    score = parseFloat(text);
  } else {
    const match = text.match(/^!(?:nota|n)\s*(\d+(?:\.\d+)?)$/);
    if (match) score = parseFloat(match[1]);
  }

  if (score === null || score < 0 || score > 10) return;

  // Envia pro backend
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: "rating",
      username: username,
      displayName: displayName,
      avatar: normalizeAvatarUrl(data, "cinefy") || normalizeAvatarUrl(sender, "cinefy"),
      score: score,
      platform: "cinefy"
    }));
  }
}

// ========== BACKEND (Twitch/Kick via SE + estado) ==========
function connectWS() {
  ws = new WebSocket(BACKEND_URL.replace("https://", "wss://").replace("http://", "ws://"));

  ws.onopen = () => console.log("[Backend] Conectado");

  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);

    if (data.type === "movie-started" || data.type === "state") {
      currentMovie = data.movie;
      if (!currentMovie) return;
      syncSession(data.type === "movie-started");
      showOverlay();
      renderRatings();
    }

    if (data.type === "reset") {
      hideOverlay();
      currentMovie = null;
      session = null;
      wasClosed = false;
      try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
    }
  };

  ws.onclose = () => {
    console.log("[Backend] Desconectado. Reconectando em 3s...");
    setTimeout(connectWS, 3000);
  };
}

function showOverlay() {
  document.getElementById("rating-overlay").classList.remove("hidden");
  document.getElementById("movie-title").textContent = currentMovie.title + (currentMovie.year ? ` (${currentMovie.year})` : "");
  document.getElementById("poster").src = currentMovie.poster || "";
}

function hideOverlay() {
  document.getElementById("rating-overlay").classList.add("hidden");
}

function getAvatar(name) {
  return `https://ui-avatars.com/api/?name=${encodeURIComponent(name || "?")}&background=0D8ABC&color=fff&size=128&bold=true&rounded=true`;
}

// Lê os formatos de avatar usados por Twitch/StreamElements, Kick e Cinefy.
// O payload pode trazer a URL diretamente ou aninhada em sender/user/author.
const AVATAR_FIELDS = [
  "profile_picture", "profilePicture", "profile_pic", "profilePic",
  "profile_image_url", "profileImageUrl", "profile_image", "profileImage",
  "avatar_url", "avatarUrl", "avatar", "photo_url", "photoUrl", "photo",
  "picture", "image_url", "imageUrl", "image", "thumbnail", "src", "url", "href"
];
const AVATAR_NESTED_FIELDS = [
  "sender", "user", "author", "identity", "profile", "images", "data",
  "userData", "profileData", "account", "message"
];

function extractAvatar(value, depth = 0) {
  if (depth > 6 || value == null) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = extractAvatar(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === "string") {
    const candidate = value.trim();
    return candidate || null;
  }
  if (typeof value !== "object") return null;

  for (const key of AVATAR_FIELDS) {
    if (value[key] != null) {
      const found = extractAvatar(value[key], depth + 1);
      if (found) return found;
    }
  }
  for (const key of AVATAR_NESTED_FIELDS) {
    if (value[key] != null) {
      const found = extractAvatar(value[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function normalizeAvatarUrl(value, platform) {
  const raw = extractAvatar(value);
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith("//")) return "https:" + raw;
  if (raw.startsWith("data:image/")) return raw;

  // O Cinefy também pode enviar apenas o identificador do avatar ou um caminho relativo.
  if (platform === "cinefy") {
    if (raw.startsWith("/")) return "https://cinefy.gg" + raw;
    return "https://cdn.cinefy.gg/avatars/" + encodeURIComponent(raw);
  }
  return null;
}

function detectMessagePlatform(event, data) {
  const candidates = [
    data?.platform, data?.sourcePlatform, data?.provider, data?.service, data?.source,
    data?.tags?.platform, data?.tags?.provider, data?.tags?.service, data?.tags?.source,
    event?.platform, event?.provider, event?.service, event?.source
  ];
  for (const candidate of candidates) {
    const value = typeof candidate === "string"
      ? candidate
      : candidate && typeof candidate === "object"
        ? [candidate.name, candidate.platform, candidate.provider, candidate.type].filter(Boolean).join(" ")
        : "";
    const normalized = String(value).toLowerCase();
    if (/kick/.test(normalized)) return "kick";
    if (/cinefy/.test(normalized)) return "cinefy";
    if (/twitch/.test(normalized)) return "twitch";
  }

  // Alguns conectores identificam a origem apenas por campos específicos.
  if (data?.kickUserId || data?.kick_user_id || data?.chatroomId || data?.chatroom_id) return "kick";
  return "twitch";
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function pickTier(avg) {
  return settings.tiers.find((t) => avg >= t.min) || settings.tiers[settings.tiers.length - 1];
}

function renderRatings() {
  if (!currentMovie) return;

  const list = document.getElementById("ratings-list");
  const ratings = currentMovie.ratings || [];
  const total = ratings.reduce((sum, r) => sum + r.score, 0);
  const avgNum = ratings.length ? total / ratings.length : null;
  const avg = avgNum !== null ? avgNum.toFixed(1) : "—";

  document.getElementById("average").textContent = `Média: ${avg} (${ratings.length} votos)`;
  updatePrompt();

  // ----- votação encerrada: some com os nomes e mostra a placa -----
  if (isClosed()) {
    const tier = avgNum === null
      ? { text: settings.noVotesText, color: "#9aa0b4" }
      : pickTier(avgNum);
    const html = `<div class="verdict" style="--c:${escapeHtml(tier.color)}">${escapeHtml(tier.text)}</div>`;
    if (list.dataset.verdict !== html) {
      list.innerHTML = html;
      list.dataset.verdict = html;
    }
    return;
  }

  // ----- votação aberta: lista de votos -----
  list.dataset.verdict = "";
  list.innerHTML = "";

  ratings.forEach((r) => {
    const item = document.createElement("div");
    item.className = "rating-item";

    const avatarSource = r.avatar || r.avatarUrl || r.profilePicture || r.profile_picture ||
      r.profileImageUrl || r.profile_image_url || r.profile_pic || r.avatar_url || null;
    const avatarUrl = normalizeAvatarUrl(avatarSource, r.platform) || getAvatar(r.displayName || r.username);

    const img = document.createElement("img");
    img.alt = "Foto de perfil de " + (r.displayName || r.username || "usuário");
    img.loading = "eager";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.src = avatarUrl;
    img.addEventListener("error", () => {
      if (img.dataset.fallbackApplied === "1") return;
      img.dataset.fallbackApplied = "1";
      img.src = getAvatar(r.displayName || r.username);
    });

    const name = document.createElement("div");
    name.className = "name";
    name.textContent = r.displayName || r.username || "Usuário";

    const score = document.createElement("div");
    score.className = "score";
    score.textContent = String(r.score ?? "");

    item.append(img, name, score);
    list.appendChild(item);
  });
}

// Escuta mensagens do StreamElements. O payload documentado normalmente não
// inclui avatar do remetente; quando a URL existir em campos extras, ela é preservada.
window.addEventListener("onEventReceived", function (obj) {
  if (obj?.detail?.listener !== "message") return;
  if (!currentMovie || isClosed()) return;

  const event = obj.detail.event || {};
  const data = event.data || event;
  const text = String(data.text || data.message || "").trim().toLowerCase();
  const username = String(data.nick || data.username || data.userName || data.displayName || "").trim();
  const displayName = data.displayName || data.display_name || username;
  if (!username) return;

  let score = null;
  if (/^\d+(\.\d+)?$/.test(text)) {
    score = parseFloat(text);
  } else {
    const match = text.match(/^!(?:nota|n)\s*(\d+(?:\.\d+)?)$/);
    if (match) score = parseFloat(match[1]);
  }
  if (score === null || score < 0 || score > 10) return;

  const platform = detectMessagePlatform(event, data);
  const avatar = normalizeAvatarUrl(data, platform) || normalizeAvatarUrl(event, platform);

  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({
      type: "rating",
      username: username,
      displayName: displayName,
      avatar: avatar,
      score: score,
      platform: platform
    }));
  }
});

// Inicia tudo
connectWS();
connectCinefy();