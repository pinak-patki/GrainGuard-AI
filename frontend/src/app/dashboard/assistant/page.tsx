"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, Bot, Loader2, Send } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  fetchGrainBatches,
  fetchStorageUnits,
  readCachedQuery,
  sendAssistantMessage,
} from "@/lib/api-client";
import { useAuthProfile } from "@/lib/use-auth-profile";
import { useWorkspaceLoading } from "@/lib/workspace-loading-context";
import type {
  AssistantChatResponse,
  GrainBatch,
  StorageUnit,
} from "@/types/domain";

interface ThreadItem {
  role: "user" | "assistant";
  content: string;
  meta?: AssistantChatResponse;
}

const SUGGESTED_QUESTIONS = [
  "Why is this grain batch showing elevated fungal risk?",
  "Explain my latest alert and what I should inspect first.",
  "Which storage unit needs attention right now?",
  "Summarize the last seven days of readings (distinguishing simulated vs manual).",
];

const renderFormattedMessage = (text: string) => {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={idx} className="font-semibold">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
};

export default function AssistantPage() {
  const { accessToken, loading: authLoading } = useAuthProfile();
  const cachedUnits = accessToken
    ? readCachedQuery<{ items: StorageUnit[]; total: number }>(
        "/api/v1/storage-units?include_archived=false",
        accessToken
      )?.items ?? []
    : [];
  const cachedBatches = accessToken
    ? readCachedQuery<{ items: GrainBatch[]; total: number }>("/api/v1/grain-batches", accessToken)
        ?.items ?? []
    : [];
  const [units, setUnits] = useState<StorageUnit[]>(cachedUnits);
  const [batches, setBatches] = useState<GrainBatch[]>(cachedBatches);
  const [selectedUnitId, setSelectedUnitId] = useState("");
  const [selectedBatchId, setSelectedBatchId] = useState("");

  const [messages, setMessages] = useState<ThreadItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useWorkspaceLoading(authLoading || sending);

  useEffect(() => {
    if (authLoading || !accessToken) return;
    void (async () => {
      try {
        const [uRes, bRes] = await Promise.all([
          fetchStorageUnits(accessToken, false),
          fetchGrainBatches(accessToken),
        ]);
        setUnits(uRes.items);
        setBatches(bRes.items);
      } catch {
        // Handled on chat send if needed
      }
    })();
  }, [authLoading, accessToken]);

  const askQuestion = async (questionText: string) => {
    if (!accessToken || !questionText.trim()) return;
    const q = questionText.trim();
    setError(null);
    setSending(true);

    const history = messages.map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: "user", content: q }]);
    setInput("");

    try {
      const res = await sendAssistantMessage(accessToken, {
        question: q,
        storage_unit_id: selectedUnitId || undefined,
        batch_id: selectedBatchId || undefined,
        history,
      });
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: res.answer, meta: res },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assistant request failed.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[#143326]">
            GrainGuard Advisor
          </h2>
          <p className="text-xs text-[#56615b]">
            Ask questions about your storage units, grain moisture trends, risk assessments, and active alerts
          </p>
        </div>

        <Card title="Scope Filter (Optional)">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              aria-label="Filter assistant context by storage unit"
              value={selectedUnitId}
              onChange={(e) => setSelectedUnitId(e.target.value)}
              className="min-h-[40px] rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] px-3 py-2 text-xs"
            >
              <option value="">All Storage Units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter assistant context by grain batch"
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="min-h-[40px] rounded-lg border border-[#dfe4dc] bg-[#f6f7f3] px-3 py-2 text-xs"
            >
              <option value="">All Grain Batches</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code} ({b.grain_type})
                </option>
              ))}
            </select>
          </div>
        </Card>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <Card title="Conversation" action={<Bot className="h-4 w-4 text-[#2d6a4f]" />}>
          {messages.length === 0 ? (
            <div className="space-y-3 py-4">
              <p className="text-xs text-[#5b6660]">
                Try one of these storage operations questions:
              </p>
              <div className="flex flex-wrap gap-2">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={sending}
                    onClick={() => void askQuestion(q)}
                    className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-left text-xs text-[#18221d] hover:bg-[#e9f5ee]"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="mb-4 max-h-[460px] space-y-3 overflow-y-auto pr-1">
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`rounded-2xl p-3.5 text-xs sm:text-[13px] ${
                    m.role === "user"
                      ? "ml-4 bg-[#143326] text-white sm:ml-12"
                      : "mr-4 border border-[#dfe4dc] bg-[#f6f7f3] text-[#151f1a] sm:mr-12"
                  }`}
                >
                  <div className="whitespace-pre-wrap leading-relaxed">
                    {m.role === "assistant" ? renderFormattedMessage(m.content) : m.content}
                  </div>
                  {m.meta && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[#dfe4dc] pt-2 text-[11px] text-[#56615b]">
                      <StatusBadge
                        label={m.meta.llm_configured ? "GrainGuard Advisor" : "Quick Summary"}
                        tone={m.meta.llm_configured ? "healthy" : "moderate"}
                      />
                      <span className="tabular-nums">
                        Based on {m.meta.context_summary.authorized_units} unit(s) ·{" "}
                        {m.meta.context_summary.recent_readings_used} reading(s) (
                        {m.meta.context_summary.simulated_readings_in_context} simulated,{" "}
                        {m.meta.context_summary.manual_readings_in_context} manual) ·{" "}
                        {m.meta.context_summary.open_alerts_in_context} open alert(s)
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askQuestion(input);
            }}
            className="mt-3 flex flex-col gap-2 sm:flex-row"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your grain batches, alerts, moisture, or inspection steps..."
              className="min-h-[44px] flex-1 rounded-xl border border-[#dfe4dc] bg-[#f6f7f3] px-3.5 py-2 text-base outline-hidden focus:border-[#2d6a4f] focus:bg-white sm:min-h-[40px] sm:text-sm"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1b4332] px-5 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50 sm:min-h-[40px]"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Ask
            </button>
          </form>
        </Card>
      </div>
  );
}
