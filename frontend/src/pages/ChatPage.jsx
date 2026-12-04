import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, FileText, Hash, Paperclip, Send, Users, Volume2, VolumeX } from 'lucide-react';
import { chatApi, uploadApi, usersApi } from '../services/endpoints';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { extractErrorMessage } from '../services/api';
import { formatRelativeTime, getInitials, isSafeHttpUrl } from '../utils/formatters';

const DEFAULT_CHANNELS = [
  { id: 'campus-general', name: 'Campus Helpdesk', description: 'General student & staff coordination' },
  { id: 'lost-found-desk', name: 'Lost & Found Desk', description: 'Item verification and handover' },
  { id: 'volunteer-hub', name: 'Volunteer Coordination', description: 'Event shifts & logistics' },
];

export const ChatPage = () => {
  const { user } = useAuth();
  const { socket, onlineUsers, incomingMessage, connected, lastDomainEvent } = useSocket();

  const [activeRoom, setActiveRoom] = useState({
    id: 'campus-general',
    name: 'Campus Helpdesk',
    subtitle: 'General student & staff coordination',
  });
  const [directory, setDirectory] = useState([]);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [typingUser, setTypingUser] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [chatError, setChatError] = useState('');
  const fileInputRef = useRef(null);
  const messagesEndRef = useRef(null);

  const isModerator = user?.role === 'staff' || user?.role === 'admin';
  const isCampusChannel = !activeRoom.recipientId;
  const isUserMuted =
    Boolean(user?.chatMutedUntil) && new Date(user?.chatMutedUntil).getTime() > Date.now();
  const isCampusChannelBlocked = Boolean(isCampusChannel && (user?.chatBanned || isUserMuted));

  const loadDirectory = useCallback(() => {
    usersApi
      .directory()
      .then(({ data }) => setDirectory(data.users))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDirectory();
  }, [loadDirectory]);

  useEffect(() => {
    if (lastDomainEvent?.type === 'user:updated') {
      loadDirectory();
    }
    if (lastDomainEvent?.type !== 'user:deleted') return;
    loadDirectory();
    const deletedId = lastDomainEvent.payload?.userId;
    if (deletedId && activeRoom.recipientId === deletedId) {
      setActiveRoom({
        id: DEFAULT_CHANNELS[0].id,
        name: DEFAULT_CHANNELS[0].name,
        subtitle: DEFAULT_CHANNELS[0].description,
      });
    }
  }, [lastDomainEvent, loadDirectory, activeRoom.recipientId]);

  const loadMessages = useCallback(async (roomId) => {
    try {
      const { data } = await chatApi.getMessages(roomId);
      setMessages(data.messages);
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    setChatError('');
    loadMessages(activeRoom.id);
    if (socket) {
      socket.emit('chat:join', activeRoom.id);
    }
    return () => {
      if (socket) socket.emit('chat:leave', activeRoom.id);
    };
  }, [activeRoom.id, loadMessages, socket]);

  useEffect(() => {
    if (!incomingMessage || incomingMessage.roomId !== activeRoom.id) return;
    setMessages((prev) => {
      if (prev.some((m) => m._id === incomingMessage._id)) return prev;
      return [...prev, incomingMessage];
    });
  }, [incomingMessage, activeRoom.id]);

  useEffect(() => {
    if (!socket) return;
    function onTyping(payload) {
      if (payload.roomId === activeRoom.id && payload.userId !== user?.id) {
        setTypingUser(payload.isTyping ? `${payload.userName} is typing...` : '');
      }
    }
    socket.on('chat:typing', onTyping);
    return () => {
      socket.off('chat:typing', onTyping);
    };
  }, [socket, activeRoom.id, user?.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  function openDirectMessage(peer) {
    if (!user) return;
    const sorted = [user.id, peer.id].sort();
    setActiveRoom({
      id: `dm:${sorted[0]}:${sorted[1]}`,
      name: peer.name,
      subtitle: `${peer.role} · ${peer.department}`,
      recipientId: peer.id,
    });
  }

  async function handleSend(e) {
    e.preventDefault();
    if (!draft.trim() || sending || isCampusChannelBlocked) return;
    setChatError('');
    setSending(true);
    const content = draft.trim();
    setDraft('');
    socket?.emit('chat:typing', { roomId: activeRoom.id, isTyping: false });

    try {
      const { data } = await chatApi.sendMessage({
        roomId: activeRoom.id,
        content,
        recipientId: activeRoom.recipientId,
      });
      setMessages((prev) => {
        if (prev.some((m) => m._id === data.message._id)) return prev;
        return [...prev, data.message];
      });
    } catch (err) {
      setDraft(content);
      setChatError(extractErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  async function handleAttachment(e) {
    const file = e.target.files?.[0];
    if (!file || isCampusChannelBlocked) return;
    setChatError('');
    setUploading(true);
    try {
      const { data: uploaded } = await uploadApi.uploadFile(file);
      const { data } = await chatApi.sendMessage({
        roomId: activeRoom.id,
        content: draft.trim() || `Shared ${uploaded.originalName}`,
        recipientId: activeRoom.recipientId,
        attachmentUrl: uploaded.url,
        attachmentType: uploaded.attachmentType,
        attachmentName: uploaded.originalName,
      });
      setDraft('');
      setMessages((prev) => {
        if (prev.some((m) => m._id === data.message._id)) return prev;
        return [...prev, data.message];
      });
    } catch (err) {
      setChatError(extractErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleModeratePeer(e, peer, mode) {
    e.stopPropagation();
    setChatError('');
    try {
      await usersApi.moderateChat(peer.id, {
        mode,
        durationMinutes: mode === 'mute' ? 60 : undefined,
      });
      loadDirectory();
    } catch (err) {
      setChatError(extractErrorMessage(err));
    }
  }

  return (
    <div className="bg-white rounded-xl border border-[#E8E8E8] overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[620px]">
      {/* Left Sidebar: Channels & Direct Messages */}
      <div className="md:col-span-4 xl:col-span-3 border-b md:border-b-0 md:border-r border-[#E8E8E8] flex flex-col">
        <div className="p-4 border-b border-[#F4F5F7] flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-[#191919]">Campus Messaging</h2>
            <p className="text-[11px] text-[#878787]">
              {connected ? 'Real-time Socket.io connected' : 'Reconnecting...'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#299D91] tabular-nums">
            <Users className="w-3.5 h-3.5" />
            {onlineUsers.length}
          </span>
        </div>

        <div className="p-3 space-y-5 overflow-y-auto flex-1">
          <div>
            <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#878787] mb-2">
              Channels
            </p>
            <div className="space-y-1">
              {DEFAULT_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    setActiveRoom({ id: ch.id, name: ch.name, subtitle: ch.description })
                  }
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                    activeRoom.id === ch.id
                      ? 'bg-[#299D91]/10 text-[#1E7E74]'
                      : 'text-[#525256] hover:bg-[#F4F5F7]'
                  }`}
                >
                  <Hash className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold truncate">{ch.name}</p>
                    <p className="text-[11px] text-[#878787] truncate">{ch.description}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-[#878787] mb-2">
              Direct Messages
            </p>
            <div className="space-y-1">
              {directory.length === 0 ? (
                <p className="px-3 py-2 text-xs text-[#878787]">No other campus members yet.</p>
              ) : (
                directory.map((peer) => {
                  const isOnline = onlineUsers.some((u) => u.id === peer.id);
                  const dmRoom = user ? `dm:${[user.id, peer.id].sort().join(':')}` : '';
                  const peerMuted =
                    Boolean(peer.chatMutedUntil) &&
                    new Date(peer.chatMutedUntil).getTime() > Date.now();
                  const canModeratePeer =
                    isModerator &&
                    peer.role !== 'admin' &&
                    (user?.role === 'admin' || peer.role === 'student');

                  return (
                    <div
                      key={peer.id}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg transition-colors ${
                        activeRoom.id === dmRoom
                          ? 'bg-[#299D91]/10 text-[#1E7E74]'
                          : 'text-[#525256] hover:bg-[#F4F5F7]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => openDirectMessage(peer)}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <div className="relative shrink-0">
                          <div className="w-8 h-8 rounded-full bg-[#191919] text-white text-[11px] font-bold flex items-center justify-center">
                            {getInitials(peer.name)}
                          </div>
                          {isOnline && (
                            <span
                              title="Online now"
                              className="w-2.5 h-2.5 rounded-full bg-[#299D91] border-2 border-white absolute -bottom-0.5 -right-0.5"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#191919] truncate">{peer.name}</p>
                          <p className="text-[11px] text-[#878787] capitalize truncate">
                            {peer.role}
                            {peer.chatBanned ? ' · Banned' : peerMuted ? ' · Muted' : ''}
                          </p>
                        </div>
                      </button>

                      {canModeratePeer && (
                        <div className="flex items-center gap-1 shrink-0">
                          {peer.chatBanned || peerMuted ? (
                            <button
                              type="button"
                              onClick={(e) => handleModeratePeer(e, peer, 'active')}
                              title="Restore chat access"
                              className="p-1 rounded text-[#299D91] hover:bg-white cursor-pointer"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={(e) => handleModeratePeer(e, peer, 'mute')}
                                title="Mute 1h in campus chat"
                                className="p-1 rounded text-[#878787] hover:text-[#D97706] hover:bg-white cursor-pointer"
                              >
                                <VolumeX className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => handleModeratePeer(e, peer, 'ban')}
                                title="Ban from campus channels"
                                className="p-1 rounded text-[#878787] hover:text-[#DC2626] hover:bg-white cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right Thread Pane */}
      <div className="md:col-span-8 xl:col-span-9 flex flex-col h-[620px]">
        <div className="px-6 py-4 border-b border-[#E8E8E8] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#191919]">{activeRoom.name}</h3>
            <p className="text-xs text-[#878787]">{activeRoom.subtitle}</p>
          </div>
          {typingUser && <span className="text-xs font-medium text-[#299D91]">{typingUser}</span>}
        </div>

        {isCampusChannelBlocked && (
          <div className="px-5 py-2.5 bg-[#DC2626]/8 border-b border-[#DC2626]/20 text-xs font-medium text-[#DC2626]">
            {user?.chatBanned
              ? 'Your account has been banned from posting in campus-wide channels by a moderator.'
              : `Your account is temporarily muted from campus-wide channels until ${formatRelativeTime(user?.chatMutedUntil)}.`}
          </div>
        )}

        {chatError && (
          <div className="px-5 py-2.5 bg-[#DC2626]/8 border-b border-[#DC2626]/20 text-xs font-medium text-[#DC2626] flex items-center justify-between gap-3">
            <span>{chatError}</span>
            <button
              type="button"
              onClick={() => setChatError('')}
              className="text-[11px] font-bold underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="flex-1 p-5 overflow-y-auto space-y-4 bg-[#F4F5F7]/40">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4">
              <p className="text-sm font-bold text-[#191919]">Start the conversation</p>
              <p className="text-xs text-[#878787] mt-1 max-w-xs">
                Messages sent here are delivered in real time via Socket.io and stored in MongoDB.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.sender?._id === user?.id;
              return (
                <div
                  key={msg._id}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 mb-1 text-[11px] text-[#878787]">
                    <span className="font-semibold text-[#525256]">
                      {isMine ? 'You' : msg.sender?.name}
                    </span>
                    <span>·</span>
                    <span>{formatRelativeTime(msg.createdAt)}</span>
                  </div>

                  <div
                    className={`max-w-[78%] rounded-xl px-4 py-2.5 text-sm leading-relaxed ${
                      isMine
                        ? 'bg-[#299D91] text-white'
                        : 'bg-white border border-[#E8E8E8] text-[#191919]'
                    }`}
                  >
                    {msg.content && <p>{msg.content}</p>}

                    {isSafeHttpUrl(msg.attachmentUrl) && msg.attachmentType === 'image' && (
                      <img
                        src={msg.attachmentUrl}
                        alt={msg.attachmentName || 'Chat image'}
                        referrerPolicy="no-referrer"
                        className="mt-2 rounded-lg max-h-48 object-cover border border-black/10"
                      />
                    )}

                    {isSafeHttpUrl(msg.attachmentUrl) && msg.attachmentType === 'pdf' && (
                      <a
                        href={msg.attachmentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className={`mt-2 inline-flex items-center gap-1.5 text-xs font-semibold underline ${
                          isMine ? 'text-white' : 'text-[#299D91]'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>{msg.attachmentName || 'Attachment.pdf'}</span>
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSend} className="p-4 border-t border-[#E8E8E8] bg-white flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
            onChange={handleAttachment}
            className="hidden"
          />
          <button
            type="button"
            disabled={uploading || isCampusChannelBlocked}
            onClick={() => fileInputRef.current?.click()}
            title="Attach image or PDF"
            className="w-10 h-10 rounded-lg border border-[#E8E8E8] hover:border-[#299D91] flex items-center justify-center text-[#525256] cursor-pointer shrink-0 disabled:opacity-50"
          >
            <Paperclip className="w-4 h-4" />
          </button>

          <input
            type="text"
            disabled={isCampusChannelBlocked}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              socket?.emit('chat:typing', {
                roomId: activeRoom.id,
                isTyping: e.target.value.length > 0,
              });
            }}
            placeholder={
              isCampusChannelBlocked
                ? 'Posting disabled on campus channels...'
                : `Message ${activeRoom.name}...`
            }
            className="flex-1 h-10 px-4 rounded-lg border border-[#D0D5DD] text-sm focus:outline-none focus:border-[#299D91] disabled:bg-[#F4F5F7]"
          />

          <button
            type="submit"
            disabled={sending || !draft.trim() || isCampusChannelBlocked}
            className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-[#299D91] hover:bg-[#22857B] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
