# ⚡ Hotpot Chat — AI Chat App on Cloudflare Workers

[![demo video](https://img.youtube.com/vi/FFJKtgwVkws/0.jpg)](https://youtu.be/FFJKtgwVkws)

Hotpot Chat demonstrates how to build a **stateful, serverless, multi-persona AI application** entirely on Cloudflare's edge platform — using **Workers**, **Durable Objects**, and **Workers AI**.  
This project matters because it shows my ability to design features Cloudflare engineers actually build: **fast, globally consistent, edge-first applications**.

---

## 🌟 Why I Built This

I built Hotpot Chat as a focused, production-quality demo for my **Cloudflare Software Engineering Internship** application.

My goals were to:

- build a real, stateful AI chat system using the same primitives Cloudflare uses internally  
- show understanding of Workers, Durable Objects, and the Workers AI runtime  
- create a polished, original UI without any frameworks  
- implement meaningful features (multi-persona, memory, typing animation) that demonstrate engineering thinking  
- deliver a project that Cloudflare engineers can instantly understand and evaluate  

This app reflects how I approach real engineering: simple, reliable, fast, and thoughtfully designed.

---

## ✨ Features

### 🔥 Multi-Persona AI Modes

| Mode | Description |
|------|-------------|
| **general** | Friendly, conversational assistant |
| **cloudflare helper** | Expert in Workers, Durable Objects, KV, Workers AI, and edge systems |
| **coding buddy** | JS/TS-oriented coding helper with concise code suggestions |

The selected mode is sent to the backend (`mode`), and the Worker dynamically adjusts the `system` prompt.

---

### 🧠 Persistent Conversation Memory (Durable Objects)

Each browser session gets a unique `sessionId`.  
All messages are stored in a **Durable Object (ChatRoom)**.

Internal DO routes:
```
GET /history → load stored messages
POST /append → append one message
POST /reset → clear history
```

Worker logic per request:

1. Map `sessionId` → DO instance via `env.CHAT_ROOM.idFromName`
2. Load history via `GET /history`
3. Build `[system prompt, ...history, new user message]`
4. Call Workers AI: `env.AI.run(model, { messages })`
5. Append both messages via `POST /append`
6. Return `{ reply }` JSON to frontend

This gives **true multi-turn memory** with **guaranteed ordering and consistency**.

---

## ⭐ Why Durable Objects instead of KV?

Durable Objects were chosen because chat memory needs:

- **strong consistency**  
- **ordered writes**
- **atomic updates**
- **per-session isolation**
- **no stale reads**

KV cannot guarantee these — KV is eventually consistent and not suitable for multi-turn conversation state.

Durable Objects give each session a **single-threaded, strongly consistent object**, perfect for chat memory.

---

## 🤖 Workers AI Integration

Model:
```
@cf/meta/llama-3-8b-instruct
```

Worker call:
```js
const aiResponse = await env.AI.run("@cf/meta/llama-3-8b-instruct", { messages });
```

Response normalization supports:

- `choices[0].message.content`
- `choices[0].text`
- `response`
- `output`
- `result`
- `message.content`
- fallback: `JSON.stringify(aiResponse, null, 2)`

UI footer displays:
```
using @cf/meta/llama-3-8b-instruct · powered by Cloudflare Workers AI
```

---

## 🎨 Neon UI (Pure HTML/CSS/JS)

Zero frameworks. Features:

- neon/glassmorphism background
- glowing top-bar dot
- persona mode pills
- labeled message bubbles ("you" / "hotpot")
- suggestion chips
- typing animation using `requestAnimationFrame`
- fully responsive layout (mobile-friendly)

---

## 🔁 Message Flow
```
User (browser)
      ↓
Frontend HTML/CSS/JS
      ↓   POST /api/chat { message, sessionId, mode }
Cloudflare Worker (index.js)
      ↓   GET /history / POST /append / POST /reset
Durable Object: ChatRoom
      ↓   env.AI.run(...)
Workers AI (@cf/meta/llama-3-8b-instruct)
      ↓
Worker → JSON { reply }
      ↓
Frontend typing animation
```

Reset flow:
```
POST /api/reset  → DO clears history → UI shows greeting:
Hi! How can I help you today?
```

---

## 📂 Project Structure
```
cloudflare-ai-chat/
│
├── src/
│   ├── index.js         # Worker (routes, AI call, HTML UI)
│   └── chatroom.js      # Durable Object for chat state
│
├── wrangler.jsonc       # DO binding, AI binding, migrations
└── README.md
```

---

## ⚙️ Wrangler Configuration (Overview)
```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "cloudflare-ai-chat",
  "main": "src/index.js",
  "compatibility_date": "2025-11-15",

  "observability": { "enabled": true },

  "durable_objects": {
    "bindings": [
      { "name": "CHAT_ROOM", "class_name": "ChatRoom" }
    ]
  },

  "migrations": [
    { "tag": "v1", "new_classes": ["ChatRoom"] }
  ],

  "ai": {
    "binding": "AI"
  }
}
```

---

## 🧪 Example Request Payload

Frontend → `/api/chat`:
```json
{
  "message": "Explain what Cloudflare Workers are in simple terms.",
  "sessionId": "abc123-session-id",
  "mode": "cloudflare"
}
```

Backend builds:
```json
[
  { "role": "system", "content": "<persona prompt>" },
  { "role": "user", "content": "previous user msg" },
  { "role": "assistant", "content": "previous assistant reply" },
  { "role": "user", "content": "Explain what Cloudflare Workers are…" }
]
```

Then sends to Workers AI:
```js
env.AI.run(model, { messages })
```

---

## 💻 Run Locally

Install Wrangler:
```bash
npm install -g wrangler
```

Start dev server:
```bash
npx wrangler dev
```

Open:
```
http://localhost:8787
```

---

## 🚀 Deploy to Cloudflare
```bash
npx wrangler deploy
```

Your production URL will look like:
```
https://cloudflare-ai-chat.<your-account-id>.workers.dev
```

---

## 🎉 Thank You

If you're reviewing this for a Cloudflare internship application —
thank you for taking the time to look through my project!
I built Hotpot Chat to demonstrate how much I enjoy building edge-first, durable, and delightful experiences on Cloudflare's platform.