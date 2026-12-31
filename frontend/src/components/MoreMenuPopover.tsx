import React, { useState } from 'react';
import {
  Settings,
  Activity,
  Bookmark,
  Sun,
  Moon,
  ChevronLeft,
  AlertCircle,
  Users,
  LogOut,
} from 'lucide-react';

interface MoreMenuPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onOpenActivity: () => void;
  onOpenSaved: () => void;
  onSwitchAppearance: () => void;
  onReportProblem: () => void;
  onSwitchAccounts: () => void;
  onLogout: () => void;
  currentTheme?: string;
  onThemeChanged?: (theme: string) => void;
}

export const MoreMenuPopover: React.FC<MoreMenuPopoverProps> = ({
  isOpen,
  onClose,
  onOpenSettings,
  onOpenActivity,
  onOpenSaved,
  onSwitchAppearance,
  onReportProblem,
  onSwitchAccounts,
  onLogout,
  currentTheme = 'obsidian',
  onThemeChanged,
}) => {
  const [subview, setSubview] = useState<'main' | 'appearance'>('main');
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('chitchat_theme') || currentTheme;
    return saved !== 'light';
  });

  if (!isOpen) return null;

  const handleToggleDark = (checked: boolean) => {
    setIsDark(checked);
    const newTheme = checked ? 'obsidian' : 'light';
    localStorage.setItem('chitchat_theme', newTheme);
    document.documentElement.setAttribute('data-theme', newTheme);
    document.documentElement.classList.toggle('light', newTheme === 'light');
    if (onThemeChanged) {
      onThemeChanged(newTheme);
    }
  };

  const handleCloseAll = () => {
    setSubview('main');
    onClose();
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={handleCloseAll} />
      <div className="absolute bottom-20 left-4 z-50 w-64 bg-[#140F35]/95 backdrop-blur-2xl border border-white/15 rounded-3xl p-2 shadow-[0_20px_60px_rgba(0,0,0,0.8)] text-white animate-in slide-in-from-bottom-3 duration-200 select-none">
        {subview === 'appearance' ? (
          /* Nested Switch Appearance View matching Instagram */
          <div className="space-y-3 p-1 animate-in fade-in duration-150">
            <div className="flex items-center gap-2 pb-2 border-b border-white/10">
              <button
                type="button"
                onClick={() => setSubview('main')}
                className="p-1 rounded-full hover:bg-white/10 text-white transition-colors"
                title="Back"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <h3 className="text-xs font-bold text-white">Switch appearance</h3>
            </div>

            <div className="flex items-center justify-between px-2 py-2 rounded-2xl bg-white/5">
              <div className="flex items-center gap-2.5">
                {isDark ? (
                  <Moon className="w-4 h-4 text-brand-blue" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400" />
                )}
                <span className="text-xs font-semibold text-white">Dark mode</span>
              </div>

              {/* Toggle switch */}
              <button
                type="button"
                role="switch"
                aria-checked={isDark}
                onClick={() => handleToggleDark(!isDark)}
                className={`w-11 h-6 rounded-full transition-colors duration-200 relative shrink-0 cursor-pointer focus:outline-none ${
                  isDark ? 'bg-blue-600' : 'bg-white/20'
                }`}
              >
                <div
                  className={`w-5 h-5 rounded-full bg-white shadow-md transition-transform duration-200 ease-in-out absolute top-0.5 left-0.5 ${
                    isDark ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>
        ) : (
          /* Main More Menu Group */
          <div className="divide-y divide-white/10">
            <div className="space-y-0.5 pb-1.5">
              <button
                onClick={() => {
                  onOpenSettings();
                  handleCloseAll();
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-white/10 flex items-center gap-3.5 text-xs font-semibold text-white transition-colors"
              >
                <Settings className="w-4 h-4 text-white" />
                <span>Settings</span>
              </button>

              <button
                onClick={() => {
                  onOpenActivity();
                  handleCloseAll();
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-white/10 flex items-center gap-3.5 text-xs font-semibold text-white transition-colors"
              >
                <Activity className="w-4 h-4 text-white" />
                <span>Your Activity</span>
              </button>

              <button
                onClick={() => {
                  onOpenSaved();
                  handleCloseAll();
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-white/10 flex items-center gap-3.5 text-xs font-semibold text-white transition-colors"
              >
                <Bookmark className="w-4 h-4 text-white" />
                <span>Saved</span>
              </button>

              <button
                onClick={() => {
                  setSubview('appearance');
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-white/10 flex items-center gap-3.5 text-xs font-semibold text-white transition-colors"
              >
                {isDark ? (
                  <Moon className="w-4 h-4 text-white" />
                ) : (
                  <Sun className="w-4 h-4 text-white" />
                )}
                <span>Switch appearance</span>
              </button>

              <button
                onClick={() => {
                  onReportProblem();
                  handleCloseAll();
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-white/10 flex items-center gap-3.5 text-xs font-semibold text-white transition-colors"
              >
                <AlertCircle className="w-4 h-4 text-white" />
                <span>Report a problem</span>
              </button>
            </div>

            {/* Switch accounts */}
            <div className="py-1.5">
              <button
                onClick={() => {
                  onSwitchAccounts();
                  handleCloseAll();
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-white/10 flex items-center gap-3.5 text-xs font-semibold text-white transition-colors"
              >
                <Users className="w-4 h-4 text-white" />
                <span>Switch accounts</span>
              </button>
            </div>

            {/* Log out */}
            <div className="pt-1.5">
              <button
                onClick={() => {
                  onLogout();
                  handleCloseAll();
                }}
                className="w-full px-3.5 py-2.5 rounded-2xl hover:bg-red-500/20 text-red-400 flex items-center gap-3.5 text-xs font-semibold transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Log out</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

