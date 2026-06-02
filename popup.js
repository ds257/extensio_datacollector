// popup.js v2.2 — redesigned

const MODE_CONFIG = {
  likes:         { needsUser: true,  path: "/likes",        label: "Likes" },
  profile:       { needsUser: true,  path: "",              label: "Tweets" },
  replies:       { needsUser: true,  path: "/with_replies", label: "Replies" },
  media:         { needsUser: true,  path: "/media",        label: "Media" },
  foryou:        { needsUser: false, path: "/home",         label: "For You" },
  homefollowing: { needsUser: false, path: "/home",         label: "Following Feed" },
  following:     { needsUser: true,  path: "/following",    label: "Following" },
  followers:     { needsUser: true,  path: "/followers",    label: "Followers" },
};

let tab = null;
let activeMode = "likes";
let allData = {};
let collecting = false;
let navigating = false;

// ── DOM ──────────────────────────────────────────────────────────
const pulse      = document.getElementById("pulse");
const statusTxt  = document.getElementById("statusTxt");
const pageChip   = document.getElementById("pageChip");
const grandTotal = document.getElementById("grandTotal");
const sTotal     = document.getElementById("sTotal");
const sSession   = document.getElementById("sSession");
const sModes     = document.getElementById("sModes");
const sStatus    = document.getElementById("sStatus");
const prog       = document.getElementById("prog");
const progLbl    = document.getElementById("progLbl");
const progN      = document.getElementById("progN");
const progFill   = document.getElementById("progFill");
const navInd     = document.getElementById("navInd");
const navDest    = document.getElementById("navDest");
const userRow    = document.getElementById("userRow");
const userInput  = document.getElementById("userInput");
const btnStart   = document.getElementById("btnStart");
const btnStop    = document.getElementById("btnStop");
const btnJson    = document.getElementById("btnJson");
const btnCsv     = document.getElementById("btnCsv");
const btnClear   = document.getElementById("btnClear");
const feedList   = document.getElementById("feedList");
const feedDot    = document.getElementById("feedDot");
const feedCount  = document.getElementById("feedCount");
const footModes  = document.getElementById("footModes");

// ── INIT ─────────────────────────────────────────────────────────
async function init() {
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  tab = t;
  const url = t?.url || "";
  const isX = /twitter\.com|x\.com/.test(url);

  if (!isX) {
    setPulse("err-state"); setStatus("err-state", "OPEN X.COM");
    pageChip.textContent = "not on x.com";
    btnStart.disabled = true;
    return;
  }

  // Pre-fill username from URL
  try {
    const path = new URL(url).pathname;
    pageChip.textContent = path.slice(0, 24) || "/";
    const parts = path.split("/").filter(Boolean);
    const knownSuffixes = ["likes","with_replies","media","following","followers","home","search"];
    if (parts.length && !knownSuffixes.includes(parts[0])) {
      userInput.value = parts[0];
    }
  } catch(e) {}

  try {
    const resp = await send({ action: "getMode" });
    collecting = resp.isCollecting;
    const dr = await send({ action: "getData" });
    if (dr?.data) { allData = dr.data; refreshAll(); }

    if (collecting) setLive(resp.mode || activeMode);
    else { setPulse("ready"); setStatus("ready", "READY"); }
  } catch(e) {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
      setPulse("ready"); setStatus("ready", "READY");
    } catch(err) {
      setPulse("err-state"); setStatus("err-state", "RELOAD PAGE");
    }
  }
  updateUserRow();
  renderFeed();
}

// ── STATUS HELPERS ────────────────────────────────────────────────
function setPulse(cls) { pulse.className = "pulse " + cls; }
function setStatus(cls, txt) { statusTxt.className = cls; statusTxt.textContent = txt; }

function setLive(mode) {
  activeMode = mode; collecting = true; navigating = false;
  setPulse("on"); setStatus("on", "LIVE · " + (MODE_CONFIG[mode]?.label || mode).toUpperCase());
  sStatus.textContent = "LIVE"; sStatus.style.fontSize = "13px";
  btnStart.disabled = true; btnStop.disabled = false;
  prog.classList.add("show"); navInd.classList.remove("show");
  feedDot.classList.add("on");
}

function setIdle(msg) {
  collecting = false; navigating = false;
  setPulse("ready"); setStatus("ready", msg || "READY");
  sStatus.textContent = "DONE"; sStatus.style.fontSize = "13px";
  btnStart.disabled = false; btnStop.disabled = true;
  prog.classList.remove("show"); navInd.classList.remove("show");
  feedDot.classList.remove("on");
}

