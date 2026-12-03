import { Fragment, FormEvent, KeyboardEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronDown, ClipboardList, ImagePlus, MapPin, MessageSquare, Search, Send, X } from 'lucide-react';
import { BackButton } from '@/components/navigation/BackButton';
import { PageTransition } from '@/components/motion/PageTransition';
import { ChatSkeleton } from '@/features/chat/components/ChatSkeleton';
import { ErrorState } from '@/components/feedback/ErrorState';
import { Spinner } from '@/components/feedback/Spinner';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { LocationMessage } from '@/features/chat/components/LocationMessage';
import { SendLocationModal, type ChatLocationDraft } from '@/features/chat/components/SendLocationModal';
import { TypingDots } from '@/features/chat/components/TypingDots';
import { MaterialChatCard } from '@/features/chat/components/MaterialChatCard';
import { MaterialListPicker } from '@/features/chat/components/MaterialListPicker';
import { ImageLightbox } from '@/components/ui/ImageLightbox';
import { formatQtyWithUnit } from '@/lib/mrl-display';
import { chatApi, repairApi } from '@/features/chat/services/sprint4.api';
import { orderApi } from '@/features/orders/services/order.api';
import { queryCache, CACHE_TTL } from '@/lib/cache';
import type { OrderDetail } from '@/features/orders/types/order.types';
import { PreferredRepairTimeBadge } from '@/features/repair/components/PreferredRepairTime';
import { QuotationCard } from '@/features/quotation/components/QuotationCard';
import { mrlChatPreview, parseMrlChat } from '@/lib/mrl-chat';
import {
  materialRequirementApi,
  normalizeMaterialRequirementLists,
  type MaterialRequirementList,
} from '@/lib/material-requirement-api';
import { getApiErrorMessage } from '@/lib/api';
import { useToastStore } from '@/store/toast.store';
import { mediaUrl } from '@/lib/partner-api';
import { useRoomMessages, useSocket } from '@/providers/SocketProvider';
import { useAuthStore } from '@/store/auth.store';
import { canCreateQuotation, type ChatMessage, type ChatRoom, type Quotation, type RepairRequest } from '@/types/sprint4';
import { cn } from '@/lib/cn';
import { labeled, useI18n } from '@/locales';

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
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: locale === 'en',
  }).format(date);
}

