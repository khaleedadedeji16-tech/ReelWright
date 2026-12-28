"use client";

import { useEffect, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { askAiHelper, deleteAiHelperChat } from "@/lib/ai-helper/actions";
import {
  aiHelperPurposeLabel,
  AI_HELPER_MESSAGE_MAX,
  AI_HELPER_PURPOSES,
  type AiHelperPurpose,
  type AiHelperRole,
} from "@/lib/ai-helper/templates";

/**
 * "Ask Reel" — the hideable AI helper panel, designed to drop into the
 * dashboard shell for any role:
 *   <AiHelperPanel role={role} pagePath={pathname} />
 * Reel only helps with words: it never posts, spends money, starts jobs
 * or sees keys. Answers come from the optional provider when configured,
 * otherwise from built-in local help, and the panel says which.
 */
export function AiHelperPanel({
  role,
  pagePath,
}: {
  role: AiHelperRole;
  /** Optional current page, for shell wiring. Not sent or trusted. */
  pagePath?: string;
}) {
  const [open, setOpen] = useState(false);
  const [purpose, setPurpose] = useState<AiHelperPurpose>("prompt");
  const [message, setMessage] = useState("");
  const [answer, setAnswer] = useState("");
  const [chatId, setChatId] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [mode, setMode] = useState<"local" | "provider" | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const buttonRef = useRef<HTMLButtonElement>(null);
  void pagePath;

  useEffect(() => {
    if (open) document.getElementById("ask-reel-message")?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    buttonRef.current?.focus();
  }

  function onPanelKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      close();
    }
  }

  function ask() {
    const text = message.trim();
    if (!text) {
      setError("Write a question for Reel first.");
      return;
    }
    setError("");
    setNote("");
    startTransition(async () => {
      try {
        const result = await askAiHelper({ role, purpose, message: text, chatId });
        if (result.answer) setAnswer(result.answer);
        if (result.chatId !== undefined) setChatId(result.chatId);
        if (result.remaining !== undefined) setRemaining(result.remaining);
        if (result.mode) setMode(result.mode);
        if (!result.ok) {
          setError(result.error ?? "Reel could not answer. Please try again.");
        } else if (result.error) {
          // Answer given, with a plain note (for example: not saved yet).
          setNote(result.error);
        }
      } catch {
        setError("Reel could not answer. Please check your connection and try again.");
      }
    });
  }

  function newChat() {
    setChatId(null);
    setAnswer("");
    setMessage("");
    setMode(null);
    setNote("");
    setError("");
    document.getElementById("ask-reel-message")?.focus();
  }

  function deleteChat() {
    if (!chatId) return;
    if (!window.confirm("Delete this Reel chat? Your daily question count stays the same.")) {
      return;
    }
    const id = chatId;
    setError("");
    startTransition(async () => {
      try {
        const result = await deleteAiHelperChat({ role, chatId: id });
        if (result.ok) {
          newChat();
          setNote("That chat was deleted.");
        } else {
          setError(result.error ?? "We could not delete that chat. Please try again.");
        }
      } catch {
        setError("We could not delete that chat. Please try again.");
      }
    });
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls="ask-reel-panel"
        onClick={() => (open ? close() : setOpen(true))}
        className="rw-lift fixed right-4 bottom-4 z-50 inline-flex h-11 items-center gap-2 rounded-pill bg-accent px-4 text-sm font-medium text-accent-contrast shadow-lg not-disabled:hover:opacity-90"
      >
        <span aria-hidden="true" className="rw-orb rw-float block size-4 rounded-pill" />
        Ask Reel
      </button>

      {open ? (
        <section
          id="ask-reel-panel"
          role="dialog"
          aria-label="Ask Reel, the ReelWright helper"
          onKeyDown={onPanelKeyDown}
          className="rw-rise fixed right-4 bottom-20 z-50 flex max-h-[min(38rem,calc(100dvh-7rem))] w-[min(24rem,calc(100vw-2rem))] flex-col gap-4 overflow-y-auto rounded-card border bg-surface p-5 text-foreground shadow-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-heading text-lg font-semibold">Ask Reel</h2>
              <p className="mt-1 text-muted">
                Help with prompts, story, captions and plain problem checks.
              </p>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={close} aria-label="Hide Ask Reel">
              Hide
            </Button>
          </div>

          <p className="rounded-control bg-accent-soft px-3 py-2.5 text-accent-soft-text">
            Reel only helps with words. It never posts, spends money, starts jobs or sees
            keys. Never paste a key or password here.
          </p>

          <Select
            label="What kind of help?"
            name="purpose"
            value={purpose}
            onChange={(event) => setPurpose(event.target.value as AiHelperPurpose)}
          >
            {AI_HELPER_PURPOSES.map((value) => (
              <option key={value} value={value}>
                {aiHelperPurposeLabel(value)}
              </option>
            ))}
          </Select>

          <Textarea
            id="ask-reel-message"
            label="Your question"
            name="message"
            value={message}
            rows={4}
            maxLength={AI_HELPER_MESSAGE_MAX}
            placeholder="For example: A heroine finds a glowing door in the forest. Make this prompt better."
            onChange={(event) => setMessage(event.target.value)}
          />

          {error ? (
            <p role="alert" className="rounded-control bg-danger-soft px-3 py-2.5 text-danger-text">
              {error}
            </p>
          ) : null}
          {note ? (
            <p role="status" className="rounded-control bg-warning-soft px-3 py-2.5 text-warning-text">
              {note}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2">
            <Button type="button" loading={pending} onClick={ask}>
              Ask Reel
            </Button>
            <Button type="button" variant="secondary" disabled={pending} onClick={newChat}>
              New chat
            </Button>
            {chatId ? (
              <Button type="button" variant="ghost" disabled={pending} onClick={deleteChat}>
                Delete this chat
              </Button>
            ) : null}
          </div>

          {answer ? (
            <div aria-live="polite" className="rounded-card border bg-background p-4">
              <p className="font-heading text-base font-semibold">Reel says</p>
              <p className="mt-2 whitespace-pre-wrap">{answer}</p>
              <p className="mt-3 text-sm text-muted">
                {mode === "provider"
                  ? "Answered by the connected AI helper."
                  : "Answered by Reel's built-in local help."}
                {remaining !== null
                  ? ` ${remaining} question${remaining === 1 ? "" : "s"} left today.`
                  : ""}
              </p>
            </div>
          ) : (
            <p className="text-muted">
              Not sure where to start? Pick “Make my prompt better”, paste your scene words,
              and press Ask Reel.
            </p>
          )}
        </section>
      ) : null}
    </>
  );
}
