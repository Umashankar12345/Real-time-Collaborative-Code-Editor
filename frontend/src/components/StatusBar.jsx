import React, { useState, useEffect, useRef } from 'react';
import { GitBranch, RefreshCw, Check, Bell, Code, Layout, Search, ChevronUp } from 'lucide-react';
import { SUPPORTED_LANGUAGES, getLanguageLabel } from '../config/languages';

const StatusBar = ({ connectionStatus, language = 'javascript', hasActiveFile = false, cursorPosition = { lineNumber: 1, column: 1 }, tabSize = 2, onLanguageChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef(null);
  const searchInputRef = useRef(null);

  const displayLanguage = hasActiveFile ? getLanguageLabel(language) : 'Plain Text';

  const filteredLanguages = SUPPORTED_LANGUAGES.filter(
    (lang) =>
      lang.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      lang.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  useEffect(() => {
    if (!isOpen) return;
    searchInputRef.current?.focus();

    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const handleSelectLanguage = (langId) => {
    setIsOpen(false);
    setSearchQuery('');
    if (onLanguageChange) {
      onLanguageChange(langId);
    }
  };

  return (
    <div className="h-6 bg-[#007acc] text-white flex items-center justify-between px-3 text-[11px] font-sans z-50 select-none shadow-[0_-1px_0_rgba(255,255,255,0.1)] shrink-0 relative">
      <div className="flex items-center h-full gap-4">
        <div className="flex items-center gap-1.5 hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          <GitBranch size={12} />
          <span>main</span>
        </div>
        <div className="flex items-center gap-1.5 hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          <RefreshCw size={12} className={connectionStatus === 'Connecting' ? 'animate-spin' : ''} />
        </div>
        <div className="flex items-center gap-1.5 hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          {connectionStatus === 'Connected' ? (
            <><Check size={12} /><span>Connected</span></>
          ) : (
            <span>{connectionStatus}</span>
          )}
        </div>
      </div>

      <div className="flex items-center h-full gap-3">
        <div className="hidden sm:flex items-center hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          Ln {cursorPosition?.lineNumber || 1}, Col {cursorPosition?.column || 1}
        </div>
        <div className="hidden sm:flex items-center hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          Spaces: {tabSize || 2}
        </div>
        <div className="hidden md:flex items-center hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          UTF-8
        </div>
        <div className="hidden md:flex items-center hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          LF
        </div>

        {/* Clickable Language Selector */}
        <div className="relative h-full flex items-center" ref={dropdownRef}>
          <button
            type="button"
            disabled={!hasActiveFile}
            onClick={() => {
              setSearchQuery('');
              setIsOpen((prev) => !prev);
            }}
            title={hasActiveFile ? 'Select Language Mode' : 'Open a file to change language'}
            className={`flex items-center gap-1.5 px-2 h-full transition-colors bg-transparent border-0 text-white ${
              hasActiveFile ? 'hover:bg-white/15 cursor-pointer' : 'opacity-60 cursor-not-allowed'
            }`}
          >
            <Code size={12} />
            <span>{displayLanguage}</span>
            {hasActiveFile && <ChevronUp size={11} className={`transition-transform ${isOpen ? 'rotate-180' : ''}`} />}
          </button>

          {isOpen && hasActiveFile && (
            <div
              className="fixed bottom-7 right-3 w-64 bg-[#18181B] border border-white/15 rounded-xl shadow-[0_12px_40px_rgba(0,0,0,0.7)] overflow-hidden z-[200] text-[#E4E4E7]"
              role="listbox"
              aria-label="Select Language"
            >
              <div className="p-2 border-b border-white/10 bg-[#111115] flex items-center gap-2">
                <Search size={13} className="text-[#71717A] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filteredLanguages.length > 0) {
                      e.preventDefault();
                      handleSelectLanguage(filteredLanguages[0].id);
                    }
                  }}
                  placeholder="Search language..."
                  className="w-full bg-transparent text-xs text-white placeholder:text-[#71717A] outline-none"
                />
              </div>

              <div className="max-h-64 overflow-y-auto py-1 custom-scrollbar">
                {filteredLanguages.length === 0 ? (
                  <div className="px-3 py-4 text-center text-xs text-[#71717A]">
                    No matching language
                  </div>
                ) : (
                  filteredLanguages.map((lang) => {
                    const isSelected = language?.toLowerCase() === lang.id;
                    return (
                      <button
                        key={lang.id}
                        type="button"
                        onClick={() => handleSelectLanguage(lang.id)}
                        className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-[#007acc]/25 text-white font-semibold'
                            : 'text-[#D4D4D8] hover:bg-white/10'
                        }`}
                      >
                        <span>{lang.label}</span>
                        {isSelected && <Check size={13} className="text-[#38BDF8]" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          <Layout size={12} />
        </div>
        <div className="flex items-center hover:bg-white/10 px-1.5 h-full cursor-pointer transition-colors">
          <Bell size={12} />
        </div>
      </div>
    </div>
  );
};

export default StatusBar;
