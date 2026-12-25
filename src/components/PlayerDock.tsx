import { Play, Pause, Download } from 'lucide-react';
import type { TakeRecord, VoiceProfile } from '../types';
import { formatTimecode } from '../utils/audioAnalysis';
import { WaveformCanvas } from './WaveformCanvas';

interface PlayerDockProps {
  profile: VoiceProfile;
  latestTake: TakeRecord | null;
  deckMode: 'reference' | 'take';
  onChangeDeckMode: (mode: 'reference' | 'take') => void;
  referencePlaying: boolean;
  referenceTime: number;
  takePlaying: boolean;
  takeTime: number;
  playbackRate: number;
  onChangePlaybackRate: (rate: number) => void;
  onToggleReferencePlay: () => void;
  onSeekReference: (sec: number) => void;
  onToggleTakePlay: () => void;
  onSeekTake: (sec: number) => void;
  onDownloadTake: (take: TakeRecord) => void;
}

export function PlayerDock({
  profile,
  latestTake,
  deckMode,
  onChangeDeckMode,
  referencePlaying,
  referenceTime,
  takePlaying,
  takeTime,
  playbackRate,
  onChangePlaybackRate,
  onToggleReferencePlay,
  onSeekReference,
  onToggleTakePlay,
  onSeekTake,
  onDownloadTake,
}: PlayerDockProps) {
  const showingTake = deckMode === 'take' && latestTake !== null;
  const isPlaying = showingTake ? takePlaying : referencePlaying;
  const currentTime = showingTake ? takeTime : referenceTime;
  const durationSec = showingTake
    ? latestTake.acoustics.durationSec || latestTake.durationSec
    : profile.acoustics.durationSec;
  const peaks = showingTake ? latestTake.waveformPeaks : profile.waveformPeaks;
  const title = showingTake ? latestTake.title : profile.name;
  const subtitle = showingTake
    ? `${latestTake.voice} · ${latestTake.acoustics.wpmTotal} WPM`
    : `Reference clip · ${profile.acoustics.wpmTotal} WPM`;

  const handleToggle = () => {
    if (showingTake) {
      onToggleTakePlay();
    } else {
      onToggleReferencePlay();
    }
  };

  const handleSeek = (sec: number) => {
    if (showingTake) {
      onSeekTake(sec);
    } else {
      onSeekReference(sec);
    }
  };

  const handleDownload = () => {
    if (showingTake && latestTake) {
      onDownloadTake(latestTake);
    } else if (profile.audioUrl) {
      const a = document.createElement('a');
      a.href = profile.audioUrl;
      a.download = profile.sourceLabel || 'reference.wav';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  };

  return (
    <footer
      aria-label="Audio playback deck"
      className="sticky bottom-0 lg:static shrink-0 z-20 border-t border-[#E4E4E7] bg-white/95 backdrop-blur-sm px-4 sm:px-6 py-2.5"
    >
      <div className="flex items-center gap-3 sm:gap-5">
        {/* Track metadata & A/B switch */}
        <div className="hidden md:flex items-center gap-3 min-w-[210px] max-w-[260px] shrink-0">
          <div
            aria-hidden="true"
            className="h-9 w-9 shrink-0 rounded-full bg-gradient-to-br from-[#27272A] via-[#52525B] to-[#A1A1AA] flex items-center justify-center text-[11px] font-semibold text-white"
          >
            {showingTake ? latestTake.voice.slice(0, 2).toUpperCase() : 'RF'}
          </div>
          <div className="min-w-0">
            <div className="text-[13px] font-medium text-[#0A0A0A] truncate">{title}</div>
            <div className="text-[11px] text-[#71717A] font-mono tabular-nums truncate">
              {subtitle}
            </div>
          </div>
        </div>

        {/* Transport & Waveform */}
        <div className="flex flex-1 items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleToggle}
            aria-label={
              isPlaying
                ? `Pause ${showingTake ? 'generated take' : 'reference voice'}`
                : `Play ${showingTake ? 'generated take' : 'reference voice'}`
            }
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-white hover:bg-[#27272A] transition-colors cursor-pointer"
          >
            {isPlaying ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
            )}
          </button>

          <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-[#52525B] w-11 shrink-0 text-right">
            {formatTimecode(currentTime)}
          </span>

          <div className="flex-1 min-w-0">
            <WaveformCanvas
              peaks={peaks}
              durationSec={durationSec}
              currentTime={currentTime}
              onSeek={handleSeek}
              height={34}
              accentColor="#0A0A0A"
              unplayedColor="#D4D4D8"
              ariaLabel={`Audio waveform for ${title}`}
              testId="dock-waveform"
            />
          </div>

          <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-[#71717A] w-11 shrink-0">
            {formatTimecode(durationSec)}
          </span>
        </div>

        {/* Right utilities: A/B mode, speed, download */}
        <div className="flex items-center gap-2 shrink-0">
          {latestTake && (
            <div className="hidden sm:flex items-center rounded-lg bg-[#F4F4F5] p-0.5 border border-[#E4E4E7]">
              <button
                type="button"
                onClick={() => onChangeDeckMode('reference')}
                aria-pressed={deckMode === 'reference'}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                  deckMode === 'reference'
                    ? 'bg-white text-[#0A0A0A] shadow-xs'
                    : 'text-[#52525B] hover:text-[#0A0A0A]'
                }`}
              >
                Ref
              </button>
              <button
                type="button"
                onClick={() => onChangeDeckMode('take')}
                aria-pressed={deckMode === 'take'}
                className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                  deckMode === 'take'
                    ? 'bg-white text-[#0A0A0A] shadow-xs'
                    : 'text-[#52525B] hover:text-[#0A0A0A]'
                }`}
              >
                Take
              </button>
            </div>
          )}

          {showingTake && (
            <select
              aria-label="Playback speed"
              value={playbackRate}
              onChange={(e) => onChangePlaybackRate(Number(e.target.value))}
              className="hidden sm:block h-8 rounded-lg border border-[#E4E4E7] bg-white px-2 font-mono text-[11px] tabular-nums text-[#0A0A0A] focus:outline-none focus:border-[#0A0A0A] cursor-pointer"
            >
              <option value={0.9}>0.9x</option>
              <option value={1}>1.0x</option>
              <option value={1.05}>1.05x</option>
              <option value={1.1}>1.1x</option>
              <option value={1.2}>1.2x</option>
            </select>
          )}

          <button
            type="button"
            onClick={handleDownload}
            aria-label={`Download ${title}`}
            title="Download WAV"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </footer>
  );
}
