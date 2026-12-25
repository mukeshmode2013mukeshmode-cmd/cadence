import { useMemo, useState } from 'react';
import { Download, Play, Pause, Search, Trash2, ArrowUpRight, SlidersHorizontal, ChevronDown } from 'lucide-react';
import type { TakeRecord, VoiceId } from '../types';
import { formatTimecode } from '../utils/audioAnalysis';
import { VOICE_CATALOG } from '../data/presets';

interface LibraryViewProps {
  takes: TakeRecord[];
  activePlayingId: string | null;
  onPlayTake: (take: TakeRecord) => void;
  onLoadTakeInStudio: (take: TakeRecord) => void;
  onCompareTake: (take: TakeRecord) => void;
  onDownloadTake: (take: TakeRecord) => void;
  onDeleteTake: (takeId: string) => void;
  onGoToStudio: () => void;
}

export function LibraryView({
  takes,
  activePlayingId,
  onPlayTake,
  onLoadTakeInStudio,
  onCompareTake,
  onDownloadTake,
  onDeleteTake,
  onGoToStudio,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [voiceFilter, setVoiceFilter] = useState<'all' | VoiceId>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return takes.filter((take) => {
      if (voiceFilter !== 'all' && take.voice !== voiceFilter) return false;
      if (!q) return true;
      return (
        take.title.toLowerCase().includes(q) ||
        take.script.toLowerCase().includes(q) ||
        take.voice.toLowerCase().includes(q)
      );
    });
  }, [takes, query, voiceFilter]);

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-8 py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-[#E4E4E7] pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0A0A0A]">History</h1>
          <p className="mt-1 text-sm text-[#52525B]">
            Review generated narrations, compare pacing against your reference clip, or reload any script.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#71717A]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search scripts or titles"
              aria-label="Filter saved takes"
              className="h-9 w-56 rounded-lg border border-[#E4E4E7] bg-white pl-9 pr-3 text-sm text-[#0A0A0A] placeholder:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none"
            />
          </div>

          <div className="relative">
            <select
              value={voiceFilter}
              onChange={(e) => setVoiceFilter(e.target.value as 'all' | VoiceId)}
              aria-label="Filter by voice"
              className="h-9 appearance-none rounded-lg border border-[#E4E4E7] bg-white pl-3 pr-8 text-sm text-[#0A0A0A] hover:bg-[#FAFAFA] focus:border-[#0A0A0A] focus:outline-none cursor-pointer"
            >
              <option value="all">All voices</option>
              {VOICE_CATALOG.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#71717A]"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-center border-b border-[#E4E4E7]">
          <h2 className="text-lg font-medium text-[#0A0A0A]">
            {takes.length === 0 ? 'No takes saved yet' : 'No takes match your filter'}
          </h2>
          <p className="mt-1.5 max-w-md text-sm text-[#71717A]">
            {takes.length === 0
              ? 'Generate your first narration in Text to Speech to build a searchable history.'
              : 'Clear your search query or switch the voice filter to see all saved recordings.'}
          </p>
          {query || voiceFilter !== 'all' ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setVoiceFilter('all');
              }}
              className="mt-5 px-4 py-2 text-sm font-medium rounded-lg border border-[#E4E4E7] bg-white text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
            >
              Reset filters
            </button>
          ) : (
            <button
              type="button"
              onClick={onGoToStudio}
              className="mt-5 px-4 py-2 text-sm font-medium rounded-lg bg-[#0A0A0A] text-white hover:bg-[#27272A] transition-colors cursor-pointer"
            >
              Open Text to Speech
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E4E4E7] text-xs font-medium text-[#71717A]">
                <th className="py-3 pr-4 w-12">Play</th>
                <th className="py-3 px-4">Take</th>
                <th className="py-3 px-4">Voice</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-4 text-right">Pace</th>
                <th className="py-3 px-4 text-right">Median F0</th>
                <th className="py-3 pl-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4F4F5]">
              {filtered.map((take) => {
                const isPlaying = activePlayingId === take.id;
                const canPlay = Boolean(take.audioUrl);
                return (
                  <tr key={take.id} className="transition-colors hover:bg-[#FAFAFA]">
                    <td className="py-3.5 pr-4">
                      <button
                        type="button"
                        disabled={!canPlay}
                        onClick={() => onPlayTake(take)}
                        aria-label={isPlaying ? `Pause ${take.title}` : `Play ${take.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0A0A0A] text-white hover:bg-[#27272A] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Play className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 max-w-sm">
                      <div className="flex items-baseline gap-2">
                        <span className="text-sm font-medium text-[#0A0A0A] truncate">
                          {take.title}
                        </span>
                        {take.isReference && (
                          <span className="text-xs text-[#71717A] shrink-0">Reference</span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#71717A] truncate">{take.script}</p>
                    </td>
                    <td className="py-3.5 px-4 text-sm text-[#52525B]">
                      {take.isReference ? 'Uploaded WAV' : take.voice}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#0A0A0A]">
                      {formatTimecode(take.acoustics.durationSec || take.durationSec)}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#0A0A0A]">
                      {take.acoustics.wpmTotal || take.targetWpm} WPM
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-[#52525B]">
                      {take.acoustics.f0Median > 0 ? `${take.acoustics.f0Median} Hz` : '—'}
                    </td>
                    <td className="py-3.5 pl-4">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onLoadTakeInStudio(take)}
                          aria-label={`Load script for ${take.title}`}
                          title="Load in Text to Speech"
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                          <span className="hidden xl:inline">Load</span>
                        </button>
                        {!take.isReference && (
                          <button
                            type="button"
                            onClick={() => onCompareTake(take)}
                            aria-label={`Compare ${take.title} in Voice Match`}
                            title="Compare in Voice Match"
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                            <span className="hidden xl:inline">Compare</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canPlay}
                          onClick={() => onDownloadTake(take)}
                          aria-label={`Download ${take.title}`}
                          title="Download WAV"
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#52525B] hover:text-[#0A0A0A] hover:bg-[#F4F4F5] disabled:opacity-35 transition-colors cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        {!take.isReference && (
                          <button
                            type="button"
                            onClick={() => onDeleteTake(take.id)}
                            aria-label={`Delete ${take.title}`}
                            title="Delete take"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#52525B] hover:text-[#DC2626] hover:bg-[#FEF2F2] transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
