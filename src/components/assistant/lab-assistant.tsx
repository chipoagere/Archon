"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  IconSparkles,
  IconX,
  IconSend,
  IconLoader2,
  IconMinus,
  IconUser,
  IconPaperclip,
  IconFileText,
  IconCheck,
} from "@tabler/icons-react";
import { cn } from "@/src/lib/utils";
import { toast } from "sonner";

interface DocumentContext {
  text: string;
  fileName: string;
  charCount: number;
}

interface ToolResult {
  type: "protocol" | "sop";
  data: Record<string, unknown>;
  actionable: boolean;
  message: string;
}

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  loading?: boolean;
  toolResult?: ToolResult;
}

const SUGGESTIONS = [
  "Show me all in-progress samples",
  "What are our lab analytics?",
  "List recent notebook entries",
  "What protocols do we have?",
  "Who created the most samples?",
];

const DOCUMENT_SUGGESTIONS = [
  "Generate a protocol from this document",
  "Create an SOP checklist from this document",
  "Summarize this protocol document",
  "Extract key steps from this document",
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
      content:
        "Hi! I'm your Archon Lab Assistant. I can help you query samples, notebooks, analytics, create entries, and answer lab questions. You can also upload a PDF, DOCX, or TXT document and I'll generate protocols or SOPs from it. What would you like to know?",
    },
  ]);
  const [input, setInput] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [documentContext, setDocumentContext] = React.useState<DocumentContext | null>(null);
  const [isUploading, setIsUploading] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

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

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset the input so the same file can be re-selected
    e.target.value = "";

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/assistant/upload-document", {
        method: "POST",
        body: formData,
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        toast.error(json.error ?? "Failed to upload document");
        return;
      }

      setDocumentContext({
        text: json.text,
        fileName: json.fileName,
        charCount: json.charCount,
      });

      toast.success(`Document loaded: ${json.fileName} (${json.charCount.toLocaleString()} chars)`);
    } catch {
      toast.error("Failed to upload document. Please try again.");
    } finally {
      setIsUploading(false);
    }
  };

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
        .filter((m) => !m.loading)
        .map((m) => ({ role: m.role, content: m.content }));

      const body: Record<string, unknown> = {
        messages: conversationHistory,
        orgSlug,
      };

      if (documentContext) {
        body.documentContext = {
          text: documentContext.text,
          fileName: documentContext.fileName,
        };
      }

      const res = await fetch("/api/assistant/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response body");

      const decoder = new TextDecoder();
      let accumulatedText = "";
      let capturedToolResult: ToolResult | undefined;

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
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsg.id
                    ? { ...m, content: accumulatedText, loading: false }
                    : m
                )
              );
            } else if (parsed.toolResult) {
              capturedToolResult = parsed.toolResult as ToolResult;
            } else if (parsed.error) {
              accumulatedText = "Sorry, I encountered an error. Please try again.";
              setMessages((prev) =>
                prev.map((m) =>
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

      // Finalize — attach tool result if captured
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantMsg.id) return m;
          const content = accumulatedText || "I couldn't generate a response. Please try again.";
          return {
            ...m,
            content,
            loading: false,
            ...(capturedToolResult ? { toolResult: capturedToolResult } : {}),
          };
        })
      );
    } catch {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsg.id
            ? {
                ...m,
                content: "Connection error. Please check your network and try again.",
                loading: false,
              }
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

  const handleSaveProtocol = (toolResult: ToolResult) => {
    // Copy JSON to clipboard so the user can paste it into the protocols page
    const json = JSON.stringify(toolResult.data, null, 2);
    navigator.clipboard.writeText(json).then(() => {
      toast.success("Protocol JSON copied to clipboard. Paste it in the Protocols page to save.");
    });
  };

  const handleSaveSop = (toolResult: ToolResult) => {
    const json = JSON.stringify(toolResult.data, null, 2);
    navigator.clipboard.writeText(json).then(() => {
      toast.success("SOP JSON copied to clipboard. Paste it in the Protocols page to save.");
    });
  };

  // Simple markdown rendering (bold, code, lists)
  const renderContent = (content: string) => {
    return content.split("\n").map((line, i) => {
      if (line.startsWith("**") && line.endsWith("**")) {
        return (
          <p key={i} className="font-semibold">
            {line.slice(2, -2)}
          </p>
        );
      }
      if (line.startsWith("- ") || line.startsWith("• ")) {
        return <li key={i} className="ml-3">{processInline(line.slice(2))}</li>;
      }
      if (line.startsWith("### "))
        return (
          <h3 key={i} className="font-semibold text-sm mt-1">
            {line.slice(4)}
          </h3>
        );
      if (line.startsWith("## "))
        return (
          <h2 key={i} className="font-semibold mt-1">
            {line.slice(3)}
          </h2>
        );
      if (line.startsWith("|")) {
        return (
          <p key={i} className="font-mono text-[11px] text-muted-foreground">
            {line}
          </p>
        );
      }
      if (!line.trim()) return <br key={i} />;
      return <p key={i}>{processInline(line)}</p>;
    });
  };

  const processInline = (text: string) => {
    const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <code key={i} className="bg-muted px-1 py-0.5 rounded text-[11px] font-mono">
            {part.slice(1, -1)}
          </code>
        );
      }
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={i}>{part.slice(2, -2)}</strong>;
      }
      return part;
    });
  };

  const activeSuggestions = documentContext ? DOCUMENT_SUGGESTIONS : SUGGESTIONS;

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
        "fixed bottom-6 right-6 z-50 w-[420px] rounded-xl shadow-2xl border border-border bg-background flex flex-col transition-all duration-200",
        minimized ? "h-[52px]" : "h-[580px]"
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
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 space-y-3">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "flex gap-2",
                  msg.role === "user" ? "flex-row-reverse" : "flex-row"
                )}
              >
                <div
                  className={cn(
                    "w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                    msg.role === "user"
                      ? "bg-[var(--accent-blue)]/20"
                      : "bg-[var(--accent-purple)]/20"
                  )}
                >
                  {msg.role === "user" ? (
                    <IconUser className="h-3 w-3 text-[var(--accent-blue)]" />
                  ) : (
                    <IconSparkles className="h-3 w-3 text-[var(--accent-purple)]" />
                  )}
                </div>

                <div className="flex flex-col gap-1.5 max-w-[85%]">
                  <div
                    className={cn(
                      "rounded-xl px-3 py-2 text-sm leading-relaxed",
                      msg.role === "user"
                        ? "bg-[var(--accent-blue)]/15 text-foreground rounded-tr-sm"
                        : "bg-muted/60 text-foreground rounded-tl-sm"
                    )}
                  >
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

                  {/* Tool result action card */}
                  {msg.toolResult?.actionable && (
                    <div className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border bg-surface-1 animate-fade-up">
                      <IconFileText className="h-4 w-4 text-[var(--accent-purple)] shrink-0" />
                      <p className="text-[11px] text-muted-foreground flex-1 leading-tight">
                        {msg.toolResult.type === "protocol"
                          ? `Protocol ready: "${(msg.toolResult.data as { name?: string }).name ?? "Untitled"}"`
                          : `SOP ready: "${(msg.toolResult.data as { title?: string }).title ?? "Untitled"}"`}
                      </p>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 text-[11px] px-2 gap-1 shrink-0"
                        onClick={() =>
                          msg.toolResult?.type === "protocol"
                            ? handleSaveProtocol(msg.toolResult)
                            : handleSaveSop(msg.toolResult!)
                        }
                      >
                        <IconCheck className="h-3 w-3" />
                        {msg.toolResult.type === "protocol" ? "Save as Protocol" : "Save as SOP"}
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Suggestions (only when no messages beyond welcome) */}
          {messages.length === 1 && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {activeSuggestions.map((s) => (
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

          {/* Document chip */}
          {documentContext && (
            <div className="px-3 pb-1">
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border bg-[var(--accent-purple)]/8 text-[11px] text-foreground animate-fade-up">
                <IconFileText className="h-3.5 w-3.5 text-[var(--accent-purple)] shrink-0" />
                <span className="font-medium truncate max-w-[200px]">{documentContext.fileName}</span>
                <span className="text-muted-foreground shrink-0">
                  · {documentContext.charCount.toLocaleString()} chars
                </span>
                <button
                  onClick={() => setDocumentContext(null)}
                  className="ml-auto text-muted-foreground hover:text-foreground transition-colors shrink-0"
                  aria-label="Remove document"
                >
                  <IconX className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {/* Input */}
          <div className="p-3 border-t border-border shrink-0">
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt"
              className="hidden"
              onChange={handleFileChange}
            />

            <div className="flex gap-2">
              {/* Attachment button */}
              <Button
                variant="ghost"
                size="icon"
                className={cn(
                  "h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground",
                  isUploading && "opacity-60 pointer-events-none"
                )}
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading || isUploading}
                title="Upload PDF, DOCX, or TXT"
              >
                {isUploading ? (
                  <IconLoader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <IconPaperclip className="h-4 w-4" />
                )}
              </Button>

              <Input
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  documentContext
                    ? "Ask about the uploaded document..."
                    : "Ask about samples, notebooks, analytics..."
                }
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
