// content.js v2 - Twitter Data Collector Pro

const STATE = {
  collected: {},   // keyed by mode
  isCollecting: false,
  mode: null,
  observer: null,
  scrollTimer: null,
  noNewCount: 0,
  lastHeight: 0,
  sessionCount: 0
};

const MODES = {
  likes:         { path: /\/likes$/, label: "Likes" },
  replies:       { path: /\/with_replies$/, label: "Replies" },
  media:         { path: /\/media$/, label: "Media" },
  following:     { path: /\/following$/, label: "Following" },
  followers:     { path: /\/followers$/, label: "Followers" },
  foryou:        { path: /^\/home/, label: "For You" },
  homefollowing: { path: /^\/home/, label: "Home Following" },
  profile:       { path: /^\/[^\/]+\/?$/, label: "Profile Tweets" }
};

// Detect which home tab (For You vs Following) is currently selected
function detectHomeTab() {
  // X.com renders two tabs at /home: "For you" and "Following"
  // The active one has aria-selected="true" or a specific underline style
  const tabs = document.querySelectorAll('[role="tab"], [data-testid="ScrollSnap-List"] div[role="presentation"]');
  for (const t of tabs) {
    const txt = t.innerText?.trim().toLowerCase();
    const isActive = t.getAttribute("aria-selected") === "true"
      || t.querySelector('[style*="rgb(15, 20, 25)"]')
      || t.querySelector('[style*="color: rgb(15"]')
      || t.classList.contains("r-1awozwy"); // active underline class
    if (isActive && txt === "following") return "homefollowing";
    if (isActive && (txt === "for you" || txt === "for you")) return "foryou";
  }
  // Fallback: check which tab link has the active underline div
  const allTabLinks = document.querySelectorAll('a[href="/home"]');
  for (const a of allTabLinks) {
    const label = a.innerText?.trim().toLowerCase();
    const underline = a.querySelector('div[style*="background-color"]') || a.querySelector('[data-testid*="active"]');
    if (underline) {
      return label.includes("following") ? "homefollowing" : "foryou";
    }
  }
  return "foryou"; // default
}

function detectMode() {
  const path = window.location.pathname;
  if (/^\/home/.test(path)) return detectHomeTab();
  for (const [key, cfg] of Object.entries(MODES)) {
    if (cfg.path.test(path)) return key;
  }
  return "general";
}

// Click the correct feed tab on the home page
async function clickHomeTab(targetMode) {
  return new Promise(resolve => {
    // Try finding tabs by text content
    const tryClick = (attempt) => {
      const wantFollowing = targetMode === "homefollowing";
      // Look for tab elements
      const candidates = [
        ...document.querySelectorAll('[role="tab"]'),
        ...document.querySelectorAll('a[href="/home"]'),
        ...document.querySelectorAll('[data-testid="ScrollSnap-List"] span'),
      ];
      for (const el of candidates) {
        const txt = el.innerText?.trim().toLowerCase();
        if (wantFollowing && txt === "following") {
          el.click();
          setTimeout(resolve, 1200); // wait for feed to switch
          return;
        }
        if (!wantFollowing && txt === "for you") {
          el.click();
          setTimeout(resolve, 1200);
          return;
        }
      }
      // Also try parent links
      const links = document.querySelectorAll('nav a, [role="navigation"] a');
      for (const a of links) {
        const txt = a.innerText?.trim().toLowerCase();
        if (wantFollowing && txt === "following") { a.click(); setTimeout(resolve, 1200); return; }
        if (!wantFollowing && txt === "for you")  { a.click(); setTimeout(resolve, 1200); return; }
      }
      if (attempt < 5) setTimeout(() => tryClick(attempt + 1), 600);
      else resolve(); // give up, collect whatever is visible
    };
    tryClick(0);
  });
}

