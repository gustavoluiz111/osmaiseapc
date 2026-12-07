import { CATEGORIES, STUDENTS } from "./data.js";
import { APP_SETTINGS, firebaseConfig } from "./firebase-config.js";
import { initGhostFibers } from "./ghost-fibers.js";
import { initSplitText } from "./split-text.js";
import {
  canvasToBlob,
  createZipBlob,
  renderCertificateCanvas,
  sanitizeFilename
} from "./certificates.js";

const DRAFT_STORAGE_KEY = "os_mais_eapc_ballot_draft_v1";
const DEVICE_ID_KEY = "os_mais_eapc_device_id_v1";
const LOCAL_VOTED_KEY = "os_mais_eapc_voted_record_v1";
const DEMO_BALLOTS_KEY = "os_mais_eapc_demo_ballots_v1";
const UNLOCKED_SESSION_KEY = "os_mais_eapc_admin_unlocked";

const IDB_NAME = "os_mais_eapc_store";
const IDB_STORE = "kv";

const studentMap = new Map(STUDENTS.map((s) => [s.id, s]));
const categoryMap = new Map(CATEGORIES.map((c) => [c.id, c]));

const state = {
  isDemoMode: false,
  db: null,
  dbFns: null,
  unsubscribeResults: null,
  deviceId: null,
  draftVotes: {},
  allBallots: {},
  existingBallot: null,
  activeTab: "vote",
  resultsSubtab: "categories",
  categoryFilter: "all",
  categorySearch: "",
  resultsSearch: "",
  activePickerCategoryId: null,
  resultsUnlocked: Boolean(APP_SETTINGS.publicResults) || sessionStorage.getItem(UNLOCKED_SESSION_KEY) === "1"
};

// ============================================================
// DOM ELEMENTS
// ============================================================
const el = {
  eventTitle: document.getElementById("eventTitle"),
  eventSubtitle: document.getElementById("eventSubtitle"),
  deviceStatusPill: document.getElementById("deviceStatusPill"),
  deviceStatusText: document.getElementById("deviceStatusText"),
  dbModePill: document.getElementById("dbModePill"),
  dbModeText: document.getElementById("dbModeText"),
  demoBanner: document.getElementById("demoBanner"),

  adminCornerBtn: document.getElementById("adminCornerBtn"),
  backToVoteFromLockBtn: document.getElementById("backToVoteFromLockBtn"),
  backToVoteFromDashBtn: document.getElementById("backToVoteFromDashBtn"),
  voteSection: document.getElementById("voteSection"),
  resultsSection: document.getElementById("resultsSection"),

  voteLoadingState: document.getElementById("voteLoadingState"),
  deviceErrorState: document.getElementById("deviceErrorState"),
  deviceErrorMessage: document.getElementById("deviceErrorMessage"),
  retryDeviceBtn: document.getElementById("retryDeviceBtn"),

  alreadyVotedState: document.getElementById("alreadyVotedState"),
  alreadyVotedSubtitle: document.getElementById("alreadyVotedSubtitle"),
  votedTimestampChip: document.getElementById("votedTimestampChip"),
  votedCountChip: document.getElementById("votedCountChip"),
  toggleMyBallotBtn: document.getElementById("toggleMyBallotBtn"),
  myBallotSummary: document.getElementById("myBallotSummary"),

  ballotWorkspace: document.getElementById("ballotWorkspace"),
  progressCountText: document.getElementById("progressCountText"),
  progressBarFill: document.getElementById("progressBarFill"),
  pendingCountNum: document.getElementById("pendingCountNum"),
  votedCountNum: document.getElementById("votedCountNum"),
  categorySearchInput: document.getElementById("categorySearchInput"),
  filterPills: document.querySelectorAll(".filter-pill"),
  categoriesGrid: document.getElementById("categoriesGrid"),
  emptyFilterState: document.getElementById("emptyFilterState"),
  bottomSubmitSummary: document.getElementById("bottomSubmitSummary"),
  submitTopBtn: document.getElementById("submitTopBtn"),
  submitBottomBtn: document.getElementById("submitBottomBtn"),
  clearDraftBtn: document.getElementById("clearDraftBtn"),

  // Results / Admin
  resultsLockCard: document.getElementById("resultsLockCard"),
  unlockResultsForm: document.getElementById("unlockResultsForm"),
  adminPinInput: document.getElementById("adminPinInput"),
  pinErrorMsg: document.getElementById("pinErrorMsg"),
  resultsDashboard: document.getElementById("resultsDashboard"),
  statTotalBallots: document.getElementById("statTotalBallots"),
  statVotedCategories: document.getElementById("statVotedCategories"),
  statWinnersCount: document.getElementById("statWinnersCount"),
  subtabCategoriesBtn: document.getElementById("subtabCategoriesBtn"),
  subtabStudentsBtn: document.getElementById("subtabStudentsBtn"),
  resultsSearchInput: document.getElementById("resultsSearchInput"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  exportJsonBtn: document.getElementById("exportJsonBtn"),
  lockAdminBtn: document.getElementById("lockAdminBtn"),
  certificatesToolbar: document.getElementById("certificatesToolbar"),
  certPhraseInput: document.getElementById("certPhraseInput"),
  downloadAllCertsZipBtn: document.getElementById("downloadAllCertsZipBtn"),
  printAllCertsBtn: document.getElementById("printAllCertsBtn"),
  openCustomCertBtn: document.getElementById("openCustomCertBtn"),
  resultsCategoriesGrid: document.getElementById("resultsCategoriesGrid"),
  resultsStudentsGrid: document.getElementById("resultsStudentsGrid"),

  // Certificate Preview Modal
  certificateModal: document.getElementById("certificateModal"),
  certModalTitle: document.getElementById("certModalTitle"),
  closeCertModalBtn: document.getElementById("closeCertModalBtn"),
  closeCertModalFooterBtn: document.getElementById("closeCertModalFooterBtn"),
  certStudentSelect: document.getElementById("certStudentSelect"),
  certCategoryInput: document.getElementById("certCategoryInput"),
  certCategoriesDatalist: document.getElementById("certCategoriesDatalist"),
  certModalPhraseInput: document.getElementById("certModalPhraseInput"),
  certPreviewCanvas: document.getElementById("certPreviewCanvas"),
  downloadSingleCertBtn: document.getElementById("downloadSingleCertBtn"),

  // Picker Modal
  studentPickerModal: document.getElementById("studentPickerModal"),
  pickerCategoryBadge: document.getElementById("pickerCategoryBadge"),
  pickerCategoryTitle: document.getElementById("pickerCategoryTitle"),
  closePickerBtn: document.getElementById("closePickerBtn"),
  studentSearchInput: document.getElementById("studentSearchInput"),
  autoAdvanceCheckbox: document.getElementById("autoAdvanceCheckbox"),
  studentListGrid: document.getElementById("studentListGrid"),
  clearCategoryChoiceBtn: document.getElementById("clearCategoryChoiceBtn"),
  donePickerBtn: document.getElementById("donePickerBtn"),

  // Confirm Modal
  confirmSubmitModal: document.getElementById("confirmSubmitModal"),
  confirmBody: document.getElementById("confirmBody"),
  confirmWarningBox: document.getElementById("confirmWarningBox"),
  submitErrorMsg: document.getElementById("submitErrorMsg"),
  cancelConfirmBtn: document.getElementById("cancelConfirmBtn"),
  confirmSendBtn: document.getElementById("confirmSendBtn"),

  confettiCanvas: document.getElementById("confettiCanvas")
};

// ============================================================
// HELPERS & CRYPTO
// ============================================================
function normalizeText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getInitials(fullName) {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDateTime(ts) {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      dateStyle: "short",
      timeStyle: "short"
    }).format(new Date(ts));
  } catch {
    return "Agora";
  }
}

