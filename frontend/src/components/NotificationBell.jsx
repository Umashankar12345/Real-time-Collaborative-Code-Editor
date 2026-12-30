import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { Bell, Check, X } from 'lucide-react';

const NotificationBell = ({ token, socket }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const dropdownRef = useRef(null);
  const navigate = useNavigate();

  const fetchNotifications = useCallback(async () => {
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.get(`${API_BASE_URL}/api/notifications`, { headers });
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unreadCount || 0);
    } catch {
      // Ignore unauthenticated/transient errors
    }
  }, [token]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  useEffect(() => {
    if (!socket) return;
    const onNew = () => fetchNotifications();
    socket.on('notification:new', onNew);
    return () => socket.off('notification:new', onNew);
  }, [socket, fetchNotifications]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleMarkAllRead = async () => {
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      await axios.patch(`${API_BASE_URL}/api/notifications/read-all`, {}, { headers });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    }
  };

  const handleInviteAction = async (notification, action) => {
    const invId = notification.invitationId?._id || notification.invitationId;
    if (!invId) return;
    try {
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await axios.post(`${API_BASE_URL}/api/invitations/by-id/${invId}/${action}`, {}, { headers });
      await fetchNotifications();
      if (action === 'accept' && res.data.roomId) {
        setIsOpen(false);
        navigate(`/room/${res.data.roomId}`);
      }
    } catch {
      await fetchNotifications();
    }
  };

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          if (!isOpen) fetchNotifications();
        }}
        title="Notifications"
        className="relative p-1.5 rounded-lg text-[#71717A] hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#8B5CF6] text-white text-[10px] font-bold flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 bg-[#111115] border border-white/15 rounded-xl shadow-2xl z-[200] overflow-hidden text-[#E4E4E7]">
          <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-[#0C0C0F]">
            <span className="text-xs font-bold uppercase tracking-wider text-white">Notifications</span>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="text-[11px] font-semibold text-[#8B5CF6] hover:text-[#A78BFA] cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-white/[0.06] custom-scrollbar">
            {notifications.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#71717A]">
                No notifications yet
              </div>
            ) : (
              notifications.map((n) => {
                const isPendingInvite =
                  n.type === 'invitation' && n.invitationId?.status === 'pending';
                return (
                  <div
                    key={n._id}
                    className={`p-3.5 text-xs ${n.isRead ? 'bg-transparent' : 'bg-[#8B5CF6]/10'}`}
                  >
                    <div className="font-semibold text-white">{n.title}</div>
                    <p className="text-[#A1A1AA] mt-0.5 leading-relaxed">{n.message}</p>
                    {isPendingInvite && (
                      <div className="flex items-center gap-2 mt-2.5">
                        <button
                          type="button"
                          onClick={() => handleInviteAction(n, 'accept')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#22C55E]/20 hover:bg-[#22C55E]/30 text-[#86EFAC] font-semibold cursor-pointer"
                        >
                          <Check size={12} /> Accept
                        </button>
                        <button
                          type="button"
                          onClick={() => handleInviteAction(n, 'decline')}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EF4444]/15 hover:bg-[#EF4444]/25 text-[#FCA5A5] font-semibold cursor-pointer"
                        >
                          <X size={12} /> Decline
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
