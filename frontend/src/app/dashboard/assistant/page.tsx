"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, Bot, Info, Loader2, Send } from "lucide-react";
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
    <div className="mx-auto max-w-4xl space-y-6">
        <div>
          <h2 className="text-xl font-bold text-[#143326]">
            GrainGuard AI Assistant
          </h2>
          <p className="text-xs text-[#5b6660]">
            Grounded exclusively in your authorized storage readings, ML risk assessments, and alerts
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-[#b7e4c7] bg-[#e9f5ee] p-3.5 text-xs text-[#143326]">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            All LLM calls run securely on the FastAPI backend. The assistant only sees data
            you are authorized to access, distinguishes <code>simulated</code> vs{" "}
            <code>manual</code> measurements, and treats environmental indicators as guidance
            rather than confirmed diagnoses.
          </p>
        </div>

        <Card title="Context Scope (Optional)">
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={selectedUnitId}
              onChange={(e) => setSelectedUnitId(e.target.value)}
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            >
              <option value="">All Authorized Storage Units</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            <select
              value={selectedBatchId}
              onChange={(e) => setSelectedBatchId(e.target.value)}
              className="rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-xs"
            >
              <option value="">All Authorized Grain Batches</option>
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
            <div className="mb-4 max-h-96 space-y-3 overflow-y-auto pr-1">
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`rounded-xl p-3.5 text-xs ${
                    m.role === "user"
                      ? "ml-8 bg-[#143326] text-white"
                      : "mr-8 border border-[#e2e6df] bg-[#f7f8f5] text-[#18221d]"
                  }`}
                >
                  <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                  {m.meta && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[#e2e6df] pt-2 text-[10px] text-[#5b6660]">
                      <StatusBadge
                        label={m.meta.llm_configured ? `${m.meta.provider} (${m.meta.model})` : "DB Summary Mode"}
                        tone={m.meta.llm_configured ? "healthy" : "moderate"}
                      />
                      <span>
                        Context: {m.meta.context_summary.authorized_units} unit(s),{" "}
                        {m.meta.context_summary.recent_readings_used} reading(s) [
                        {m.meta.context_summary.simulated_readings_in_context} sim /{" "}
                        {m.meta.context_summary.manual_readings_in_context} manual],{" "}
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
            className="mt-3 flex gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about your grain batches, alerts, moisture, or inspection steps..."
              className="flex-1 rounded-lg border border-[#e2e6df] bg-[#f7f8f5] px-3 py-2 text-sm outline-hidden focus:border-[#2d6a4f] focus:bg-white"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1b4332] px-4 py-2 text-xs font-semibold text-white hover:bg-[#143326] disabled:opacity-50"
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
