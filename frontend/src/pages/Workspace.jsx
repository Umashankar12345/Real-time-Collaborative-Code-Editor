import React, { useEffect, useState, useContext } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import io from 'socket.io-client';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { AuthContext } from '../contexts/AuthContext';
import { SettingsContext } from '../contexts/SettingsContext';
import TopHeader from '../components/TopHeader';
import FileExplorer from '../components/FileExplorer';
import EditorArea from '../components/EditorArea';
import ChatPanel from '../components/ChatPanel';
import BottomPanel from '../components/BottomPanel';
import SettingsModal from '../components/SettingsModal';
import StatusBar from '../components/StatusBar';
import { Files, Settings as SettingsIcon } from 'lucide-react';

const Workspace = () => {
  const { roomId } = useParams();
  const { user, logout } = useContext(AuthContext);
  const { settings } = useContext(SettingsContext);
  const navigate = useNavigate();
  
  const [socket, setSocket] = useState(null);
  const [connectionStatus, setConnectionStatus] = useState('Connecting');
  const [collaborators, setCollaborators] = useState([]);
  const [files, setFiles] = useState([]);
  
  // Tab Management
  const [openFiles, setOpenFiles] = useState([]);
  const [activeFileId, setActiveFileId] = useState(null);

  // Layout & Editor UI State
  const [showSettings, setShowSettings] = useState(false);
  const [showBottomPanel, setShowBottomPanel] = useState(true);
  const [showExplorer, setShowExplorer] = useState(true);
  const [cursorPosition, setCursorPosition] = useState({ lineNumber: 1, column: 1 });
  const [followingUsername, setFollowingUsername] = useState(null);

  // Execution State
  const [executionResult, setExecutionResult] = useState(null);
  const [isExecuting, setIsExecuting] = useState(false);
  
  useEffect(() => {
    if (!user?.token) return;

    let newSocket;
    let isMounted = true;

    const initRoomAndSocket = async () => {
      try {
        const headers = { Authorization: `Bearer ${user.token}` };
        // Ensure user is registered as a room member (Owner or Viewer) before joining socket/fetching files
        await axios.get(`${API_BASE_URL}/api/rooms/${roomId}`, { headers });
        const filesRes = await axios.get(`${API_BASE_URL}/api/rooms/${roomId}/files`, { headers });
        if (isMounted) {
          setFiles(filesRes.data);
        }
      } catch (error) {
        console.error('Error initializing room:', error);
        if (error.response?.status === 401) {
          handleLogout();
          return;
        }
      }

      if (!isMounted) return;

      newSocket = io(API_BASE_URL, {
        auth: { token: user.token },
        withCredentials: true,
      });

      setSocket(newSocket);

      newSocket.on('connect', () => {
        setConnectionStatus('Connected');
        newSocket.emit('room:join', { roomId });
      });

      newSocket.on('disconnect', () => {
        setConnectionStatus('Disconnected');
      });

      newSocket.on('connect_error', (err) => {
        setConnectionStatus('Reconnecting...');
        if (err.message === 'Authentication error' || err.message === 'invalid token' || err.message === 'xhr poll error') {
          handleLogout();
        }
      });

      newSocket.on('presence:list', (users) => setCollaborators(users));
      newSocket.on('presence:user-joined', (newUser) => {
        setCollaborators(prev => {
          if (!prev.find(u => u.username === newUser.username)) {
            return [...prev, newUser];
          }
          return prev;
        });
      });
      newSocket.on('presence:user-left', ({ username }) => {
        setCollaborators(prev => prev.filter(u => u.username !== username));
      });

      newSocket.on('file:created', (file) => setFiles(prev => [...prev, file]));
      newSocket.on('file:renamed', ({ fileId, name }) => setFiles(prev => prev.map(f => (f.id || f._id) === fileId ? { ...f, name } : f)));
      newSocket.on('file:deleted', ({ fileId, deletedIds }) => {
        const idsToRemove = deletedIds && deletedIds.length > 0 ? deletedIds : [fileId];
        setFiles(prev => prev.filter(f => !idsToRemove.includes(f.id || f._id)));
        setOpenFiles(prev => prev.filter(id => !idsToRemove.includes(id)));
        setActiveFileId(prev => (idsToRemove.includes(prev) ? null : prev));
      });
      newSocket.on('file:language-changed', ({ fileId, language }) => setFiles(prev => prev.map(f => (f.id || f._id) === fileId ? { ...f, language } : f)));
    };

    initRoomAndSocket();

    return () => {
      isMounted = false;
      if (newSocket) newSocket.disconnect();
    };
  }, [roomId, user?.token]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const handleOpenFile = (fileId) => {
    if (!openFiles.includes(fileId)) {
      setOpenFiles([...openFiles, fileId]);
    }
    setActiveFileId(fileId);
  };

  const handleCloseTab = (fileId) => {
    const newOpenFiles = openFiles.filter(id => id !== fileId);
    setOpenFiles(newOpenFiles);
    if (activeFileId === fileId) {
      setActiveFileId(newOpenFiles.length > 0 ? newOpenFiles[newOpenFiles.length - 1] : null);
    }
  };

  const handleLanguageChange = async (newLang) => {
    if (!activeFileId || !newLang) return;
    const prevLang = files.find(f => (f.id || f._id) === activeFileId)?.language;
    setFiles(prev => prev.map(f => (f.id || f._id) === activeFileId ? { ...f, language: newLang } : f));

    try {
      await axios.put(
        `${API_BASE_URL}/api/rooms/${roomId}/files/${activeFileId}/language`,
        { language: newLang },
        { headers: { Authorization: `Bearer ${user.token}` } }
      );
      socket?.emit('file:language', { roomId, fileId: activeFileId, language: newLang });
    } catch (err) {
      console.error('Error updating language:', err);
      if (prevLang) {
        setFiles(prev => prev.map(f => (f.id || f._id) === activeFileId ? { ...f, language: prevLang } : f));
      }
    }
  };

  return (
    <div className="flex flex-col h-screen w-full bg-[#1e1e1e] overflow-hidden font-sans">
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}
      
      {/* Optional Top Header (Title bar) */}
      <TopHeader 
        roomId={roomId}
        connectionStatus={connectionStatus}
        collaborators={collaborators}
        username={user.username}
        followingUsername={followingUsername}
        onToggleFollow={(targetUsername) =>
          setFollowingUsername(prev => (prev === targetUsername ? null : targetUsername))
        }
        onLogout={handleLogout}
        onOpenSettings={() => setShowSettings(true)}
      />
      
      {/* Main IDE Content */}
      <div className="flex flex-1 overflow-hidden h-[calc(100vh-var(--header-height)-24px)]">
        
        {/* Activity Bar (VS Code Left Strip) */}
        <div className="w-[var(--activity-bar-width)] bg-[#333333] flex flex-col items-center py-2 gap-4 border-r border-[#252526] shrink-0 z-10 text-[#858585]">
          <div
            onClick={() => setShowExplorer(prev => !prev)}
            className={`p-2 cursor-pointer transition-colors ${showExplorer ? 'text-white border-l-2 border-[#007acc]' : 'hover:text-white'}`}
            title="Toggle Explorer"
          >
            <Files size={24} strokeWidth={1.5} />
          </div>
          <div className="mt-auto p-2 hover:text-white cursor-pointer" onClick={() => setShowSettings(true)} title="Settings"><SettingsIcon size={24} strokeWidth={1.5} /></div>
        </div>

        {/* Side Bar (File Explorer) */}
        {showExplorer && (
          <div className="w-[var(--sidebar-width)] bg-[#252526] flex flex-col overflow-hidden shrink-0">
            <FileExplorer 
              roomId={roomId}
              token={user.token}
              files={files}
              setFiles={setFiles}
              activeFileId={activeFileId}
              onOpenFile={handleOpenFile}
              socket={socket}
            />
          </div>
        )}
        
        {/* Editor Group */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#1e1e1e] border-l border-[#3b3b3b]">
          {/* Main Editor View */}
          <div className="flex-1 overflow-hidden flex flex-col relative z-0">
            <EditorArea 
              roomId={roomId}
              token={user.token}
              files={files}
              setFiles={setFiles}
              openFiles={openFiles}
              activeFileId={activeFileId}
              setActiveFileId={setActiveFileId}
              handleCloseTab={handleCloseTab}
              socket={socket}
              followingUsername={followingUsername}
              onStopFollowing={() => setFollowingUsername(null)}
              onCursorChange={setCursorPosition}
              onLanguageChange={handleLanguageChange}
              onToggleBottomPanel={() => setShowBottomPanel(!showBottomPanel)}
              setExecutionResult={setExecutionResult}
              setIsExecuting={setIsExecuting}
              isExecuting={isExecuting}
              setShowBottomPanel={setShowBottomPanel}
            />
          </div>
          
          {/* Panel (Terminal/Output) */}
          <div className={`transition-all duration-300 ease-in-out bg-[#1e1e1e] flex flex-col border-t border-[#3b3b3b] ${showBottomPanel ? 'h-[250px]' : 'h-0 border-0'}`}>
            <BottomPanel 
              isOpen={showBottomPanel} 
              onClose={() => setShowBottomPanel(false)} 
              executionResult={executionResult}
              isExecuting={isExecuting}
            />
          </div>
        </div>

        {/* Right Sidebar (Chat) */}
        <div className="w-[300px] bg-[#252526] flex flex-col overflow-hidden border-l border-[#3b3b3b] shrink-0">
          <ChatPanel 
            socket={socket} 
            roomId={roomId} 
            username={user.username} 
          />
        </div>
      </div>
      
      {/* Bottom Status Bar */}
      <StatusBar 
        connectionStatus={connectionStatus} 
        language={files.find(f => (f.id || f._id) === activeFileId)?.language}
        hasActiveFile={Boolean(activeFileId)}
        cursorPosition={cursorPosition}
        tabSize={settings.tabSize}
        onLanguageChange={handleLanguageChange}
      />
    </div>
  );
};

export default Workspace;