function setNavState(url) {
  navigating = true;
  setPulse("nav-state"); setStatus("nav-state", "NAVIGATING");
  sStatus.textContent = "NAV"; sStatus.style.fontSize = "13px";
  btnStart.disabled = true; btnStop.disabled = false;
  navDest.textContent = url.replace("https://","");
  navInd.classList.add("show");
  prog.classList.add("show");
  progLbl.textContent = "Navigating to page…";
  progN.textContent = "";
  animateNavProgress();
}

function animateNavProgress() {
  let pct = 10;
  progFill.style.width = "10%";
  const t = setInterval(() => {
    if (!navigating) { clearInterval(t); return; }
    pct = Math.min(pct + 1.5, 60);
    progFill.style.width = pct + "%";
  }, 250);
}

function updateUserRow() {
  const needs = MODE_CONFIG[activeMode]?.needsUser;
  userRow.classList.toggle("show", !!needs);
}

function buildTargetUrl() {
  const cfg = MODE_CONFIG[activeMode];
  if (!cfg.needsUser) return "https://x.com" + cfg.path;
  const user = userInput.value.trim().replace(/^@/, "");
  if (!user) return null;
  return `https://x.com/${user}${cfg.path}`;
}

// ── COUNTS & REFRESH ─────────────────────────────────────────────
function refreshAll() {
  let total = 0, modesUsed = 0;
  for (const [mode, items] of Object.entries(allData)) {
    const n = items?.length || 0;
    total += n;
    if (n > 0) modesUsed++;
    const el = document.getElementById("cnt-" + mode);
    if (el) {
      el.textContent = n;
      el.closest(".mode-pill")?.classList.toggle("has-data", n > 0);
    }
  }
  sTotal.textContent = total;
  grandTotal.textContent = total;
  sModes.textContent = modesUsed;

  const cur = allData[activeMode]?.length || 0;
  btnJson.disabled = cur === 0; btnCsv.disabled = cur === 0; btnClear.disabled = cur === 0;
  feedCount.textContent = cur ? cur + " records" : "";

  // Footer mode dots
  footModes.innerHTML = Object.keys(MODE_CONFIG).map(m =>
    `<div class="fmd ${(allData[m]?.length||0)>0?"lit":""}"></div>`
  ).join("");
}

// ── FEED PREVIEW ─────────────────────────────────────────────────
function renderFeed() {
  const items = allData[activeMode] || [];
  if (!items.length) {
    feedList.innerHTML = `<div class="feed-empty">
      <div class="feed-empty-icon">◌</div>
      <span>No data for "${MODE_CONFIG[activeMode]?.label}" yet</span>
    </div>`;
    return;
  }

  const recent = items.slice(-5).reverse();
  const isUser = recent[0]?.type === "user" || recent[0]?.handle;

  feedList.innerHTML = recent.map(item => {
    if (isUser) {
      return `<div class="feed-item feed-user">
        <div class="feed-user-info">
          <div class="feed-user-name">${esc(item.displayName || item.handle || "")}</div>
          <div class="feed-user-handle">${esc(item.handle || "")}</div>
          ${item.bio ? `<div class="feed-user-bio">${esc(item.bio)}</div>` : ""}
        </div>
        ${item.isVerified ? `<span class="tag tag-v">✓ verified</span>` : ""}
      </div>`;
    }

    const tags = [
      item.hasMedia     ? `<span class="tag tag-m">media</span>` : "",
      item.isReply      ? `<span class="tag tag-r">reply</span>` : "",
      item.isRetweeted  ? `<span class="tag tag-rt">RT</span>` : "",
      item.isVerified   ? `<span class="tag tag-v">✓</span>` : "",
    ].filter(Boolean).join("");

    return `<div class="feed-item">
      <div class="feed-top">
        <span class="feed-handle">${esc(item.authorHandle || item.authorName || "")}</span>
        <div class="feed-tags">${tags}</div>
        <span class="feed-time">${esc(item.displayTime || "")}</span>
      </div>
      <div class="feed-text">${esc(item.text || "(no text)")}</div>
      <div class="feed-eng">
        <div class="feed-eng-item">♥ <span>${item.likeCount||0}</span></div>
        <div class="feed-eng-item">↺ <span>${item.retweetCount||0}</span></div>
        <div class="feed-eng-item">💬 <span>${item.replyCount||0}</span></div>
        ${item.viewCount ? `<div class="feed-eng-item">👁 <span>${item.viewCount}</span></div>` : ""}
      </div>
    </div>`;
  }).join("");
}

function esc(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }

// ── MODE PILL CLICK ───────────────────────────────────────────────
document.getElementById("modeGrid").addEventListener("click", e => {
  const pill = e.target.closest(".mode-pill");
  if (!pill || collecting || navigating) return;
  document.querySelectorAll(".mode-pill").forEach(p => p.classList.remove("active"));
  pill.classList.add("active");
  activeMode = pill.dataset.mode;
  updateUserRow();
  renderFeed();
  refreshAll();
});