function isPlaceholderConfig(cfg) {
  const values = [cfg.apiKey, cfg.databaseURL, cfg.projectId].join(" ");
  return !cfg.databaseURL || values.includes("COLE_AQUI");
}

// SHA-256 puro em JS para funcionar também em HTTP local (sem crypto.subtle)
function pureSha256Hex(ascii) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = "";
  const words = [];
  const bytes = new TextEncoder().encode(ascii);
  const asciiBitLength = bytes.length * 8;

  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  const padded = new Uint8Array(bytes.length + 1);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const paddedWordsLen = Math.ceil((padded.length + 8) / 64) * 16;
  for (let i = 0; i < paddedWordsLen; i++) words[i] = 0;
  for (let i = 0; i < padded.length; i++) {
    words[i >> 2] |= padded[i] << ((3 - (i % 4)) * 8);
  }
  words[words.length - 2] = Math.floor(asciiBitLength / maxWord);
  words[words.length - 1] = asciiBitLength & 0xffffffff;

  for (let j = 0; j < words.length; j += 16) {
    const w = words.slice(j, j + 16);
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash.pop();
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j >= 0; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? "0" : "") + b.toString(16);
    }
  }
  return result;
}

async function sha256Hex(text) {
  if (window.crypto && window.crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const digest = await window.crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return pureSha256Hex(text);
}

// ============================================================
// DEVICE PERSISTENCE (localStorage + IndexedDB + Cookie)
// ============================================================
function setCookie(name, value, days = 365) {
  try {
    const expires = new Date(Date.now() + days * 864e5).toUTCString();
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
  } catch {
    // ignore
  }
}

function getCookie(name) {
  try {
    const prefix = `${encodeURIComponent(name)}=`;
    for (const part of document.cookie.split(";")) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {
    // ignore
  }
  return null;
}

function openKvDb() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet(key) {
  try {
    const db = await openKvDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbSet(key, value) {
  try {
    const db = await openKvDb();
    await new Promise((resolve) => {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

function generateDeviceId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return `dev_${window.crypto.randomUUID().replace(/-/g, "")}`;
  }
  const bytes = new Uint8Array(16);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return (
    "dev_" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

async function getOrCreatePersistentDeviceId() {
  let lsId = null;
  try {
    lsId = localStorage.getItem(DEVICE_ID_KEY);
  } catch {
    // ignore
  }
  const cookieId = getCookie(DEVICE_ID_KEY);
  const idbId = await idbGet(DEVICE_ID_KEY);

  const deviceId = lsId || idbId || cookieId || generateDeviceId();

  // Replica nos 3 armazenamentos para resistir a limpeza parcial
  try {
    localStorage.setItem(DEVICE_ID_KEY, deviceId);
  } catch {
    // ignore
  }
  setCookie(DEVICE_ID_KEY, deviceId, 365);
  await idbSet(DEVICE_ID_KEY, deviceId);

  return deviceId;
}

async function saveLocalVotedRecord(record) {
  const json = JSON.stringify(record);
  try {
    localStorage.setItem(LOCAL_VOTED_KEY, json);
  } catch {
    // ignore
  }
  setCookie(LOCAL_VOTED_KEY, "1", 365);
  await idbSet(LOCAL_VOTED_KEY, record);
}

async function getLocalVotedRecord() {
  try {
    const raw = localStorage.getItem(LOCAL_VOTED_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  const idbRec = await idbGet(LOCAL_VOTED_KEY);
  if (idbRec && typeof idbRec === "object") {
    try {
      localStorage.setItem(LOCAL_VOTED_KEY, JSON.stringify(idbRec));
    } catch {
      // ignore
    }
    return idbRec;
  }
  if (getCookie(LOCAL_VOTED_KEY) === "1") {
    return { createdAt: Date.now(), votes: {} };
  }
  return null;
}

// ============================================================
// STORAGE / FIREBASE RTDB LAYER
// ============================================================
function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object") {
      const clean = {};
      for (const [catId, stuId] of Object.entries(parsed)) {
        if (categoryMap.has(catId) && studentMap.has(stuId)) {
          clean[catId] = stuId;
        }
      }
      return clean;
    }
  } catch {
    // ignore
  }
  return {};
}

function saveDraft() {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(state.draftVotes));
  } catch {
    // ignore
  }
}

function getDemoBallots() {
  try {
    const raw = localStorage.getItem(DEMO_BALLOTS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveDemoBallot(deviceId, ballot) {
  const current = getDemoBallots();
  if (current[deviceId]) {
    const err = new Error("Este dispositivo já votou.");
    err.code = "ALREADY_VOTED";
    throw err;
  }
  current[deviceId] = ballot;
  localStorage.setItem(DEMO_BALLOTS_KEY, JSON.stringify(current));
  return current;
}

async function initDatabase() {
  if (isPlaceholderConfig(firebaseConfig)) {
    state.isDemoMode = true;
    el.demoBanner.classList.remove("hidden");
    el.dbModeText.textContent = "Modo Demo Local";
    return;
  }

  state.isDemoMode = false;
  el.dbModeText.textContent = "RTDB conectado";

  const [{ initializeApp }, dbMod] = await Promise.all([
    import("https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js"),
    import("https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js")
  ]);

  const app = initializeApp(firebaseConfig);
  const db = dbMod.getDatabase(app);
  state.db = db;
  state.dbFns = dbMod;
}

function startAdminResultsListener() {
  if (!state.resultsUnlocked) return;

  if (state.isDemoMode) {
    state.allBallots = getDemoBallots();
    renderResults();
    return;
  }

  if (state.unsubscribeResults || !state.db || !state.dbFns) return;

  const { ref, onValue } = state.dbFns;
  state.unsubscribeResults = onValue(
    ref(state.db, "ballots"),
    (snapshot) => {
      state.allBallots = snapshot.val() || {};
      if (state.activeTab === "results" && state.resultsUnlocked) {
        renderResults();
      }
    },
    (err) => {
      console.error("Erro ao escutar RTDB:", err);
    }
  );
}

function stopAdminResultsListener() {
  if (typeof state.unsubscribeResults === "function") {
    state.unsubscribeResults();
    state.unsubscribeResults = null;
  }
  state.allBallots = {};
}

async function checkExistingVoteForDevice(deviceId) {
  const localRecord = await getLocalVotedRecord();
  if (localRecord) return localRecord;

  if (state.isDemoMode) {
    const ballots = getDemoBallots();
    return ballots[deviceId] || null;
  }

  const { ref, get } = state.dbFns;
  const snap = await get(ref(state.db, `ballots/${deviceId}`));
  return snap.exists() ? snap.val() : null;
}

async function submitBallotToDb(deviceId, ballotPayload) {
  if (state.isDemoMode) {
    state.allBallots = saveDemoBallot(deviceId, ballotPayload);
    return;
  }

  const { ref, set } = state.dbFns;
  await set(ref(state.db, `ballots/${deviceId}`), ballotPayload);
}

// ============================================================
// INITIALIZATION FLOW
// ============================================================
async function bootstrap() {
  initGhostFibers(document.getElementById("ghostFibersBg"), {
    glowColor: "#ec4899",
    secondaryColor: "#9333ea",
    lineColor: "#fde047",
    gradient: "depth",
    speed: 0.45,
    layers: 3,
    threads: 72,
    particles: 0.55,
    sparkle: 0.65,
    glow: 0.85,
    brightness: 0.9,
    mouseInteraction: true,
    hoverEffect: "focus",
    pulseOnClick: true
  });

  el.eventTitle.textContent = APP_SETTINGS.eventTitle;
  el.eventSubtitle.textContent = APP_SETTINGS.eventSubtitle;

  initSplitText(el.eventTitle, {
    delay: 42,
    duration: 1.05,
    effect: "rise",
    hoverEffect: "lift",
    accentColor: "#ec4899",
    baseColor: "#fde68a"
  });

  state.draftVotes = loadDraft();

  try {
    await initDatabase();
  } catch (err) {
    console.error(err);
    el.deviceStatusPill.className = "status-pill error";
    el.deviceStatusText.textContent = "Erro ao conectar ao RTDB";
    el.voteLoadingState.classList.add("hidden");
    el.deviceErrorState.classList.remove("hidden");
    el.deviceErrorMessage.textContent =
      "Não foi possível conectar ao Firebase Realtime Database. Confira a databaseURL em firebase-config.js.";
    return;
  }

  if (state.resultsUnlocked) {
    startAdminResultsListener();
  }

  await verifyDeviceAndLoadView();
}

async function verifyDeviceAndLoadView() {
  el.voteLoadingState.classList.remove("hidden");
  el.deviceErrorState.classList.add("hidden");
  el.alreadyVotedState.classList.add("hidden");
  el.ballotWorkspace.classList.add("hidden");

  el.deviceStatusPill.className = "status-pill loading";
  el.deviceStatusText.textContent = "Verificando dispositivo...";

  try {
    state.deviceId = await getOrCreatePersistentDeviceId();
    const existing = await checkExistingVoteForDevice(state.deviceId);
    el.voteLoadingState.classList.add("hidden");

    if (existing) {
      await saveLocalVotedRecord(existing);
      state.existingBallot = existing;
      showAlreadyVotedScreen(existing);
    } else {
      el.deviceStatusPill.className = "status-pill ready";
      el.deviceStatusText.textContent = "Dispositivo pronto • 1 voto por aparelho";
      el.ballotWorkspace.classList.remove("hidden");
      renderCategories();
      updateProgressUI();
    }
  } catch (err) {
    console.error(err);
    el.voteLoadingState.classList.add("hidden");
    el.deviceErrorState.classList.remove("hidden");
    el.deviceStatusPill.className = "status-pill error";
    el.deviceStatusText.textContent = "Erro ao verificar banco";
    el.deviceErrorMessage.textContent = /permission|denied/i.test(String(err?.message || ""))
      ? "Permissão negada no Realtime Database. Abra o Firebase Console → Realtime Database → Regras, cole o conteúdo de database.rules.json e clique em Publicar."
      : "Não foi possível consultar o Realtime Database. Verifique sua conexão e as regras publicadas.";
  }
}

function showAlreadyVotedScreen(ballot) {
  el.deviceStatusPill.className = "status-pill voted";
  el.deviceStatusText.textContent = "Voto já registrado neste dispositivo";
  el.ballotWorkspace.classList.add("hidden");
  el.alreadyVotedState.classList.remove("hidden");

  const voteCount = ballot.votes ? Object.keys(ballot.votes).length : 0;
  el.votedTimestampChip.textContent = `🕒 Enviado em ${formatDateTime(ballot.createdAt)}`;
  el.votedCountChip.textContent = `✅ ${voteCount} de ${CATEGORIES.length} categorias votadas`;

  renderMyBallotSummary(ballot.votes || {});
}

function renderMyBallotSummary(votes) {
  const lines = CATEGORIES.map((cat, idx) => {
    const stuId = votes[cat.id];
    const student = stuId ? studentMap.get(stuId) : null;
    if (!student) return "";
    return `
      <div class="summary-line">
        <span>${String(idx + 1).padStart(2, "0")}. ${escapeHtml(cat.emoji)} ${escapeHtml(cat.title)}</span>
        <strong>${escapeHtml(student.name)}</strong>
      </div>
    `;
  }).filter(Boolean);

  el.myBallotSummary.innerHTML = lines.length
    ? lines.join("")
    : `<p class="no-award-note">Voto confirmado neste dispositivo.</p>`;
}

// ============================================================
// VOTING UI RENDERING
// ============================================================
function updateProgressUI() {
  const total = CATEGORIES.length;
  const votedCount = CATEGORIES.filter((c) => Boolean(state.draftVotes[c.id])).length;
  const pendingCount = total - votedCount;
  const percent = Math.round((votedCount / total) * 100);

  el.progressCountText.textContent = `${votedCount} / ${total} (${percent}%)`;
  el.progressBarFill.style.width = `${percent}%`;
  el.pendingCountNum.textContent = String(pendingCount);
  el.votedCountNum.textContent = String(votedCount);
  el.bottomSubmitSummary.innerHTML = `Você selecionou <strong>${votedCount} de ${total}</strong> categorias. Cada dispositivo pode enviar apenas 1 vez.`;
}

function getFilteredCategories() {
  const query = normalizeText(state.categorySearch);
  return CATEGORIES.map((cat, index) => ({ ...cat, index })).filter((cat) => {
    const isVoted = Boolean(state.draftVotes[cat.id]);
    if (state.categoryFilter === "pending" && isVoted) return false;
    if (state.categoryFilter === "voted" && !isVoted) return false;
    if (query && !normalizeText(cat.title).includes(query)) return false;
    return true;
  });
}

function renderCategories() {
  const filtered = getFilteredCategories();

  if (filtered.length === 0) {
    el.categoriesGrid.innerHTML = "";
    el.emptyFilterState.classList.remove("hidden");
    return;
  }

  el.emptyFilterState.classList.add("hidden");

  el.categoriesGrid.innerHTML = filtered
    .map((cat) => {
      const selectedStudentId = state.draftVotes[cat.id];
      const student = selectedStudentId ? studentMap.get(selectedStudentId) : null;
      const numLabel = `#${String(cat.index + 1).padStart(2, "0")}`;

      return `
        <article class="category-card ${student ? "voted" : ""}" data-cat-id="${cat.id}" tabindex="0" role="button" aria-label="Votar em ${escapeHtml(cat.title)}">
          <div>
            <div class="cat-card-head">
              <span class="cat-num">${numLabel} / ${CATEGORIES.length}</span>
              <span class="cat-status-tag">${student ? "✓ Votado" : "Pendente"}</span>
            </div>
            <div class="cat-title-row" style="margin-top: 0.65rem;">
              <span class="cat-emoji">${cat.emoji}</span>
              <h3 class="cat-title">${escapeHtml(cat.title)}</h3>
            </div>
          </div>

          <div class="cat-selection-box">
            ${
              student
                ? `<span class="cat-chosen-name">${escapeHtml(student.name)}</span>
                   <span class="cat-action-label">Trocar</span>`
                : `<span class="cat-placeholder">Toque para escolher...</span>
                   <span class="cat-action-label">Escolher →</span>`
            }
          </div>
        </article>
      `;
    })
    .join("");
}

// ============================================================
// STUDENT PICKER MODAL
// ============================================================
function openStudentPicker(catId) {
  const idx = CATEGORIES.findIndex((c) => c.id === catId);
  if (idx === -1) return;
  const cat = CATEGORIES[idx];

  state.activePickerCategoryId = catId;
  el.pickerCategoryBadge.textContent = `#${String(idx + 1).padStart(2, "0")}`;
  el.pickerCategoryTitle.textContent = `${cat.emoji} ${cat.title}`;
  el.studentSearchInput.value = "";

  renderStudentOptions();
  el.studentPickerModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";

  setTimeout(() => {
    el.studentSearchInput.focus();
  }, 40);
}

function closeStudentPicker() {
  state.activePickerCategoryId = null;
  el.studentPickerModal.classList.add("hidden");
  document.body.style.overflow = "";
}

function renderStudentOptions() {
  const catId = state.activePickerCategoryId;
  if (!catId) return;

  const currentSelected = state.draftVotes[catId];
  const query = normalizeText(el.studentSearchInput.value);

  const list = STUDENTS.filter((stu) => normalizeText(stu.name).includes(query));

  if (list.length === 0) {
    el.studentListGrid.innerHTML = `<p class="no-award-note">Nenhum colega encontrado com "${escapeHtml(el.studentSearchInput.value)}".</p>`;
    return;
  }

  el.studentListGrid.innerHTML = list
    .map((stu) => {
      const isSelected = stu.id === currentSelected;
      return `
        <button type="button" class="student-option ${isSelected ? "selected" : ""}" data-student-id="${stu.id}">
          <span class="avatar-circle">${escapeHtml(getInitials(stu.name))}</span>
          <span class="student-option-name">${escapeHtml(stu.name)}</span>
          ${isSelected ? `<span class="student-option-check">✓</span>` : ""}
        </button>
      `;
    })
    .join("");
}

function selectStudentForActiveCategory(studentId) {
  const catId = state.activePickerCategoryId;
  if (!catId) return;

  state.draftVotes[catId] = studentId;
  saveDraft();
  renderCategories();
  updateProgressUI();

  if (el.autoAdvanceCheckbox.checked) {
    const currentIdx = CATEGORIES.findIndex((c) => c.id === catId);
    let nextCat = null;

    for (let offset = 1; offset < CATEGORIES.length; offset++) {
      const candidate = CATEGORIES[(currentIdx + offset) % CATEGORIES.length];
      if (!state.draftVotes[candidate.id]) {
        nextCat = candidate;
        break;
      }
    }

    if (nextCat) {
      openStudentPicker(nextCat.id);
      return;
    }
  }

  closeStudentPicker();
}

// ============================================================
// SUBMIT FLOW
// ============================================================
function openConfirmSubmitModal() {
  const votedCount = CATEGORIES.filter((c) => Boolean(state.draftVotes[c.id])).length;
  const total = CATEGORIES.length;

  el.submitErrorMsg.classList.add("hidden");
  el.confirmWarningBox.classList.add("hidden");

  if (votedCount === 0) {
    el.confirmBody.innerHTML = "Você ainda não escolheu nenhum colega.";
    el.confirmWarningBox.textContent = "Selecione pelo menos 1 categoria antes de enviar seu voto.";
    el.confirmWarningBox.classList.remove("hidden");
    el.confirmSendBtn.disabled = true;
  } else if (APP_SETTINGS.requireAllCategories && votedCount < total) {
    el.confirmBody.innerHTML = `Você preencheu <strong>${votedCount} de ${total}</strong> categorias.`;
    el.confirmWarningBox.textContent = `É necessário votar em todas as ${total} categorias para finalizar.`;
    el.confirmWarningBox.classList.remove("hidden");
    el.confirmSendBtn.disabled = true;
  } else {
    el.confirmBody.innerHTML = `Você preencheu <strong>${votedCount} de ${total}</strong> categorias.`;
    el.confirmSendBtn.disabled = false;
    if (votedCount < total) {
      el.confirmWarningBox.textContent = `Ainda faltam ${total - votedCount} categoria(s) em branco. Se quiser votar nelas, clique em "Voltar e revisar".`;
      el.confirmWarningBox.classList.remove("hidden");
    }
  }

  el.confirmSubmitModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}

function closeConfirmSubmitModal() {
  el.confirmSubmitModal.classList.add("hidden");
  document.body.style.overflow = "";
}

async function handleConfirmSend() {
  if (!state.deviceId) return;

  el.confirmSendBtn.disabled = true;
  el.confirmSendBtn.textContent = "Enviando...";
  el.submitErrorMsg.classList.add("hidden");

  const payload = {
    createdAt: Date.now(),
    votesCount: Object.keys(state.draftVotes).length,
    votes: { ...state.draftVotes }
  };

  try {
    await submitBallotToDb(state.deviceId, payload);
    await saveLocalVotedRecord(payload);
    localStorage.removeItem(DRAFT_STORAGE_KEY);
    state.existingBallot = payload;

    closeConfirmSubmitModal();
    showAlreadyVotedScreen(payload);
    launchConfetti();
  } catch (err) {
    console.error(err);
    const code = String(err?.code || "").toLowerCase();
    const msg = String(err?.message || "").toLowerCase();
    if (
      err?.code === "ALREADY_VOTED" ||
      code === "permission-denied" ||
      code === "already-exists" ||
      msg.includes("permission_denied") ||
      msg.includes("permission-denied") ||
      msg.includes("permission denied")
    ) {
      el.submitErrorMsg.textContent = "Este dispositivo já possui um voto registrado!";
      el.submitErrorMsg.classList.remove("hidden");
      const existing = await checkExistingVoteForDevice(state.deviceId).catch(() => null);
      if (existing) {
        await saveLocalVotedRecord(existing);
        setTimeout(() => {
          closeConfirmSubmitModal();
          showAlreadyVotedScreen(existing);
        }, 1000);
      }
    } else {
      el.submitErrorMsg.textContent = "Erro ao salvar voto no RTDB. Verifique sua conexão e tente novamente.";
      el.submitErrorMsg.classList.remove("hidden");
    }
  } finally {
    el.confirmSendBtn.disabled = false;
    el.confirmSendBtn.textContent = "✨ Confirmar e Enviar";
  }
}

// ============================================================
// RESULTS / APURAÇÃO (ADMIN ONLY)
// ============================================================
function computeTally() {
  const ballots = Object.values(state.allBallots || {});
  const totalBallots = ballots.length;

  const countsByCategory = new Map();
  CATEGORIES.forEach((cat) => countsByCategory.set(cat.id, new Map()));

  for (const ballot of ballots) {
    const votes = ballot?.votes || {};
    for (const [catId, stuId] of Object.entries(votes)) {
      const catCounts = countsByCategory.get(catId);
      if (catCounts && studentMap.has(stuId)) {
        catCounts.set(stuId, (catCounts.get(stuId) || 0) + 1);
      }
    }
  }

  const categoryResults = CATEGORIES.map((cat, idx) => {
    const map = countsByCategory.get(cat.id);
    const entries = Array.from(map.entries())
      .map(([studentId, count]) => ({
        studentId,
        name: studentMap.get(studentId).name,
        count
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR"));

    const totalCategoryVotes = entries.reduce((sum, item) => sum + item.count, 0);
    const topCount = entries.length ? entries[0].count : 0;
    const winners = topCount > 0 ? entries.filter((e) => e.count === topCount) : [];

    return {
      index: idx,
      ...cat,
      totalCategoryVotes,
      entries,
      winners,
      topCount
    };
  });

  const awardsByStudent = new Map(STUDENTS.map((s) => [s.id, []]));
  for (const res of categoryResults) {
    for (const winner of res.winners) {
      awardsByStudent.get(winner.studentId)?.push({
        categoryId: res.id,
        title: res.title,
        emoji: res.emoji,
        votes: winner.count,
        tied: res.winners.length > 1
      });
    }
  }

  // Distribuição garantida: cada aluno pode ganhar > 1, mas TODOS ganham >= 1
  const { guaranteedByStudent, guaranteedByCategory } = computeGuaranteedAwards(categoryResults);
  const guaranteedStudentsCount = Array.from(guaranteedByStudent.values()).filter((a) => a.length > 0).length;

  const votedCategoriesCount = categoryResults.filter((r) => r.totalCategoryVotes > 0).length;
  const studentsWithAward = Array.from(awardsByStudent.values()).filter((arr) => arr.length > 0).length;

  return {
    totalBallots,
    votedCategoriesCount,
    studentsWithAward,
    guaranteedStudentsCount,
    categoryResults,
    awardsByStudent,
    guaranteedByStudent,
    guaranteedByCategory
  };
}

function computeGuaranteedAwards(categoryResults) {
  const winCount = new Map(STUDENTS.map((s) => [s.id, 0]));
  const assignedHolder = new Map(); // categoryId -> studentId

  const getVotesFor = (catRes, studentId) => {
    const found = catRes.entries.find((e) => e.studentId === studentId);
    return found ? found.count : 0;
  };

  // Fase 1: ordena categorias com vencedor único primeiro para resolver empates a favor de quem ainda tem 0
  const orderedCats = [...categoryResults].sort((a, b) => {
    const aTies = a.winners.length || 99;
    const bTies = b.winners.length || 99;
    if (aTies !== bTies) return aTies - bTies;
    return b.topCount - a.topCount || a.index - b.index;
  });

  for (const cat of orderedCats) {
    let chosenId = null;
    if (cat.winners.length > 0) {
      const sortedWinners = [...cat.winners].sort(
        (a, b) => (winCount.get(a.studentId) || 0) - (winCount.get(b.studentId) || 0)
      );
      chosenId = sortedWinners[0].studentId;
    } else {
      const sortedStudents = [...STUDENTS].sort(
        (a, b) => (winCount.get(a.id) || 0) - (winCount.get(b.id) || 0)
      );
      chosenId = sortedStudents[0].id;
    }
    assignedHolder.set(cat.id, chosenId);
    winCount.set(chosenId, (winCount.get(chosenId) || 0) + 1);
  }

  // Fase 2: garante que quem ficou com 0 receba pelo menos 1 categoria de quem tem >= 2
  const zeroStudents = STUDENTS.filter((s) => (winCount.get(s.id) || 0) === 0).sort((a, b) => {
    const maxA = Math.max(0, ...categoryResults.map((c) => getVotesFor(c, a.id)));
    const maxB = Math.max(0, ...categoryResults.map((c) => getVotesFor(c, b.id)));
    return maxB - maxA;
  });

  for (const stu of zeroStudents) {
    let bestCat = null;
    let bestScore = -Infinity;

    for (const cat of categoryResults) {
      const holderId = assignedHolder.get(cat.id);
      const holderWins = winCount.get(holderId) || 0;
      if (holderWins <= 1) continue; // Nunca tira a única categoria de alguém

      const stuVotes = getVotesFor(cat, stu.id);
      const holderVotes = getVotesFor(cat, holderId);
      const margin = holderVotes - stuVotes;

      // Prioriza onde o aluno teve mais votos, menor margem perdida e titular com mais sobras
      const score = stuVotes * 10000 - margin * 100 + holderWins * 5;
      if (score > bestScore) {
        bestScore = score;
        bestCat = cat;
      }
    }

    if (bestCat) {
      const prevHolder = assignedHolder.get(bestCat.id);
      winCount.set(prevHolder, (winCount.get(prevHolder) || 1) - 1);
      winCount.set(stu.id, 1);
      assignedHolder.set(bestCat.id, stu.id);
    }
  }

  const guaranteedByStudent = new Map(STUDENTS.map((s) => [s.id, []]));
  const guaranteedByCategory = new Map();

  for (const cat of categoryResults) {
    const holderId = assignedHolder.get(cat.id);
    const holderVotes = getVotesFor(cat, holderId);
    const isDirectWinner = cat.topCount > 0 && holderVotes === cat.topCount;
    const holderStudent = studentMap.get(holderId);

    const item = {
      categoryId: cat.id,
      index: cat.index,
      title: cat.title,
      emoji: cat.emoji,
      votes: holderVotes,
      topCount: cat.topCount,
      isDirectWinner
    };

    guaranteedByStudent.get(holderId)?.push(item);
    guaranteedByCategory.set(cat.id, { ...item, studentId: holderId, studentName: holderStudent.name });
  }

  for (const list of guaranteedByStudent.values()) {
    list.sort((a, b) => Number(b.isDirectWinner) - Number(a.isDirectWinner) || b.votes - a.votes || a.index - b.index);
  }

  return { guaranteedByStudent, guaranteedByCategory };
}

function renderResults() {
  if (!state.resultsUnlocked) {
    el.resultsLockCard.classList.remove("hidden");
    el.resultsDashboard.classList.add("hidden");
    return;
  }

  el.resultsLockCard.classList.add("hidden");
  el.resultsDashboard.classList.remove("hidden");

  const tally = computeTally();
  el.statTotalBallots.textContent = String(tally.totalBallots);
  el.statVotedCategories.textContent = `${tally.votedCategoriesCount} / ${CATEGORIES.length}`;
  el.statWinnersCount.textContent = `${tally.guaranteedStudentsCount} / ${STUDENTS.length}`;

  const q = normalizeText(state.resultsSearch);

  if (state.resultsSubtab === "categories") {
    el.certificatesToolbar.classList.add("hidden");
    el.resultsCategoriesGrid.classList.remove("hidden");
    el.resultsStudentsGrid.classList.add("hidden");

    const list = tally.categoryResults.filter(
      (r) =>
        !q ||
        normalizeText(r.title).includes(q) ||
        r.entries.some((e) => normalizeText(e.name).includes(q))
    );

    el.resultsCategoriesGrid.innerHTML = list
      .map((res) => {
        const top3 = res.entries.slice(0, 3);
        const maxVotes = res.topCount || 1;

        return `
          <article class="result-card">
            <div class="result-card-head">
              <div class="result-card-title">
                <span>${res.emoji}</span>
                <span>#${String(res.index + 1).padStart(2, "0")} ${escapeHtml(res.title)}</span>
              </div>
              <span class="result-total-pill">${res.totalCategoryVotes} voto(s)</span>
            </div>

            ${
              top3.length === 0
                ? `<p class="no-award-note">Nenhum voto registrado ainda.</p>`
                : `<div class="podium-list">
                    ${top3
                      .map((item, rankIdx) => {
                        const pct = res.totalCategoryVotes
                          ? Math.round((item.count / res.totalCategoryVotes) * 100)
                          : 0;
                        const barWidth = Math.round((item.count / maxVotes) * 100);
                        const isFirst = item.count === res.topCount;
                        const medal = isFirst ? "👑" : rankIdx === 1 ? "🥈" : "🥉";

                        return `
                          <div class="podium-item ${isFirst ? "first" : ""}">
                            <div class="podium-row">
                              <span class="podium-name">${medal} ${escapeHtml(item.name)}</span>
                              <span class="podium-votes">${item.count} (${pct}%)</span>
                            </div>
                            <div class="podium-bar-track">
                              <div class="podium-bar-fill" style="width: ${barWidth}%"></div>
                            </div>
                          </div>
                        `;
                      })
                      .join("")}
                  </div>`
            }
          </article>
        `;
      })
      .join("");
  } else {
    el.certificatesToolbar.classList.remove("hidden");
    el.resultsCategoriesGrid.classList.add("hidden");
    el.resultsStudentsGrid.classList.remove("hidden");

    const studentsList = STUDENTS.filter(
      (s) =>
        !q ||
        normalizeText(s.name).includes(q) ||
        (tally.guaranteedByStudent.get(s.id) || []).some((a) => normalizeText(a.title).includes(q))
    ).sort((a, b) => {
      const countDiff =
        (tally.guaranteedByStudent.get(b.id)?.length || 0) -
        (tally.guaranteedByStudent.get(a.id)?.length || 0);
      return countDiff !== 0 ? countDiff : a.name.localeCompare(b.name, "pt-BR");
    });

    el.resultsStudentsGrid.innerHTML = studentsList
      .map((stu) => {
        const awards = tally.guaranteedByStudent.get(stu.id) || [];
        return `
          <article class="student-award-card ${awards.length ? "has-win" : ""}">
            <div class="student-award-head">
              <span class="avatar-circle">${escapeHtml(getInitials(stu.name))}</span>
              <div>
                <div class="student-award-name">${escapeHtml(stu.name)}</div>
                <span class="no-award-note">${awards.length} certificado(s) garantido(s)</span>
              </div>
            </div>
            <div class="award-chips">
              ${awards
                .map((a) => {
                  const tagText = a.isDirectWinner
                    ? `${a.votes} voto(s)`
                    : a.votes > 0
                      ? `${a.votes} voto(s) • mín. 1`
                      : "mín. 1";
                  return `
                    <button
                      type="button"
                      class="award-chip-btn ${a.isDirectWinner ? "" : "allocated"}"
                      data-cert-student="${escapeHtml(stu.name)}"
                      data-cert-category="${escapeHtml(a.title)}"
                      title="Abrir certificado de ${escapeHtml(stu.name)}"
                    >
                      <span>🎓 ${a.emoji} ${escapeHtml(a.title)}</span>
                      <span class="award-chip-tag">(${tagText})</span>
                    </button>
                  `;
                })
                .join("")}
            </div>
          </article>
        `;
      })
      .join("");
  }
}

function downloadFile(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function exportCsv() {
  const tally = computeTally();
  const header = [
    "Numero",
    "Categoria",
    "Certificado Garantido (Min. 1)",
    "Vencedor Direto",
    "Votos Vencedor",
    "Total Votos",
    "2º Lugar",
    "3º Lugar"
  ];
  const rows = tally.categoryResults.map((res) => {
    const guaranteed = tally.guaranteedByCategory.get(res.id);
    const winnersText = res.winners.map((w) => w.name).join(" / ") || "Sem votos";
    const second = res.entries[1] ? `${res.entries[1].name} (${res.entries[1].count})` : "-";
    const third = res.entries[2] ? `${res.entries[2].name} (${res.entries[2].count})` : "-";
    return [
      res.index + 1,
      `"${res.title.replace(/"/g, '""')}"`,
      `"${(guaranteed?.studentName || "-").replace(/"/g, '""')}"`,
      `"${winnersText.replace(/"/g, '""')}"`,
      res.topCount,
      res.totalCategoryVotes,
      `"${second.replace(/"/g, '""')}"`,
      `"${third.replace(/"/g, '""')}"`
    ].join(";");
  });

  const csvContent = "\uFEFF" + [header.join(";"), ...rows].join("\n");
  downloadFile("resultado-os-mais-eapc-2026.csv", csvContent, "text/csv;charset=utf-8;");
}

function exportJson() {
  const tally = computeTally();
  const payload = {
    exportedAt: new Date().toISOString(),
    totalBallots: tally.totalBallots,
    guaranteedCertificates: Array.from(tally.guaranteedByCategory.values()),
    categories: tally.categoryResults.map((r) => ({
      id: r.id,
      title: r.title,
      totalVotes: r.totalCategoryVotes,
      winners: r.winners,
      ranking: r.entries
    }))
  };
  downloadFile("resultado-os-mais-eapc-2026.json", JSON.stringify(payload, null, 2), "application/json");
}

// ============================================================
// CERTIFICATE GENERATOR & PREVIEW MODAL
// ============================================================
function populateCertificateOptions() {
  if (!el.certStudentSelect.options.length) {
    el.certStudentSelect.innerHTML = STUDENTS.map(
      (s) => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`
    ).join("");
  }
  if (!el.certCategoriesDatalist.options.length) {
    el.certCategoriesDatalist.innerHTML = CATEGORIES.map(
      (c) => `<option value="${escapeHtml(c.title)}"></option>`
    ).join("");
  }
}

async function updateCertificatePreview() {
  const studentName = el.certStudentSelect.value || STUDENTS[0].name;
  const categoryTitle = el.certCategoryInput.value.trim() || CATEGORIES[0].title;
  const subtitleText = el.certModalPhraseInput.value.trim() || "ganhou com ressalva";

  try {
    const rendered = await renderCertificateCanvas({
      studentName,
      categoryTitle,
      width: 1400,
      subtitleText
    });
    el.certPreviewCanvas.width = rendered.width;
    el.certPreviewCanvas.height = rendered.height;
    const ctx = el.certPreviewCanvas.getContext("2d");
    ctx.drawImage(rendered, 0, 0);
  } catch (err) {
    console.error(err);
  }
}

async function openCertificateModal(studentName = STUDENTS[0].name, categoryTitle = CATEGORIES[0].title) {
  populateCertificateOptions();
  el.certStudentSelect.value = studentName;
  el.certCategoryInput.value = categoryTitle;
  el.certModalPhraseInput.value = el.certPhraseInput.value.trim() || "ganhou com ressalva";
  el.certificateModal.classList.remove("hidden");
  document.body.style.overflow = "hidden";
  await updateCertificatePreview();
}

function closeCertificateModal() {
  el.certificateModal.classList.add("hidden");
  document.body.style.overflow = "";
}

async function downloadSingleCertificate() {
  const studentName = el.certStudentSelect.value || STUDENTS[0].name;
  const categoryTitle = el.certCategoryInput.value.trim() || CATEGORIES[0].title;
  const subtitleText = el.certModalPhraseInput.value.trim() || "ganhou com ressalva";

  el.downloadSingleCertBtn.disabled = true;
  el.downloadSingleCertBtn.textContent = "Gerando PNG (5000px)...";
  try {
    const canvas = await renderCertificateCanvas({
      studentName,
      categoryTitle,
      width: 5000,
      subtitleText
    });
    const blob = await canvasToBlob(canvas, "image/png");
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${sanitizeFilename(studentName)}_${sanitizeFilename(categoryTitle)}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error(err);
    alert("Erro ao gerar PNG do certificado.");
  } finally {
    el.downloadSingleCertBtn.disabled = false;
    el.downloadSingleCertBtn.textContent = "⬇️ Baixar PNG (Alta Resolução)";
  }
}

function getAllCertificateJobs() {
  const tally = computeTally();
  const jobs = [];
  for (const stu of STUDENTS) {
    const awards = tally.guaranteedByStudent.get(stu.id) || [];
    for (const award of awards) {
      jobs.push({
        studentName: stu.name,
        categoryTitle: award.title
      });
    }
  }
  return jobs;
}

async function downloadAllCertificatesZip() {
  const jobs = getAllCertificateJobs();
  const subtitleText = el.certPhraseInput.value.trim() || "ganhou com ressalva";
  const btn = el.downloadAllCertsZipBtn;
  const originalLabel = btn.textContent;

  btn.disabled = true;
  try {
    const zipEntries = [];
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      btn.textContent = `⏳ Gerando ${i + 1} / ${jobs.length}...`;
      const canvas = await renderCertificateCanvas({
        studentName: job.studentName,
        categoryTitle: job.categoryTitle,
        width: 2500,
        subtitleText
      });
      const blob = await canvasToBlob(canvas, "image/png");
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const num = String(i + 1).padStart(2, "0");
      zipEntries.push({
        name: `${num}_${sanitizeFilename(job.studentName)}_${sanitizeFilename(job.categoryTitle)}.png`,
        data: bytes
      });
    }

    btn.textContent = "📦 Compactando ZIP...";
    const zipBlob = createZipBlob(zipEntries);
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "certificados-os-mais-eapc-2026.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error(err);
    alert("Não foi possível gerar o pacote ZIP dos certificados.");
  } finally {
    btn.disabled = false;
    btn.textContent = originalLabel;
  }
}

async function printAllCertificatesPdf() {
  const jobs = getAllCertificateJobs();
  const subtitleText = el.certPhraseInput.value.trim() || "ganhou com ressalva";
  const btn = el.printAllCertsBtn;
  const originalLabel = btn.textContent;

  const printWin = window.open("", "_blank");
  if (!printWin) {
    alert("Permita pop-ups para abrir a janela de impressão/PDF dos 56 certificados.");
    return;
  }

  printWin.document.write(
    "<!DOCTYPE html><html><head><title>Certificados - Os Mais EAPC 2026</title></head><body style='font-family:sans-serif;padding:24px;'><h2>Gerando 56 certificados para impressão/PDF...</h2></body></html>"
  );

  btn.disabled = true;
  try {
    const imgTags = [];
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      btn.textContent = `⏳ Preparando ${i + 1} / ${jobs.length}...`;
      const canvas = await renderCertificateCanvas({
        studentName: job.studentName,
        categoryTitle: job.categoryTitle,
        width: 2200,
        subtitleText
      });
      const dataUrl = canvas.toDataURL("image/jpeg", 0.94);
      imgTags.push(`<div class="page"><img src="${dataUrl}" alt="${escapeHtml(job.studentName)}" /></div>`);
    }

    printWin.document.open();
    printWin.document.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Certificados - Os Mais EAPC 2026</title>
  <style>
    @page { size: A4 landscape; margin: 0; }
    html, body { margin: 0; padding: 0; background: #fff; }
    .page { width: 100vw; height: 100vh; page-break-after: always; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .page:last-child { page-break-after: auto; }
    .page img { width: 100%; height: 100%; object-fit: contain; display: block; }
  </style>
</head>
<body>
  ${imgTags.join("")}
  <script>window.onload = () => setTimeout(() => window.print(), 300);</script>
</body>
</html>`);
    printWin.document.close();
  } catch (err) {
    console.error(err);
    printWin.close();
    alert("Erro ao preparar certificados para impressão.");
  } finally {
    btn.disabled = false;
    btn.textContent = originalLabel;
  }
}

// ============================================================
// CONFETTI CELEBRATION (ROXO, ROSA E DOURADO)
// ============================================================
function launchConfetti() {
  const canvas = el.confettiCanvas;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ["#f5c542", "#fef08a", "#ec4899", "#f472b6", "#9333ea", "#c084fc"];
  const pieces = Array.from({ length: 130 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * -canvas.height * 0.6,
    w: 6 + Math.random() * 6,
    h: 8 + Math.random() * 8,
    vx: (Math.random() - 0.5) * 4,
    vy: 3 + Math.random() * 4.5,
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.2,
    color: colors[Math.floor(Math.random() * colors.length)]
  }));

  let frame = 0;
  function tick() {
    frame++;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }

    if (frame < 190) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  }
  requestAnimationFrame(tick);
}

// ============================================================
// EVENT LISTENERS
// ============================================================
function switchMainTab(tab) {
  state.activeTab = tab;
  const isVote = tab === "vote";

  el.voteSection.classList.toggle("hidden", !isVote);
  el.resultsSection.classList.toggle("hidden", isVote);

  if (!isVote) {
    renderResults();
    if (!state.resultsUnlocked) {
      setTimeout(() => el.adminPinInput.focus(), 40);
    }
  }
}

el.adminCornerBtn.addEventListener("click", () => {
  switchMainTab(state.activeTab === "vote" ? "results" : "vote");
});
el.backToVoteFromLockBtn.addEventListener("click", () => switchMainTab("vote"));
el.backToVoteFromDashBtn.addEventListener("click", () => switchMainTab("vote"));

el.toggleMyBallotBtn.addEventListener("click", () => {
  const hidden = el.myBallotSummary.classList.toggle("hidden");
  el.toggleMyBallotBtn.textContent = hidden ? "📋 Ver minhas escolhas" : "🔼 Ocultar escolhas";
});

el.retryDeviceBtn.addEventListener("click", verifyDeviceAndLoadView);

el.categorySearchInput.addEventListener("input", (e) => {
  state.categorySearch = e.target.value;
  renderCategories();
});

el.filterPills.forEach((btn) => {
  btn.addEventListener("click", () => {
    el.filterPills.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.categoryFilter = btn.dataset.filter;
    renderCategories();
  });
});

el.categoriesGrid.addEventListener("click", (e) => {
  const card = e.target.closest("[data-cat-id]");
  if (card) openStudentPicker(card.dataset.catId);
});

el.categoriesGrid.addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") {
    const card = e.target.closest("[data-cat-id]");
    if (card) {
      e.preventDefault();
      openStudentPicker(card.dataset.catId);
    }
  }
});

el.studentSearchInput.addEventListener("input", renderStudentOptions);

el.studentListGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-student-id]");
  if (btn) selectStudentForActiveCategory(btn.dataset.studentId);
});

el.clearCategoryChoiceBtn.addEventListener("click", () => {
  if (!state.activePickerCategoryId) return;
  delete state.draftVotes[state.activePickerCategoryId];
  saveDraft();
  renderCategories();
  updateProgressUI();
  closeStudentPicker();
});

el.closePickerBtn.addEventListener("click", closeStudentPicker);
el.donePickerBtn.addEventListener("click", closeStudentPicker);
el.studentPickerModal.addEventListener("click", (e) => {
  if (e.target === el.studentPickerModal) closeStudentPicker();
});

el.clearDraftBtn.addEventListener("click", () => {
  if (Object.keys(state.draftVotes).length === 0) return;
  if (confirm("Deseja limpar todas as escolhas feitas até agora?")) {
    state.draftVotes = {};
    saveDraft();
    renderCategories();
    updateProgressUI();
  }
});

el.submitTopBtn.addEventListener("click", openConfirmSubmitModal);
el.submitBottomBtn.addEventListener("click", openConfirmSubmitModal);
el.cancelConfirmBtn.addEventListener("click", closeConfirmSubmitModal);
el.confirmSendBtn.addEventListener("click", handleConfirmSend);
el.confirmSubmitModal.addEventListener("click", (e) => {
  if (e.target === el.confirmSubmitModal) closeConfirmSubmitModal();
});

// Admin / Results login & controls
el.unlockResultsForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const entered = el.adminPinInput.value;
  const enteredHash = await sha256Hex(entered);

  if (enteredHash === APP_SETTINGS.adminPasswordHash) {
    state.resultsUnlocked = true;
    sessionStorage.setItem(UNLOCKED_SESSION_KEY, "1");
    el.adminPinInput.value = "";
    el.pinErrorMsg.classList.add("hidden");
    startAdminResultsListener();
    renderResults();
  } else {
    el.pinErrorMsg.classList.remove("hidden");
  }
});

el.lockAdminBtn.addEventListener("click", () => {
  state.resultsUnlocked = false;
  sessionStorage.removeItem(UNLOCKED_SESSION_KEY);
  stopAdminResultsListener();
  renderResults();
});

el.subtabCategoriesBtn.addEventListener("click", () => {
  state.resultsSubtab = "categories";
  el.subtabCategoriesBtn.classList.add("active");
  el.subtabStudentsBtn.classList.remove("active");
  renderResults();
});

el.subtabStudentsBtn.addEventListener("click", () => {
  state.resultsSubtab = "students";
  el.subtabStudentsBtn.classList.add("active");
  el.subtabCategoriesBtn.classList.remove("active");
  renderResults();
});

el.resultsSearchInput.addEventListener("input", (e) => {
  state.resultsSearch = e.target.value;
  renderResults();
});

el.exportCsvBtn.addEventListener("click", exportCsv);
el.exportJsonBtn.addEventListener("click", exportJson);

// Certificate listeners
el.resultsStudentsGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-cert-student]");
  if (btn) {
    openCertificateModal(btn.dataset.certStudent, btn.dataset.certCategory);
  }
});

el.downloadAllCertsZipBtn.addEventListener("click", downloadAllCertificatesZip);
el.printAllCertsBtn.addEventListener("click", printAllCertificatesPdf);
el.openCustomCertBtn.addEventListener("click", () => openCertificateModal());

el.certStudentSelect.addEventListener("change", updateCertificatePreview);
el.certCategoryInput.addEventListener("input", updateCertificatePreview);
el.certModalPhraseInput.addEventListener("input", updateCertificatePreview);
el.downloadSingleCertBtn.addEventListener("click", downloadSingleCertificate);
el.closeCertModalBtn.addEventListener("click", closeCertificateModal);
el.closeCertModalFooterBtn.addEventListener("click", closeCertificateModal);
el.certificateModal.addEventListener("click", (e) => {
  if (e.target === el.certificateModal) closeCertificateModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!el.studentPickerModal.classList.contains("hidden")) closeStudentPicker();
    if (!el.confirmSubmitModal.classList.contains("hidden")) closeConfirmSubmitModal();
    if (!el.certificateModal.classList.contains("hidden")) closeCertificateModal();
  }
});

bootstrap();