// ─── Tweet extractor ────────────────────────────────────────────────
function extractTweet(el) {
  try {
    const d = {};
    d.type = "tweet";

    // IDs & links
    const link = el.querySelector('a[href*="/status/"]');
    if (link) {
      const href = link.getAttribute("href");
      d.tweetUrl = "https://x.com" + href;
      const m = href.match(/\/status\/(\d+)/);
      d.tweetId = m ? m[1] : null;
    }
    if (!d.tweetId) return null;

    // Author
    const userBlock = el.querySelector('[data-testid="User-Name"]');
    if (userBlock) {
      const spans = userBlock.querySelectorAll("span");
      d.authorName = spans[0]?.innerText?.trim() || "";
      for (const s of spans) {
        if (s.innerText?.startsWith("@")) { d.authorHandle = s.innerText.trim(); break; }
      }
      const avatarLink = el.querySelector('a[role="link"][href^="/"]');
      if (avatarLink) d.authorProfileUrl = "https://x.com" + avatarLink.getAttribute("href");
    }

    // Avatar image
    const avatar = el.querySelector('img[src*="profile_images"]');
    d.authorAvatarUrl = avatar?.src || "";

    // Verified badge
    d.isVerified = !!el.querySelector('[data-testid="icon-verified"]');

    // Text
    const textEl = el.querySelector('[data-testid="tweetText"]');
    d.text = textEl?.innerText?.trim() || "";

    // Hashtags & mentions
    d.hashtags = [...(textEl?.querySelectorAll('a[href*="/hashtag/"]') || [])].map(a => a.innerText.trim());
    d.mentions = [...(textEl?.querySelectorAll('a[href^="/"]') || [])]
      .map(a => a.innerText.trim()).filter(t => t.startsWith("@"));

    // Timestamp
    const time = el.querySelector("time");
    d.timestamp = time?.getAttribute("datetime") || "";
    d.displayTime = time?.innerText?.trim() || "";

    // Engagement
    const stat = (testid) => {
      const btn = el.querySelector(`[data-testid="${testid}"]`);
      const txt = btn?.querySelector('[data-testid="app-text-transition-container"]')?.innerText?.trim();
      return txt || "0";
    };
    d.likeCount    = stat("like") || stat("unlike");
    d.retweetCount = stat("retweet") || stat("unretweet");
    d.replyCount   = stat("reply");
    d.viewCount    = el.querySelector('[data-testid="analyticsButton"] [data-testid="app-text-transition-container"]')?.innerText?.trim() || "";
    d.bookmarkCount = stat("bookmark");

    // Media
    const imgs = el.querySelectorAll('[data-testid="tweetPhoto"] img, [data-testid="tweetVideo"] img');
    d.images = [...imgs].map(i => i.src).filter(s => s && !s.includes("emoji") && !s.includes("profile_images"));
    const vids = el.querySelectorAll('video');
    d.videoCount = vids.length;
    d.hasMedia = d.images.length > 0 || d.videoCount > 0;

    // Cards (links with preview)
    const card = el.querySelector('[data-testid="card.wrapper"]');
    if (card) {
      const cardTitle = card.querySelector('[data-testid="card.layoutLarge.title"], [data-testid="card.layoutSmall.title"]');
      const cardDesc  = card.querySelector('[data-testid="card.layoutLarge.detail"], [data-testid="card.layoutSmall.detail"]');
      d.card = {
        title: cardTitle?.innerText?.trim() || "",
        description: cardDesc?.innerText?.trim() || ""
      };
    }

    // Quote tweet
    const quote = el.querySelector('[data-testid="quoteTweet"]');
    if (quote) {
      const qLink = quote.querySelector('a[href*="/status/"]');
      d.quotedTweetUrl = qLink ? "https://x.com" + qLink.getAttribute("href") : "";
      d.quotedTweetText = quote.querySelector('[data-testid="tweetText"]')?.innerText?.trim() || "";
    }

    // Reply info
    d.isReply = !!el.querySelector('[data-testid="reply"]') && !!el.closest('[data-testid="cellInnerDiv"]')?.querySelector('[data-testid="tweet"] + [data-testid="tweet"]');
    const replyTo = el.querySelector('[data-testid="reply-to"]');
    d.replyToHandle = replyTo?.innerText?.replace("Replying to", "")?.trim() || "";

    // Thread/pinned indicators
    d.isPinned = !!el.querySelector('[data-testid="socialContext"]')?.innerText?.includes("Pinned");
    d.isRetweeted = !!el.querySelector('[data-testid="socialContext"] [data-testid="icon-retweet"]');
    const socialCtx = el.querySelector('[data-testid="socialContext"]');
    d.socialContext = socialCtx?.innerText?.trim() || "";

    // Language hint from lang attr
    const langEl = el.querySelector('[lang]');
    d.lang = langEl?.getAttribute("lang") || "";

    d.collectedAt = new Date().toISOString();
    d.pageUrl = window.location.href;
    return d;
  } catch(e) { return null; }
}

// ─── User extractor (for following/followers) ───────────────────────
function extractUser(el) {
  try {
    const d = { type: "user" };

    const nameEl = el.querySelector('[data-testid="UserName"]') || el.querySelector('[data-testid="User-Name"]');
    if (nameEl) {
      const spans = nameEl.querySelectorAll("span");
      d.displayName = spans[0]?.innerText?.trim() || "";
      for (const s of spans) {
        if (s.innerText?.startsWith("@")) { d.handle = s.innerText.trim(); break; }
      }
    }
    if (!d.handle) return null;

    const profileLink = el.querySelector('a[role="link"][href^="/"]');
    d.profileUrl = profileLink ? "https://x.com" + profileLink.getAttribute("href") : "";

    const avatar = el.querySelector('img[src*="profile_images"]');
    d.avatarUrl = avatar?.src || "";

    d.isVerified = !!el.querySelector('[data-testid="icon-verified"]');

    const bio = el.querySelector('[data-testid="UserDescription"]') || el.querySelector('[data-testid="UserCell"] [dir="auto"]');
    d.bio = bio?.innerText?.trim() || "";

    const followBtn = el.querySelector('[data-testid*="follow"]');
    d.isFollowing = followBtn?.innerText?.trim() === "Following";

    d.collectedAt = new Date().toISOString();
    d.pageUrl = window.location.href;
    return d;
  } catch(e) { return null; }
}

