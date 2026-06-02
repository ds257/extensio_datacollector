// background.js v2.1 - handles download + navigate-and-collect

// Pending auto-starts: tabId -> { mode, targetUrl, pending }
const pendingStarts = {};

// ── Message handler ───────────────────────────────────────────────
chrome.runtime.onMessage.addListener((msg, sender, respond) => {
  if (msg.action === "download") {
    doDownload(msg.data, msg.format, msg.filename, msg.mode);
    respond({ ok: true });
  }

  if (msg.action === "navigateAndCollect") {
    // Navigate the tab to targetUrl, then auto-start once loaded
    const { tabId, targetUrl, mode } = msg;
    pendingStarts[tabId] = { mode, targetUrl, pending: true };
    chrome.tabs.update(tabId, { url: targetUrl });
    respond({ ok: true });
  }

  // Fired by content.js on load / SPA navigation
  if (msg.action === "pageLoaded") {
    const tabId = sender.tab?.id;
    if (!tabId) return;
    const pending = pendingStarts[tabId];
    if (!pending?.pending) return;

    const arrivedUrl = msg.url || "";
    // Check the tab has actually reached the target path
    const targetPath = new URL(pending.targetUrl).pathname;
    const arrivedPath = new URL(arrivedUrl).pathname;

    if (arrivedPath === targetPath || arrivedPath.startsWith(targetPath)) {
      pending.pending = false;
      // Small delay so Twitter's React tree finishes rendering
      setTimeout(() => {
        chrome.tabs.sendMessage(tabId, { action: "start", mode: pending.mode })
          .then(() => {
            // Notify popup that collecting has started
            chrome.runtime.sendMessage({ action: "autoStarted", mode: pending.mode, tabId }).catch(() => {});
          })
          .catch(() => {});
      }, 2000);
    }
  }

  return true;
});

// Re-inject content script after navigation if needed, then trigger start
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tabInfo) => {
  const pending = pendingStarts[tabId];
  if (!pending?.pending) return;
  if (changeInfo.status !== "complete") return;

  const url = tabInfo.url || "";
  if (!/twitter\.com|x\.com/.test(url)) return;

  // Ensure content script is injected (it may have been cleared by navigation)
  chrome.scripting.executeScript({
    target: { tabId },
    files: ["content.js"]
  }).then(() => {
    const targetPath = new URL(pending.targetUrl).pathname;
    const arrivedPath = new URL(url).pathname;
    if (arrivedPath === targetPath || arrivedPath.startsWith(targetPath)) {
      pending.pending = false;
      setTimeout(() => {
        chrome.tabs.sendMessage(tabId, { action: "start", mode: pending.mode })
          .then(() => {
            chrome.runtime.sendMessage({ action: "autoStarted", mode: pending.mode, tabId }).catch(() => {});
          })
          .catch(() => {});
      }, 2500);
    }
  }).catch(() => {});
});

// ── Download ──────────────────────────────────────────────────────
async function doDownload(data, format, filename, mode) {
  let content, mime, ext;

  if (format === "json") {
    const out = {
      exportedAt: new Date().toISOString(),
      mode,
      totalRecords: data.length,
      data
    };
    content = JSON.stringify(out, null, 2);
    mime = "application/json";
    ext = "json";
  } else {
    content = toCSV(data, mode);
    mime = "text/csv;charset=utf-8";
    ext = "csv";
  }

  const b64 = btoa(unescape(encodeURIComponent(content)));
  const dataUri = `data:${mime};base64,${b64}`;

  chrome.downloads.download({
    url: dataUri,
    filename: `${filename}.${ext}`,
    saveAs: false
  }, id => {
    if (chrome.runtime.lastError) console.error("Download error:", chrome.runtime.lastError);
  });
}

function toCSV(rows, mode) {
  if (!rows.length) return "";
  const isTweet = rows[0]?.type === "tweet" || rows[0]?.tweetId;

  let headers, rowMapper;

  if (!isTweet) {
    headers = ["Handle","Display Name","Profile URL","Avatar URL","Verified","Bio","Is Following","Collected At","Page URL"];
    rowMapper = r => [
      r.handle||"", r.displayName||"", r.profileUrl||"", r.avatarUrl||"",
      r.isVerified?"Yes":"No", r.bio||"", r.isFollowing?"Yes":"No",
      r.collectedAt||"", r.pageUrl||""
    ];
  } else {
    headers = [
      "Tweet ID","Author Handle","Author Name","Author Profile URL","Verified",
      "Text","Timestamp","Display Time","Language",
      "Like Count","Retweet Count","Reply Count","View Count","Bookmark Count",
      "Has Media","Image Count","Video Count","Image URLs",
      "Hashtags","Mentions",
      "Is Reply","Reply To","Is Retweet","Social Context","Is Pinned",
      "Quoted Tweet URL","Quoted Tweet Text",
      "Card Title","Card Description",
      "Tweet URL","Collected At","Page URL"
    ];
    rowMapper = r => [
      r.tweetId||"", r.authorHandle||"", r.authorName||"", r.authorProfileUrl||"",
      r.isVerified?"Yes":"No", r.text||"", r.timestamp||"", r.displayTime||"", r.lang||"",
      r.likeCount||"0", r.retweetCount||"0", r.replyCount||"0", r.viewCount||"", r.bookmarkCount||"0",
      r.hasMedia?"Yes":"No", (r.images||[]).length, r.videoCount||0, (r.images||[]).join(" | "),
      (r.hashtags||[]).join(" | "), (r.mentions||[]).join(" | "),
      r.isReply?"Yes":"No", r.replyToHandle||"", r.isRetweeted?"Yes":"No",
      r.socialContext||"", r.isPinned?"Yes":"No",
      r.quotedTweetUrl||"", r.quotedTweetText||"",
      r.card?.title||"", r.card?.description||"",
      r.tweetUrl||"", r.collectedAt||"", r.pageUrl||""
    ];
  }

  const esc = v => `"${String(v).replace(/"/g,'""').replace(/\n/g,' ')}"`;
  return [headers, ...rows.map(rowMapper)].map(r => r.map(esc).join(",")).join("\r\n");
}
