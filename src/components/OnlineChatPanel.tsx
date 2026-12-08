import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CircleUserRound,
  MessageSquare,
  Send,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { apiFetch, getAuthToken } from '../lib/api.ts';
import type { AuthUser, ChatMessage, ChatPresenceUser, ChatRoomId } from '../shared/types.ts';

interface OnlineChatPanelProps {
  mode: 'staff' | 'parent';
  user?: AuthUser;
  compact?: boolean;
}

interface ParentIdentity {
  name: string;
  phone: string;
  studentRef: string;
}

const PARENT_IDENTITY_STORAGE_KEY = 'hanna_sms_parent_chat_identity';

interface RoomMeta {
  id: ChatRoomId;
  label: string;
  subtitle: string;
  staffOnly?: boolean;
  icon: React.FC<{ className?: string }>;
}

const ALL_ROOMS: RoomMeta[] = [
  {
    id: 'parents-desk',
    label: 'Parents & School Desk',
    subtitle: 'Direct communication between parents, guardians, teachers, and administration',
    icon: MessageSquare,
  },
  {
    id: 'bursar-fees',
    label: 'Fees & Admissions Help',
    subtitle: '2027 Day/Boarding fees, payment receipts, lunch/uniform inquiries & Bursar help',
    icon: Wallet,
  },
  {
    id: 'staff-lounge',
    label: 'Staff & Teachers Lounge',
    subtitle: 'Private internal coordination room for Headteacher, Bursar & Teaching Staff',
    staffOnly: true,
    icon: Building2,
  },
];

function loadSavedParentIdentity(): ParentIdentity {
  if (typeof window === 'undefined') return { name: '', phone: '', studentRef: '' };
  try {
    const raw = window.localStorage.getItem(PARENT_IDENTITY_STORAGE_KEY);
    if (!raw) return { name: '', phone: '', studentRef: '' };
    const parsed = JSON.parse(raw) as Partial<ParentIdentity>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      studentRef: typeof parsed.studentRef === 'string' ? parsed.studentRef : '',
    };
  } catch {
    return { name: '', phone: '', studentRef: '' };
  }
}

