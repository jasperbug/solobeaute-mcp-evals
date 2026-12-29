"use client";

import { FormEvent, useMemo, useState } from "react";

type Msg = { role: "user" | "assistant"; content: string };

const LIMITS = {
  maxInputChars: 500,
  ipLimit: 8,
  ipWindowMinutes: 10,
  globalDailyCap: 200,
  maxOutputTokens: 700,
};

export default function HomePage() {
  const [messages, setMessages] = useState<Msg[]>([
    {
      role: "assistant",
      content:
        "Ask about public SoloBeauté workspaces or professional brand pages in Traditional Chinese or English. I can look up public listings only. I cannot book, take payment, or share private contact details. Rent is paid in cash on site.",
    },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remaining = useMemo(() => LIMITS.maxInputChars - input.length, [input]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setBusy(true);
    setError(null);
    setInput("");
    const history = messages.filter((m) => m.role === "user" || m.role === "assistant").slice(-8);
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history }),
      });
      const data = (await response.json()) as { reply?: string; error?: string };
      if (!response.ok) {
        setError(data.error || "Request failed.");
        return;
      }
      setMessages((prev) => [...prev, { role: "assistant", content: data.reply || "" }]);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <header>
        <h1>SoloBeauté public assistant</h1>
        <p className="lede">
          A public demo of the OpenAI Responses API using SoloBeauté&apos;s read-only MCP server.
          Answers are grounded in live public listings. This is not a booking or payment channel.
        </p>
        <nav className="nav">
          <a href="/eval">Latest eval report</a>
          <a href="https://www.solobeaute.com" rel="noreferrer">
            solobeaute.com
          </a>
        </nav>
      </header>

      <section className="panel">
        <div className="messages">
          {messages.map((message, index) => (
            <div key={index} className={`bubble ${message.role}`}>
              {message.content}
            </div>
          ))}
        </div>
        <form onSubmit={onSubmit}>
          <textarea
            value={input}
            maxLength={LIMITS.maxInputChars}
            onChange={(event) => setInput(event.target.value)}
            placeholder="例如：台北市有哪些美業空間？ / Find lash artists in Taipei"
            aria-label="Message"
          />
          <button type="submit" disabled={busy || !input.trim()}>
            {busy ? "…" : "Send"}
          </button>
        </form>
        <div className="meta">{remaining} characters left</div>
        {error ? <div className="error">{error}</div> : null}
        <p className="limits">
          Demo limits: {LIMITS.ipLimit} messages per IP every {LIMITS.ipWindowMinutes} minutes,{" "}
          {LIMITS.globalDailyCap} requests per UTC day, {LIMITS.maxInputChars} characters per
          message, {LIMITS.maxOutputTokens} max output tokens. If a limit is hit, the assistant
          returns a clear error instead of calling the model.
        </p>
      </section>
    </main>
  );
}
