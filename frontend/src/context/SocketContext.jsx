import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { notificationsApi } from '../services/endpoints';

const SocketContext = createContext(undefined);

export const SocketProvider = ({ children }) => {
  const { user, token, logout, refreshUser } = useAuth();
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [lastDomainEvent, setLastDomainEvent] = useState(null);
  const [incomingMessage, setIncomingMessage] = useState(null);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await notificationsApi.list();
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // ignore initial fetch error
    }
  }, [user]);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnreadCount(0);
      setOnlineUsers([]);
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setConnected(false);
      return;
    }

    refreshNotifications();

    const configuredSocketUrl = import.meta.env?.VITE_SOCKET_URL;
    const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    const socketUrl =
      configuredSocketUrl &&
      (isLocalHost || !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/i.test(configuredSocketUrl))
        ? configuredSocketUrl
        : window.location.origin;

    const socket = io(socketUrl, {
      auth: token ? { token } : undefined,
      withCredentials: true,
      transports: ['websocket', 'polling'],
    });

    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('auth:revoked', () => {
      void logout();
    });

    socket.on('presence:update', (users) => {
      setOnlineUsers(users);
    });

    socket.on('notification:new', (notif) => {
      setNotifications((prev) => {
        if (prev.some((n) => n._id === notif._id)) return prev;
        return [notif, ...prev];
      });
      setUnreadCount((prev) => prev + 1);
    });

    socket.on('chat:message', (msg) => {
      setIncomingMessage(msg);
    });

    const domainEvents = [
      'lostfound:created',
      'lostfound:updated',
      'lostfound:deleted',
      'complaint:created',
      'complaint:updated',
      'complaint:deleted',
      'volunteer:created',
      'volunteer:updated',
      'volunteer:deleted',
      'user:deleted',
      'user:updated',
      'user:staff-request',
    ];

    for (const evt of domainEvents) {
      socket.on(evt, (payload) => {
        setLastDomainEvent({ type: evt, payload, ts: Date.now() });
        if (evt === 'user:updated' && payload?.id === user.id) {
          void refreshUser();
        }
      });
    }

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [user, token, refreshNotifications, refreshUser, logout]);

  const markRead = useCallback(async (id) => {
    setNotifications((prev) => prev.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    try {
      await notificationsApi.markRead(id);
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await notificationsApi.markAllRead();
    } catch {
      refreshNotifications();
    }
  }, [refreshNotifications]);

  return (
    <SocketContext.Provider
      value={{
        socket: socketRef.current,
        connected,
        onlineUsers,
        notifications,
        unreadCount,
        refreshNotifications,
        markRead,
        markAllRead,
        lastDomainEvent,
        incomingMessage,
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) {
    throw new Error('useSocket must be used inside SocketProvider');
  }
  return ctx;
}
