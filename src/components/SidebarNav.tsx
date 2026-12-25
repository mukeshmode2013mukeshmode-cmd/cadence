import {
  AudioLines,
  FileAudio,
  SlidersHorizontal,
  PenLine,
  History,
  Play,
  Pause,
  X,
} from 'lucide-react';
import type { ActiveView, VoiceProfile } from '../types';

interface SidebarNavProps {
  activeView: ActiveView;
  activeProfile: VoiceProfile;
  referencePlaying: boolean;
  takeCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectView: (view: ActiveView) => void;
  onToggleReferencePlay: () => void;
}

const PRIMARY_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof AudioLines;
}> = [
  { id: 'studio', label: 'Text to Speech', icon: AudioLines },
  { id: 'transcribe', label: 'Speech to Text', icon: FileAudio },
  { id: 'match', label: 'Voice Match', icon: SlidersHorizontal },
];

const WORKSPACE_ITEMS: Array<{
  id: ActiveView;
  label: string;
  icon: typeof PenLine;
}> = [
  { id: 'coach', label: 'Script Coach', icon: PenLine },
  { id: 'library', label: 'History', icon: History },
];

export function SidebarNav({
  activeView,
  activeProfile,
  referencePlaying,
  takeCount,
  mobileOpen,
  onCloseMobile,
  onSelectView,
  onToggleReferencePlay,
}: SidebarNavProps) {
  const handleNav = (view: ActiveView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#F8F8F9] border-r border-[#E4E4E7] select-none">
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between px-4 shrink-0">
        <button
          type="button"
          onClick={() => handleNav('studio')}
          className="flex items-center gap-2 text-[#0A0A0A] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 rounded"
        >
          <span
            aria-hidden="true"
            className="flex items-center gap-[2.5px] h-4"
          >
            <span className="block w-[3px] h-4 rounded-sm bg-[#0A0A0A]" />
            <span className="block w-[3px] h-4 rounded-sm bg-[#0A0A0A]" />
          </span>
          <span className="font-display text-[17px] font-semibold tracking-tight whitespace-nowrap">
            Cadence
          </span>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="flex lg:hidden h-8 w-8 items-center justify-center rounded-md text-[#52525B] hover:bg-[#ECECED] hover:text-[#0A0A0A] cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Navigation Sections */}
      <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto px-3 py-3 space-y-6">
        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-[#71717A]">
            Playground
          </div>
          {PRIMARY_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNav(item.id)}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EAEAEF] text-[#0A0A0A]'
                    : 'text-[#52525B] hover:bg-[#EFEFF2] hover:text-[#0A0A0A]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[#0A0A0A]' : 'text-[#71717A]'}`}
                  strokeWidth={active ? 2 : 1.75}
                  aria-hidden="true"
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-[11px] font-medium text-[#71717A]">
            Workspace
          </div>
          {WORKSPACE_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => handleNav(item.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#EAEAEF] text-[#0A0A0A]'
                    : 'text-[#52525B] hover:bg-[#EFEFF2] hover:text-[#0A0A0A]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-[#0A0A0A]' : 'text-[#71717A]'}`}
                    strokeWidth={active ? 2 : 1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'library' && takeCount > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
                    {takeCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Active Reference Voice Anchor Card */}
      <div className="p-3 border-t border-[#E4E4E7] shrink-0">
        <div className="rounded-xl border border-[#E4E4E7] bg-white p-2.5">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onToggleReferencePlay}
              disabled={!activeProfile.audioUrl}
              aria-label={
                referencePlaying ? 'Pause reference voice' : 'Play reference voice'
              }
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-white hover:bg-[#27272A] disabled:opacity-40 transition-colors cursor-pointer"
            >
              {referencePlaying ? (
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => handleNav('match')}
              className="min-w-0 flex-1 text-left cursor-pointer"
            >
              <div className="text-[12.5px] font-medium text-[#0A0A0A] truncate">
                {activeProfile.name}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#71717A] truncate">
                {activeProfile.acoustics.wpmTotal} WPM · {activeProfile.acoustics.f0Median} Hz
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent left sidebar */}
      <aside className="hidden lg:block w-[240px] shrink-0 h-screen sticky top-0">
        {navContent}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-black/30 backdrop-blur-[1px] cursor-pointer"
          />
          <div className="relative w-[264px] max-w-[82vw] h-full shadow-xl">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