// ── START ─────────────────────────────────────────────────────────
btnStart.addEventListener("click", async () => {
  const targetUrl = buildTargetUrl();
  if (!targetUrl) {
    userInput.style.outline = "1.5px solid var(--ember)";
    userInput.placeholder = "username required!";
    userInput.focus();
    setTimeout(() => { userInput.style.outline = ""; userInput.placeholder = "enter username"; }, 1800);
    return;
  }

  // Check if already on the right page
  let alreadyThere = false;
  try {
    const curPath = new URL(tab.url).pathname;
    const tgtPath = new URL(targetUrl).pathname;
    const isHome = activeMode === "foryou" || activeMode === "homefollowing";
    alreadyThere = isHome
      ? (curPath === "/home" || curPath === "/home/")
      : (curPath === tgtPath || curPath.startsWith(tgtPath.replace(/\/$/, "")));
  } catch(e) {}

  sSession.textContent = "0";

  if (alreadyThere) {
    try {
      await send({ action: "start", mode: activeMode });
      setLive(activeMode);
      progFill.style.width = "8%";
      progN.textContent = "0 records";
      progLbl.textContent = "Collecting " + MODE_CONFIG[activeMode].label + "…";
    } catch(e) { setStatus("err-state", "FAILED — RELOAD"); }
  } else {
    setNavState(targetUrl);
    await chrome.runtime.sendMessage({
      action: "navigateAndCollect",
      tabId: tab.id, targetUrl, mode: activeMode
    });
  }
});

// ── STOP ──────────────────────────────────────────────────────────
btnStop.addEventListener("click", async () => {
  navigating = false;
  try {
    const r = await send({ action: "stop" });
    setIdle(`DONE · ${r.count||0} RECORDS`);
    const dr = await send({ action: "getData" });
    if (dr?.data) { allData = dr.data; refreshAll(); renderFeed(); }
  } catch(e) { setIdle("STOPPED"); }
});

// ── EXPORT ────────────────────────────────────────────────────────
async function doExport(fmt) {
  const dr = await send({ action: "getData" });
  const rows = dr?.data?.[activeMode] || [];
  if (!rows.length) return;
  const user = userInput.value.trim().replace(/^@/,"") || "user";
  const ts = new Date().toISOString().slice(0,10);
  await chrome.runtime.sendMessage({
    action: "download", data: rows, format: fmt,
    filename: `${user}_${activeMode}_${ts}`, mode: activeMode
  });
}
btnJson.addEventListener("click", () => doExport("json"));
btnCsv.addEventListener("click",  () => doExport("csv"));

// ── CLEAR ─────────────────────────────────────────────────────────
btnClear.addEventListener("click", async () => {
  if (!confirm(`Clear all "${MODE_CONFIG[activeMode]?.label}" data?`)) return;
  await send({ action: "clearMode", mode: activeMode });
  allData[activeMode] = [];
  refreshAll(); renderFeed();
  setStatus("ready", "CLEARED"); sStatus.textContent = "IDLE";
});

// ── LIVE UPDATES ─────────────────────────────────────────────────
chrome.runtime.onMessage.addListener(msg => {
  if (msg.action === "autoStarted" && msg.tabId === tab?.id) {
    setLive(msg.mode);
    progFill.style.width = "8%";
    progLbl.textContent = "Collecting " + MODE_CONFIG[msg.mode]?.label + "…";
    progN.textContent = "0 records";
  }

  if (msg.action === "dataUpdated" && msg.mode === activeMode) {
    const prev = parseInt(sSession.textContent || "0");
    sSession.textContent = prev + (msg.added || 0);
    sTotal.textContent = msg.total;
    grandTotal.textContent = msg.total;
    progN.textContent = msg.total + " records";
    progFill.style.width = Math.min(8 + msg.total / 3.5, 92) + "%";
    const cnt = document.getElementById("cnt-" + msg.mode);
    if (cnt) { cnt.textContent = msg.total; cnt.closest(".mode-pill")?.classList.add("has-data"); }
    feedCount.textContent = msg.total + " records";
    if (msg.total % 10 === 0) {
      send({ action: "getData" }).then(r => { if (r?.data) { allData = r.data; renderFeed(); }}).catch(()=>{});
    }
  }

  if (msg.action === "collectionDone") {
    setIdle(`DONE · ${msg.total} RECORDS`);
    sStatus.textContent = "✓";
    progFill.style.width = "100%";
    setTimeout(() => prog.classList.remove("show"), 1400);
    send({ action: "getData" }).then(r => {
      if (r?.data) { allData = r.data; refreshAll(); renderFeed(); }
    }).catch(()=>{});
  }
});

function send(msg) { return chrome.tabs.sendMessage(tab.id, msg); }

init();
