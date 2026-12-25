"use client";

import { AGENT_UPLOAD, FIRST_CHAT, type AssistantAskBody, type AssistantSettings, type AssistantThread } from "@gadaboo/contracts";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { addFiles, forgetFiles } from "./agent-files";
import { chatState, chatStateKey, endAnswer, setChatState, startAnswer, stopAnswer, useChatState } from "./agent-store";
import { api } from "./api";
import type { Clip } from "./audio-recorder";
import { useAuth } from "./auth";
import { eventStream } from "./event-stream";
import { afterEvent, changedThePlan, pendingAnswer, readEvent, withAnswer } from "./pending-answer";
import { keys, refreshAfter } from "./query-keys";
import { questionForm } from "./voice";

const LATEST = "latest";
/** How long the API may take to store a stopped answer. */
const STORED_AFTER_MS = 1500;

/**
 * Which of a trip's chats is the latest, settled once per opening: a chat that becomes the latest somewhere else
 * doesn't swap the one being read. Null until it is known.
 */
export function useLatestChat(tripId: string) {
  const qc = useQueryClient();
  const ready = useAuth().status === "signedIn";
  const latest = useQuery({ queryKey: keys.agentChat(tripId, LATEST), queryFn: () => api<AssistantThread>(`/trips/${tripId}/assistant`), enabled: ready });
  const [chatId, setChatId] = useState<string | null>(null);
  const { data, fetchStatus } = latest;
  useEffect(() => {
    if (chatId || !data || fetchStatus === "fetching") return;
    const id = data.chatId ?? FIRST_CHAT;
    qc.setQueryData<AssistantThread>(keys.agentChat(tripId, id), (old) => old ?? data);
    setChatId(id);
  }, [chatId, data, fetchStatus, qc, tripId]);
  return { chatId, setChatId, error: latest.error };
}

