"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import {
  IconSparkles,
  IconX,
  IconSend,
  IconLoader2,
  IconChevronDown,
  IconMinus,
  IconUser,
  IconRobot,
} from "@tabler/icons-react";
import { cn } from "@/src/lib/utils";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  loading?: boolean;
}

const SUGGESTIONS = [
  "Show me all in-progress samples",
  "What are our lab analytics?",
  "List recent notebook entries",
  "What protocols do we have?",
  "Who created the most samples?",
];

interface LabAssistantProps {
  orgSlug: string;
}

export function LabAssistant({ orgSlug }: LabAssistantProps) {
  const [open, setOpen] = React.useState(false);
  const [minimized, setMinimized] = React.useState(false);
  const [messages, setMessages] = React.useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content: "Hi! I'm your Archon Lab Assistant. I can help you query samples, notebooks, analytics, create entries, and answer lab questions. What would you like to know?",
    },
  ]);
  const [input, setInput] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const scrollToBottom = React.useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, []);

  React.useEffect(() => {
    scrollToBottom();
  }, [messages, scrollToBottom]);

  React.useEffect(() => {
    if (open && !minimized) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, minimized]);

  const sendMessage = async (text: string) => {
    if (!text.trim() || isLoading) return;

    const userMsg: Message = {
      id: crypto.randomUUID(),
      role: "user",
      content: text.trim(),
    };

    const assistantMsg: Message = {
      id: crypto.randomUUID(),
      role: "assistant",
      content: "",
      loading: true,
    };

    const newMessages = [...messages, userMsg, assistantMsg];
    setMessages(newMessages);
    setInput("");
    setIsLoading(true);

    try {
      const conversationHistory = newMessages
        .filter(m => !m.loading)
        .map(m => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: conversationHistory, orgSlug }),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let accumulatedText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n");

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") break;

          try {
            const parsed = JSON.parse(data);
            if (parsed.text) {
              accumulatedText += parsed.text;
              setMessages(prev =>
                prev.map(m =>
                  m.id === assistantMsg.id
                    ? { ...m, content: accumulatedText, loading: false }
                    : m
                )
              );
            } else if (parsed.error) {
              accumulatedText = "Sorry, I encountered an error. Please try again.";
              setMessages(prev =>
                prev.map(m =>
                  m.id === assistantMsg.id
                    ? { ...m, content: accumulatedText, loading: false }
                    : m
                )
              );
            }
          } catch {
            // skip malformed chunks
          }
        }
      }

      // Finalize
      if (!accumulatedText) {
        setMessages(prev =>
          prev.map(m =>
            m.id === assistantMsg.id
              ? { ...m, content: "I couldn't generate a response. Please try again.", loading: false }
              : m
          )
        );
      }
    } catch (err) {
      setMessages(prev =>
        prev.map(m =>
          m.id === assistantMsg.id
            ? { ...m, content: "Connection error. Please check your network and try again.", loading: false }
            : m
        )
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  // Simple markdown rendering (bold, code, lists)
  const renderContent = (content: string) => {
    return content.split("\n").map((line, i) => {
      if (line.startsWith("**") && line.endsWith("**")) {
        return <p key={i} className="font-semibold">{line.slice(2, -2)}</p>;
      }
      if (line.startsWith("- ") || line.startsWith("• ")) {
        return <li key={i} className="ml-3">{processInline(line.slice(2))}</li>;
      }
      if (line.startsWith("### ")) return <h3 key={i} className="font-semibold text-sm mt-1">{line.slice(4)}</h3>;
      if (line.startsWith("## ")) return <h2 key={i} className="font-semibold mt-1">{line.slice(3)}</h2>;
      if (line.startsWith("|")) {
        return <p key={i} className="font-mono text-[11px] text-muted-foreground">{line}</p>;
      }
      if (!line.trim()) return <br key={i} />;
      return <p key={i}>{processInline(line)}</p>;
    });
  };

  const processInline = (text: string) => {
    // Handle **bold** and `code`
    const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("`") && part.endsWith("`")) {
        return <code key={i} className="bg-muted px-1 py-0.5 rounded text-[11px] font-mono">{part.slice(1, -1)}</code>;
      }
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      }
      return part;
    });
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-3 rounded-full shadow-lg bg-[var(--accent-purple)] text-white hover:bg-[var(--accent-purple)]/90 transition-all hover:scale-105 active:scale-95"
        aria-label="Open Lab Assistant"
      >
        <IconSparkles className="h-5 w-5" />
        <span className="text-sm font-medium">Lab Assistant</span>
      </button>
    );
  }

  return (
    <div
      className={cn(
        "fixed bottom-6 right-6 z-50 w-[400px] rounded-xl shadow-2xl border border-border bg-background flex flex-col transition-all duration-200",
        minimized ? "h-[52px]" : "h-[560px]"
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border rounded-t-xl bg-surface-1 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-[var(--accent-purple)]/20 flex items-center justify-center">
            <IconSparkles className="h-4 w-4 text-[var(--accent-purple)]" />
          </div>
          <div>
            <p className="text-sm font-semibold leading-none">Lab Assistant</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">Powered by Claude</p>
          </div>
          {isLoading && (
            <Badge variant="secondary" className="text-[10px] h-4 gap-1">
              <IconLoader2 className="h-2.5 w-2.5 animate-spin" />
              Thinking
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setMinimized(!minimized)}
          >
            <IconMinus className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7"
            onClick={() => setOpen(false)}
          >
            <IconX className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {!minimized && (
        <>
          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3 space-y-3"
          >
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex gap-2",
                  msg.role === "user" ? "flex-row-reverse" : "flex-row"
                )}
              >
                <div className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                  msg.role === "user"
                    ? "bg-[var(--accent-blue)]/20"
                    : "bg-[var(--accent-purple)]/20"
                )}>
                  {msg.role === "user"
                    ? <IconUser className="h-3 w-3 text-[var(--accent-blue)]" />
                    : <IconSparkles className="h-3 w-3 text-[var(--accent-purple)]" />
                  }
                </div>

                <div className={cn(
                  "max-w-[85%] rounded-xl px-3 py-2 text-sm leading-relaxed",
                  msg.role === "user"
                    ? "bg-[var(--accent-blue)]/15 text-foreground rounded-tr-sm"
                    : "bg-muted/60 text-foreground rounded-tl-sm"
                )}>
                  {msg.loading ? (
                    <div className="flex items-center gap-1.5">
                      <IconLoader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">Thinking...</span>
                    </div>
                  ) : (
                    <div className="space-y-0.5 text-[13px]">
                      {renderContent(msg.content)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Suggestions (only when no messages beyond welcome) */}
          {messages.length === 1 && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => sendMessage(s)}
                  className="text-[11px] px-2.5 py-1 rounded-full border border-border bg-muted/40 hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <div className="p-3 border-t border-border shrink-0">
            <div className="flex gap-2">
              <Input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about samples, notebooks, analytics..."
                className="h-9 text-sm"
                disabled={isLoading}
              />
              <Button
                size="icon"
                className="h-9 w-9 shrink-0 bg-[var(--accent-purple)] hover:bg-[var(--accent-purple)]/90"
                onClick={() => sendMessage(input)}
                disabled={isLoading || !input.trim()}
              >
                {isLoading ? (
                  <IconLoader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <IconSend className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
