import { Fragment, FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ClipboardList, ImagePlus, MapPin, Send } from 'lucide-react';
import { BackButton } from '@/components/navigation/BackButton';
import { PageTransition } from '@/components/motion/PageTransition';
import { DashboardSkeleton } from '@/components/dashboard/Skeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Avatar } from '@/components/ui/Avatar';
import { Button } from '@/components/ui/Button';
import { LocationMessage } from '@/features/chat/components/LocationMessage';
import { SendLocationModal, type ChatLocationDraft } from '@/features/chat/components/SendLocationModal';
import { TypingDots } from '@/features/chat/components/TypingDots';
import { MaterialChatCard } from '@/features/chat/components/MaterialChatCard';
import { MaterialListPicker } from '@/features/chat/components/MaterialListPicker';
import { chatApi } from '@/features/chat/services/sprint4.api';
import { PreferredRepairTimeBadge } from '@/features/repair/components/PreferredRepairTime';
import { QuotationCard } from '@/features/quotation/components/QuotationCard';
import { mrlChatPreview, parseMrlChat } from '@/lib/mrl-chat';
import { materialRequirementApi, type MaterialRequirementList } from '@/lib/material-requirement-api';
import { getApiErrorMessage } from '@/lib/api';
import { useToastStore } from '@/store/toast.store';
import { mediaUrl } from '@/lib/partner-api';
import { useRoomMessages, useSocket } from '@/providers/SocketProvider';
import { useAuthStore } from '@/store/auth.store';
import { canCreateQuotation, type ChatMessage, type ChatRoom, type Quotation } from '@/types/sprint4';
import { cn } from '@/lib/cn';
import { useI18n } from '@/locales';

function validChatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function sameLocalDay(first: Date, second: Date) {
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  );
}

function formatChatTime(date: Date, locale: string) {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

function formatChatDay(date: Date, now: Date, locale: string, t: (path: string) => string) {
  if (sameLocalDay(date, now)) return t('chat.today');
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return t('chat.yesterday');
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
  }).format(date);
}

function formatConversationTime(value: string, now: Date, locale: string, t: (path: string) => string) {
  const date = validChatDate(value);
  if (!date) return '';
  if (sameLocalDay(date, now)) return formatChatTime(date, locale);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return t('chat.yesterday');
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' as const } : {}),
  }).format(date);
}

function chatThreadKey(room: ChatRoom, userId: string) {
  const peerId = String(room.customerId) === String(userId) ? room.contractorId : room.customerId;
  const roomKind = room.roomKind || (room.storeId ? 'CUSTOMER_MATERIAL_STORE' : 'CUSTOMER_CONTRACTOR');
  return roomKind === 'CUSTOMER_MATERIAL_STORE'
    ? `store:${String(room.storeId || peerId)}`
    : `peer:${String(peerId)}`;
}

