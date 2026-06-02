# Twitter Data Collector Pro v2.0

A Chrome extension to collect tweets, likes, replies, media, following lists, followers, and For You feed from Twitter/X. Exports to **JSON** and **CSV**.

---

## Installation

1. Download and **unzip** this folder
2. Open Chrome → `chrome://extensions/`
3. Enable **Developer Mode** (top-right toggle)
4. Click **Load unpacked** → select the `twitter-likes-extension` folder
5. Pin the extension to your toolbar ✓

---

## Modes & Where to Navigate

| Mode | Navigate To |
|------|------------|
| **Likes** | `twitter.com/username/likes` |
| **Tweets** | `twitter.com/username` |
| **Replies** | `twitter.com/username/with_replies` |
| **Media** | `twitter.com/username/media` |
| **For You** | `twitter.com/home` (For You tab) |
| **Following** | `twitter.com/username/following` |
| **Followers** | `twitter.com/username/followers` |

---

## What's Collected

### Tweets / Likes / Replies / Media / For You
- Tweet ID, URL, text, language
- Author name, handle, profile URL, avatar
- Verified badge status
- Timestamp (ISO + display format)
- Like count, retweet count, reply count, view count, bookmark count
- Hashtags and @mentions
- Images (URLs), video count, media presence flag
- Card (link preview) title & description
- Quoted tweet URL & text
- Reply-to handle
- Retweet/pinned/social context info
- Collection timestamp & source URL

### Following / Followers
- Handle, display name, profile URL
- Avatar URL
- Verified status
- Bio text
- Follow status

---

## Export Formats

**JSON** — Full structured export with metadata:
```json
{
  "exportedAt": "2025-01-01T00:00:00Z",
  "mode": "likes",
  "totalRecords": 250,
  "data": [...]
}
```

**CSV** — Spreadsheet-ready, opens in Excel / Google Sheets with 30+ columns.

---

## Tips

- The extension auto-scrolls at 2.2s intervals and stops when no new content loads
- You can collect multiple modes across multiple tabs — data persists per tab
- Export data before closing a tab (data is in-memory per tab session)
- For private accounts or age-gated content, you must be logged in