/** One chat with the agent: its conversation, the message being written, and asking. */
export function useAgentChat(tripId: string, chatId: string | null) {
  const qc = useQueryClient();
  const { status, me } = useAuth();
  const id = chatId ?? "";
  const queryKey = keys.agentChat(tripId, id);
  const thread = useQuery({
    queryKey,
    queryFn: () => api<AssistantThread>(`/trips/${tripId}/assistant?chat=${encodeURIComponent(id)}`),
    enabled: status === "signedIn" && Boolean(id),
  });
  const key = chatStateKey(me?.id ?? "", tripId, id);
  const state = useChatState(key);
  const data = thread.data;
  const left = data ? Math.max(data.dailyLimit - data.usedToday, 0) : null;

  const setDraft = useCallback((draft: string) => setChatState(key, { draft }), [key]);
  const setNote = useCallback((note: string | null) => setChatState(key, { note }), [key]);

  const add = useCallback(
    async (incoming: Iterable<File>) => {
      const before = chatState(key).files;
      const { files, problem } = await addFiles(before, incoming);
      // Files can be added or taken off while a photo is being made smaller: only what is new here is put on.
      const fresh = files.filter((f) => !before.includes(f));
      const now = chatState(key).files;
      const room = await addFiles(now, fresh.map((f) => f.file), async (ready) => [...ready]);
      forgetFiles(fresh);
      setChatState(key, { files: room.files, note: problem ?? room.problem });
    },
    [key],
  );
  const removeFile = useCallback(
    (fileId: string) => {
      const { files } = chatState(key);
      forgetFiles(files.filter((f) => f.id === fileId));
      setChatState(key, { files: files.filter((f) => f.id !== fileId), note: null });
    },
    [key],
  );

  const ask = useCallback(
    async (message: string, { clip, retry = false }: { clip?: Clip; retry?: boolean } = {}) => {
      const now = chatState(key);
      const question = clip || retry ? "" : message.trim();
      const files = clip || retry ? [] : now.files;
      if (!id || now.pending || left === 0 || !(question || files.length || clip || retry)) return;
      const sent = files.map((f) => ({ name: f.file.name, kind: f.kind, bytes: f.file.size, url: f.url }));
      let answer = pendingAnswer(question, { voice: Boolean(clip), files: sent, retry });
      // A voice message or a second try leaves what is being written where it is.
      setChatState(key, { pending: answer, error: null, note: null, ...(clip || retry ? {} : { draft: "", files: [] }) });
      const controller = startAnswer(key);
      const write = () => {
        const next = withAnswer(qc.getQueryData<AssistantThread>(queryKey), answer);
        if (!next) return;
        qc.setQueryData(queryKey, next);
        // This is the trip's latest chat now.
        qc.setQueryData(keys.agentChat(tripId, LATEST), next);
      };
      const body: AssistantAskBody = retry ? { retry, chatId: id } : { message: question, chatId: id };
      let restore = false;
      try {
        // A refetch that lands during the answer would write over it.
        await qc.cancelQueries({ queryKey });
        await eventStream(`/trips/${tripId}/assistant`, {
          method: "POST",
          body: clip || files.length ? questionForm(question, { chatId: id, files: files.map((f) => f.file), clip }) : JSON.stringify(body),
          signal: controller.signal,
          onFrame: ({ data: frame }) => {
            const event = readEvent(frame);
            answer = afterEvent(answer, event);
            setChatState(key, { pending: answer, ...(event.type === "error" ? { error: new Error(event.message) } : {}) });
            if (event.type !== "done") return;
            // Live updates skip your own changes: refresh what the agent changed. The conversation is written here.
            if (changedThePlan(answer)) refreshAfter(qc, { kind: "changeSet", tripId }, { holds: [keys.assistantThread(tripId)] });
            write();
          },
        });
      } catch (e) {
        if (controller.signal.aborted) {
          // The API keeps a stopped answer, and any change made before it stopped; show it until that is fetched.
          answer = afterEvent(answer, { type: "done", turn: { role: "assistant", text: answer.text, at: new Date().toISOString(), tools: answer.tools, error: "Stopped." }, usedToday: (data?.usedToday ?? 0) + 1 });
          if (!answer.listening) write();
          setTimeout(() => refreshAfter(qc, { kind: "changeSet", tripId }), STORED_AFTER_MS);
        } else {
          restore = true;
          setChatState(key, { error: e });
          void qc.invalidateQueries({ queryKey });
        }
      } finally {
        endAnswer(key, controller);
        // What couldn't be sent goes back in the box, ahead of anything written there meanwhile.
        const box = chatState(key);
        const all = restore ? [...files, ...box.files] : box.files;
        setChatState(key, { pending: null, ...(restore ? { draft: [question, box.draft].filter(Boolean).join("\n\n"), files: all.slice(0, AGENT_UPLOAD.maxFiles) } : {}) });
        forgetFiles(restore ? all.slice(AGENT_UPLOAD.maxFiles) : files);
        void qc.invalidateQueries({ queryKey: keys.agentChats });
        if (!restore) setTimeout(() => void qc.invalidateQueries({ queryKey: keys.agentChats }), STORED_AFTER_MS);
      }
    },
    // queryKey is made of tripId and id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data?.usedToday, id, key, left, qc, tripId],
  );

  /** "Asks before changes", the member's own setting: it holds in every chat of the trip. */
  const setAskFirst = useCallback(
    async (askFirst: boolean) => {
      try {
        const res = await api<AssistantSettings>(`/trips/${tripId}/assistant/settings`, { method: "PUT", body: { askFirst } });
        qc.setQueriesData<AssistantThread>({ queryKey: keys.assistantThread(tripId) }, (old) => old && { ...old, askFirst: res.askFirst, directChanges: res.directChanges });
      } catch (e) {
        setChatState(key, { error: e });
      }
    },
    [key, qc, tripId],
  );

  return {
    chatId: id,
    data,
    turns: data?.turns ?? [],
    loading: thread.isPending,
    loadError: thread.error,
    canAsk: Boolean(data?.enabled),
    left,
    ...state,
    setDraft,
    setNote,
    add,
    removeFile,
    ask,
    setAskFirst,
    stop: useCallback(() => stopAnswer(key), [key]),
  };
}
export type AgentChatView = ReturnType<typeof useAgentChat>;
