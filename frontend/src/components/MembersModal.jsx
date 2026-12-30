import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { X, Users, Mail, Shield, Trash2, Lock, Globe, Copy, Check, Ban } from 'lucide-react';

const MembersModal = ({ roomId, roomData, setRoomData, token, currentUserId, onClose }) => {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('Editor');
  const [invitations, setInvitations] = useState([]);
  const [loadingInvites, setLoadingInvites] = useState(false);
  const [statusMsg, setStatusMsg] = useState({ type: '', text: '' });
  const [copiedLink, setCopiedLink] = useState(false);

  const members = roomData?.members || [];
  const currentMember = members.find(
    (m) => (m.user?._id || m.user)?.toString() === currentUserId?.toString()
  );
  const myRole = currentMember?.role || 'Viewer';
  const canManage = myRole === 'Owner' || myRole === 'Admin';

  const fetchInvitations = useCallback(async () => {
    if (!canManage) return;
    setLoadingInvites(true);
    try {
      const res = await axios.get(`${API_BASE_URL}/api/rooms/${roomId}/invitations`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setInvitations(res.data);
    } catch {
      // Ignore if unauthorized
    } finally {
      setLoadingInvites(false);
    }
  }, [canManage, roomId, token]);

  useEffect(() => {
    fetchInvitations();
  }, [fetchInvitations]);

  const handleToggleVisibility = async () => {
    try {
      const nextPublic = !roomData?.isPublic;
      const res = await axios.patch(
        `${API_BASE_URL}/api/rooms/${roomId}/visibility`,
        { isPublic: nextPublic },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setRoomData((prev) => ({ ...prev, isPublic: res.data.isPublic }));
      setStatusMsg({
        type: 'success',
        text: res.data.isPublic ? 'Room is now Public (anyone with link can view).' : 'Room is now Private (invite-only).',
      });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.message || 'Failed to update visibility' });
    }
  };

  const handleSendInvite = async (e) => {
    e.preventDefault();
    setStatusMsg({ type: '', text: '' });
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/rooms/${roomId}/invitations`,
        { email: inviteEmail, role: inviteRole },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setInvitations((prev) => [res.data, ...prev]);
      setInviteEmail('');
      setStatusMsg({ type: 'success', text: `Invitation sent to ${res.data.inviteeEmail}` });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.message || 'Failed to send invitation' });
    }
  };

  const handleRoleChange = async (memberId, newRole) => {
    try {
      await axios.patch(
        `${API_BASE_URL}/api/rooms/${roomId}/members/${memberId}`,
        { role: newRole },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setRoomData((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          (m.user?._id || m.user)?.toString() === memberId ? { ...m, role: newRole } : m
        ),
      }));
      setStatusMsg({ type: 'success', text: `Role updated to ${newRole}` });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.message || 'Failed to update role' });
    }
  };

  const handleRemoveMember = async (memberId) => {
    try {
      await axios.delete(`${API_BASE_URL}/api/rooms/${roomId}/members/${memberId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setRoomData((prev) => ({
        ...prev,
        members: prev.members.filter((m) => (m.user?._id || m.user)?.toString() !== memberId),
      }));
      setStatusMsg({ type: 'success', text: 'Member removed and access revoked' });
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.message || 'Failed to remove member' });
    }
  };

  const handleRevokeInvite = async (invitationId) => {
    try {
      await axios.delete(`${API_BASE_URL}/api/rooms/${roomId}/invitations/${invitationId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setInvitations((prev) =>
        prev.map((inv) => (inv._id === invitationId ? { ...inv, status: 'revoked' } : inv))
      );
    } catch (err) {
      setStatusMsg({ type: 'error', text: err.response?.data?.message || 'Failed to revoke invitation' });
    }
  };

  const copyRoomLink = () => {
    navigator.clipboard?.writeText(`${window.location.origin}/room/${roomId}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1500);
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[1000] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#111115] border border-white/10 rounded-2xl w-full max-w-xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden text-[#E4E4E7]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#0C0C0F]">
          <div className="flex items-center gap-2.5">
            <Users size={18} className="text-[#8B5CF6]" />
            <h2 className="text-base font-bold text-white">Team &amp; Access Control</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[#71717A] hover:text-white p-1.5 rounded-lg hover:bg-white/10 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 custom-scrollbar">
          {statusMsg.text && (
            <div
              className={`px-4 py-2.5 rounded-xl text-xs font-medium border ${
                statusMsg.type === 'error'
                  ? 'bg-[#EF4444]/10 border-[#EF4444]/30 text-[#FCA5A5]'
                  : 'bg-[#22C55E]/10 border-[#22C55E]/30 text-[#86EFAC]'
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          {/* Visibility Banner */}
          <div className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#18181D] border border-white/[0.07]">
            <div className="flex items-center gap-3">
              {roomData?.isPublic ? (
                <Globe size={18} className="text-[#22C55E]" />
              ) : (
                <Lock size={18} className="text-[#8B5CF6]" />
              )}
              <div>
                <div className="text-sm font-semibold text-white">
                  {roomData?.isPublic ? 'Public Room' : 'Private Room (Invite-Only)'}
                </div>
                <div className="text-xs text-[#71717A]">
                  {roomData?.isPublic
                    ? 'Any signed-in user with the link can join as Viewer.'
                    : 'Only invited members can access this room.'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={copyRoomLink}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 flex items-center gap-1.5"
              >
                {copiedLink ? <Check size={12} className="text-[#4ADE80]" /> : <Copy size={12} />}
                <span>{copiedLink ? 'Copied' : 'Link'}</span>
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={handleToggleVisibility}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#8B5CF6]/20 hover:bg-[#8B5CF6]/30 text-[#C4B5FD] border border-[#8B5CF6]/30 cursor-pointer"
                >
                  {roomData?.isPublic ? 'Make Private' : 'Make Public'}
                </button>
              )}
            </div>
          </div>

          {/* Invite by Email */}
          {canManage && (
            <form onSubmit={handleSendInvite} className="space-y-2.5">
              <label className="text-xs font-bold text-[#A1A1AA] uppercase tracking-wider flex items-center gap-1.5">
                <Mail size={13} className="text-[#38BDF8]" />
                Invite Collaborator by Email
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="collaborator@company.com"
                  required
                  className="flex-1 bg-[#09090B] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#8B5CF6]"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="bg-[#09090B] border border-white/10 rounded-xl px-3 py-2.5 text-sm text-white outline-none"
                >
                  <option value="Editor">Editor</option>
                  <option value="Viewer">Viewer</option>
                  {myRole === 'Owner' && <option value="Admin">Admin</option>}
                </select>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] hover:opacity-90 shrink-0 cursor-pointer"
                >
                  Send Invite
                </button>
              </div>
            </form>
          )}

          {/* Members List */}
          <div>
            <h3 className="text-xs font-bold text-[#A1A1AA] uppercase tracking-wider mb-3 flex items-center gap-1.5">
              <Shield size={13} className="text-[#8B5CF6]" />
              Members ({members.length})
            </h3>
            <div className="space-y-2">
              {members.map((m) => {
                const memberUser = m.user || {};
                const memberId = (memberUser._id || m.user)?.toString();
                const isOwner = m.role === 'Owner';
                const isSelf = memberId === currentUserId?.toString();
                const canModifyThis =
                  canManage && !isOwner && !isSelf && !(myRole === 'Admin' && m.role === 'Admin');

                return (
                  <div
                    key={memberId}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#16161B] border border-white/[0.06]"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-white truncate">
                        {memberUser.fullName || memberUser.username || 'Member'}
                        {isSelf && <span className="text-[11px] text-[#71717A] ml-1.5">(You)</span>}
                      </div>
                      <div className="text-xs text-[#71717A] truncate">@{memberUser.username || 'user'}</div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canModifyThis ? (
                        <select
                          value={m.role}
                          onChange={(e) => handleRoleChange(memberId, e.target.value)}
                          className="bg-[#09090B] border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white outline-none"
                        >
                          <option value="Editor">Editor</option>
                          <option value="Viewer">Viewer</option>
                          {myRole === 'Owner' && <option value="Admin">Admin</option>}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white/5 text-[#A1A1AA] border border-white/10">
                          {m.role}
                        </span>
                      )}

                      {canModifyThis && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMember(memberId)}
                          title="Remove Member"
                          className="p-1.5 rounded-lg text-[#71717A] hover:text-[#EF4444] hover:bg-[#EF4444]/10 transition-colors cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pending Invitations */}
          {canManage && invitations.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-[#A1A1AA] uppercase tracking-wider mb-3">
                Invitations ({invitations.length})
              </h3>
              <div className="space-y-2">
                {loadingInvites ? (
                  <div className="text-xs text-[#71717A]">Loading invitations...</div>
                ) : (
                  invitations.map((inv) => (
                    <div
                      key={inv._id}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#141419] border border-white/[0.05] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-white truncate">{inv.inviteeEmail}</div>
                        <div className="text-[#71717A]">
                          Role: {inv.role} • Status: <span className="capitalize">{inv.status}</span>
                        </div>
                      </div>
                      {inv.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => handleRevokeInvite(inv._id)}
                          className="px-2.5 py-1 rounded-lg bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#FCA5A5] border border-[#EF4444]/25 flex items-center gap-1 cursor-pointer"
                        >
                          <Ban size={12} /> Revoke
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default MembersModal;