// ─── Core collection ────────────────────────────────────────────────
function collectVisible() {
  const mode = STATE.mode;
  if (!STATE.collected[mode]) STATE.collected[mode] = [];
  const existing = new Set(STATE.collected[mode].map(i => i.tweetId || i.handle));

  let added = 0;

  if (mode === "following" || mode === "followers") {
    const cells = document.querySelectorAll('[data-testid="UserCell"]');
    cells.forEach(cell => {
      const u = extractUser(cell);
      if (u && u.handle && !existing.has(u.handle)) {
        STATE.collected[mode].push(u);
        existing.add(u.handle);
        added++;
      }
    });
  } else {
    const tweets = document.querySelectorAll('[data-testid="tweet"]');
    tweets.forEach(tw => {
      const t = extractTweet(tw);
      if (t && t.tweetId && !existing.has(t.tweetId)) {
        STATE.collected[mode].push(t);
        existing.add(t.tweetId);
        added++;
        STATE.sessionCount++;
      }
    });
  }

  if (added > 0) {
    chrome.runtime.sendMessage({
      action: "dataUpdated",
      mode,
      total: STATE.collected[mode].length,
      added
    }).catch(() => {});
  }
  return added;
}

async function startCollecting(mode) {
  if (STATE.isCollecting) stopCollecting();

  STATE.mode = mode || detectMode();
  STATE.isCollecting = true;
  STATE.sessionCount = 0;
  STATE.noNewCount = 0;

  // For home feed modes, click the correct tab first
  if (STATE.mode === "foryou" || STATE.mode === "homefollowing") {
    await clickHomeTab(STATE.mode);
  }

  STATE.lastHeight = document.body.scrollHeight;
  if (!STATE.collected[STATE.mode]) STATE.collected[STATE.mode] = [];

  collectVisible();

  STATE.observer = new MutationObserver(() => {
    if (STATE.isCollecting) collectVisible();
  });
  STATE.observer.observe(document.body, { childList: true, subtree: true });

  STATE.scrollTimer = setInterval(() => {
    if (!STATE.isCollecting) { clearInterval(STATE.scrollTimer); return; }
    window.scrollBy({ top: 800, behavior: "smooth" });

    setTimeout(() => {
      const h = document.body.scrollHeight;
      if (h <= STATE.lastHeight + 50) {
        STATE.noNewCount++;
        if (STATE.noNewCount >= 4) {
          chrome.runtime.sendMessage({
            action: "collectionDone",
            mode: STATE.mode,
            total: STATE.collected[STATE.mode]?.length || 0
          }).catch(() => {});
          stopCollecting();
        }
      } else {
        STATE.noNewCount = 0;
        STATE.lastHeight = h;
      }
    }, 1800);
  }, 2200);
}

function stopCollecting() {
  STATE.isCollecting = false;
  STATE.observer?.disconnect();
  STATE.observer = null;
  clearInterval(STATE.scrollTimer);
  STATE.scrollTimer = null;
}

// ─── Message handler ────────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, _, respond) => {
  switch (msg.action) {
    case "start":
      startCollecting(msg.mode);
      respond({ ok: true });
      break;
    case "stop":
      stopCollecting();
      respond({ ok: true, count: STATE.collected[STATE.mode]?.length || 0 });
      break;
    case "getData":
      respond({ data: STATE.collected, mode: STATE.mode, isCollecting: STATE.isCollecting });
      break;
    case "getMode":
      respond({ mode: detectMode(), url: window.location.href, isCollecting: STATE.isCollecting });
      break;
    case "ping":
      respond({ ok: true, url: window.location.href });
      break;
    case "clearMode":
      STATE.collected[msg.mode] = [];
      respond({ ok: true });
      break;
    case "clearAll":
      STATE.collected = {};
      respond({ ok: true });
      break;
  }
  return true;
});

// ─── Notify background when page finishes loading ──────────────────
// Used so background.js can trigger auto-start after navigation
window.addEventListener("load", () => {
  chrome.runtime.sendMessage({ action: "pageLoaded", url: window.location.href }).catch(() => {});
});
// Also fire immediately in case load already fired (SPA navigation)
setTimeout(() => {
  chrome.runtime.sendMessage({ action: "pageLoaded", url: window.location.href }).catch(() => {});
}, 500);