function formatChatDay(date: Date, now: Date, locale: string, t: (path: string) => string) {
  if (sameLocalDay(date, now)) return t('chat.today');
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return t('chat.yesterday');
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function formatConversationTime(value: string, now: Date, locale: string, t: (path: string) => string) {
  const date = validChatDate(value);
  if (!date) return '';
  if (sameLocalDay(date, now)) return formatChatTime(date, locale);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (sameLocalDay(date, yesterday)) return t('chat.yesterday');
  if (date.getFullYear() === now.getFullYear()) {
    return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
      day: '2-digit',
      month: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function chatThreadKey(room: ChatRoom, userId: string) {
  const peerId = String(room.customerId) === String(userId) ? room.contractorId : room.customerId;
  const roomKind = room.roomKind || (room.storeId ? 'CUSTOMER_MATERIAL_STORE' : 'CUSTOMER_CONTRACTOR');
  return roomKind === 'CUSTOMER_MATERIAL_STORE'
    ? `store:${String(room.storeId || peerId)}`
    : `peer:${String(peerId)}`;
}

function getPartnerRoleLabel(room: ChatRoom, currentRole?: string, t?: (path: string) => string): string {
  const isStore = room.roomKind === 'CUSTOMER_MATERIAL_STORE' || Boolean(room.storeId);
  if (isStore) return t ? t('chat.partnerStore') : 'Cửa hàng vật liệu';
  if (currentRole === 'CONTRACTOR') return t ? t('chat.partnerCustomer') : 'Khách hàng';
  if (currentRole === 'MATERIAL_STORE_OWNER') return t ? t('chat.partnerCustomer') : 'Khách hàng';
  return t ? t('chat.partnerContractor') : 'Đội thợ';
}

export function ChatPage() {
  const { t, te, locale } = useI18n();
  const { roomId } = useParams();
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const { socket, onlineIds } = useSocket();
  const cachedRooms = queryCache.get<ChatRoom[]>('chat-rooms');
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [rooms, setRooms] = useState<ChatRoom[]>(() => cachedRooms || []);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [locationOpen, setLocationOpen] = useState(false);
  const [sendingLocation, setSendingLocation] = useState(false);
  const [typingName, setTypingName] = useState<string | null>(null);
  const [roomsLoading, setRoomsLoading] = useState(() => !cachedRooms);
  const [roomLoading, setRoomLoading] = useState(false);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mrl, setMrl] = useState<MaterialRequirementList | null>(null);
  const [mrlById, setMrlById] = useState<Record<string, MaterialRequirementList>>({});
  const [savedBySourceId, setSavedBySourceId] = useState<Record<string, MaterialRequirementList>>({});
  const [mrlBusy, setMrlBusy] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt?: string } | null>(null);

  // Search & Filter state for Conversation List
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'unread'>('all');

  const mrlQuery = search.get('mrl') || search.get('materialRequestId') || '';
  const repairRequestIdQuery = search.get('repairRequestId') || search.get('requestId') || '';
  const repairOrderIdQuery = search.get('repairOrderId') || search.get('orderId') || '';
  const [activeRepairRequest, setActiveRepairRequest] = useState<RepairRequest | null>(null);
  const [activeRepairOrder, setActiveRepairOrder] = useState<OrderDetail | null>(null);
  const toast = useToastStore((s) => s.push);
  const scroller = useRef<HTMLDivElement>(null);
  const typingTimer = useRef<number | undefined>(undefined);
  const sendingText = useRef(false);
  const sendingFile = useRef(false);
  const sendingMrl = useRef(false);

  const translateChatPreview = (rawPreview?: string) => {
    if (!rawPreview) return '';
    const preview = mrlChatPreview(rawPreview);
    const previewKeys: Record<string, string> = {
      // English canonical previews
      'Repair request opened': 'chat.requestOpenedPreview',
      'Sent a quotation': 'chat.quotePreview',
      'Sent a photo': 'chat.photoPreview',
      'Sent an image': 'chat.photoPreview',
      'Sent a video': 'chat.videoPreview',
      'Shared a location': 'chat.locationSharedPreview',
      'Material quote request': 'chat.materialQuoteRequestPreview',
      'Material list': 'chat.materialListPreview',
      'Material Requirement List': 'chat.materialListPreview',
      'Material quote': 'chat.materialQuotePreview',
      'Sent a material quotation': 'chat.materialQuotePreview',
      'Material quote confirmed': 'chat.materialQuoteConfirmedPreview',
      'Material quote rejected': 'chat.materialQuoteRejectedPreview',
      'Declined the material quotation': 'chat.materialQuoteRejectedPreview',
      // Vietnamese canonical previews
      'Đã mở yêu cầu sửa chữa': 'chat.requestOpenedPreview',
      'Đã gửi báo giá': 'chat.quotePreview',
      'Đã gửi ảnh': 'chat.photoPreview',
      'Đã gửi video': 'chat.videoPreview',
      'Đã chia sẻ vị trí': 'chat.locationSharedPreview',
      'Yêu cầu báo giá vật liệu': 'chat.materialQuoteRequestPreview',
      'Danh sách vật tư': 'chat.materialListPreview',
      'Báo giá vật liệu': 'chat.materialQuotePreview',
      'Đã gửi báo giá vật liệu': 'chat.materialQuotePreview',
      'Đã xác nhận báo giá vật liệu': 'chat.materialQuoteConfirmedPreview',
      'Đã từ chối báo giá vật liệu': 'chat.materialQuoteRejectedPreview',
    };
    const key = previewKeys[preview] || previewKeys[rawPreview];
    return key ? t(key) : rawPreview;
  };

  const isCustomer = user?.role === 'CUSTOMER';
  const chatBase =
    user?.role === 'MATERIAL_STORE_OWNER' ? '/store/chat' : isCustomer ? '/customer/chat' : '/contractor/chat';
  const isAtBottomRef = useRef(true);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [hasNewUnread, setHasNewUnread] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const initialScrollDoneKey = useRef<string>('');
  const currentScrollKey = `${roomId || ''}:${mrlQuery || ''}:${repairRequestIdQuery || ''}:${repairOrderIdQuery || ''}`;

  // Fetch rooms list once (or when cache expired)
  const reloadRooms = useCallback(async () => {
    try {
      const listRes = await chatApi.rooms();
      const items = listRes.data.data || [];
      queryCache.set('chat-rooms', items, CACHE_TTL.CHAT_ROOMS);
      setRooms(items);
      setError(null);
    } catch (err) {
      if (!rooms.length) setError(te(getApiErrorMessage(err)));
    } finally {
      setRoomsLoading(false);
    }
  }, [rooms.length, te]);

  useEffect(() => {
    void reloadRooms();
  }, [reloadRooms]);

  // Mark room as read when entering room
  useEffect(() => {
    if (roomId) {
      setRooms((prev) =>
        prev.map((item) =>
          String(item.id) === String(roomId)
            ? { ...item, unreadCount: 0 }
            : item
        )
      );
    }
  }, [roomId]);

  // Fetch active room and messages
  const reloadCurrentRoom = useCallback(async () => {
    if (!roomId) {
      setRoom(null);
      setMessages([]);
      setRoomLoading(false);
      return;
    }
    setRoomLoading(true);
    setRoomError(null);
    initialScrollDoneKey.current = '';
    try {
      const limit = mrlQuery || repairRequestIdQuery || repairOrderIdQuery ? 100 : 50;
      const [r, m] = await Promise.all([chatApi.room(roomId), chatApi.messages(roomId, limit, true)]);
      let msgs = m.data.data || [];
      const hasMrl = mrlQuery && msgs.some((item) => parseMrlChat(item.content)?.listId === mrlQuery);
      const hasRepairReq =
        repairRequestIdQuery &&
        msgs.some((item) => String(item.quotation?.requestId) === String(repairRequestIdQuery));
      const needsMoreContext =
        (mrlQuery && !hasMrl && msgs.length >= limit) ||
        (repairRequestIdQuery && !hasRepairReq && msgs.length >= limit);

      if (needsMoreContext) {
        try {
          const older = await chatApi.messages(roomId, 100, true, msgs[0]?.createdAt);
          if (older.data.data?.length) {
            msgs = [...older.data.data, ...msgs];
          }
        } catch {
          // ignore
        }
      }
      setRoom(r.data.data);
      setMessages(msgs);
    } catch (err) {
      setRoomError(te(getApiErrorMessage(err)));
    } finally {
      setRoomLoading(false);
    }
  }, [roomId, mrlQuery, repairRequestIdQuery, repairOrderIdQuery, te]);

  useEffect(() => {
    void reloadCurrentRoom();
  }, [reloadCurrentRoom]);

  useEffect(() => {
    if (!repairRequestIdQuery) {
      setActiveRepairRequest(null);
      return;
    }
    if (room?.request && String(room.request.id) === String(repairRequestIdQuery)) {
      setActiveRepairRequest(room.request);
      return;
    }
    let ignore = false;
    repairApi
      .get(repairRequestIdQuery)
      .then((res) => {
        if (!ignore && res.data.data) {
          setActiveRepairRequest(res.data.data);
        }
      })
      .catch(() => {
        if (!ignore) setActiveRepairRequest(null);
      });
    return () => {
      ignore = true;
    };
  }, [repairRequestIdQuery, room?.request]);

  useEffect(() => {
    if (!repairOrderIdQuery) {
      setActiveRepairOrder(null);
      return;
    }
    let ignore = false;
    orderApi
      .get(repairOrderIdQuery)
      .then((res) => {
        if (!ignore && res.data.data) {
          setActiveRepairOrder(res.data.data);
        }
      })
      .catch(() => {
        if (!ignore) setActiveRepairOrder(null);
      });
    return () => {
      ignore = true;
    };
  }, [repairOrderIdQuery]);

  const isStoreRoom = room?.roomKind === 'CUSTOMER_MATERIAL_STORE';

  useEffect(() => {
    const fromMessages = [...new Set(messages.map((msg) => parseMrlChat(msg.content)?.listId).filter(Boolean))] as string[];
    const listId = isStoreRoom ? (mrlQuery || fromMessages[0] || '') : '';
    const ids = [...new Set([...(isStoreRoom ? [mrlQuery] : []), ...fromMessages].filter(Boolean))];
    if (!ids.length) {
      if (!isStoreRoom) setMrl(null);
      return;
    }
    let ignore = false;
    const listPromises = ids.map((id) => materialRequirementApi.get(id).then((res) => res.data.data).catch(() => null));
    const savedPromise = isCustomer && !isStoreRoom
      ? materialRequirementApi.mine().then((res) => normalizeMaterialRequirementLists(res?.data?.data)).catch(() => [])
      : Promise.resolve([] as MaterialRequirementList[]);

    Promise.all([Promise.all(listPromises), savedPromise])
      .then(([rows, myLists]) => {
        if (ignore) return;
        const next: Record<string, MaterialRequirementList> = {};
        for (const row of rows) {
          if (row?.id) next[row.id] = row;
        }
        setMrlById((prev) => ({ ...prev, ...next }));
        if (isStoreRoom) {
          setMrl(next[listId] || rows.find(Boolean) || null);
        } else {
          setMrl(null);
        }
        if (myLists.length) {
          const savedMap: Record<string, MaterialRequirementList> = {};
          for (const item of myLists) {
            if (item.kind === 'SAVED' && item.parentListId && item.status !== 'CANCELLED') {
              savedMap[item.parentListId] = item;
            }
          }
          setSavedBySourceId((prev) => ({ ...prev, ...savedMap }));
        }
      });
    return () => {
      ignore = true;
    };
  }, [isStoreRoom, isCustomer, mrlQuery, messages, room]);

  useEffect(() => {
    if (!roomId && mrlQuery && rooms.length) {
      let cancelled = false;
      void (async () => {
        let targetCustomerId = mrl?.customerId ? String(mrl.customerId) : '';
        let targetStoreId = mrl?.storeId ? String(mrl.storeId) : '';
        if (!targetCustomerId) {
          try {
            const res = await materialRequirementApi.get(mrlQuery);
            targetCustomerId = String(res.data.data?.customerId || '');
            targetStoreId = String(res.data.data?.storeId || '');
          } catch {
            // ignore
          }
        }
        if (cancelled || !targetCustomerId) return;
        const matched =
          rooms.find(
            (r) =>
              String(r.customerId) === targetCustomerId &&
              (!targetStoreId || !r.storeId || String(r.storeId) === targetStoreId)
          ) || rooms.find((r) => String(r.customerId) === targetCustomerId);

        if (matched) {
          navigate(`${chatBase}/${matched.id}?mrl=${mrlQuery}`, { replace: true });
        }
      })();
      return () => {
        cancelled = true;
      };
    }
  }, [roomId, mrlQuery, rooms, mrl?.customerId, mrl?.storeId, chatBase, navigate]);

  useEffect(() => {
    if (!roomId && (repairRequestIdQuery || repairOrderIdQuery) && rooms.length) {
      if (repairRequestIdQuery) {
        const matched = rooms.find(
          (r) =>
            String(r.requestId) === String(repairRequestIdQuery) ||
            String(r.request?.id) === String(repairRequestIdQuery)
        );
        if (matched) {
          const params = new URLSearchParams();
          if (repairOrderIdQuery) params.set('repairOrderId', repairOrderIdQuery);
          params.set('repairRequestId', repairRequestIdQuery);
          navigate(`${chatBase}/${matched.id}?${params.toString()}`, { replace: true });
          return;
        }
      }
      if (repairOrderIdQuery && activeRepairOrder) {
        const targetReqId = activeRepairOrder.requestId;
        const matched = rooms.find(
          (r) =>
            String(r.id) === String(activeRepairOrder.roomId) ||
            (targetReqId &&
              (String(r.requestId) === String(targetReqId) ||
                String(r.request?.id) === String(targetReqId)))
        );
        if (matched) {
          const params = new URLSearchParams();
          params.set('repairOrderId', repairOrderIdQuery);
          if (targetReqId) params.set('repairRequestId', targetReqId);
          navigate(`${chatBase}/${matched.id}?${params.toString()}`, { replace: true });
          return;
        }
      }
    }
  }, [roomId, repairRequestIdQuery, repairOrderIdQuery, activeRepairOrder, rooms, chatBase, navigate]);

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

  // Filtered rooms based on search text and unread tab
  const filteredRooms = useMemo(() => {
    return visibleRooms.filter((item) => {
      const peer = item.otherUser;
      const partnerName = peer?.name || (item.roomKind === 'CUSTOMER_MATERIAL_STORE' ? item.storeName : '') || '';
      const matchesSearch =
        !searchQuery.trim() || partnerName.toLowerCase().includes(searchQuery.trim().toLowerCase());
      if (!matchesSearch) return false;

      if (filterTab === 'unread') {
        const unread = (item as any).unreadCount || 0;
        return unread > 0;
      }
      return true;
    });
  }, [visibleRooms, searchQuery, filterTab]);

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
      const mrlInline = (msg as ChatMessage & { mrl?: MaterialRequirementList }).mrl;
      if (mrlInline?.id) {
        setMrlById((prev) => ({ ...prev, [mrlInline.id]: mrlInline }));
      }
      setRooms((prev) => {
        if (!prev.some((item) => String(item.id) === String(msg.roomId))) {
          void reloadRooms();
          return prev;
        }
        return prev.map((item) => {
          if (String(item.id) !== String(msg.roomId)) return item;
          const isCurrentActive = String(msg.roomId) === String(roomId);
          const currentUnread = (item as any).unreadCount || 0;
          return {
            ...item,
            lastMessage: previewOf(msg),
            lastMessageAt: msg.createdAt,
            unreadCount: isCurrentActive ? 0 : currentUnread + 1,
          };
        });
      });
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
      if (list.kind === 'SAVED' && list.parentListId && list.status !== 'CANCELLED') {
        setSavedBySourceId((prev) => ({ ...prev, [list.parentListId!]: list }));
      }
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
  }, [socket, t, roomId]);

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

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    if (!scroller.current) return;
    scroller.current.scrollTo({ top: scroller.current.scrollHeight, behavior });
    isAtBottomRef.current = true;
    setShowScrollBottom(false);
    setHasNewUnread(false);
  };

  const onScroll = () => {
    if (!scroller.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scroller.current;
    const atBottom = scrollHeight - scrollTop - clientHeight < 80;
    isAtBottomRef.current = atBottom;
    setShowScrollBottom(!atBottom);
    if (atBottom) {
      setHasNewUnread(false);
    }
  };

  useLayoutEffect(() => {
    if (!scroller.current || !messages.length) return;
    if (initialScrollDoneKey.current === currentScrollKey) return;

    const performInitialScroll = () => {
      if (!scroller.current) return;

      if (repairOrderIdQuery) {
        let targetEl: HTMLElement | null = null;
        if (activeRepairOrder?.quotationId) {
          targetEl = scroller.current.querySelector(`[data-quotation-id="${activeRepairOrder.quotationId}"]`);
        }
        if (!targetEl && activeRepairOrder?.requestId) {
          const els = scroller.current.querySelectorAll(`[data-request-id="${activeRepairOrder.requestId}"]`);
          if (els.length > 0) targetEl = els[els.length - 1] as HTMLElement;
        }
        if (!targetEl && repairRequestIdQuery) {
          const els = scroller.current.querySelectorAll(`[data-request-id="${repairRequestIdQuery}"]`);
          if (els.length > 0) targetEl = els[els.length - 1] as HTMLElement;
        }
        if (targetEl) {
          targetEl.scrollIntoView({ block: 'center', behavior: 'auto' });
          const targetMsgId = targetEl.getAttribute('data-msg-id');
          if (targetMsgId) setHighlightedMsgId(targetMsgId);
          initialScrollDoneKey.current = currentScrollKey;
          const { scrollTop, scrollHeight, clientHeight } = scroller.current;
          const atBottom = scrollHeight - scrollTop - clientHeight < 80;
          isAtBottomRef.current = atBottom;
          setShowScrollBottom(!atBottom);
          return true;
        }
      } else if (repairRequestIdQuery) {
        const els = scroller.current.querySelectorAll(`[data-request-id="${repairRequestIdQuery}"]`);
        if (els.length > 0) {
          const targetEl = els[els.length - 1] as HTMLElement;
          targetEl.scrollIntoView({ block: 'center', behavior: 'auto' });
          const targetMsgId = targetEl.getAttribute('data-msg-id');
          if (targetMsgId) setHighlightedMsgId(targetMsgId);
          initialScrollDoneKey.current = currentScrollKey;
          const { scrollTop, scrollHeight, clientHeight } = scroller.current;
          const atBottom = scrollHeight - scrollTop - clientHeight < 80;
          isAtBottomRef.current = atBottom;
          setShowScrollBottom(!atBottom);
          return true;
        }
      } else if (mrlQuery) {
        const targetElements = scroller.current.querySelectorAll(`[data-mrl-id="${mrlQuery}"]`);
        if (targetElements.length > 0) {
          const targetEl = targetElements[targetElements.length - 1] as HTMLElement;
          targetEl.scrollIntoView({ block: 'center', behavior: 'auto' });
          const targetMsgId = targetEl.getAttribute('data-msg-id');
          if (targetMsgId) setHighlightedMsgId(targetMsgId);
          initialScrollDoneKey.current = currentScrollKey;
          const { scrollTop, scrollHeight, clientHeight } = scroller.current;
          const atBottom = scrollHeight - scrollTop - clientHeight < 80;
          isAtBottomRef.current = atBottom;
          setShowScrollBottom(!atBottom);
          return true;
        }
      }

      const hasContextQuery = Boolean(repairOrderIdQuery || repairRequestIdQuery || mrlQuery);
      if (hasContextQuery && roomLoading) {
        return false;
      }

      scroller.current.scrollTop = scroller.current.scrollHeight;
      initialScrollDoneKey.current = currentScrollKey;
      isAtBottomRef.current = true;
      setShowScrollBottom(false);
      return true;
    };

    performInitialScroll();
    const raf = requestAnimationFrame(() => {
      performInitialScroll();
    });
    return () => cancelAnimationFrame(raf);
  }, [
    currentScrollKey,
    messages,
    mrlQuery,
    repairRequestIdQuery,
    repairOrderIdQuery,
    activeRepairOrder?.id,
    activeRepairOrder?.quotationId,
    activeRepairOrder?.requestId,
    activeRepairRequest?.id,
    roomLoading,
  ]);

  const prevMsgCountRef = useRef(messages.length);
  useEffect(() => {
    const prevCount = prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;

    if (prevCount > 0 && messages.length > prevCount && initialScrollDoneKey.current === currentScrollKey) {
      const lastMsg = messages[messages.length - 1];
      const mine = String(lastMsg?.senderId) === String(user?.id);
      if (mine || isAtBottomRef.current) {
        scrollToBottom('smooth');
      } else {
        setHasNewUnread(true);
        setShowScrollBottom(true);
      }
    }
  }, [messages, user?.id, currentScrollKey]);

  useEffect(() => {
    if (!highlightedMsgId) return;
    const timer = window.setTimeout(() => {
      setHighlightedMsgId(null);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [highlightedMsgId]);

  useEffect(() => {
    if (typingName && isAtBottomRef.current) {
      scrollToBottom('smooth');
    }
  }, [typingName]);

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
      requestAnimationFrame(() => scrollToBottom('smooth'));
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
      requestAnimationFrame(() => scrollToBottom('smooth'));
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
      requestAnimationFrame(() => scrollToBottom('smooth'));
    } catch (err) {
      setError(te(getApiErrorMessage(err)));
    } finally {
      sendingFile.current = false;
    }
  };

  const reloadMessages = async () => {
    if (!roomId) return;
    const m = await chatApi.messages(roomId, mrlQuery ? 100 : 50, true);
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
      queryCache.invalidate('material-lists:customer');
      setPickerOpen(false);
      await reloadMessages();
      requestAnimationFrame(() => scrollToBottom('smooth'));
      toast({ kind: 'success', title: t('mrl.requestSentSuccess') });
    } catch (err) {
      toast({ kind: 'error', title: te(getApiErrorMessage(err)) });
    } finally {
      sendingMrl.current = false;
      setMrlBusy(false);
    }
  };

  const effectiveRequest =
    activeRepairRequest ||
    (room?.request && (!repairRequestIdQuery || String(room.request.id) === String(repairRequestIdQuery))
      ? room.request
      : null);

  if (roomsLoading && !rooms.length) return <ChatSkeleton />;
  if (error && !rooms.length) {
    return <ErrorState body={error} onRetry={() => void reloadRooms()} />;
  }

  const now = new Date();
  const currentRoomPartnerRole = room ? getPartnerRoleLabel(room, user?.role) : '';

  return (
    <PageTransition>
      <div className="flex h-[calc(100vh-6.5rem)] min-h-[30rem] overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        {/* ======================================================== */}
        {/* LEFT COLUMN: CONVERSATION LIST                          */}
        {/* ======================================================== */}
        <aside
          className={cn(
            'w-full md:w-[320px] lg:w-[340px] shrink-0 border-r border-slate-200/90 bg-white flex flex-col',
            roomId ? 'hidden md:flex' : 'flex'
          )}
        >
          {/* Header & Search Toolbar */}
          <div className="border-b border-slate-200/80 p-4 shrink-0 space-y-3">
            <h2 className="text-lg font-bold tracking-tight text-navy-800">
              {t('chat.conversations')}
            </h2>

            {/* Search Input */}
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('chat.searchPlaceholder')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 pl-9 pr-8 py-2 text-xs text-navy-800 placeholder-slate-400 transition-colors focus:border-navy-700 focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-navy-700"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-600"
                  aria-label={t('common.clear')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setFilterTab('all')}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  filterTab === 'all'
                    ? 'bg-navy-800 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 border border-slate-200/60'
                )}
              >
                {t('chat.filterAll')}
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('unread')}
                className={cn(
                  'rounded-full px-3 py-1 text-xs font-medium transition-colors',
                  filterTab === 'unread'
                    ? 'bg-navy-800 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 border border-slate-200/60'
                )}
              >
                {t('chat.filterUnread')}
              </button>
            </div>
          </div>

          {/* Conversation List Scroll Area */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100/90">
            {rooms.length === 0 ? (
              <p className="px-4 py-12 text-center text-xs text-slate-400">{t('chat.emptyInbox')}</p>
            ) : filteredRooms.length === 0 ? (
              <p className="px-4 py-12 text-center text-xs text-slate-400">
                {filterTab === 'unread'
                  ? t('chat.emptyUnreadConversations')
                  : t('chat.emptyFilterConversations')}
              </p>
            ) : (
              filteredRooms.map((item) => {
                const peer = item.otherUser;
                const partnerName =
                  peer?.name ||
                  (item.roomKind === 'CUSTOMER_MATERIAL_STORE' ? item.storeName : '') ||
                  t('chat.crewFallback');
                const partnerAvatar =
                  peer?.avatar || (item.roomKind === 'CUSTOMER_MATERIAL_STORE' ? item.storeAvatar : '');
                const partnerRole = getPartnerRoleLabel(item, user?.role, t);
                const isSelected = chatThreadKey(item, String(user?.id || '')) === activeThreadKey;
                const unreadCount = (item as any).unreadCount || 0;
                const hasUnread = unreadCount > 0;
                const isVerified = Boolean(
                  peer?.verified ??
                    (String(item.customerId) === String(user?.id) ? item.contractor?.verified : item.customer?.verified)
                );

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(`${chatBase}/${item.id}`)}
                    className={cn(
                      'group flex h-[88px] min-h-[88px] max-h-[88px] w-full items-center gap-3 px-3.5 text-left transition-colors overflow-hidden border-l-4 focus:outline-none',
                      isSelected
                        ? 'bg-slate-100/90 border-l-navy-800'
                        : 'border-l-transparent hover:bg-slate-50/80'
                    )}
                  >
                    <Avatar name={partnerName} src={partnerAvatar} size="md" className="shrink-0" />

                    <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                      {/* Dòng 1: Tên đối tác căn trái, thời gian tin nhắn gần nhất căn phải */}
                      <div className="flex items-center justify-between gap-2 min-w-0 h-5">
                        <p
                          className={cn(
                            'truncate text-sm leading-tight flex-1 min-w-0',
                            hasUnread ? 'font-bold text-navy-900' : 'font-semibold text-navy-800'
                          )}
                        >
                          {partnerName}
                        </p>
                        {validChatDate(item.lastMessageAt) ? (
                          <time
                            className="text-[11px] text-slate-400 shrink-0 whitespace-nowrap tabular-nums text-right"
                            dateTime={item.lastMessageAt}
                          >
                            {formatConversationTime(item.lastMessageAt, now, locale, t)}
                          </time>
                        ) : (
                          <span className="shrink-0 text-[11px] text-transparent select-none" aria-hidden="true">
                            --:--
                          </span>
                        )}
                      </div>

                      {/* Dòng 2: Nội dung tin nhắn gần nhất, giới hạn một dòng và hiển thị ellipsis nếu quá dài */}
                      <div className="flex items-center justify-between gap-2 min-w-0 h-[18px]">
                        <p
                          className={cn(
                            'truncate text-xs leading-none flex-1 min-w-0',
                            hasUnread ? 'font-semibold text-slate-700' : 'text-slate-500'
                          )}
                        >
                          {translateChatPreview(item.lastMessage) || '\u00A0'}
                        </p>
                        {hasUnread ? (
                          <span className="inline-flex h-4 min-w-[18px] items-center justify-center rounded-full bg-copper-600 px-1 text-[10px] font-bold text-white shadow-2xs shrink-0 ml-1">
                            {unreadCount}
                          </span>
                        ) : null}
                      </div>

                      {/* Dòng 3: Vai trò người dùng căn trái, badge Verified/Đã xác minh căn phải */}
                      <div className="flex items-center justify-between gap-2 min-w-0 h-5">
                        <p className="truncate text-[11px] font-medium text-slate-400 leading-tight flex-1 min-w-0">
                          {partnerRole}
                        </p>
                        {isVerified ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200/60 shrink-0 whitespace-nowrap">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                            {t('chat.verifiedBadge')}
                          </span>
                        ) : (
                          <div className="h-5 shrink-0" aria-hidden="true" />
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* ======================================================== */}
        {/* RIGHT COLUMN: CHAT CONTENT PANE                         */}
        {/* ======================================================== */}
        <section
          className={cn(
            'relative flex min-w-0 flex-1 flex-col bg-slate-50/40',
            !roomId ? 'hidden md:flex' : 'flex'
          )}
        >
          {/* 1. CHAT CONTENT HEADER (Fixed Height: 68px) */}
          <header className="h-[68px] min-h-[68px] max-h-[68px] flex items-center justify-between border-b border-slate-200/90 bg-white px-4 sm:px-5 shrink-0">
            <div className="flex min-w-0 items-center gap-3">
              <BackButton fallback={chatBase} className="mb-0 md:hidden" />
              {other ? (
                <Avatar name={other.name} src={other.avatar} size="md" className="shrink-0" />
              ) : null}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="truncate text-base font-bold text-navy-800">
                    {other?.name || t('chat.conversations')}
                  </h3>
                  {other?.verified ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200/60 shrink-0">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                      {t('chat.verifiedBadge')}
                    </span>
                  ) : null}
                  {currentRoomPartnerRole && other ? (
                    <span className="rounded-md bg-slate-100 border border-slate-200/60 px-2 py-0.5 text-[10px] font-medium text-slate-600 shrink-0">
                      {currentRoomPartnerRole}
                    </span>
                  ) : null}
                </div>
                {other ? (
                  <p className="flex items-center gap-1.5 text-xs text-slate-500 truncate mt-0.5">
                    <span
                      className={cn(
                        'h-2 w-2 rounded-full shrink-0',
                        otherOnline ? 'bg-emerald-500' : 'bg-slate-300'
                      )}
                    />
                    <span>{otherOnline ? t('chat.online') : t('chat.offline')}</span>
                    {room?.request?.title ? (
                      <span className="truncate">· {room.request.title}</span>
                    ) : null}
                  </p>
                ) : null}
              </div>
            </div>

            {/* Contractor Quotation Action Button */}
            {user?.role === 'CONTRACTOR' && !isStoreRoom && canCreateQuotation(room?.request?.status) ? (
              <Button asChild size="sm" variant="copper" className="shadow-xs font-medium shrink-0">
                <Link to={`/contractor/quotation/create/${room.requestId}`}>{t('chat.createQuote')}</Link>
              </Button>
            ) : null}
          </header>

          {/* 2. CHAT CONTENT BODY OR EMPTY/ERROR STATES */}
          {roomLoading ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <Spinner />
            </div>
          ) : roomError ? (
            <div className="flex flex-1 items-center justify-center p-8">
              <ErrorState body={roomError} onRetry={() => void reloadCurrentRoom()} />
            </div>
          ) : !roomId || !room ? (
            /* Unselected Room State: Clean single empty message */
            <div className="flex flex-1 flex-col items-center justify-center p-8 text-center bg-slate-50/40">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 mb-3 shadow-2xs">
                <MessageSquare className="h-7 w-7" />
              </div>
              <h3 className="text-base font-bold text-navy-800">{t('chat.pickConversation')}</h3>
              <p className="mt-1 text-sm text-slate-500 max-w-xs">
                {t('chat.pickConversationHint')}
              </p>
            </div>
          ) : (
            <>
              {/* Pinned Context Banner: Material Requirement List */}
              {isStoreRoom && mrl ? (
                <div className="border-b border-slate-200/90 bg-white px-4 py-3 shadow-2xs shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-navy-800">
                      {t('chat.discussingMaterial')}
                    </span>
                    <Badge tone="mist">{mrl.requestCode || `MR-${mrl.id.slice(-6).toUpperCase()}`}</Badge>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-navy-800">
                    {mrl.title || mrl.items?.[0]?.name || t('mrl.listLabel')}
                    {mrl.items?.[0]?.quantity
                      ? ` · ${formatQtyWithUnit(mrl.items[0].quantity, mrl.items[0].unit)}`
                      : ''}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t('chat.partnerCustomer')}: <span className="font-medium text-navy-800">{mrl.customerName || t('chat.partnerCustomer')}</span>
                    {' · '}
                    <span
                      className={
                        mrl.rejectedBy === 'STORE' || mrl.rejectedBy === 'CUSTOMER' || mrl.status === 'REJECTED'
                          ? 'text-red-600 font-medium'
                          : mrl.status === 'CONFIRMED'
                            ? 'text-emerald-600 font-medium'
                            : 'text-copper-600 font-medium'
                      }
                    >
                      {mrl.rejectedBy === 'STORE'
                        ? t('mrl.storeRejectedBadge')
                        : mrl.rejectedBy === 'CUSTOMER'
                          ? t('mrl.customerRejectedBadge')
                          : mrl.status === 'CONFIRMED'
                            ? t('materialRequest.tabConfirmed')
                            : mrl.status === 'QUOTED'
                              ? t('materialRequest.tabQuoted')
                              : mrl.status === 'SENT'
                                ? t('mrl.waitingQuote')
                                : t(`mrl.status.${mrl.status}`)}
                    </span>
                  </p>
                  {mrl.rejectedBy === 'STORE' && mrl.rejectReason ? (
                    <p className="mt-1 text-xs text-red-600">
                      <span className="font-semibold">{t('mrl.rejectReasonLead')}</span> {mrl.rejectReason}
                    </p>
                  ) : null}
                  <div className="mt-2">
                    <Link
                      to={
                        user?.role === 'MATERIAL_STORE_OWNER'
                          ? `/store/material-requests/${mrl.id}`
                          : `/customer/material-lists/${mrl.id}`
                      }
                      className="text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline"
                    >
                      {t('chat.viewRequestDetail')}
                    </Link>
                  </div>
                </div>
              ) : null}

              {/* Pinned Context Banner: Repair Order */}
              {!isStoreRoom && repairOrderIdQuery && activeRepairOrder ? (
                <div className="border-b border-slate-200/90 bg-white px-4 py-3 shadow-2xs shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-navy-800">
                      {t('chat.discussingOrder')}
                    </span>
                    <Badge tone="mist">
                      {activeRepairOrder.orderCode || `OD-${activeRepairOrder.id.slice(-6).toUpperCase()}`}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-navy-800">
                    {activeRepairOrder.title || t('orders.colOrder')}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t('chat.partnerCustomer')}:{' '}
                    <span className="font-medium text-navy-800">
                      {activeRepairOrder.customer?.name ||
                        (String(room?.customerId) === String(activeRepairOrder.customerId)
                          ? room?.customer?.name
                          : undefined) ||
                        t('chat.partnerCustomer')}
                    </span>
                    {' · '}
                    {t('chat.crewFallback')}:{' '}
                    <span className="font-medium text-navy-800">
                      {activeRepairOrder.contractor?.name ||
                        (String(room?.contractorId) === String(activeRepairOrder.contractorId)
                          ? room?.contractor?.name
                          : undefined) ||
                        t('chat.crewFallback')}
                    </span>
                    {' · '}
                    {t('common.status')}:{' '}
                    <span
                      className={cn(
                        'font-medium',
                        activeRepairOrder.status === 'CANCELLED'
                          ? 'text-red-600'
                          : activeRepairOrder.status === 'COMPLETED' ||
                            activeRepairOrder.status === 'CUSTOMER_ACCEPTED'
                            ? 'text-emerald-600'
                            : 'text-copper-600'
                      )}
                    >
                      {t(`orders.customerStatus.${activeRepairOrder.status}`) || activeRepairOrder.status}
                    </span>
                  </p>
                  <div className="mt-2">
                    <Link
                      to={
                        isCustomer
                          ? `/customer/orders/${activeRepairOrder.id}`
                          : `/contractor/orders/${activeRepairOrder.id}`
                      }
                      className="text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline"
                    >
                      {t('chat.viewOrderDetail')}
                    </Link>
                  </div>
                </div>
              ) : null}

              {/* Pinned Context Banner: Repair Request */}
              {!isStoreRoom && !repairOrderIdQuery && repairRequestIdQuery && effectiveRequest ? (
                <div className="border-b border-slate-200/90 bg-white px-4 py-3 shadow-2xs shrink-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-navy-800">
                      {t('chat.discussingRequest')}
                    </span>
                    <Badge tone="mist">
                      {effectiveRequest.code || `RQ-${effectiveRequest.id.slice(-6).toUpperCase()}`}
                    </Badge>
                  </div>
                  <p className="mt-1 text-sm font-semibold text-navy-800">
                    {effectiveRequest.title || t('request.historyEyebrow')}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t('chat.partnerCustomer')}:{' '}
                    <span className="font-medium text-navy-800">
                      {effectiveRequest.customer?.name ||
                        (String(room?.customerId) === String(effectiveRequest.customerId)
                          ? room?.customer?.name
                          : undefined) ||
                        t('chat.partnerCustomer')}
                    </span>
                    {' · '}
                    {t('chat.crewFallback')}:{' '}
                    <span className="font-medium text-navy-800">
                      {effectiveRequest.contractor?.name ||
                        (String(room?.contractorId) === String(effectiveRequest.contractorId)
                          ? room?.contractor?.name
                          : undefined) ||
                        t('chat.crewFallback')}
                    </span>
                    {' · '}
                    {t('common.status')}:{' '}
                    <span
                      className={cn(
                        'font-medium',
                        effectiveRequest.status === 'CANCELLED' || effectiveRequest.status === 'REJECTED'
                          ? 'text-red-600'
                          : effectiveRequest.status === 'ACCEPTED' || effectiveRequest.status === 'COMPLETED'
                            ? 'text-emerald-600'
                            : 'text-copper-600'
                      )}
                    >
                      {labeled(t, 'status', effectiveRequest.status) || effectiveRequest.status}
                    </span>
                  </p>
                  <div className="mt-2">
                    <Link
                      to={
                        isCustomer
                          ? '/customer/request/history'
                          : `/contractor/requests/${effectiveRequest.id}`
                      }
                      className="text-xs font-semibold text-copper-600 hover:text-copper-700 hover:underline"
                    >
                      {t('chat.viewRequestDetail')}
                    </Link>
                  </div>
                </div>
              ) : null}

              {/* Message Scroller */}
              <div ref={scroller} onScroll={onScroll} className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
                {/* Site Photos Request Card */}
                {!isStoreRoom && (room?.request || effectiveRequest) ? (
                  (() => {
                    const reqItem = (room?.request || effectiveRequest)!;
                    return (
                      <div
                        id={`request-card-${reqItem.id}`}
                        data-request-id={reqItem.id}
                        data-msg-id={`req-${reqItem.id}`}
                        className={cn(
                          'mx-auto max-w-md rounded-2xl bg-white p-4 text-center border border-slate-200/80 shadow-2xs transition-all duration-700',
                          highlightedMsgId === `req-${reqItem.id}` &&
                          'ring-2 ring-copper-500 ring-offset-2 ring-offset-paper-50 bg-copper-50/50 shadow-sm'
                        )}
                      >
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-xs font-semibold uppercase tracking-wider text-copper-600">
                            {t('chat.sitePhotos')}
                          </span>
                          <Badge tone="mist">
                            {reqItem.code || `RQ-${reqItem.id.slice(-6).toUpperCase()}`}
                          </Badge>
                        </div>
                        <h4 className="mt-1 font-bold text-navy-800">{reqItem.title}</h4>
                        {reqItem.images?.[0] ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setLightboxImage({
                                src: mediaUrl(reqItem.images[0]),
                                alt: reqItem.title || t('chat.sitePhotos'),
                              });
                            }}
                            title={t('chat.viewFullPhoto')}
                            className="group relative mt-2.5 block w-full overflow-hidden rounded-xl border border-slate-200/80 focus:outline-none focus:ring-2 focus:ring-copper-500/50 cursor-zoom-in text-left"
                          >
                            <img
                              src={mediaUrl(reqItem.images[0])}
                              alt={reqItem.title || ''}
                              className="h-40 w-full rounded-xl object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors rounded-xl pointer-events-none" />
                          </button>
                        ) : null}
                        {reqItem.description ? (
                          <p className="mt-2 text-xs text-slate-600 line-clamp-3 leading-relaxed">
                            {reqItem.description}
                          </p>
                        ) : null}
                        <div className="mt-2.5 flex justify-center">
                          <PreferredRepairTimeBadge item={reqItem} />
                        </div>
                      </div>
                    );
                  })()
                ) : null}

                {/* Draft MRL Action Card */}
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

                {/* Message Bubbles */}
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
                  const liveQuote = live?.quotes?.[0];
                  const effectiveLiveStatus =
                    liveQuote?.status === 'REJECTED'
                      ? 'REJECTED'
                      : liveQuote?.status === 'ACCEPTED' || live?.status === 'CONFIRMED'
                        ? 'CONFIRMED'
                        : live?.status;
                  const mrlPayload = parsed
                    ? {
                      ...parsed,
                      requestCode: parsed.requestCode || live?.requestCode,
                      title: parsed.title || live?.title || live?.requestTitle,
                      address: parsed.address || live?.siteAddress,
                      status: effectiveLiveStatus || parsed.status,
                      items: parsed.items?.length ? parsed.items : live?.items,
                    }
                    : null;

                  return (
                    <Fragment key={msg.id}>
                      {/* Day Separator */}
                      {showDay && sentAt ? (
                        <div
                          role="separator"
                          aria-label={formatChatDay(sentAt, now, locale, t)}
                          className="flex items-center justify-center my-3"
                        >
                          <span className="rounded-full bg-slate-100 border border-slate-200/80 px-3 py-0.5 text-xs font-medium text-slate-500 shadow-2xs">
                            {formatChatDay(sentAt, now, locale, t)}
                          </span>
                        </div>
                      ) : null}

                      {/* Message Bubble Item */}
                      <div
                        id={`msg-${msg.id}`}
                        data-msg-id={msg.id}
                        data-mrl-id={mrlPayload?.listId}
                        data-request-id={
                          msg.quotation?.requestId ||
                          (sourceRoom?.requestId ? String(sourceRoom.requestId) : undefined) ||
                          (room?.requestId ? String(room.requestId) : undefined)
                        }
                        data-quotation-id={msg.quotation?.id}
                        className={cn(
                          'flex flex-col transition-colors duration-300',
                          mine ? 'items-end' : 'items-start',
                          highlightedMsgId === msg.id &&
                          'ring-2 ring-copper-500 ring-offset-2 ring-offset-paper-50 bg-copper-50/50 p-1.5 rounded-2xl shadow-sm'
                        )}
                      >
                        {sourceRequestTitle ? (
                          <p
                            className={cn(
                              'mb-1 max-w-[78%] text-[10px] text-slate-400',
                              mine ? 'text-right' : 'text-left'
                            )}
                          >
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
                            listStatus={effectiveLiveStatus || live?.status || mrlPayload.status || mrl?.status}
                            liveList={live}
                            savedList={mrlPayload.listId ? savedBySourceId[mrlPayload.listId] || null : null}
                            busy={mrlBusy}
                            onSaved={(saved) => {
                              const parentKey = saved.parentListId || mrlPayload.listId;
                              if (parentKey) {
                                setSavedBySourceId((prev) => ({ ...prev, [parentKey]: saved }));
                              }
                            }}
                          />
                        ) : (
                          <div
                            className={cn(
                              'max-w-[78%] rounded-2xl px-4 py-2.5 text-sm break-words whitespace-pre-wrap shadow-2xs leading-relaxed',
                              mine
                                ? 'rounded-br-xs bg-navy-800 text-white'
                                : 'rounded-bl-xs border border-slate-200/80 bg-white text-navy-900'
                            )}
                          >
                            {msg.type === 'IMAGE' ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setLightboxImage({
                                    src: mediaUrl(msg.content),
                                    alt: t('chat.photoPreview'),
                                  });
                                }}
                                title={t('chat.viewFullPhoto')}
                                className="group relative block overflow-hidden rounded-xl focus:outline-none focus:ring-2 focus:ring-copper-500/50 cursor-zoom-in text-left"
                              >
                                <img
                                  src={mediaUrl(msg.content)}
                                  alt={t('chat.photoPreview')}
                                  loading="lazy"
                                  decoding="async"
                                  className="max-h-56 w-auto rounded-xl object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                                />
                                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors rounded-xl pointer-events-none" />
                              </button>
                            ) : msg.type === 'VIDEO' ? (
                              <video src={mediaUrl(msg.content)} controls className="max-h-56 rounded-xl" />
                            ) : (
                              msg.content
                            )}
                          </div>
                        )}

                        {sentAt ? (
                          <time
                            dateTime={msg.createdAt}
                            className={cn(
                              'mt-1 px-1 text-[11px] leading-4 text-slate-400 font-medium',
                              mine ? 'self-end' : 'self-start'
                            )}
                          >
                            {formatChatTime(sentAt, locale)}
                          </time>
                        ) : null}
                      </div>
                    </Fragment>
                  );
                })}
                {typingName ? <TypingDots name={typingName} /> : null}
              </div>

              {/* Floating Jump to Bottom Button */}
              {showScrollBottom ? (
                <button
                  type="button"
                  onClick={() => scrollToBottom('smooth')}
                  className="absolute bottom-20 right-6 z-20 flex items-center gap-1.5 rounded-full bg-navy-800/90 px-3.5 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-xs transition-all hover:bg-navy-900 hover:scale-105 active:scale-95"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                  {hasNewUnread ? t('chat.newMessages') : t('chat.jumpToBottom')}
                  {hasNewUnread ? (
                    <span className="h-2 w-2 rounded-full bg-copper-500 animate-pulse" />
                  ) : null}
                </button>
              ) : null}

              {/* 3. MESSAGE INPUT FORM (Fixed at Bottom) */}
              <form
                onSubmit={onSubmit}
                className="flex items-end gap-2 border-t border-slate-200/90 bg-white p-3 min-h-[64px] shrink-0"
              >
                <button
                  type="button"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-navy-800 transition-colors"
                  onClick={() => setLocationOpen(true)}
                  title={t('chat.sendLocation')}
                  aria-label={t('chat.sendLocation')}
                >
                  <MapPin className="h-4 w-4" />
                </button>

                {isCustomer && isStoreRoom ? (
                  <button
                    type="button"
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-navy-800 transition-colors"
                    onClick={() => setPickerOpen(true)}
                    title={t('mrl.savedLists')}
                  >
                    <ClipboardList className="h-4 w-4 text-copper-600" />
                    <span className="hidden sm:inline">{t('mrl.savedLists')}</span>
                  </button>
                ) : null}

                <label
                  className="inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-navy-800 transition-colors"
                  title={t('chat.sendPhoto')}
                >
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
                  className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2 text-sm text-navy-800 placeholder-slate-400 outline-none transition-colors focus:border-navy-700 focus:bg-white focus:ring-1 focus:ring-navy-700"
                />

                <Button
                  type="submit"
                  variant="copper"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-xl shadow-xs"
                  disabled={!text.trim()}
                  aria-label={t('chat.sendMessage')}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </form>

              {/* Modals */}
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
            </>
          )}
        </section>
      </div>

      {/* Image Lightbox */}
      <ImageLightbox
        src={lightboxImage?.src}
        alt={lightboxImage?.alt}
        isOpen={Boolean(lightboxImage)}
        onClose={() => setLightboxImage(null)}
      />
    </PageTransition>
  );
}
