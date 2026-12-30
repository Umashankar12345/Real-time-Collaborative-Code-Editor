import React, { useContext, useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { AuthContext } from '../contexts/AuthContext';
import { SettingsContext } from '../contexts/SettingsContext';
import {
  Home, Users, Settings, LogOut, Search, ChevronRight, Plus, Link as LinkIcon,
  X, Sun, Moon, FolderGit2, Activity as ActivityIcon, FileCode2, Layers,
  Clock, ExternalLink, Copy, Check, Menu, Sparkles, RefreshCw, AlertCircle,
  FilePlus2, FileEdit, UserPlus
} from 'lucide-react';
import SettingsModal from '../components/SettingsModal';
import NotificationBell from '../components/NotificationBell';

const formatRelativeTime = (dateString) => {
  if (!dateString) return '—';
  const diffMs = Date.now() - new Date(dateString).getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(dateString).toLocaleDateString();
};

const Dashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const { settings, updateSettings } = useContext(SettingsContext);
  const navigate = useNavigate();

  const [showSettings, setShowSettings] = useState(false);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [joinRoomId, setJoinRoomId] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dashboardData, setDashboardData] = useState({
    stats: {
      totalRoomsCreated: 0,
      activeRooms: 0,
      totalCollaborators: 0,
      filesCreated: 0,
    },
    rooms: [],
    recentActivity: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [isCreatingRoom, setIsCreatingRoom] = useState(false);
  const [showAllRooms, setShowAllRooms] = useState(false);
  const [copiedRoomId, setCopiedRoomId] = useState(null);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const headers = user?.token ? { Authorization: `Bearer ${user.token}` } : {};
      const res = await axios.get(`${API_BASE_URL}/api/rooms/dashboard`, { headers });
      setDashboardData(res.data);
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to load workspace data.');
    } finally {
      setLoading(false);
    }
  }, [user?.token]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleCreateRoom = async () => {
    if (isCreatingRoom) return;
    setIsCreatingRoom(true);
    setError('');
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/rooms`,
        { name: `Workspace ${Math.floor(1000 + Math.random() * 9000)}` },
        { headers: user?.token ? { Authorization: `Bearer ${user.token}` } : {} }
      );
      navigate(`/room/${res.data._id}`);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to create room.');
      setIsCreatingRoom(false);
    }
  };

  const handleJoinRoom = (e) => {
    if (e) e.preventDefault();
    const trimmed = joinRoomId.trim();
    if (trimmed) {
      const extracted = trimmed.includes('/room/')
        ? trimmed.split('/room/').pop().split(/[?#]/)[0]
        : trimmed;
      navigate(`/room/${extracted}`);
    }
  };

  const handleCopyId = (roomId) => {
    navigator.clipboard?.writeText(roomId);
    setCopiedRoomId(roomId);
    setTimeout(() => setCopiedRoomId(null), 1500);
  };

  const getAvatarInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length > 1) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const getActivityIcon = (type) => {
    switch (type) {
      case 'room_created':
        return <Sparkles size={14} className="text-[#8B5CF6]" />;
      case 'collaborator_joined':
        return <UserPlus size={14} className="text-[#38BDF8]" />;
      case 'file_created':
        return <FilePlus2 size={14} className="text-[#22C55E]" />;
      case 'file_updated':
      default:
        return <FileEdit size={14} className="text-[#A855F7]" />;
    }
  };

  const statCards = [
    {
      label: 'Total Rooms Created',
      value: dashboardData.stats.totalRoomsCreated,
      icon: FolderGit2,
      accent: 'from-[#3B82F6] to-[#6366F1]',
      badge: 'Owned',
    },
    {
      label: 'Active Rooms',
      value: dashboardData.stats.activeRooms,
      icon: ActivityIcon,
      accent: 'from-[#22C55E] to-[#10B981]',
      badge: 'Live now',
    },
    {
      label: 'Total Collaborators',
      value: dashboardData.stats.totalCollaborators,
      icon: Users,
      accent: 'from-[#8B5CF6] to-[#EC4899]',
      badge: 'Unique peers',
    },
    {
      label: 'Files Created',
      value: dashboardData.stats.filesCreated,
      icon: FileCode2,
      accent: 'from-[#00A8FF] to-[#8B5CF6]',
      badge: 'Persisted',
    },
  ];

  const displayedRooms = showAllRooms ? dashboardData.rooms : dashboardData.rooms.slice(0, 6);

  return (
    <div className="flex h-screen w-full bg-[#09090B] text-[#E4E4E7] font-sans overflow-hidden">
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}

      {/* Join Room Modal */}
      {showJoinModal && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[100] flex items-center justify-center animate-fade-in p-4"
          onClick={() => setShowJoinModal(false)}
        >
          <div
            className="bg-[#111115] border border-white/10 rounded-2xl w-full max-w-md shadow-[0_16px_50px_rgba(0,0,0,0.6)] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6 border-b border-white/[0.06] flex justify-between items-center bg-[#0C0C0F]">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <LinkIcon size={18} className="text-[#8B5CF6]" />
                Join a Room
              </h2>
              <button
                onClick={() => setShowJoinModal(false)}
                className="text-[#71717A] hover:text-white transition-colors bg-[#18181B] p-1.5 rounded-lg hover:bg-[#27272A]"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleJoinRoom} className="p-6">
              <div className="mb-6">
                <label className="block text-xs font-bold text-[#A1A1AA] mb-2 uppercase tracking-wider">
                  Room ID or Invite Link
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#71717A]">
                    <Search size={16} />
                  </div>
                  <input
                    type="text"
                    value={joinRoomId}
                    onChange={(e) => setJoinRoomId(e.target.value)}
                    placeholder="e.g. room-1234 or paste invite URL"
                    className="w-full bg-[#09090B] border border-white/10 text-white text-sm rounded-xl py-3 pl-10 pr-4 focus:outline-none focus:border-[#8B5CF6] transition-colors placeholder:text-[#52525B]"
                    autoFocus
                  />
                </div>
                <p className="text-xs text-[#71717A] mt-2 font-medium">
                  Enter the room ID or invite link shared by your collaborator.
                </p>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowJoinModal(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-[#A1A1AA] hover:text-white hover:bg-[#27272A] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!joinRoomId.trim()}
                  className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed shadow-[0_0_20px_rgba(139,92,246,0.3)]"
                >
                  Join Room
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-[260px] bg-[#0C0C0F] border-r border-white/[0.06] flex flex-col shrink-0 transform transition-transform duration-200 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-6 flex items-center justify-between border-b border-white/[0.06]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] flex items-center justify-center text-white font-bold shadow-[0_0_16px_rgba(59,130,246,0.35)]">
              &lt;/&gt;
            </div>
            <span className="font-bold text-white text-lg tracking-tight">CodeCollab</span>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden text-[#71717A] hover:text-white p-1"
            aria-label="Close sidebar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto py-6 px-4 custom-scrollbar">
          <div className="mb-2">
            <div
              onClick={() => { setShowAllRooms(false); setMobileMenuOpen(false); }}
              className="flex items-center gap-3 px-3 py-2.5 bg-gradient-to-r from-[#8B5CF6]/20 to-transparent border-l-2 border-[#8B5CF6] text-white rounded-r-lg cursor-pointer"
            >
              <Home size={18} className="text-[#8B5CF6]" />
              <span className="font-medium text-sm text-white">Dashboard</span>
            </div>
          </div>

          <div className="mt-6 mb-2">
            <span className="px-3 text-[11px] font-bold text-[#71717A] tracking-wider uppercase">
              Workspace
            </span>
          </div>
          <div className="space-y-1">
            <div
              onClick={() => { setShowAllRooms(true); setMobileMenuOpen(false); }}
              className="flex items-center gap-3 px-3 py-2 text-[#A1A1AA] hover:text-white hover:bg-[#16161B] rounded-lg cursor-pointer transition-colors text-sm"
            >
              <Layers size={18} /> <span className="font-medium">All Rooms</span>
            </div>
            <div
              onClick={() => { setShowJoinModal(true); setMobileMenuOpen(false); }}
              className="flex items-center gap-3 px-3 py-2 text-[#A1A1AA] hover:text-white hover:bg-[#16161B] rounded-lg cursor-pointer transition-colors text-sm"
            >
              <Users size={18} /> <span className="font-medium">Join Room</span>
            </div>
          </div>

          <div className="mt-6 mb-2">
            <span className="px-3 text-[11px] font-bold text-[#71717A] tracking-wider uppercase">
              Account
            </span>
          </div>
          <div className="space-y-1">
            <div
              onClick={() => { setShowSettings(true); setMobileMenuOpen(false); }}
              className="flex items-center gap-3 px-3 py-2 text-[#A1A1AA] hover:text-white hover:bg-[#16161B] rounded-lg cursor-pointer transition-colors text-sm"
            >
              <Settings size={18} /> <span className="font-medium">Settings</span>
            </div>
            <div
              onClick={handleLogout}
              className="flex items-center gap-3 px-3 py-2 text-[#A1A1AA] hover:text-[#EF4444] hover:bg-[#16161B] rounded-lg cursor-pointer transition-colors text-sm"
            >
              <LogOut size={18} /> <span className="font-medium">Log out</span>
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#09090B]">
        {/* HEADER */}
        <header className="relative z-[60] h-16 border-b border-white/[0.06] flex items-center justify-between lg:justify-end px-4 sm:px-8 bg-[#09090B]/80 backdrop-blur-md shrink-0">
          <button
            onClick={() => setMobileMenuOpen(true)}
            className="lg:hidden text-[#A1A1AA] hover:text-white p-2 rounded-lg hover:bg-white/5"
            aria-label="Open menu"
          >
            <Menu size={20} />
          </button>

          <div className="flex items-center gap-4 sm:gap-5">
            <div className="flex items-center gap-3">
              <button
                onClick={fetchDashboard}
                className="text-[#71717A] hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/5"
                title="Refresh Dashboard"
              >
                <RefreshCw size={17} className={loading ? 'animate-spin' : ''} />
              </button>
              <NotificationBell token={user?.token} />
              <div
                onClick={() =>
                  updateSettings({ uiTheme: settings.uiTheme === 'dark' ? 'light' : 'dark' })
                }
                className="cursor-pointer text-[#71717A] hover:text-white transition-colors no-invert p-1.5 rounded-lg hover:bg-white/5"
                title="Toggle Light/Dark Mode"
              >
                {settings.uiTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </div>
              <a
                href="https://github.com"
                target="_blank"
                rel="noreferrer"
                className="cursor-pointer text-[#71717A] hover:text-white transition-colors p-1.5 rounded-lg hover:bg-white/5"
                title="GitHub"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.02c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A4.8 4.8 0 0 0 8 18v4" />
                  <path d="M9 18c-4.51 2-5-2-7-2" />
                </svg>
              </a>
            </div>

            <div className="h-7 w-px bg-white/[0.06]" />

            <div className="flex items-center gap-3">
              <div className="hidden sm:flex flex-col items-end">
                <span className="text-sm font-semibold text-white">
                  {user?.fullName || user?.username || 'Developer'}
                </span>
                <span className="text-[11px] text-[#71717A] font-medium">
                  {user?.email || ''}
                </span>
              </div>
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] flex items-center justify-center text-white text-xs font-bold border border-white/10 shadow-sm">
                {getAvatarInitials(user?.fullName || user?.username)}
              </div>
            </div>
          </div>
        </header>

        {/* DASHBOARD SCROLLABLE CONTENT */}
        <main className="flex-1 overflow-y-auto p-4 sm:p-8 custom-scrollbar">
          <div className="max-w-7xl mx-auto space-y-8">
            {/* Error Banner */}
            {error && (
              <div className="flex items-center justify-between gap-4 bg-[#EF4444]/10 border border-[#EF4444]/25 text-[#FCA5A5] px-4 py-3 rounded-xl text-sm">
                <div className="flex items-center gap-2.5">
                  <AlertCircle size={18} className="text-[#EF4444] shrink-0" />
                  <span>{error}</span>
                </div>
                <button
                  onClick={fetchDashboard}
                  className="px-3 py-1 rounded-lg bg-[#EF4444]/20 hover:bg-[#EF4444]/30 text-white text-xs font-semibold transition-colors shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {/* 1. WELCOME HEADER */}
            <section className="relative overflow-hidden bg-[#101014] border border-white/[0.07] rounded-2xl p-6 sm:p-8">
              <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#8B5CF6]/15 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute -bottom-24 -left-24 w-64 h-64 bg-[#3B82F6]/10 rounded-full blur-3xl pointer-events-none" />

              <div className="relative flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                    Welcome back, {user?.fullName || user?.username} 👋
                  </h1>
                  <p className="text-[#A1A1AA] text-sm sm:text-base mt-1.5">
                    Your collaborative development workspace.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    onClick={handleCreateRoom}
                    disabled={isCreatingRoom}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white bg-gradient-to-r from-[#3B82F6] to-[#8B5CF6] hover:opacity-95 transition-all shadow-[0_0_24px_rgba(99,102,241,0.3)] disabled:opacity-60 cursor-pointer"
                  >
                    <Plus size={16} />
                    <span>{isCreatingRoom ? 'Creating...' : 'Create New Room'}</span>
                  </button>
                  <button
                    onClick={() => setShowJoinModal(true)}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-[#E4E4E7] bg-[#18181D] hover:bg-[#22222A] border border-white/10 transition-colors cursor-pointer"
                  >
                    <LinkIcon size={15} className="text-[#8B5CF6]" />
                    <span>Join Room</span>
                  </button>
                </div>
              </div>
            </section>

            {/* 2. WORKSPACE STATISTICS */}
            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {statCards.map((card) => {
                const Icon = card.icon;
                return (
                  <div
                    key={card.label}
                    className="bg-[#101014] border border-white/[0.07] hover:border-white/[0.14] rounded-xl p-5 transition-all duration-200"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div
                        className={`w-10 h-10 rounded-lg bg-gradient-to-br ${card.accent} flex items-center justify-center text-white shadow-sm`}
                      >
                        <Icon size={18} />
                      </div>
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-white/[0.05] text-[#A1A1AA] border border-white/[0.06]">
                        {card.badge}
                      </span>
                    </div>
                    {loading ? (
                      <div className="h-8 w-16 bg-white/10 rounded animate-pulse mb-1" />
                    ) : (
                      <div className="text-3xl font-bold text-white tracking-tight">
                        {card.value}
                      </div>
                    )}
                    <div className="text-xs font-medium text-[#71717A] mt-1">{card.label}</div>
                  </div>
                );
              })}
            </section>

            {/* MAIN GRID: RECENT ROOMS + RECENT ACTIVITY */}
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              {/* 3. RECENT ROOMS */}
              <section className="xl:col-span-2 bg-[#101014] border border-white/[0.07] rounded-2xl p-6 flex flex-col">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      {showAllRooms ? 'All Authorized Rooms' : 'Recent Rooms'}
                    </h2>
                    <p className="text-xs text-[#71717A] mt-0.5">
                      Reopen rooms you created or joined
                    </p>
                  </div>
                  {dashboardData.rooms.length > 6 && (
                    <button
                      onClick={() => setShowAllRooms(!showAllRooms)}
                      className="text-xs font-semibold text-[#8B5CF6] hover:text-[#A78BFA] transition-colors cursor-pointer"
                    >
                      {showAllRooms ? 'Show Recent' : `View All (${dashboardData.rooms.length})`}
                    </button>
                  )}
                </div>

                {loading ? (
                  <div className="space-y-3">
                    {[1, 2, 3].map((n) => (
                      <div
                        key={n}
                        className="h-20 rounded-xl bg-white/[0.03] border border-white/[0.05] animate-pulse"
                      />
                    ))}
                  </div>
                ) : displayedRooms.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/10 rounded-xl bg-[#0C0C0F]">
                    <FolderGit2 size={28} className="text-[#52525B] mb-3" />
                    <p className="text-sm font-medium text-[#E4E4E7]">No rooms yet</p>
                    <p className="text-xs text-[#71717A] mt-1 max-w-xs">
                      Create a new collaborative room or join one using an invite ID.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {displayedRooms.map((room) => (
                      <div
                        key={room._id}
                        className="group bg-[#141419] hover:bg-[#18181F] border border-white/[0.06] hover:border-[#8B5CF6]/40 rounded-xl p-4 transition-all duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="font-semibold text-white text-sm truncate">
                              {room.name}
                            </span>
                            {room.isActive && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#22C55E]/15 text-[#4ADE80] border border-[#22C55E]/25">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#4ADE80] animate-pulse" />
                                Active
                              </span>
                            )}
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white/[0.05] text-[#A1A1AA] border border-white/[0.06]">
                              {room.role}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#71717A]">
                            <button
                              type="button"
                              onClick={() => handleCopyId(room._id)}
                              className="inline-flex items-center gap-1 font-mono text-[11px] text-[#A1A1AA] hover:text-white transition-colors cursor-pointer"
                              title="Copy Room ID"
                            >
                              <span>ID: {room._id.slice(0, 8)}...</span>
                              {copiedRoomId === room._id ? (
                                <Check size={12} className="text-[#4ADE80]" />
                              ) : (
                                <Copy size={11} />
                              )}
                            </button>
                            <span className="inline-flex items-center gap-1">
                              <FileCode2 size={12} className="text-[#38BDF8]" />
                              {room.language ? room.language.toUpperCase() : 'No files'}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Users size={12} className="text-[#8B5CF6]" />
                              {room.membersCount} {room.membersCount === 1 ? 'member' : 'members'}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} />
                              {formatRelativeTime(room.updatedAt)}
                            </span>
                          </div>
                        </div>

                        <button
                          onClick={() => navigate(`/room/${room._id}`)}
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-[#23232D] hover:bg-gradient-to-r hover:from-[#3B82F6] hover:to-[#8B5CF6] border border-white/10 transition-all shrink-0 cursor-pointer"
                        >
                          <span>Open Room</span>
                          <ExternalLink size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* 4. RECENT ACTIVITY */}
              <section className="bg-[#101014] border border-white/[0.07] rounded-2xl p-6 flex flex-col">
                <div className="mb-5">
                  <h2 className="text-base font-semibold text-white">Recent Activity</h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Persisted events across your rooms
                  </p>
                </div>

                {loading ? (
                  <div className="space-y-4">
                    {[1, 2, 3, 4].map((n) => (
                      <div key={n} className="h-12 rounded-lg bg-white/[0.03] animate-pulse" />
                    ))}
                  </div>
                ) : dashboardData.recentActivity.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center py-12 text-center border border-dashed border-white/10 rounded-xl bg-[#0C0C0F]">
                    <ActivityIcon size={26} className="text-[#52525B] mb-2.5" />
                    <p className="text-sm font-medium text-[#E4E4E7]">No activity yet</p>
                    <p className="text-xs text-[#71717A] mt-1">
                      Room, collaborator, and file events will appear here.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 max-h-[420px] overflow-y-auto pr-1 custom-scrollbar">
                    {dashboardData.recentActivity.map((item) => (
                      <div
                        key={item._id}
                        className="flex items-start gap-3 pb-3.5 border-b border-white/[0.05] last:border-0 last:pb-0"
                      >
                        <div className="w-7 h-7 rounded-lg bg-[#18181F] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
                          {getActivityIcon(item.type)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs text-[#E4E4E7] leading-relaxed">
                            <span className="font-semibold text-white">{item.actorName}</span>{' '}
                            <span className="text-[#A1A1AA]">{item.message}</span>
                          </p>
                          <div className="flex items-center gap-2 mt-1 text-[11px] text-[#71717A]">
                            <button
                              type="button"
                              onClick={() => item.roomId && navigate(`/room/${item.roomId}`)}
                              className="hover:text-[#A78BFA] truncate max-w-[140px] cursor-pointer"
                            >
                              {item.roomName}
                            </button>
                            <span>•</span>
                            <span>{formatRelativeTime(item.createdAt)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* 5. QUICK ACTIONS */}
            <section>
              <h2 className="text-sm font-semibold text-white mb-4">Quick Actions</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div
                  onClick={handleCreateRoom}
                  className="bg-[#101014] border border-white/[0.07] hover:border-[#3B82F6]/50 p-5 rounded-xl cursor-pointer group transition-all duration-200 hover:-translate-y-0.5"
                >
                  <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-[#3B82F6] to-[#8B5CF6] text-white flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                    <Plus size={19} />
                  </div>
                  <h3 className="font-semibold text-white text-sm mb-1">Create Room</h3>
                  <p className="text-xs text-[#71717A]">Start a new collaborative session</p>
                  <div className="flex justify-end text-[#3B82F6] mt-3 opacity-70 group-hover:opacity-100 group-hover:translate-x-1 transition-all">
                    <ChevronRight size={16} />
                  </div>
                </div>

                <div
                  onClick={() => setShowJoinModal(true)}
                  className="bg-[#101014] border border-white/[0.07] hover:border-[#8B5CF6]/50 p-5 rounded-xl cursor-pointer group transition-all duration-200 hover:-translate-y-0.5"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#8B5CF6]/15 text-[#A78BFA] flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                    <LinkIcon size={19} />
                  </div>
                  <h3 className="font-semibold text-white text-sm mb-1">Join Room</h3>
                  <p className="text-xs text-[#71717A]">Enter a room ID or invite link</p>
                  <div className="flex justify-end text-[#8B5CF6] mt-3 opacity-70 group-hover:opacity-100 group-hover:translate-x-1 transition-all">
                    <ChevronRight size={16} />
                  </div>
                </div>

                <div
                  onClick={() => setShowAllRooms(true)}
                  className="bg-[#101014] border border-white/[0.07] hover:border-[#38BDF8]/50 p-5 rounded-xl cursor-pointer group transition-all duration-200 hover:-translate-y-0.5"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                    <Layers size={19} />
                  </div>
                  <h3 className="font-semibold text-white text-sm mb-1">View All Rooms</h3>
                  <p className="text-xs text-[#71717A]">Browse all authorized workspaces</p>
                  <div className="flex justify-end text-[#38BDF8] mt-3 opacity-70 group-hover:opacity-100 group-hover:translate-x-1 transition-all">
                    <ChevronRight size={16} />
                  </div>
                </div>

                <div
                  onClick={() => setShowSettings(true)}
                  className="bg-[#101014] border border-white/[0.07] hover:border-white/25 p-5 rounded-xl cursor-pointer group transition-all duration-200 hover:-translate-y-0.5"
                >
                  <div className="w-10 h-10 rounded-lg bg-white/[0.06] text-[#E4E4E7] flex items-center justify-center mb-4 group-hover:scale-105 transition-transform">
                    <Settings size={19} />
                  </div>
                  <h3 className="font-semibold text-white text-sm mb-1">Account Settings</h3>
                  <p className="text-xs text-[#71717A]">Customize editor &amp; theme</p>
                  <div className="flex justify-end text-[#A1A1AA] mt-3 opacity-70 group-hover:opacity-100 group-hover:translate-x-1 transition-all">
                    <ChevronRight size={16} />
                  </div>
                </div>
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
};

export default Dashboard;