export function ChatPage() {
  const { t, te, locale } = useI18n();
  const { roomId } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { socket, onlineIds } = useSocket();
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [locationOpen, setLocationOpen] = useState(false);
  const [sendingLocation, setSendingLocation] = useState(false);
  const [typingName, setTypingName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mrl, setMrl] = useState<MaterialRequirementList | null>(null);
  const [mrlById, setMrlById] = useState<Record<string, MaterialRequirementList>>({});
  const [mrlBusy, setMrlBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const mrlQuery = search.get('mrl') || '';
  const toast = useToastStore((s) => s.push);
  const scroller = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const sendingText = useRef(false);
  const sendingFile = useRef(false);
  const sendingMrl = useRef(false);

  const translateChatPreview = (preview: string) => {
    const previewKeys: Record<string, string> = {
      'Repair request opened': 'chat.requestOpenedPreview',
      'Sent a quotation': 'chat.quotePreview',
      'Sent a photo': 'chat.photoPreview',
      'Sent a video': 'chat.videoPreview',
      'Shared a location': 'chat.locationSharedPreview',
      'Material quote request': 'chat.materialQuoteRequestPreview',
      'Material list': 'chat.materialListPreview',
      'Material quote': 'chat.materialQuotePreview',
      'Material quote confirmed': 'chat.materialQuoteConfirmedPreview',
      'Material quote rejected': 'chat.materialQuoteRejectedPreview',
    };
    const key = previewKeys[preview];
    return key ? t(key) : preview;
  };

  const isCustomer = user?.role === 'CUSTOMER';
  const chatBase =
    user?.role === 'MATERIAL_STORE_OWNER' ? '/store/chat' : isCustomer ? '/customer/chat' : '/contractor/chat';
  const [trackId, setTrackId] = useState(roomId);
  if (trackId !== roomId) {
    setTrackId(roomId);
    setLoading(true);
    setError(null);
    if (!roomId) {
      setRoom(null);
      setMessages([]);
    }
  }

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const listRes = await chatApi.rooms();
        if (cancelled) return;
        setRooms(listRes.data.data);
        if (!roomId) {
          setRoom(null);
          setMessages([]);
          return;
        }
        const [r, m] = await Promise.all([chatApi.room(roomId), chatApi.messages(roomId, 50, true)]);
        if (cancelled) return;
        setRoom(r.data.data);
        setMessages(m.data.data);
      } catch (err) {
        if (!cancelled) setError(te(getApiErrorMessage(err)));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  const isStoreRoom = room?.roomKind === 'CUSTOMER_MATERIAL_STORE';

  useEffect(() => {
    const fromMessages = [...new Set(messages.map((msg) => parseMrlChat(msg.content)?.listId).filter(Boolean))] as string[];
    const listId = mrlQuery || fromMessages[0] || '';
    if (room && !isStoreRoom) {
      setMrl(null);
      return;
    }
    const ids = [...new Set([mrlQuery, ...fromMessages].filter(Boolean))];
    if (!ids.length) {
      setMrl(null);
      return;
    }
    let ignore = false;
    Promise.all(ids.map((id) => materialRequirementApi.get(id).then((res) => res.data.data).catch(() => null)))
      .then((rows) => {
        if (ignore) return;
        const next: Record<string, MaterialRequirementList> = {};
        for (const row of rows) {
          if (row?.id) next[row.id] = row;
        }
        setMrlById((prev) => ({ ...prev, ...next }));
        setMrl(next[listId] || rows.find(Boolean) || null);
      });
    return () => {
      ignore = true;
    };
  }, [isStoreRoom, mrlQuery, messages, room]);

  const visibleRooms = useMemo(() => {
    const ordered = [...rooms].sort(
      (a, b) => (Date.parse(b.lastMessageAt || '') || 0) - (Date.parse(a.lastMessageAt || '') || 0)
    );
    const seen = new Set<string>();
    return ordered.filter((item) => {
      const key = chatThreadKey(item, String(user?.id || ''));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [rooms, user?.id]);

  const activeThreadKey = room && user ? chatThreadKey(room, String(user.id)) : '';
  const conversationRoomIds = useMemo(() => {
    if (!room || !user) return roomId ? [roomId] : [];
    const key = chatThreadKey(room, String(user.id));
    const ids = rooms
      .filter((item) => chatThreadKey(item, String(user.id)) === key)
      .map((item) => String(item.id));
    if (roomId && !ids.includes(String(roomId))) ids.push(String(roomId));
    return [...new Set(ids)];
  }, [room, rooms, user?.id, roomId]);
  const roomById = useMemo(() => new Map(rooms.map((item) => [String(item.id), item])), [rooms]);

  useRoomMessages(conversationRoomIds, (msg) => {
    setMessages((prev) => {
      if (prev.some((p) => p.id === msg.id)) return prev;
      if (
        msg.quotationId &&
        prev.some((p) => p.type === 'QUOTATION' && String(p.quotationId) === String(msg.quotationId))
      ) {
        return prev;
      }
      return [...prev, msg];
    });
  });

  useEffect(() => {
    if (!socket) return;
    const previewOf = (msg: ChatMessage) => {
      if (msg.type === 'QUOTATION') return t('chat.quotePreview');
      if (msg.type === 'IMAGE') return t('chat.photoPreview');
      if (msg.type === 'VIDEO') return t('chat.videoPreview');
      if (msg.type === 'LOCATION') return msg.location?.label || msg.location?.address || t('chat.sendLocation');
      return translateChatPreview(mrlChatPreview(msg.content));
    };
    const onReceive = (msg: ChatMessage) => {
      setRooms((prev) =>
        prev.map((item) =>
          String(item.id) === String(msg.roomId)
            ? { ...item, lastMessage: previewOf(msg), lastMessageAt: msg.createdAt }
            : item
        )
      );
    };
    const onQuote = (quote: Quotation) => {
      if (!quote?.id) return;
      setMessages((prev) =>
        prev.map((msg) =>
          String(msg.quotationId) === String(quote.id) || String(msg.quotation?.id) === String(quote.id)
            ? { ...msg, quotation: quote }
            : msg
        )
      );
    };
    const onMrl = (list: MaterialRequirementList) => {
      if (!list?.id) return;
      setMrlById((prev) => ({ ...prev, [list.id]: list }));
      setMrl((prev) => (prev && prev.id === list.id ? list : prev));
    };
    socket.on('receive_message', onReceive);
    socket.on('quotation:new', onQuote);
    socket.on('mrl:update', onMrl);
    return () => {
      socket.off('receive_message', onReceive);
      socket.off('quotation:new', onQuote);
      socket.off('mrl:update', onMrl);
    };
  }, [socket, t]);

  useEffect(() => {
    if (!socket || !roomId) return;
    const onTyping = (p: { roomId: string; userId: string; name: string; isTyping: boolean }) => {
      if (!conversationRoomIds.includes(String(p.roomId)) || p.userId === user?.id) return;
      setTypingName(p.isTyping ? p.name : null);
    };
    socket.on('typing', onTyping);
    return () => {
      socket.off('typing', onTyping);
    };
  }, [socket, conversationRoomIds, user?.id]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [messages.length, typingName]);

  const other = useMemo(() => {
    if (!room || !user) return null;
    return isCustomer ? room.contractor : room.customer;
  }, [room, user, isCustomer]);

  const otherOnline = other
    ? onlineIds.has(String(other.id)) ||
      (isCustomer ? room?.contractorOnline : room?.customerOnline)
    : false;

  const emitTyping = (isTyping: boolean) => {
    if (!socket || !conversationRoomIds.length) return;
    conversationRoomIds.forEach((activeRoomId) => socket.emit('typing', { roomId: activeRoomId, isTyping }));
  };

  const sendText = async () => {
    const content = text.trim();
    if (!content || !roomId || sendingText.current) return;
    sendingText.current = true;
    setText('');
    emitTyping(false);
    try {
      const { data } = await chatApi.send(roomId, content);
      setMessages((prev) => (prev.some((p) => p.id === data.data.id) ? prev : [...prev, data.data]));
    } catch (err) {
      setText(content);
      setError(te(getApiErrorMessage(err)));
    } finally {
      sendingText.current = false;
    }
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendText();
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendText();
    } else {
      emitTyping(true);
      if (typingTimer.current) window.clearTimeout(typingTimer.current);
      typingTimer.current = window.setTimeout(() => emitTyping(false), 1200);
    }
  };

  const sendLocation = async (location: ChatLocationDraft) => {
    if (!roomId || sendingLocation) return;
    setSendingLocation(true);
    try {
      const { data } = await chatApi.sendLocation(roomId, location);
      setMessages((prev) => (prev.some((item) => item.id === data.data.id) ? prev : [...prev, data.data]));
      setLocationOpen(false);
    } catch (err) {
      setError(te(getApiErrorMessage(err)));
    } finally {
      setSendingLocation(false);
    }
  };

  const onFile = async (file?: File) => {
    if (!file || !roomId || sendingFile.current) return;
    sendingFile.current = true;
    try {
      const { data } = await chatApi.media(roomId, file);
      setMessages((prev) => (prev.some((item) => item.id === data.data.id) ? prev : [...prev, data.data]));
    } catch (err) {
      setError(te(getApiErrorMessage(err)));
    } finally {
      sendingFile.current = false;
    }
  };

  const reloadMessages = async () => {
    if (!roomId) return;
    const m = await chatApi.messages(roomId, 50, true);
    setMessages(m.data.data);
  };

  const rememberList = (next: MaterialRequirementList) => {
    setMrl(next);
    setMrlById((prev) => ({ ...prev, [next.id]: next }));
  };

  const sendMrlRequest = async (listId?: string) => {
    const targetId = listId || mrl?.id;
    if (!targetId || !room?.storeId || sendingMrl.current) return;
    sendingMrl.current = true;
    setMrlBusy(true);
    try {
      const res = await materialRequirementApi.send(targetId, room.storeId);
      rememberList(res.data.data);
      setPickerOpen(false);
      await reloadMessages();
    } catch (err) {
      toast({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      sendingMrl.current = false;
      setMrlBusy(false);
    }
  };

  if (loading) return <DashboardSkeleton />;
  if (error) {
    return <ErrorState body={error} onRetry={() => window.location.reload()} />;
  }
  if (roomId && (!room || !other)) {
    return <ErrorState body={t('errors.api.Chat room not found')} onRetry={() => window.location.reload()} />;
  }

  const now = new Date();

  return (
    <PageTransition>
      <div className="flex h-[calc(100vh-7.5rem)] min-h-[28rem] overflow-hidden rounded-[22px] border border-navy-800/8 bg-paper-50 shadow-card">
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-r border-navy-800/8 bg-white md:block">
          <p className="px-4 py-4 font-display text-lg text-navy-800">{t('chat.conversations')}</p>
          {rooms.length === 0 ? (
            <p className="px-4 pb-4 text-sm text-ink-400">{t('chat.emptyInbox')}</p>
          ) : (
          visibleRooms.map((item) => {
            const peer = item.otherUser;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(`${chatBase}/${item.id}`)}
                className={cn(
                  'flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-paper-100',
                  chatThreadKey(item, String(user?.id || '')) === activeThreadKey && 'bg-copper-50'
                )}
              >
                <Avatar name={peer?.name || t('chat.crewFallback')} src={peer?.avatar} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-navy-800">
                      {peer?.name || t('chat.crewFallback')}
                    </span>
                    {validChatDate(item.lastMessageAt) ? (
                      <time className="shrink-0 text-[10px] text-ink-400" dateTime={item.lastMessageAt}>
                        {formatConversationTime(item.lastMessageAt, now, locale, t)}
                      </time>
                    ) : null}
                  </span>
                  <span className="block truncate text-xs text-ink-400">
                    {translateChatPreview(item.lastMessage)}
                  </span>
                </span>
              </button>
            );
          })
          )}
        </aside>

        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center justify-between border-b border-navy-800/8 bg-white px-5 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <BackButton
                fallback={
                  user?.role === 'CONTRACTOR'
                    ? '/contractor/requests'
                    : user?.role === 'MATERIAL_STORE_OWNER'
                      ? '/store/chat'
                      : '/customer/chat'
                }
                className="mb-0 md:hidden"
              />
              {other ? <Avatar name={other.name} src={other.avatar} /> : null}
              <div>
                <p className="font-display text-lg text-navy-800">{other?.name || t('chat.conversations')}</p>
                <p className="text-xs text-ink-400">
                  <span
                    className={cn(
                      'mr-1 inline-block h-2 w-2 rounded-full',
                      otherOnline ? 'bg-emerald-500' : 'bg-ink-200'
                    )}
                  />
                  {other ? (otherOnline ? t('chat.online') : t('chat.offline')) : t('chat.pickConversation')}
                  {isStoreRoom ? ` · ${t('chat.storeChat')}` : room?.request?.title ? ` · ${room.request.title}` : ''}
                </p>
              </div>
            </div>
            {user?.role === 'CONTRACTOR' && !isStoreRoom && canCreateQuotation(room?.request?.status) ? (
              <Button asChild size="sm" variant="copper">
                <Link to={`/contractor/quotation/create/${room.requestId}`}>{t('chat.createQuote')}</Link>
              </Button>
            ) : null}
          </header>

          <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
            {!room ? (
              <p className="px-2 py-10 text-center text-sm text-ink-400">{t('chat.pickConversation')}</p>
            ) : null}
            {room?.request?.images?.[0] ? (
              <div className="mx-auto max-w-md rounded-2xl bg-white p-3 text-center shadow-card">
                <p className="text-xs uppercase tracking-[0.16em] text-copper-600">{t('chat.sitePhotos')}</p>
                <img
                  src={mediaUrl(room.request.images[0])}
                  alt=""
                  className="mt-2 h-40 w-full rounded-xl object-cover"
                />
                <p className="mt-2 text-sm text-ink-600">{room.request.description}</p>
                <div className="mt-2 flex justify-center">
                  <PreferredRepairTimeBadge item={room.request} />
                </div>
              </div>
            ) : null}
            {isCustomer && isStoreRoom && mrl?.status === 'DRAFT' && mrlQuery ? (
              <div className="flex justify-end">
                <MaterialChatCard
                  payload={{
                    kind: 'MRL_REQUEST',
                    listId: mrl.id,
                    requestCode: mrl.requestCode,
                    requestId: mrl.requestId,
                    title: mrl.title || mrl.requestTitle,
                    address: mrl.siteAddress,
                    items: mrl.items,
                  }}
                  role={user?.role}
                  listStatus={mrl.status}
                  busy={mrlBusy}
                  onSendRequest={() => void sendMrlRequest()}
                />
              </div>
            ) : null}
            {messages.map((msg, index) => {
              const mine = String(msg.senderId) === String(user?.id);
              const sourceRoom = roomById.get(String(msg.roomId));
              const sourceRequestTitle =
                sourceRoom && String(sourceRoom.id) !== String(room?.id) ? sourceRoom.request?.title : '';
              const sentAt = validChatDate(msg.createdAt);
              const previousSentAt = index > 0 ? validChatDate(messages[index - 1].createdAt) : null;
              const showDay = sentAt && (!previousSentAt || !sameLocalDay(sentAt, previousSentAt));
              const parsed = parseMrlChat(msg.content);
              const live = parsed?.listId ? mrlById[parsed.listId] : null;
              const mrlPayload = parsed
                ? {
                    ...parsed,
                    requestCode: parsed.requestCode || live?.requestCode,
                    title: parsed.title || live?.title || live?.requestTitle,
                    address: parsed.address || live?.siteAddress,
                    status: parsed.status || live?.status,
                    items: parsed.items?.length ? parsed.items : live?.items,
                  }
                : null;
              return (
                <Fragment key={msg.id}>
                  {showDay && sentAt ? (
                    <div role="separator" aria-label={formatChatDay(sentAt, now, locale, t)} className="flex justify-center py-3">
                      <time dateTime={msg.createdAt} className="text-xs text-ink-400">
                        {formatChatDay(sentAt, now, locale, t)}
                      </time>
                    </div>
                  ) : null}
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}
                  >
                    {sourceRequestTitle ? (
                      <p className={cn('mb-1 max-w-[75%] text-[10px] text-ink-400', mine ? 'text-right' : 'text-left')}>
                        {t('chat.messageForRequest', { title: sourceRequestTitle })}
                      </p>
                    ) : null}
                    {msg.type === 'LOCATION' && msg.location ? (
                      <LocationMessage location={msg.location} />
                    ) : msg.type === 'QUOTATION' && msg.quotation ? (
                      <div className="w-full max-w-sm">
                        <QuotationCard
                          quote={msg.quotation}
                          compact
                          href={
                            isCustomer
                              ? `/customer/quotation/${msg.quotation.id}`
                              : `/contractor/quotation/create/${msg.quotation.requestId}`
                          }
                        />
                      </div>
                    ) : mrlPayload ? (
                      <MaterialChatCard
                        payload={mrlPayload}
                        role={user?.role}
                        listStatus={live?.status || mrlPayload.status || mrl?.status}
                        busy={mrlBusy}
                      />
                    ) : (
                      <div
                        className={cn(
                          'max-w-[75%] rounded-3xl px-4 py-2.5 text-sm shadow-card',
                          mine ? 'rounded-br-md bg-navy-800 text-white' : 'rounded-bl-md bg-white text-ink-800'
                        )}
                      >
                        {msg.type === 'IMAGE' ? (
                          <img src={mediaUrl(msg.content)} alt="" loading="lazy" decoding="async" className="max-h-56 rounded-2xl" />
                        ) : msg.type === 'VIDEO' ? (
                          <video src={mediaUrl(msg.content)} controls className="max-h-56 rounded-2xl" />
                        ) : (
                          msg.content
                        )}
                      </div>
                    )}
                    {sentAt ? (
                      <time
                        dateTime={msg.createdAt}
                        className={cn('mt-1 px-1 text-[11px] leading-4 text-ink-400', mine ? 'self-end' : 'self-start')}
                      >
                        {formatChatTime(sentAt, locale)}
                      </time>
                    ) : null}
                  </motion.div>
                </Fragment>
              );
            })}
            {typingName ? <TypingDots name={typingName} /> : null}
          </div>

          <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-navy-800/8 bg-white p-3">
            {!room ? (
              <p className="w-full py-2 text-center text-sm text-ink-400">{t('chat.pickConversation')}</p>
            ) : (
            <>
            <button
              type="button"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-paper-100 px-3 text-sm font-semibold text-navy-800"
              onClick={() => setLocationOpen(true)}
            >
              <MapPin className="h-4 w-4" /> {t('chat.sendLocation')}
            </button>
            {isCustomer && isStoreRoom ? (
              <button
                type="button"
                className="inline-flex h-11 items-center gap-2 rounded-full bg-paper-100 px-3 text-sm font-semibold text-navy-800"
                onClick={() => setPickerOpen(true)}
              >
                <ClipboardList className="h-4 w-4" /> {t('mrl.savedLists')}
              </button>
            ) : null}
            <label className="grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-paper-100 text-navy-800">
              <ImagePlus className="h-4 w-4" />
              <input
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKey}
              rows={1}
              placeholder={isStoreRoom ? t('chat.storePlaceholder') : t('chat.placeholder')}
              className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-navy-800/10 px-4 py-2.5 text-sm outline-none focus:ring-4 focus:ring-navy-500/10"
            />
            <Button type="submit" size="icon" disabled={!text.trim()} aria-label={t('chat.sendMessage')}>
              <Send className="h-4 w-4" />
            </Button>
            </>
            )}
          </form>
          <SendLocationModal
            open={locationOpen}
            busy={sendingLocation}
            onOpenChange={setLocationOpen}
            onSend={(location) => void sendLocation(location)}
          />
          <MaterialListPicker
            open={pickerOpen}
            busy={mrlBusy}
            onClose={() => setPickerOpen(false)}
            onSend={(list) => void sendMrlRequest(list.id)}
          />
        </section>
      </div>
    </PageTransition>
  );
}
