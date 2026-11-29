"use client";

import React, { useEffect, useRef, useState } from "react";
import { MessageCircle, X, Send, Loader2, Clock, Plus, ChevronRight } from "lucide-react";

interface SupportConv {
  id: string;
  type: "request" | "inquiry";
  status: "open" | "closed";
  updated_at: string;
  unread_count?: number;
  last_message?: { content: string; created_at: string } | null;
}

interface SupportMsg {
  id: string;
  sender_role: "admin" | "manager";
  content: string;
  created_at: string;
}

export function ManagerSupportChatWidget() {
  const [open, setOpen] = useState(false);
  const [conversations, setConversations] = useState<SupportConv[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMsg[]>([]);
  const [responseLabel, setResponseLabel] = useState("متوسط الرد خلال 7 ساعات باليوم");
  const [isActive, setIsActive] = useState(true);

  const [newType, setNewType] = useState<"inquiry" | "request">("inquiry");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);

  const totalUnread = conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  const loadConversations = async () => {
    try {
      const res = await fetch("/api/support-chat", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(json?.conversations)) {
        setConversations(json.conversations);
        if (json.settings?.response_time_label) {
          setResponseLabel(json.settings.response_time_label);
        }
        if (typeof json.settings?.is_active === "boolean") {
          setIsActive(json.settings.is_active);
        }
      }
    } catch {
      // non-blocking
    }
  };

  const loadMessages = async (convId: string) => {
    setLoadingMsgs(true);
    try {
      const res = await fetch(`/api/support-chat?conversationId=${encodeURIComponent(convId)}`, {
        cache: "no-store",
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(json?.messages)) {
        setMessages(json.messages);
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unread_count: 0 } : c))
        );
      }
    } finally {
      setLoadingMsgs(false);
    }
  };

  useEffect(() => {
    loadConversations();
    const timer = setInterval(loadConversations, 25000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open || !activeConvId) return;
    loadMessages(activeConvId);
    const timer = setInterval(() => loadMessages(activeConvId), 10000);
    return () => clearInterval(timer);
  }, [open, activeConvId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/support-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          activeConvId
            ? { conversationId: activeConvId, content: text }
            : { type: newType, content: text }
        ),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.error || "تعذر إرسال الرسالة.");
      }

      setDraft("");
      if (!activeConvId && json?.conversation?.id) {
        setActiveConvId(json.conversation.id);
        await loadConversations();
        await loadMessages(json.conversation.id);
      } else if (activeConvId) {
        await loadMessages(activeConvId);
        await loadConversations();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "حدث خطأ أثناء الإرسال.");
    } finally {
      setSending(false);
    }
  };

  if (!isActive && conversations.length === 0) return null;

  return (
    <div dir="rtl" className="font-cairo">
      {/* Floating Support Chat Button */}
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          loadConversations();
        }}
        className="fixed bottom-5 start-5 z-[90] h-12 px-4 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white shadow-xl flex items-center gap-2 text-xs font-bold transition print:hidden"
        aria-label="محادثة الدعم"
      >
        <MessageCircle className="w-5 h-5" />
        <span className="hidden sm:inline">دعم يَومي المباشر</span>
        {totalUnread > 0 && (
          <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
            {totalUnread}
          </span>
        )}
      </button>

      {/* Chat Drawer / Card */}
      {open && (
        <div className="fixed bottom-20 start-4 sm:start-5 z-[95] w-[calc(100vw-2rem)] sm:w-96 h-[480px] rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden print:hidden">
          {/* Header */}
          <div className="bg-indigo-600 text-white p-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {activeConvId && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveConvId(null);
                    setMessages([]);
                  }}
                  className="p-1 rounded-lg hover:bg-white/15 transition"
                  aria-label="رجوع"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}
              <div className="min-w-0">
                <div className="text-sm font-extrabold truncate">تواصل مع إدارة يَومي</div>
                <div className="text-[10px] text-indigo-100 flex items-center gap-1 truncate">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>{responseLabel}</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-full hover:bg-white/15 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          {!activeConvId ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* Start New Conversation */}
              <form
                onSubmit={handleSend}
                className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5"
              >
                <div className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                  <Plus className="w-3.5 h-3.5 text-indigo-600" />
                  <span>بدء محادثة جديدة</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewType("inquiry")}
                    className={`py-1.5 rounded-xl font-bold border transition ${
                      newType === "inquiry"
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    استفسار
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewType("request")}
                    className={`py-1.5 rounded-xl font-bold border transition ${
                      newType === "request"
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                    }`}
                  >
                    تقديم طلب ليومي
                  </button>
                </div>
                {errorMsg && <p className="text-[11px] font-bold text-rose-600">{errorMsg}</p>}
                <textarea
                  rows={2}
                  required
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="اكتب استفسارك أو طلبك لإدارة المنصة..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>إرسال وبدء المحادثة</span>
                </button>
              </form>

              {/* Previous Conversations */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-400 block">
                  المحادثات السابقة ({conversations.length})
                </span>
                {conversations.length === 0 ? (
                  <p className="text-center text-slate-400 py-4">لا توجد محادثات سابقة.</p>
                ) : (
                  conversations.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setActiveConvId(c.id)}
                      className="w-full text-start p-3 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          {c.type === "request" ? "تقديم طلب ليومي" : "استفسار"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {(c.unread_count || 0) > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                              {c.unread_count}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              c.status === "open"
                                ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                                : "bg-slate-100 text-slate-500 dark:bg-slate-800"
                            }`}
                          >
                            {c.status === "open" ? "مفتوحة" : "مغلقة"}
                          </span>
                        </div>
                      </div>
                      {c.last_message?.content && (
                        <p className="text-[11px] text-slate-500 truncate">{c.last_message.content}</p>
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 text-xs bg-slate-50/50 dark:bg-slate-950/40">
                {loadingMsgs && messages.length === 0 ? (
                  <div className="py-10 text-center text-slate-400">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto" />
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`flex ${m.sender_role === "manager" ? "justify-start" : "justify-end"}`}
                    >
                      <div
                        className={`max-w-[82%] px-3.5 py-2 rounded-2xl leading-relaxed ${
                          m.sender_role === "manager"
                            ? "bg-indigo-600 text-white rounded-br-sm"
                            : "bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-bl-sm"
                        }`}
                      >
                        <p>{m.content}</p>
                        <span
                          className={`block text-[9px] mt-1 font-mono ${
                            m.sender_role === "manager" ? "text-indigo-200" : "text-slate-400"
                          }`}
                        >
                          {new Date(m.created_at).toLocaleTimeString("ar-SA", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                    </div>
                  ))
                )}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-slate-900"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="اكتب ردك..."
                  className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 transition"
                >
                  {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
