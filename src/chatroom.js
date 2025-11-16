export class ChatRoom {
  constructor(state, env) {
    this.state = state;
    this.env = env;
  }

  // Load full conversation history for this Durable Object instance
  async loadHistory() {
    const stored = await this.state.storage.get("history");
    return stored || [];
  }

  // Persist conversation history back into Durable Object storage
  async saveHistory(history) {
    await this.state.storage.put("history", history);
  }

  async fetch(request) {
    const url = new URL(request.url);

    // Return the stored conversation history
    if (request.method === "GET" && url.pathname === "/history") {
      const history = await this.loadHistory();
      return new Response(JSON.stringify(history), {
        headers: { "content-type": "application/json" },
      });
    }

    // Append a new turn { role, content } to the history
    if (request.method === "POST" && url.pathname === "/append") {
      const body = await request.json();
      const { role, content } = body; // role = "user" | "assistant"

      const history = await this.loadHistory();
      history.push({ role, content });

      await this.saveHistory(history);

      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      });
    }

    // Reset this room's history (used by the "new chat" button)
    if (request.method === "POST" && url.pathname === "/reset") {
      await this.saveHistory([]);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { "content-type": "application/json" },
      });
    }

    return new Response("not found", { status: 404 });
  }
}



