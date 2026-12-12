import crypto from 'node:crypto';
import type http from 'node:http';
import { URL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyAuthToken } from './auth.ts';
import { getDb } from './db.ts';
import {
  hasPermission,
  normalizePermissions,
  type AuthUser,
  type ChatMessage,
  type ChatPresenceUser,
  type ChatRoomId,
  type UserRole,
} from '../src/shared/types.ts';

interface ConnectedClient {
  ws: WebSocket;
  clientId: string;
  senderType: 'staff' | 'parent';
  authUser: AuthUser | null;
  name: string;
  role: string;
  phone: string;
  studentRef: string;
  roomId: ChatRoomId;
}

const VALID_ROOMS: Set<ChatRoomId> = new Set(['parents-desk', 'bursar-fees', 'staff-lounge']);
const clients = new Map<WebSocket, ConnectedClient>();

function isRoomAllowed(roomId: ChatRoomId, authUser: AuthUser | null): boolean {
  if (!VALID_ROOMS.has(roomId)) return false;
  if (roomId === 'staff-lounge') {
    return Boolean(authUser && hasPermission(authUser, 'chat'));
  }
  return true;
}

function resolveLiveStaffUser(token: string | null): AuthUser | null {
  if (!token) return null;
  const decoded = verifyAuthToken(token);
  if (!decoded) return null;

  if (decoded.id > 0) {
    const db = getDb();
    const row = db
      .prepare('SELECT id, username, full_name, role, assigned_class, permissions, status FROM users WHERE id = ?')
      .get(decoded.id) as
      | {
          id: number;
          username: string;
          full_name: string;
          role: UserRole;
          assigned_class: string | null;
          permissions: string | null;
          status: 'Active' | 'Inactive';
        }
      | undefined;

    if (!row || row.status !== 'Active') return null;
    const resolved: AuthUser = {
      id: row.id,
      username: row.username,
      full_name: row.full_name,
      role: row.role,
      assigned_class: row.assigned_class,
      status: row.status,
      permissions: normalizePermissions(row.permissions, row.role),
    };
    return hasPermission(resolved, 'chat') ? resolved : null;
  }

  const fallback: AuthUser = {
    ...decoded,
    permissions: normalizePermissions(decoded.permissions, decoded.role),
  };
  return hasPermission(fallback, 'chat') ? fallback : null;
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastPresence(): void {
  const allPresence: ChatPresenceUser[] = [];
  for (const client of clients.values()) {
    allPresence.push({
      clientId: client.clientId,
      senderType: client.senderType,
      name: client.name,
      role: client.role,
      roomId: client.roomId,
    });
  }

  for (const client of clients.values()) {
    const visibleUsers = client.authUser
      ? allPresence
      : allPresence.filter((u) => u.roomId !== 'staff-lounge');
    sendJson(client.ws, {
      type: 'chat:presence',
      users: visibleUsers,
    });
  }
}

export function broadcastChatMessage(message: ChatMessage): void {
  for (const client of clients.values()) {
    if (!isRoomAllowed(message.room_id, client.authUser)) continue;
    sendJson(client.ws, {
      type: 'chat:message',
      message,
    });
  }
}

export function broadcastChatDelete(messageId: number, roomId: ChatRoomId): void {
  for (const client of clients.values()) {
    if (!isRoomAllowed(roomId, client.authUser)) continue;
    sendJson(client.ws, {
      type: 'chat:deleted',
      id: messageId,
      room_id: roomId,
    });
  }
}

export function attachChatWebSocketServer(httpServer: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    try {
      const parsed = new URL(req.url || '/', 'http://localhost');
      if (parsed.pathname !== '/ws/chat') {
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, parsed);
      });
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (ws: WebSocket, _req: http.IncomingMessage, parsedUrl?: URL) => {
    const token = parsedUrl?.searchParams.get('token') ?? null;
    const staffUser = resolveLiveStaffUser(token);
    const requestedRoom = (parsedUrl?.searchParams.get('room') || 'parents-desk') as ChatRoomId;
    const initialRoom: ChatRoomId = isRoomAllowed(requestedRoom, staffUser) ? requestedRoom : 'parents-desk';

    const roleLabelMap: Record<UserRole, string> = {
      admin: 'Headteacher / Admin',
      director: 'School Director',
      bursar: 'School Bursar',
      teacher: 'Class Teacher',
    };

    const client: ConnectedClient = {
      ws,
      clientId: crypto.randomUUID(),
      senderType: staffUser ? 'staff' : 'parent',
      authUser: staffUser,
      name: staffUser ? staffUser.full_name : parsedUrl?.searchParams.get('name')?.trim().slice(0, 60) || 'Parent / Visitor',
      role: staffUser ? roleLabelMap[staffUser.role] : 'Parent / Guardian',
      phone: parsedUrl?.searchParams.get('phone')?.trim().slice(0, 25) || '',
      studentRef: parsedUrl?.searchParams.get('studentRef')?.trim().slice(0, 60) || '',
      roomId: initialRoom,
    };

    clients.set(ws, client);

    // Send initial message backlog for authorized room
    const db = getDb();
    const history = db
      .prepare(
        `SELECT id, room_id, sender_type, sender_user_id, sender_name, sender_role, sender_phone, student_ref, message, created_at
         FROM chat_messages
         WHERE room_id = ?
         ORDER BY id DESC
         LIMIT 80`
      )
      .all(client.roomId) as unknown as ChatMessage[];

    sendJson(ws, {
      type: 'chat:init',
      clientId: client.clientId,
      roomId: client.roomId,
      messages: history.reverse(),
    });
    broadcastPresence();

    ws.on('message', (rawData) => {
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
        const payload = JSON.parse(text) as Record<string, unknown>;
        const eventType = String(payload.type || '');

        if (eventType === 'chat:join') {
          const nextRoom = String(payload.roomId || 'parents-desk') as ChatRoomId;
          if (!isRoomAllowed(nextRoom, client.authUser)) {
            sendJson(ws, { type: 'chat:error', error: 'You do not have permission to access this room.' });
            return;
          }
          if (!client.authUser) {
            const pName = typeof payload.name === 'string' ? payload.name.trim().slice(0, 60) : '';
            const pPhone = typeof payload.phone === 'string' ? payload.phone.trim().slice(0, 25) : '';
            const pRef = typeof payload.studentRef === 'string' ? payload.studentRef.trim().slice(0, 60) : '';
            if (pName.length >= 2) client.name = pName;
            client.phone = pPhone;
            client.studentRef = pRef;
          }
          client.roomId = nextRoom;

          const roomHistory = db
            .prepare(
              `SELECT id, room_id, sender_type, sender_user_id, sender_name, sender_role, sender_phone, student_ref, message, created_at
               FROM chat_messages
               WHERE room_id = ?
               ORDER BY id DESC
               LIMIT 80`
            )
            .all(nextRoom) as unknown as ChatMessage[];

          sendJson(ws, {
            type: 'chat:history',
            roomId: nextRoom,
            messages: roomHistory.reverse(),
          });
          broadcastPresence();
          return;
        }

        if (eventType === 'chat:typing') {
          const targetRoom = String(payload.roomId || client.roomId) as ChatRoomId;
          if (!isRoomAllowed(targetRoom, client.authUser)) return;
          for (const other of clients.values()) {
            if (other.ws !== ws && other.roomId === targetRoom && isRoomAllowed(targetRoom, other.authUser)) {
              sendJson(other.ws, {
                type: 'chat:typing',
                roomId: targetRoom,
                clientId: client.clientId,
                name: client.name,
                isTyping: Boolean(payload.isTyping),
              });
            }
          }
          return;
        }

        if (eventType === 'chat:send') {
          const targetRoom = String(payload.roomId || client.roomId) as ChatRoomId;
          if (!isRoomAllowed(targetRoom, client.authUser)) {
            sendJson(ws, { type: 'chat:error', error: 'You are not permitted to post in this channel.' });
            return;
          }

          const messageBody = typeof payload.message === 'string' ? payload.message.trim().slice(0, 1000) : '';
          if (!messageBody) {
            sendJson(ws, { type: 'chat:error', error: 'Message cannot be empty.' });
            return;
          }

          if (!client.authUser) {
            const pName = typeof payload.senderName === 'string' ? payload.senderName.trim().slice(0, 60) : client.name;
            if (pName.length < 2 || pName === 'Parent / Visitor') {
              sendJson(ws, { type: 'chat:error', error: 'Please enter your name before sending a chat message.' });
              return;
            }
            client.name = pName;
            if (typeof payload.senderPhone === 'string') {
              client.phone = payload.senderPhone.trim().slice(0, 25);
            }
            if (typeof payload.studentRef === 'string') {
              client.studentRef = payload.studentRef.trim().slice(0, 60);
            }
          }

          const result = db
            .prepare(
              `INSERT INTO chat_messages (
                 room_id, sender_type, sender_user_id, sender_name, sender_role, sender_phone, student_ref, message
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .run(
              targetRoom,
              client.senderType,
              client.authUser?.id || null,
              client.name,
              client.role,
              client.phone,
              client.studentRef,
              messageBody
            );

          const saved = db
            .prepare('SELECT * FROM chat_messages WHERE id = ?')
            .get(Number(result.lastInsertRowid)) as unknown as ChatMessage;

          broadcastChatMessage(saved);
        }
      } catch {
        sendJson(ws, { type: 'chat:error', error: 'Invalid chat message payload.' });
      }
    });

    ws.on('close', () => {
      clients.delete(ws);
      broadcastPresence();
    });

    ws.on('error', () => {
      clients.delete(ws);
      broadcastPresence();
    });
  });

  return wss;
}