function formatMessageTime(isoOrSqlite: string): string {
  if (!isoOrSqlite) return '';
  try {
    const normalized = isoOrSqlite.includes('T') ? isoOrSqlite : `${isoOrSqlite.replace(' ', 'T')}Z`;
    const date = new Date(normalized);
    if (Number.isNaN(date.getTime())) return isoOrSqlite.slice(11, 16);
    return new Intl.DateTimeFormat('en-UG', {
      timeZone: 'Africa/Kampala',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return isoOrSqlite.slice(11, 16);
  }
}

export const OnlineChatPanel: React.FC<OnlineChatPanelProps> = ({
  mode,
  user,
  compact = false,
}) => {
  const isStaff = mode === 'staff' && Boolean(user);
  const availableRooms = useMemo(
    () => ALL_ROOMS.filter((r) => (isStaff ? true : !r.staffOnly)),
    [isStaff]
  );

  const [activeRoom, setActiveRoom] = useState<ChatRoomId>('parents-desk');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [presence, setPresence] = useState<ChatPresenceUser[]>([]);
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const [wsConnected, setWsConnected] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  // Parent visitor identity (required before posting when not logged in as staff)
  const [parentIdentity, setParentIdentity] = useState<ParentIdentity>(loadSavedParentIdentity);
  const [identityEditing, setIdentityEditing] = useState<boolean>(
    () => !isStaff && loadSavedParentIdentity().name.trim().length < 2
  );
  const [nameInput, setNameInput] = useState(() => loadSavedParentIdentity().name);
  const [phoneInput, setPhoneInput] = useState(() => loadSavedParentIdentity().phone);
  const [studentRefInput, setStudentRefInput] = useState(() => loadSavedParentIdentity().studentRef);

  const wsRef = useRef<WebSocket | null>(null);
  const activeRoomRef = useRef<ChatRoomId>(activeRoom);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, []);

  useEffect(() => {
    scrollToBottom();
  }, [messages.length, activeRoom, scrollToBottom]);

  // Fallback HTTP fetch when switching rooms or before WS opens
  const fetchRoomHistory = useCallback(async (roomId: ChatRoomId) => {
    setLoadingHistory(true);
    try {
      const res = await apiFetch<{ room: ChatRoomId; messages: ChatMessage[] }>(
        `/api/chat/messages?room=${encodeURIComponent(roomId)}`
      );
      setMessages(res.messages);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load chat messages.');
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  // Real-time WebSocket connection
  useEffect(() => {
    let disposed = false;

    const connectWs = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams();
      params.set('room', activeRoomRef.current);

      const token = isStaff ? getAuthToken() : null;
      if (token) {
        params.set('token', token);
      } else {
        if (parentIdentity.name.trim()) params.set('name', parentIdentity.name.trim());
        if (parentIdentity.phone.trim()) params.set('phone', parentIdentity.phone.trim());
        if (parentIdentity.studentRef.trim()) params.set('studentRef', parentIdentity.studentRef.trim());
      }

      const wsUrl = `${protocol}//${window.location.host}/ws/chat?${params.toString()}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) return;
        setWsConnected(true);
        setError(null);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        try {
          const payload = JSON.parse(String(event.data)) as Record<string, unknown>;
          const type = String(payload.type || '');

          if (type === 'chat:init' || type === 'chat:history') {
            const roomId = payload.roomId as ChatRoomId;
            if (roomId === activeRoomRef.current && Array.isArray(payload.messages)) {
              setMessages(payload.messages as ChatMessage[]);
              setLoadingHistory(false);
            }
          } else if (type === 'chat:message') {
            const msg = payload.message as ChatMessage | undefined;
            if (msg && msg.room_id === activeRoomRef.current) {
              setMessages((prev) => {
                if (prev.some((existing) => existing.id === msg.id)) return prev;
                return [...prev, msg];
              });
            }
          } else if (type === 'chat:deleted') {
            const deletedId = Number(payload.id);
            const roomId = payload.room_id as ChatRoomId;
            if (roomId === activeRoomRef.current && Number.isInteger(deletedId)) {
              setMessages((prev) => prev.filter((m) => m.id !== deletedId));
            }
          } else if (type === 'chat:presence') {
            if (Array.isArray(payload.users)) {
              setPresence(payload.users as ChatPresenceUser[]);
            }
          } else if (type === 'chat:typing') {
            const roomId = payload.roomId as ChatRoomId;
            const cId = String(payload.clientId || '');
            const cName = String(payload.name || '');
            const isTyp = Boolean(payload.isTyping);
            if (roomId === activeRoomRef.current && cId) {
              setTypingUsers((prev) => {
                const next = { ...prev };
                if (isTyp && cName) next[cId] = cName;
                else delete next[cId];
                return next;
              });
            }
          } else if (type === 'chat:error') {
            setError(String(payload.error || 'Chat server error.'));
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        setWsConnected(false);
        wsRef.current = null;
        if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = window.setTimeout(() => {
          connectWs();
        }, 2500);
      };

      ws.onerror = () => {
        if (!disposed) setWsConnected(false);
      };
    };

    void fetchRoomHistory(activeRoomRef.current);
    connectWs();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [isStaff, parentIdentity.name, parentIdentity.phone, parentIdentity.studentRef, fetchRoomHistory]);

  const handleRoomSwitch = (nextRoom: ChatRoomId) => {
    setActiveRoom(nextRoom);
    activeRoomRef.current = nextRoom;
    setTypingUsers({});
    setError(null);
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      setLoadingHistory(true);
      ws.send(
        JSON.stringify({
          type: 'chat:join',
          roomId: nextRoom,
          name: parentIdentity.name,
          phone: parentIdentity.phone,
          studentRef: parentIdentity.studentRef,
        })
      );
    } else {
      void fetchRoomHistory(nextRoom);
    }
  };

  const handleSaveParentIdentity = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = nameInput.trim();
    if (cleanName.length < 2) {
      setError('Please enter your full name (at least 2 characters) to join the live chat.');
      return;
    }
    const updated: ParentIdentity = {
      name: cleanName,
      phone: phoneInput.trim(),
      studentRef: studentRefInput.trim(),
    };
    setParentIdentity(updated);
    try {
      window.localStorage.setItem(PARENT_IDENTITY_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore storage failure
    }
    setIdentityEditing(false);
    setError(null);
  };

  const emitTyping = (isTyping: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(
      JSON.stringify({
        type: 'chat:typing',
        roomId: activeRoom,
        isTyping,
      })
    );
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    emitTyping(val.trim().length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      emitTyping(false);
    }, 1800);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;

    if (!isStaff && parentIdentity.name.trim().length < 2) {
      setIdentityEditing(true);
      setError('Please enter your parent/guardian name first.');
      return;
    }

    setError(null);
    emitTyping(false);
    const ws = wsRef.current;

    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(
        JSON.stringify({
          type: 'chat:send',
          roomId: activeRoom,
          message: text,
          senderName: parentIdentity.name,
          senderPhone: parentIdentity.phone,
          studentRef: parentIdentity.studentRef,
        })
      );
      setDraft('');
      return;
    }

    // Fallback HTTP POST if socket is temporarily reconnecting
    setSending(true);
    try {
      const res = await apiFetch<{ message: ChatMessage }>('/api/chat/messages', {
        method: 'POST',
        body: JSON.stringify({
          room_id: activeRoom,
          message: text,
          sender_name: parentIdentity.name,
          sender_phone: parentIdentity.phone,
          student_ref: parentIdentity.studentRef,
        }),
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMessage = async (id: number) => {
    try {
      await apiFetch(`/api/chat/messages/${id}`, { method: 'DELETE' });
      setMessages((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete message.');
    }
  };

  const roomMeta = availableRooms.find((r) => r.id === activeRoom) ?? availableRooms[0];
  const onlineInRoom = presence.filter((p) => p.roomId === activeRoom);
  const typingNames = Object.values(typingUsers);

  return (
    <div
      className={`flex flex-col overflow-hidden bg-white ${
        compact ? 'h-full rounded-none' : 'rounded-2xl border border-slate-200 shadow-sm min-h-[600px]'
      }`}
    >
      {/* Top Room Header */}
      <div className="bg-gradient-to-r from-[#0B63CE] via-[#0F766E] to-[#135332] text-white px-4 py-3.5 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display font-bold text-sm sm:text-base tracking-tight truncate">
              {isStaff ? 'Hanna SMS · Staff & Parent Live Chat' : 'Hanna Islamic · Parent & School Live Chat'}
            </h2>
            <p className="text-[11px] text-emerald-100 truncate">{roomMeta.subtitle}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0 text-[11px] font-semibold bg-white/15 px-2.5 py-1 rounded-md">
            {wsConnected ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-200" />
                <span>Live ({presence.length} online)</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-200" />
                <span>Syncing...</span>
              </>
            )}
          </div>
        </div>

        {/* Channel Switcher */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {availableRooms.map((room) => {
            const Icon = room.icon;
            const isActive = activeRoom === room.id;
            const count = presence.filter((p) => p.roomId === room.id).length;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => handleRoomSwitch(room.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-white text-[#135332] shadow-xs'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{room.label}</span>
                {count > 0 && <span className="font-mono text-[10px] opacity-80">({count})</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split: Messages + Optional Online Participants Sidebar */}
      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 flex flex-col bg-gradient-to-b from-slate-50 to-emerald-50/30">
          {/* Parent Identity Bar / Setup Form */}
          {!isStaff && (
            <div className="border-b border-slate-200 bg-blue-50/80 px-4 py-2.5 shrink-0">
              {identityEditing ? (
                <form onSubmit={handleSaveParentIdentity} className="space-y-2">
                  <p className="text-xs font-semibold text-blue-950">
                    Enter your Parent / Guardian details to chat live with our Staff &amp; Bursar:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      required
                      value={nameInput}
                      onChange={(e) => setNameInput(e.target.value)}
                      placeholder="Your Name *"
                      className="rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B63CE] focus:outline-none"
                    />
                    <input
                      type="tel"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                      placeholder="Phone (+256...)"
                      className="rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B63CE] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={studentRefInput}
                      onChange={(e) => setStudentRefInput(e.target.value)}
                      placeholder="Child Name / Class (optional)"
                      className="rounded-md border border-blue-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0B63CE] focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    {parentIdentity.name.trim().length >= 2 && (
                      <button
                        type="button"
                        onClick={() => setIdentityEditing(false)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="submit"
                      className="rounded-md bg-[#0B63CE] hover:bg-[#0952AD] px-3.5 py-1 text-xs font-semibold text-white cursor-pointer"
                    >
                      Join Live Chat
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <CircleUserRound className="w-4 h-4 text-[#0B63CE] shrink-0" />
                    <span className="text-slate-700 truncate">
                      Chatting as <strong className="text-slate-950">{parentIdentity.name}</strong>
                      {parentIdentity.studentRef ? ` · ${parentIdentity.studentRef}` : ''}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIdentityEditing(true)}
                    className="text-[#0B63CE] font-semibold hover:underline shrink-0 cursor-pointer"
                  >
                    Change Details
                  </button>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="mx-4 mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 shrink-0">
              {error}
            </div>
          )}

          {/* Message Feed */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {loadingHistory ? (
              <div className="py-12 text-center text-xs text-slate-500">Loading conversation history...</div>
            ) : messages.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                No messages in {roomMeta.label} yet. Start the conversation below.
              </div>
            ) : (
              messages.map((msg) => {
                const isSelf = isStaff
                  ? msg.sender_type === 'staff' &&
                    ((user?.id && msg.sender_user_id === user.id) || msg.sender_name === user?.full_name)
                  : msg.sender_type === 'parent' &&
                    parentIdentity.name.trim().toLowerCase() === msg.sender_name.trim().toLowerCase();
                const isStaffMsg = msg.sender_type === 'staff';

                return (
                  <div key={msg.id} className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-xs border ${
                        isSelf
                          ? 'bg-[#135332] text-white border-[#0E4026]'
                          : isStaffMsg
                            ? 'bg-blue-50 text-slate-900 border-blue-200'
                            : 'bg-white text-slate-900 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 mb-1 text-[11px]">
                        <span
                          className={`font-bold flex items-center gap-1 ${
                            isSelf ? 'text-emerald-100' : isStaffMsg ? 'text-[#0B63CE]' : 'text-[#135332]'
                          }`}
                        >
                          {isStaffMsg && <ShieldCheck className="w-3 h-3 shrink-0" />}
                          <span>{msg.sender_name}</span>
                          <span className="font-normal opacity-80">({msg.sender_role})</span>
                        </span>
                        <span className={`font-mono text-[10px] shrink-0 ${isSelf ? 'text-emerald-200' : 'text-slate-400'}`}>
                          {formatMessageTime(msg.created_at)}
                        </span>
                      </div>

                      {(msg.student_ref || (isStaff && msg.sender_phone)) && (
                        <p
                          className={`text-[10px] font-mono mb-1 ${
                            isSelf ? 'text-emerald-200' : 'text-slate-500'
                          }`}
                        >
                          {[msg.student_ref ? `Learner: ${msg.student_ref}` : '', isStaff && msg.sender_phone ? `Tel: ${msg.sender_phone}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      )}

                      <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
                        {msg.message}
                      </p>

                      {isStaff && user?.role === 'admin' && (
                        <div className="mt-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => void handleDeleteMessage(msg.id)}
                            title="Delete message (Admin)"
                            className={`inline-flex items-center gap-1 text-[10px] opacity-75 hover:opacity-100 cursor-pointer ${
                              isSelf ? 'text-red-200' : 'text-red-600'
                            }`}
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Remove</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {typingNames.length > 0 && (
              <p className="text-[11px] italic text-slate-500 px-1">
                {typingNames.join(', ')} typing...
              </p>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Message Composer */}
          <form onSubmit={handleSendMessage} className="border-t border-slate-200 bg-white p-3 flex items-center gap-2 shrink-0">
            <input
              type="text"
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              placeholder={
                !isStaff && parentIdentity.name.trim().length < 2
                  ? 'Enter your name above first...'
                  : `Message ${roomMeta.label}...`
              }
              maxLength={1000}
              className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#135332] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#16803C] hover:bg-[#135332] px-4 py-2.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>

        {/* Full-Page Staff View Online Presence Rail */}
        {!compact && (
          <aside className="hidden md:flex w-64 border-l border-slate-200 bg-slate-50/80 flex-col shrink-0">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800 uppercase tracking-wide">
                <Users className="w-4 h-4 text-[#0B63CE]" />
                <span>Online in Room</span>
              </div>
              <span className="font-mono text-xs font-bold text-[#135332]">{onlineInRoom.length}</span>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {onlineInRoom.length === 0 ? (
                <p className="text-xs text-slate-500 p-2">Connecting active presence...</p>
              ) : (
                onlineInRoom.map((u) => (
                  <div
                    key={u.clientId}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <p className="font-semibold text-slate-900 truncate">{u.name}</p>
                    <p className={`text-[11px] truncate ${u.senderType === 'staff' ? 'text-[#0B63CE]' : 'text-[#16803C]'}`}>
                      {u.role}
                    </p>
                  </div>
                ))
              )}
            </div>
            <div className="p-3 border-t border-slate-200 bg-emerald-50/70 text-[11px] text-slate-600 leading-relaxed">
              Messages in <strong className="text-slate-900">Parents &amp; School Desk</strong> and{' '}
              <strong className="text-slate-900">Fees &amp; Admissions Help</strong> sync live with parents visiting the school website.
            </div>
          </aside>
        )}
      </div>
    </div>
  );
};
