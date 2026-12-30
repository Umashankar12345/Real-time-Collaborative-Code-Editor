import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import { API_BASE_URL } from '../config/api';
import { detectLanguageFromFilename } from '../config/languages';
import {
  File, Trash2, Edit2, FolderPlus, FileText, Download,
  Folder, FolderOpen, ChevronRight, ChevronDown
} from 'lucide-react';

const FileExplorer = ({ roomId, token, files, setFiles, activeFileId, onOpenFile, socket }) => {
  const [creatingState, setCreatingState] = useState(null); // { type: 'file' | 'folder', parentId: string | null }
  const [newItemName, setNewItemName] = useState('');

  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');

  const [expandedFolders, setExpandedFolders] = useState(new Set());
  const [selectedFolderId, setSelectedFolderId] = useState(null);
  const [contextMenu, setContextMenu] = useState(null);

  useEffect(() => {
    const handleClick = () => setContextMenu(null);
    window.addEventListener('click', handleClick);
    return () => window.removeEventListener('click', handleClick);
  }, []);

  const getItemId = (item) => item?.id || item?._id;

  const toggleFolder = (folderId) => {
    setSelectedFolderId(folderId);
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  const startCreating = (type, parentId = null) => {
    if (parentId) {
      setExpandedFolders((prev) => new Set(prev).add(parentId));
    }
    setCreatingState({ type, parentId });
    setNewItemName('');
  };

  const handleCreateItem = async () => {
    if (!creatingState || !newItemName.trim()) {
      setCreatingState(null);
      return;
    }
    const { type, parentId } = creatingState;
    const trimmedName = newItemName.trim();
    const detectedLanguage = type === 'folder' ? 'plaintext' : detectLanguageFromFilename(trimmedName);

    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/rooms/${roomId}/files`,
        {
          name: trimmedName,
          type,
          parentId: parentId || null,
          language: detectedLanguage,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const created = res.data;
      const createdId = getItemId(created);
      setFiles((prev) => [...prev, created]);
      setCreatingState(null);
      setNewItemName('');

      if (type === 'folder') {
        setExpandedFolders((prev) => new Set(prev).add(createdId));
        setSelectedFolderId(createdId);
      } else {
        onOpenFile(createdId);
      }

      socket?.emit('file:create', { roomId, file: created });
    } catch (error) {
      console.error('Error creating item', error);
      setCreatingState(null);
    }
  };

  const handleDeleteItem = async (id) => {
    try {
      const res = await axios.delete(`${API_BASE_URL}/api/rooms/${roomId}/files/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const deletedIds = res.data?.deletedIds || [id];
      setFiles((prev) => prev.filter((f) => !deletedIds.includes(getItemId(f))));
      socket?.emit('file:delete', { roomId, fileId: id, deletedIds });
    } catch (error) {
      console.error('Error deleting item', error);
    }
  };

  const handleRenameItem = async (id) => {
    if (!editName.trim()) {
      setEditingId(null);
      return;
    }
    const trimmed = editName.trim();
    try {
      await axios.put(
        `${API_BASE_URL}/api/rooms/${roomId}/files/${id}/rename`,
        { name: trimmed },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setFiles((prev) => prev.map((f) => (getItemId(f) === id ? { ...f, name: trimmed } : f)));
      setEditingId(null);

      socket?.emit('file:rename', { roomId, fileId: id, name: trimmed });
    } catch (error) {
      console.error('Error renaming item', error);
      setEditingId(null);
    }
  };

  const downloadFile = (file) => {
    const blob = new Blob([file.content || ''], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleContextMenu = (e, file) => {
    e.preventDefault();
    e.stopPropagation();
    setContextMenu({
      x: e.pageX,
      y: e.pageY,
      file,
    });
  };

  // Group items by parentId and sort folders first, then alphabetically
  const childrenByParent = useMemo(() => {
    const map = new Map();
    for (const item of files) {
      const pId = item.parentId ? item.parentId.toString() : 'root';
      if (!map.has(pId)) map.set(pId, []);
      map.get(pId).push(item);
    }
    for (const [, list] of map) {
      list.sort((a, b) => {
        if (a.type === 'folder' && b.type !== 'folder') return -1;
        if (a.type !== 'folder' && b.type === 'folder') return 1;
        return a.name.localeCompare(b.name);
      });
    }
    return map;
  }, [files]);

  const renderCreationInput = (depth) => {
    if (!creatingState) return null;
    const isFolder = creatingState.type === 'folder';
    return (
      <div
        className="py-1.5 pr-2 flex items-center gap-2 animate-fade-in"
        style={{ paddingLeft: `${12 + depth * 14}px` }}
      >
        {isFolder ? (
          <Folder size={15} className="text-[#8B5CF6] shrink-0" />
        ) : (
          <File size={15} className="text-[var(--text-secondary)] shrink-0" />
        )}
        <input
          autoFocus
          value={newItemName}
          onChange={(e) => setNewItemName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleCreateItem();
            if (e.key === 'Escape') setCreatingState(null);
          }}
          onBlur={() => setCreatingState(null)}
          className="flex-1 min-w-0 bg-black/40 border border-[var(--accent-color)] rounded text-white px-2 py-0.5 text-[13px] outline-none shadow-[0_0_8px_rgba(59,130,246,0.4)]"
          placeholder={isFolder ? 'Folder name...' : 'Filename...'}
        />
      </div>
    );
  };

  const renderTree = (parentKey = 'root', depth = 0) => {
    const items = childrenByParent.get(parentKey) || [];
    return (
      <>
        {creatingState && (creatingState.parentId || 'root') === parentKey && renderCreationInput(depth)}
        {items.map((item) => {
          const itemId = getItemId(item);
          const isFolder = item.type === 'folder';
          const isExpanded = expandedFolders.has(itemId);
          const isActive = isFolder ? selectedFolderId === itemId : activeFileId === itemId;

          return (
            <div key={itemId}>
              <div
                onClick={() => {
                  if (isFolder) {
                    toggleFolder(itemId);
                  } else {
                    setSelectedFolderId(item.parentId || null);
                    onOpenFile(itemId);
                  }
                }}
                onContextMenu={(e) => handleContextMenu(e, item)}
                style={{ paddingLeft: `${10 + depth * 14}px` }}
                className={`pr-2 py-1.5 flex items-center cursor-pointer rounded-lg mx-1 transition-all duration-150 group ${
                  isActive
                    ? 'bg-[var(--accent-color)]/20 text-[var(--text-accent)] border border-[var(--accent-color)]/30'
                    : 'text-[var(--text-primary)] hover:bg-white/5 border border-transparent'
                }`}
              >
                {isFolder ? (
                  <>
                    {isExpanded ? (
                      <ChevronDown size={14} className="mr-1 text-[#71717A] shrink-0" />
                    ) : (
                      <ChevronRight size={14} className="mr-1 text-[#71717A] shrink-0" />
                    )}
                    {isExpanded ? (
                      <FolderOpen size={15} className="mr-2 text-[#8B5CF6] shrink-0" />
                    ) : (
                      <Folder size={15} className="mr-2 text-[#8B5CF6] shrink-0" />
                    )}
                  </>
                ) : (
                  <File
                    size={15}
                    className={`mr-2 ml-3.5 shrink-0 transition-colors ${
                      activeFileId === itemId
                        ? 'text-[var(--accent-color)]'
                        : 'text-[var(--text-secondary)] group-hover:text-gray-300'
                    }`}
                  />
                )}

                {editingId === itemId ? (
                  <input
                    autoFocus
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.stopPropagation();
                        handleRenameItem(itemId);
                      }
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setEditingId(null);
                      }
                    }}
                    onBlur={() => handleRenameItem(itemId)}
                    className="flex-1 min-w-0 bg-black/50 border border-[var(--accent-color)] rounded text-white px-1.5 py-0.5 text-[13px] outline-none"
                  />
                ) : (
                  <span className="truncate font-medium text-[13px]">{item.name}</span>
                )}
              </div>

              {isFolder && isExpanded && renderTree(itemId, depth + 1)}
            </div>
          );
        })}
      </>
    );
  };

  return (
    <div
      className="flex flex-col h-full bg-transparent w-full relative"
      onContextMenu={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          setContextMenu({ x: e.pageX, y: e.pageY, file: null });
        }
      }}
    >
      <div className="px-4 py-3 border-b border-[var(--border-color)] flex justify-between items-center bg-black/20">
        <span className="text-[11px] font-bold tracking-widest text-[var(--text-secondary)]">
          EXPLORER
        </span>
        <div className="flex gap-1">
          <button
            onClick={() => startCreating('file', selectedFolderId)}
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-white/10 hover:text-white transition-colors"
            title="New File"
          >
            <FileText size={16} />
          </button>
          <button
            onClick={() => startCreating('folder', selectedFolderId)}
            className="p-1.5 rounded-md text-[var(--text-secondary)] hover:bg-white/10 hover:text-white transition-colors"
            title="New Folder"
          >
            <FolderPlus size={16} />
          </button>
        </div>
      </div>

      <div
        className="flex-1 overflow-y-auto py-2"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            setSelectedFolderId(null);
          }
        }}
      >
        <div className="flex flex-col gap-0.5 px-1">
          {files.length === 0 && !creatingState ? (
            <div className="px-4 py-6 text-center text-xs text-[#71717A]">
              No files yet. Create a file or folder above.
            </div>
          ) : (
            renderTree('root', 0)
          )}
        </div>
      </div>

      {contextMenu && (
        <div
          className="fixed bg-[var(--bg-secondary)] backdrop-blur-xl border border-[var(--border-light)] rounded-lg py-1.5 z-[1000] min-w-[165px] shadow-2xl animate-fade-in"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
          {contextMenu.file ? (
            <>
              {contextMenu.file.type === 'folder' && (
                <>
                  <div
                    className="px-4 py-2 cursor-pointer flex items-center gap-2.5 text-[13px] hover:bg-white/10 transition-colors text-[var(--text-primary)]"
                    onClick={() => startCreating('file', getItemId(contextMenu.file))}
                  >
                    <FileText size={15} /> New File
                  </div>
                  <div
                    className="px-4 py-2 cursor-pointer flex items-center gap-2.5 text-[13px] hover:bg-white/10 transition-colors text-[var(--text-primary)]"
                    onClick={() => startCreating('folder', getItemId(contextMenu.file))}
                  >
                    <FolderPlus size={15} /> New Folder
                  </div>
                  <div className="h-px bg-[var(--border-color)] my-1" />
                </>
              )}
              <div
                className="px-4 py-2 cursor-pointer flex items-center gap-2.5 text-[13px] hover:bg-white/10 transition-colors text-[var(--text-primary)]"
                onClick={() => {
                  setEditingId(getItemId(contextMenu.file));
                  setEditName(contextMenu.file.name);
                }}
              >
                <Edit2 size={15} /> Rename
              </div>
              {contextMenu.file.type !== 'folder' && (
                <div
                  className="px-4 py-2 cursor-pointer flex items-center gap-2.5 text-[13px] hover:bg-white/10 transition-colors text-[var(--text-primary)]"
                  onClick={() => downloadFile(contextMenu.file)}
                >
                  <Download size={15} /> Download
                </div>
              )}
              <div className="h-px bg-[var(--border-color)] my-1" />
              <div
                className="px-4 py-2 cursor-pointer flex items-center gap-2.5 text-[13px] hover:bg-[var(--error-color)]/20 text-[var(--error-color)] transition-colors"
                onClick={() => handleDeleteItem(getItemId(contextMenu.file))}
              >
                <Trash2 size={15} /> Delete
              </div>
            </>
          ) : (
            <>
              <div
                className="px-4 py-2 cursor-pointer flex items-center gap-2.5 text-[13px] hover:bg-white/10 transition-colors text-[var(--text-primary)]"
                onClick={() => startCreating('file', null)}
              >
                <FileText size={15} /> New File
              </div>
              <div
                className="px-4 py-2 cursor-pointer flex items-center gap-2.5 text-[13px] hover:bg-white/10 transition-colors text-[var(--text-primary)]"
                onClick={() => startCreating('folder', null)}
              >
                <FolderPlus size={15} /> New Folder
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default FileExplorer;
