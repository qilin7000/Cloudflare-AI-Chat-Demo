/**
 * Welcome to Cloudflare Workers! This is your first worker.
 *
 * - Run `npm run dev` in your terminal to start a development server
 * - Open a browser tab at http://localhost:8787/ to see your worker in action
 * - Run `npm run deploy` to publish your worker
 *
 * Learn more at https://developers.cloudflare.com/workers/
 */

/**
 * Worker entrypoint for "hotpot chat".
 * - Serves the neon chat UI
 * - Routes chat requests to Workers AI
 * - Stores conversation state in a Durable Object
 */

import { ChatRoom } from "./chatroom";

async function handleRequest(request, env, ctx) {
  const url = new URL(request.url);

  // Serve the chat UI
  if (url.pathname === "/") {
    return new Response(renderHtml(), {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }

  // Chat API endpoint
  if (url.pathname === "/api/chat" && request.method === "POST") {
    const { message, sessionId, mode } = await request.json();

    if (!message) {
      return new Response(JSON.stringify({ error: "message required" }), {
        status: 400,
        headers: { "content-type": "application/json" },
      });
    }

    // Route this session to its Durable Object instance
    const id = env.CHAT_ROOM.idFromName(sessionId || "default");
    const stub = env.CHAT_ROOM.get(id);

    // Retrieve stored conversation history for this session
    const historyResp = await stub.fetch("https://dummy/history");
    const history = await historyResp.json();

    // Select persona-specific system prompt based on the active mode
    let systemPrompt;

    switch (mode) {
      case "cloudflare":
        systemPrompt =
          "you are an expert on cloudflare workers, durable objects, kv, and workers ai. " +
          "explain concepts clearly and concisely, and when relevant, relate your answer to how it can be built or deployed on cloudflare.";
        break;
      case "coding":
        systemPrompt =
          "you are a concise coding assistant focused on javascript/typescript and web backends/frontends. " +
          "prefer short, focused answers with code examples when helpful. avoid overly long explanations.";
        break;
      default:
        systemPrompt =
          "you are a helpful, friendly assistant. keep responses concise and approachable.";
    }

    // Build messages array: system persona + history + current user turn
    const messages = [
      { role: "system", content: systemPrompt },
      ...history,
      { role: "user", content: message },
    ];

    // Call a Workers AI catalog model
    const model = "@cf/meta/llama-3-8b-instruct";

    const aiResponse = await env.AI.run(model, { messages });

    // Log full response to Wrangler devtools for easier debugging
    console.log("aiResponse:", JSON.stringify(aiResponse));

    let reply = "";

    // OpenAI-style response shape: choices[0].message.content
    if (Array.isArray(aiResponse?.choices) && aiResponse.choices.length > 0) {
      reply =
        aiResponse.choices[0].message?.content ||
        aiResponse.choices[0].text ||
        "";
    }

    // Other common Cloudflare Workers AI shapes
    if (!reply) {
      reply =
        aiResponse?.response || // { response: "..." }
        aiResponse?.output ||   // { output: "..." }
        aiResponse?.result ||   // { result: "..." }
        aiResponse?.message?.content ||
        "";
    }

    // Handle the case where the model returns a plain string
    if (!reply && typeof aiResponse === "string") {
      reply = aiResponse;
    }

    // Fallback: surface the raw object so it's debuggable
    if (!reply) {
      reply = JSON.stringify(aiResponse, null, 2);
    }

    // Persist this turn back into the Durable Object
    await stub.fetch("https://dummy/append", {
      method: "POST",
      body: JSON.stringify({ role: "user", content: message }),
    });

    await stub.fetch("https://dummy/append", {
      method: "POST",
      body: JSON.stringify({ role: "assistant", content: reply }),
    });

    // Return reply to the front-end
    return new Response(JSON.stringify({ reply }), {
      headers: { "content-type": "application/json" },
    });
  }

  // 🔹 NEW: history api — used by frontend on page load to restore chat
  if (url.pathname === "/api/history" && request.method === "POST") {
    const { sessionId } = await request.json();

    const id = env.CHAT_ROOM.idFromName(sessionId || "default");
    const stub = env.CHAT_ROOM.get(id);

    const historyResp = await stub.fetch("https://dummy/history");
    const history = await historyResp.json();

    return new Response(JSON.stringify(history), {
      headers: { "content-type": "application/json" },
    });
  }

  // Clear per-session history in the Durable Object
  if (url.pathname === "/api/reset" && request.method === "POST") {
    const { sessionId } = await request.json();
    const id = env.CHAT_ROOM.idFromName(sessionId || "default");
    const stub = env.CHAT_ROOM.get(id);

    await stub.fetch("https://dummy/reset", { method: "POST" });

    return new Response(JSON.stringify({ ok: true }), {
      headers: { "content-type": "application/json" },
    });
  }

  return new Response("not found", { status: 404 });
}

// Render neon chat UI directly from the Worker
function renderHtml() {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>hotpot chat</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        padding: 0;
        min-height: 100vh;
        display: flex;
        justify-content: center;
        align-items: stretch;
        background: radial-gradient(circle at 20% 20%, #0f0c29, #302b63, #24243e);
        font-family: system-ui, -apple-system, sans-serif;
        color: #fff;
      }

      .frame {
        flex: 1;
        max-width: 900px;
        margin: 18px;
        border-radius: 20px;
        background: rgba(255, 255, 255, 0.05);
        backdrop-filter: blur(12px);
        box-shadow: 0 0 25px rgba(147, 92, 255, 0.4);
        display: flex;
        flex-direction: column;
        border: 1px solid rgba(255, 255, 255, 0.15);
        overflow: hidden;
      }

      .topbar {
        padding: 14px 16px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.18);
        font-size: 14px;
        letter-spacing: 0.06em;
        display: flex;
        justify-content: space-between;
        align-items: center;
        color: #e9e5ff;
        text-shadow: 0 0 6px #a78bfa;
        text-transform: uppercase;
      }

      .neon-dot {
        width: 10px;
        height: 10px;
        background: #22d3ee;
        border-radius: 50%;
        box-shadow: 0 0 10px #22d3ee, 0 0 20px #22d3ee;
      }
		
	  .mode-bar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 16px 10px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.16);
        background: rgba(15, 23, 42, 0.55);
      }

      .mode-label {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        opacity: 0.7;
      }

      .mode-btn {
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.8);
        padding: 4px 10px;
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        background: rgba(15, 23, 42, 0.8);
        color: #e5e7eb;
        cursor: pointer;
        transition: background 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease,
          border-color 0.15s ease, color 0.15s ease;
      }

      .mode-btn.active {
        background: radial-gradient(circle at 0 0, #22d3ee, #6366f1);
        border-color: rgba(96, 165, 250, 1);
        box-shadow: 0 0 12px rgba(96, 165, 250, 0.8);
        color: #0b1020;
        transform: translateY(-1px);
      }

      .mode-btn:hover {
        box-shadow: 0 0 10px rgba(148, 163, 184, 0.7);
      }

      #chat {
		flex: 1;
		padding: 18px;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 12px;
  		max-height: calc(100vh - 280px);
}



      .msg {
        position: relative;
        max-width: min(80%, 550px);
        padding: 18px 14px 12px;
        font-size: 14px;
        border-radius: 14px;
        white-space: pre-wrap;
      }

      .msg::before {
        position: absolute;
        top: 4px;
        font-size: 11px;
        letter-spacing: 0.08em;
        text-transform: uppercase;
        opacity: 0.7;
      }

      .msg.user {
        align-self: flex-end;
        background: rgba(96, 165, 250, 0.35);
        backdrop-filter: blur(4px);
        text-shadow: 0 0 4px #60a5fa;
        box-shadow: 0 0 12px rgba(96, 165, 250, 0.4);
      }

      .msg.user::before {
        content: "you";
        right: 10px;
      }

      .msg.assistant {
        align-self: flex-start;
        background: rgba(168, 85, 247, 0.28);
        backdrop-filter: blur(4px);
        text-shadow: 0 0 5px #c084fc;
        box-shadow: 0 0 14px rgba(168, 85, 247, 0.35);
      }

      .msg.assistant::before {
        content: "hotpot";
        left: 10px;
      }

      .suggestions {
        padding: 4px 18px 12px;
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        border-top: 1px solid rgba(255, 255, 255, 0.05);
        border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        background: radial-gradient(circle at 0 0, rgba(244, 114, 182, 0.25), transparent 60%);
      }

      .suggestion-label {
        font-size: 11px;
        text-transform: uppercase;
        letter-spacing: 0.08em;
        opacity: 0.75;
        margin-right: 4px;
        align-self: center;
      }

      .suggestion-btn {
        border-radius: 999px;
        border: 1px solid rgba(244, 114, 182, 0.9);
        padding: 4px 10px;
        font-size: 12px;
        background: rgba(24, 24, 40, 0.9);
        color: #ffe4fa;
        cursor: pointer;
        white-space: nowrap;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transition: background 0.15s ease, box-shadow 0.15s ease, transform 0.1s ease;
      }

      .suggestion-btn:hover {
        background: rgba(244, 114, 182, 0.2);
        box-shadow: 0 0 10px rgba(244, 114, 182, 0.7);
        transform: translateY(-1px);
      }

      #input-area {
        display: flex;
        gap: 10px;
        padding: 12px;
        background: rgba(255, 255, 255, 0.04);
        border-top: 1px solid rgba(255, 255, 255, 0.2);
      }

      textarea {
        flex: 1;
        resize: none;
        padding: 12px;
        font-size: 14px;
        border-radius: 10px;
        border: 1px solid rgba(255, 255, 255, 0.2);
        background: rgba(255, 255, 255, 0.08);
        color: #fff;
        outline: none;
      }

      textarea::placeholder {
        color: rgba(226, 232, 240, 0.7);
      }

      textarea:focus {
        border-color: #a78bfa;
        box-shadow: 0 0 10px #a78bfa;
      }

      button {
        border-radius: 10px;
        padding: 0 20px;
        font-size: 14px;
        border: none;
        cursor: pointer;
        height: 44px;
        color: #fff;
        background: linear-gradient(90deg, #6366f1, #8b5cf6, #a855f7);
        box-shadow: 0 0 15px rgba(139, 92, 246, 0.6);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }

      button:hover {
        transform: translateY(-1px);
        box-shadow: 0 0 25px rgba(139, 92, 246, 0.9);
      }

      #reset {
        background: transparent;
        box-shadow: none;
        border: 1px solid rgba(244, 114, 182, 0.8);
        color: rgba(244, 184, 255, 0.95);
        padding: 0 16px;
        font-weight: 500;
      }

      #reset:hover {
        background: rgba(244, 114, 182, 0.18);
        box-shadow: 0 0 14px rgba(244, 114, 182, 0.8);
        border-color: rgba(244, 114, 182, 1);
        color: #fff;
      }

      .footer {
        padding: 6px 16px 10px;
        font-size: 11px;
        opacity: 0.75;
        text-align: right;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        background: rgba(15, 23, 42, 0.7);
        color: rgba(226, 232, 240, 0.85);
      }

      .footer code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
          "Liberation Mono", "Courier New", monospace;
        font-size: 10px;
        background: rgba(15, 23, 42, 0.9);
        padding: 2px 4px;
        border-radius: 4px;
      }

      @media (max-width: 640px) {
        .frame {
          margin: 10px;
        }

        #input-area {
          flex-direction: column;
        }

        button {
          width: 100%;
        }
      }
    </style>
  </head>

  <body>
    <div class="frame">
      <div class="topbar">
        <div>hotpot chat</div>
        <div class="neon-dot"></div>
      </div>
	  <div class="mode-bar">
        <span class="mode-label">mode</span>
        <button class="mode-btn active" data-mode="general">general</button>
        <button class="mode-btn" data-mode="cloudflare">cloudflare helper</button>
        <button class="mode-btn" data-mode="coding">coding buddy</button>
      </div>

      <div id="chat"></div>

      <div class="suggestions">
        <span class="suggestion-label">try:</span>
        <button class="suggestion-btn" data-text="Summarize this article in 3 bullet points.">
          ● summarize something
        </button>
        <button class="suggestion-btn" data-text="Help me debug this JavaScript error: ">
          ● debug my code
        </button>
        <button class="suggestion-btn" data-text="Explain what Cloudflare Workers are, in simple terms.">
          ● explain workers
        </button>
        <button class="suggestion-btn" data-text="Give me an idea for an AI-powered app on Cloudflare.">
          ● app idea
        </button>
      </div>

      <div id="input-area">
        <textarea id="input" rows="2" placeholder="type here..."></textarea>
        <button id="send">send</button>
        <button id="reset">new chat</button>
      </div>

	  <div class="footer">
        using <code>@cf/meta/llama-3-8b-instruct</code> · powered by Cloudflare Workers AI
      </div>
    </div>

    <script>
      const chatEl = document.getElementById("chat");
      const inputEl = document.getElementById("input");
      const sendBtn = document.getElementById("send");
      const resetBtn = document.getElementById("reset");
	  const modeButtons = document.querySelectorAll(".mode-btn");
      const suggestionBtns = document.querySelectorAll(".suggestion-btn");

      const sessionId =
        localStorage.getItem("sessionId") ||
        (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));

      localStorage.setItem("sessionId", sessionId);
	  
      let currentMode = "general";

      // Load history from backend on page load
      async function loadHistory() {
        try {
          const resp = await fetch("/api/history", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId }),
          });

          const data = await resp.json();

          if (Array.isArray(data) && data.length > 0) {
            data.forEach((msg) => {
              appendMessage(msg.role, msg.content);
            });
          } else {
            appendMessage("assistant", "Hi! How can I help you today?");
          }
        } catch (e) {
          console.error("loadHistory error", e);
          appendMessage("assistant", "Hi! How can I help you today?");
        }
      }

	  modeButtons.forEach((btn) => {
        btn.addEventListener("click", () => {
          const mode = btn.getAttribute("data-mode");
          currentMode = mode;

          modeButtons.forEach((b) => {
            b.classList.toggle("active", b === btn);
          });

          appendMessage(
            "assistant",
            mode === "general"
              ? "Switched to General mode."
              : mode === "cloudflare"
              ? "Switched to Cloudflare Helper mode."
              : "Switched to Coding Buddy mode."
          );
        });
      });

      function appendMessage(role, content) {
        const div = document.createElement("div");
        div.className = "msg " + role;
        div.textContent = content;
        chatEl.appendChild(div);
        chatEl.scrollTop = chatEl.scrollHeight;
      }

      // Simple client-side "streaming" effect: reveal assistant reply gradually
      async function streamMessage(role, content) {
        if (!content) {
          appendMessage(role, "(no reply)");
          return;
        }

        const div = document.createElement("div");
        div.className = "msg " + role;
        chatEl.appendChild(div);

        let index = 0;
        const step = () => {
          index += 2;
          div.textContent = content.slice(0, index);
          chatEl.scrollTop = chatEl.scrollHeight;

          if (index < content.length) {
            requestAnimationFrame(step);
          }
        };

        step();
      }

      async function sendMessage() {
        const text = inputEl.value.trim();
        if (!text) return;
        inputEl.value = "";
        appendMessage("user", text);

        try {
          const resp = await fetch("/api/chat", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ message: text, sessionId, mode: currentMode }),
          });

          const data = await resp.json();
          await streamMessage("assistant", data.reply || "(no reply)");
        } catch {
          appendMessage("assistant", "[error]");
        }
      }

      async function resetChat() {
        await fetch("/api/reset", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
        chatEl.innerHTML = "";
        appendMessage("assistant", "Hi! How can I help you today?");
      }

      sendBtn.onclick = sendMessage;
      resetBtn.onclick = resetChat;
      inputEl.onkeydown = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          sendMessage();
        }
      };

      suggestionBtns.forEach((btn) => {
        btn.addEventListener("click", () => {
          const text = btn.getAttribute("data-text") || "";
          inputEl.value = text;
          inputEl.focus();
        });
      });

      // load history when the page loads
      loadHistory();
    </script>
  </body>
</html>`;
}

export default {
  fetch(request, env, ctx) {
    return handleRequest(request, env, ctx);
  },
};

// Re-export the Durable Object class so Wrangler can bind it
export { ChatRoom };




