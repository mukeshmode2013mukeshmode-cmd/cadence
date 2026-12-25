import { useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  AlertCircle,
  Loader2,
  ChevronDown,
  Download,
} from 'lucide-react';
import type {
  DeliverySettings,
  ScriptPreset,
  TakeRecord,
  VoiceId,
  VoiceProfile,
} from '../types';
import { SCRIPT_PRESETS, VOICE_CATALOG } from '../data/presets';
import { countWords, formatTimecode } from '../utils/audioAnalysis';
import { analyzeScriptCadence } from '../utils/scriptCadence';
import { WaveformCanvas } from './WaveformCanvas';

interface StudioViewProps {
  profile: VoiceProfile;
  script: string;
  takeTitle: string;
  settings: DeliverySettings;
  allTakes: TakeRecord[];
  activePlayingId: string | null;
  referencePlaying: boolean;
  referenceTime: number;
  isGenerating: boolean;
  auditioningVoice: VoiceId | null;
  errorMessage: string | null;
  onDismissError: () => void;
  onChangeScript: (val: string) => void;
  onChangeTitle: (val: string) => void;
  onSelectPreset: (preset: ScriptPreset) => void;
  onUpdateSettings: (patch: Partial<DeliverySettings>, syncDirective?: boolean) => void;
  onResetToReference: () => void;
  onGenerate: () => void;
  onAuditionVoice: (voice: VoiceId) => void;
  onToggleReferencePlay: () => void;
  onSeekReference: (sec: number) => void;
  onPlayLibraryTake: (take: TakeRecord) => void;
  onLoadTake: (take: TakeRecord) => void;
  onDownloadTake: (take: TakeRecord) => void;
  onOpenVoiceMatch: () => void;
  onOpenScriptCoach: () => void;
}

const VOICE_ORB_GRADIENTS: Record<VoiceId, string> = {
  Charon: 'from-[#18181B] via-[#3F3F46] to-[#71717A]',
  Fenrir: 'from-[#1E293B] via-[#475569] to-[#94A3B8]',
  Puck: 'from-[#3B82F6] via-[#60A5FA] to-[#93C5FD]',
  Kore: 'from-[#7C3AED] via-[#A78BFA] to-[#DDD6FE]',
  Zephyr: 'from-[#0D9488] via-[#2DD4BF] to-[#99F6E4]',
};

function sliderTrackStyle(value: number, min: number, max: number) {
  const pct = ((value - min) / (max - min)) * 100;
  return {
    background: `linear-gradient(to right, #0A0A0A 0%, #0A0A0A ${pct}%, #E4E4E7 ${pct}%, #E4E4E7 100%)`,
  };
}

export function StudioView({
  profile,
  script,
  takeTitle,
  settings,
  allTakes,
  activePlayingId,
  referencePlaying,
  referenceTime,
  isGenerating,
  auditioningVoice,
  errorMessage,
  onDismissError,
  onChangeScript,
  onChangeTitle,
  onSelectPreset,
  onUpdateSettings,
  onResetToReference,
  onGenerate,
  onAuditionVoice,
  onToggleReferencePlay,
  onSeekReference,
  onPlayLibraryTake,
  onLoadTake,
  onDownloadTake,
  onOpenVoiceMatch,
  onOpenScriptCoach,
}: StudioViewProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [rightTab, setRightTab] = useState<'settings' | 'history'>('settings');
  const [voiceMenuOpen, setVoiceMenuOpen] = useState(false);

  const cadence = analyzeScriptCadence(script, settings.targetWpm);
  const words = countWords(script);
  const selectedVoiceMeta =
    VOICE_CATALOG.find((v) => v.id === settings.voice) ?? VOICE_CATALOG[0];

  const insertCue = (cue: string) => {
    const el = textareaRef.current;
    if (!el) {
      onChangeScript(`${script.trimEnd()} ${cue} `);
      return;
    }
    const start = el.selectionStart ?? script.length;
    const end = el.selectionEnd ?? script.length;
    const before = script.slice(0, start);
    const after = script.slice(end);
    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before);
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after);
    const inserted = `${needsLeadingSpace ? ' ' : ''}${cue}${needsTrailingSpace ? ' ' : ''}`;
    const next = `${before}${inserted}${after}`;
    onChangeScript(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = before.length + inserted.length;
      el.setSelectionRange(cursor, cursor);
    });
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col xl:flex-row lg:overflow-hidden">
      {/* Main editorial composer stage */}
      <div className="flex flex-1 min-w-0 min-h-0 flex-col bg-white lg:overflow-hidden">
        <div className="flex flex-1 min-h-0 flex-col px-4 sm:px-8 pt-5 pb-4 gap-4 max-w-[920px] w-full mx-auto">
          {/* Compact Reference anchor bar */}
          <div className="shrink-0 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2.5">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2.5 min-w-0 text-xs">
                <span className="font-semibold text-[#0A0A0A] truncate">{profile.name}</span>
                <span className="hidden sm:inline font-mono tabular-nums text-[#71717A] shrink-0">
                  {profile.acoustics.wpmTotal} WPM
                </span>
                <span className="hidden sm:inline font-mono tabular-nums text-[#71717A] shrink-0">
                  {profile.acoustics.f0Median} Hz F0
                </span>
                <span className="hidden md:inline font-mono tabular-nums text-[#71717A] shrink-0">
                  {profile.acoustics.avgPauseSec.toFixed(2)}s pause
                </span>
                <span className="hidden md:inline font-mono tabular-nums text-[#71717A] shrink-0">
                  {profile.acoustics.activeRmsDbfs.toFixed(1)} dBFS
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenVoiceMatch}
                className="text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] underline-offset-2 hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                Swap reference
              </button>
            </div>
            <div className="flex sm:hidden flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono tabular-nums text-[#71717A] mb-2">
              <span>{profile.acoustics.wpmTotal} WPM</span>
              <span>{profile.acoustics.f0Median} Hz F0</span>
              <span>{profile.acoustics.avgPauseSec.toFixed(2)}s pause</span>
              <span>{profile.acoustics.activeRmsDbfs.toFixed(1)} dBFS</span>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onToggleReferencePlay}
                aria-label={referencePlaying ? 'Pause reference clip' : 'Play reference clip'}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-white hover:bg-[#27272A] transition-colors cursor-pointer"
              >
                {referencePlaying ? (
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5 ml-0.5" aria-hidden="true" />
                )}
              </button>
              <div className="flex-1 min-w-0">
                <WaveformCanvas
                  peaks={profile.waveformPeaks}
                  durationSec={profile.acoustics.durationSec}
                  currentTime={referenceTime}
                  onSeek={onSeekReference}
                  height={38}
                  accentColor="#0A0A0A"
                  unplayedColor="#D4D4D8"
                  ariaLabel={`Reference voice waveform for ${profile.name}`}
                  testId="reference-waveform"
                />
              </div>
              <span className="hidden sm:inline font-mono text-[11px] tabular-nums text-[#71717A] shrink-0">
                {formatTimecode(referenceTime)} / {formatTimecode(profile.acoustics.durationSec)}
              </span>
            </div>
          </div>

          {/* Title + sample script row */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <label htmlFor="take-title-input" className="sr-only">
              Take title
            </label>
            <input
              id="take-title-input"
              type="text"
              value={takeTitle}
              onChange={(e) => onChangeTitle(e.target.value)}
              placeholder="Untitled narration"
              className="h-9 w-full sm:max-w-sm rounded-lg border border-transparent px-1.5 text-[15px] font-medium text-[#0A0A0A] placeholder:text-[#A1A1AA] hover:border-[#E4E4E7] focus:border-[#0A0A0A] focus:px-2.5 focus:outline-none transition-colors"
            />

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="script-preset-select" className="sr-only">
                Load sample script
              </label>
              <div className="relative flex-1 sm:flex-none">
                <select
                  id="script-preset-select"
                  defaultValue=""
                  onChange={(e) => {
                    const found = SCRIPT_PRESETS.find((p) => p.id === e.target.value);
                    if (found) onSelectPreset(found);
                    e.target.value = '';
                  }}
                  className="h-9 w-full sm:w-auto appearance-none rounded-lg border border-[#E4E4E7] bg-white pl-3 pr-8 text-xs font-medium text-[#0A0A0A] hover:bg-[#FAFAFA] focus:border-[#0A0A0A] focus:outline-none cursor-pointer"
                >
                  <option value="" disabled>
                    Try an example...
                  </option>
                  {SCRIPT_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.title}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#71717A]"
                  aria-hidden="true"
                />
              </div>

              <button
                type="button"
                onClick={onOpenScriptCoach}
                className="h-9 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] hover:bg-[#FAFAFA] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Rewrite in Style
              </button>
            </div>
          </div>

          {/* Open distraction-free script canvas */}
          <div className="flex flex-1 flex-col min-h-[240px] lg:min-h-0">
            <label htmlFor="narration-script" className="sr-only">
              Narration script
            </label>
            <textarea
              ref={textareaRef}
              id="narration-script"
              value={script}
              onChange={(e) => onChangeScript(e.target.value)}
              placeholder="Start typing here or paste any text you want to turn into lifelike narration matching your reference voice..."
              className="flex-1 w-full min-h-[220px] lg:min-h-0 resize-none overflow-y-auto rounded-xl border border-[#E4E4E7] bg-white p-5 text-[16.5px] leading-[1.72] text-[#0A0A0A] placeholder:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none transition-colors"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={onDismissError}
                className="text-xs font-medium text-[#991B1B] hover:text-[#7F1D1D] shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* ElevenLabs-style Composer Action Bar */}
          <div className="shrink-0 space-y-2 border-t border-[#E4E4E7] pt-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => insertCue('[pause 0.3s]')}
                  className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] hover:border-[#D4D4D8] transition-colors cursor-pointer"
                >
                  + 0.3s pause
                </button>
                <button
                  type="button"
                  onClick={() => insertCue('[pause 0.5s]')}
                  className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] hover:border-[#D4D4D8] transition-colors cursor-pointer"
                >
                  + 0.5s pause
                </button>
                <button
                  type="button"
                  onClick={() => insertCue('<breath>')}
                  className="rounded-lg border border-[#E4E4E7] bg-[#FAFAFA] px-2.5 py-1.5 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] hover:border-[#D4D4D8] transition-colors cursor-pointer"
                >
                  + breath
                </button>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4">
                <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-[#71717A]">
                  <span>{words} words</span>
                  <span aria-hidden="true">·</span>
                  <span>est. {cadence.estimatedDurationSec.toFixed(1)}s</span>
                </div>

                <button
                  type="button"
                  onClick={onGenerate}
                  disabled={isGenerating || words === 0}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-[#0A0A0A] px-5 text-sm font-medium text-white hover:bg-[#27272A] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isGenerating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  {isGenerating ? 'Generating...' : 'Generate speech'}
                </button>
              </div>
            </div>

            <p className="text-xs text-[#71717A]">{cadence.notes[0]}</p>
          </div>
        </div>
      </div>

      {/* Right Settings / History Drawer (ElevenLabs signature inspector) */}
      <aside
        aria-label="Voice settings and history"
        className="w-full xl:w-[348px] shrink-0 border-t xl:border-t-0 xl:border-l border-[#E4E4E7] bg-white flex flex-col lg:min-h-0 lg:overflow-hidden"
      >
        {/* Underline tabs */}
        <div
          role="tablist"
          aria-label="Inspector tabs"
          className="flex items-center border-b border-[#E4E4E7] px-5 gap-6 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'settings'}
            onClick={() => setRightTab('settings')}
            className={`relative py-3.5 text-[13.5px] font-medium transition-colors cursor-pointer ${
              rightTab === 'settings' ? 'text-[#0A0A0A]' : 'text-[#71717A] hover:text-[#0A0A0A]'
            }`}
          >
            Settings
            {rightTab === 'settings' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#0A0A0A]" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightTab === 'history'}
            onClick={() => setRightTab('history')}
            className={`relative py-3.5 text-[13.5px] font-medium transition-colors cursor-pointer ${
              rightTab === 'history' ? 'text-[#0A0A0A]' : 'text-[#71717A] hover:text-[#0A0A0A]'
            }`}
          >
            History
            {rightTab === 'history' && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#0A0A0A]" />
            )}
          </button>
        </div>

        {rightTab === 'settings' ? (
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
            {/* Voice Selector Card */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-medium text-[#0A0A0A]">Voice</span>
                <button
                  type="button"
                  onClick={() => onAuditionVoice(settings.voice)}
                  disabled={auditioningVoice !== null}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] disabled:opacity-45 cursor-pointer"
                >
                  {auditioningVoice === settings.voice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Preview
                </button>
              </div>

              <button
                type="button"
                aria-expanded={voiceMenuOpen}
                onClick={() => setVoiceMenuOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E4E4E7] bg-white px-3 py-2.5 hover:border-[#D4D4D8] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`h-8 w-8 shrink-0 rounded-full bg-gradient-to-br ${VOICE_ORB_GRADIENTS[selectedVoiceMeta.id]}`}
                  />
                  <div className="text-left min-w-0">
                    <div className="text-[13.5px] font-medium text-[#0A0A0A] truncate">
                      {selectedVoiceMeta.name}
                    </div>
                    <div className="text-[11.5px] text-[#71717A] truncate">
                      {selectedVoiceMeta.register}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#71717A] transition-transform ${
                    voiceMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {voiceMenuOpen && (
                <div className="rounded-xl border border-[#E4E4E7] bg-white overflow-hidden divide-y divide-[#F4F4F5] shadow-sm">
                  {VOICE_CATALOG.map((voice) => {
                    const selected = settings.voice === voice.id;
                    return (
                      <div
                        key={voice.id}
                        className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                          selected ? 'bg-[#F4F4F5]' : 'hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSettings({ voice: voice.id }, false);
                            setVoiceMenuOpen(false);
                          }}
                          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <span
                            aria-hidden="true"
                            className={`h-6 w-6 shrink-0 rounded-full bg-gradient-to-br ${VOICE_ORB_GRADIENTS[voice.id]}`}
                          />
                          <div className="min-w-0">
                            <div className="flex items-baseline gap-1.5">
                              <span className="text-[13px] font-medium text-[#0A0A0A]">
                                {voice.name}
                              </span>
                              {profile.recommendedVoice === voice.id && (
                                <span className="text-[10.5px] text-[#52525B]">Best match</span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#71717A] truncate">
                              {voice.register}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAuditionVoice(voice.id)}
                          disabled={auditioningVoice !== null}
                          aria-label={`Audition ${voice.name} voice`}
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#71717A] hover:text-[#0A0A0A] hover:bg-[#E4E4E7]/60 cursor-pointer"
                        >
                          {auditioningVoice === voice.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Quality Mode */}
            <div className="space-y-2">
              <span className="block text-[12.5px] font-medium text-[#0A0A0A]">Model quality</span>
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E4E4E7] bg-[#F8F8F9] p-1">
                <button
                  type="button"
                  aria-pressed={settings.engine === 'expressive'}
                  onClick={() => onUpdateSettings({ engine: 'expressive' }, false)}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    settings.engine === 'expressive'
                      ? 'bg-white text-[#0A0A0A] shadow-xs'
                      : 'text-[#52525B] hover:text-[#0A0A0A]'
                  }`}
                >
                  Expressive
                </button>
                <button
                  type="button"
                  aria-pressed={settings.engine === 'fast'}
                  onClick={() => onUpdateSettings({ engine: 'fast' }, false)}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    settings.engine === 'fast'
                      ? 'bg-white text-[#0A0A0A] shadow-xs'
                      : 'text-[#52525B] hover:text-[#0A0A0A]'
                  }`}
                >
                  Fast draft
                </button>
              </div>
            </div>

            {/* Sliders matching ElevenLabs minimal style */}
            <div className="space-y-5 pt-1">
              <div>
                <div className="flex justify-between text-[12.5px] mb-1.5">
                  <label htmlFor="pace-slider" className="font-medium text-[#0A0A0A]">
                    Speed
                  </label>
                  <span className="font-mono text-xs tabular-nums text-[#52525B]">
                    {Math.round(settings.targetWpm)} WPM
                  </span>
                </div>
                <input
                  id="pace-slider"
                  type="range"
                  min={140}
                  max={240}
                  step={2}
                  value={settings.targetWpm}
                  onChange={(e) => onUpdateSettings({ targetWpm: Number(e.target.value) }, true)}
                  style={sliderTrackStyle(settings.targetWpm, 140, 240)}
                  className="studio-range"
                />
                <div className="mt-1 flex justify-between text-[10.5px] text-[#71717A]">
                  <span>Slower</span>
                  <span>Faster</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[12.5px] mb-1.5">
                  <label htmlFor="pause-slider" className="font-medium text-[#0A0A0A]">
                    Pause Rhythm
                  </label>
                  <span className="font-mono text-xs tabular-nums text-[#52525B]">
                    {settings.pauseScale.toFixed(2)}s
                  </span>
                </div>
                <input
                  id="pause-slider"
                  type="range"
                  min={0.2}
                  max={0.75}
                  step={0.01}
                  value={settings.pauseScale}
                  onChange={(e) => onUpdateSettings({ pauseScale: Number(e.target.value) }, true)}
                  style={sliderTrackStyle(settings.pauseScale, 0.2, 0.75)}
                  className="studio-range"
                />
                <div className="mt-1 flex justify-between text-[10.5px] text-[#71717A]">
                  <span>Tight</span>
                  <span>Deliberate</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[12.5px] mb-1.5">
                  <label htmlFor="energy-slider" className="font-medium text-[#0A0A0A]">
                    Style Exaggeration
                  </label>
                  <span className="font-mono text-xs tabular-nums text-[#52525B]">
                    {settings.energy}%
                  </span>
                </div>
                <input
                  id="energy-slider"
                  type="range"
                  min={0}
                  max={100}
                  value={settings.energy}
                  onChange={(e) => onUpdateSettings({ energy: Number(e.target.value) }, true)}
                  style={sliderTrackStyle(settings.energy, 0, 100)}
                  className="studio-range"
                />
                <div className="mt-1 flex justify-between text-[10.5px] text-[#71717A]">
                  <span>Calm</span>
                  <span>Upbeat</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[12.5px] mb-1.5">
                  <label htmlFor="pitch-slider" className="font-medium text-[#0A0A0A]">
                    Pitch Expressiveness
                  </label>
                  <span className="font-mono text-xs tabular-nums text-[#52525B]">
                    {settings.pitchExpressiveness}%
                  </span>
                </div>
                <input
                  id="pitch-slider"
                  type="range"
                  min={0}
                  max={100}
                  value={settings.pitchExpressiveness}
                  onChange={(e) =>
                    onUpdateSettings({ pitchExpressiveness: Number(e.target.value) }, true)
                  }
                  style={sliderTrackStyle(settings.pitchExpressiveness, 0, 100)}
                  className="studio-range"
                />
                <div className="mt-1 flex justify-between text-[10.5px] text-[#71717A]">
                  <span>Level</span>
                  <span>Animated</span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-[12.5px] mb-1.5">
                  <label htmlFor="warmth-slider" className="font-medium text-[#0A0A0A]">
                    Warmth
                  </label>
                  <span className="font-mono text-xs tabular-nums text-[#52525B]">
                    {settings.warmth}%
                  </span>
                </div>
                <input
                  id="warmth-slider"
                  type="range"
                  min={0}
                  max={100}
                  value={settings.warmth}
                  onChange={(e) => onUpdateSettings({ warmth: Number(e.target.value) }, true)}
                  style={sliderTrackStyle(settings.warmth, 0, 100)}
                  className="studio-range"
                />
                <div className="mt-1 flex justify-between text-[10.5px] text-[#71717A]">
                  <span>Crisp</span>
                  <span>Rich</span>
                </div>
              </div>
            </div>

            {/* Speaker Boost / Mastering Toggle */}
            <label className="flex items-center justify-between gap-3 border-t border-[#E4E4E7] pt-4 cursor-pointer">
              <div>
                <span className="block text-[12.5px] font-medium text-[#0A0A0A]">
                  Speaker Boost
                </span>
                <span className="block text-[11px] text-[#71717A]">
                  Level match to {profile.acoustics.peakDbfs.toFixed(1)} dBFS
                </span>
              </div>
              <input
                type="checkbox"
                checked={settings.masteringEnabled}
                onChange={(e) => onUpdateSettings({ masteringEnabled: e.target.checked }, false)}
                className="sr-only peer"
              />
              <span className="relative h-5 w-9 shrink-0 rounded-full bg-[#D4D4D8] transition-colors peer-checked:bg-[#0A0A0A] after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:h-4 after:w-4 after:rounded-full after:bg-white after:shadow-xs after:transition-transform peer-checked:after:translate-x-4" />
            </label>

            {/* Direction prompt */}
            <div className="border-t border-[#E4E4E7] pt-4 space-y-1.5">
              <label
                htmlFor="style-directive-input"
                className="block text-[12.5px] font-medium text-[#0A0A0A]"
              >
                Direction prompt
              </label>
              <textarea
                id="style-directive-input"
                value={settings.styleDirective}
                onChange={(e) => onUpdateSettings({ styleDirective: e.target.value }, false)}
                rows={4}
                className="w-full rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-2.5 text-xs leading-relaxed text-[#27272A] focus:border-[#0A0A0A] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={onResetToReference}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset values
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-[#F4F4F5]">
            {allTakes.map((take) => {
              const isPlaying = activePlayingId === take.id;
              return (
                <div
                  key={take.id}
                  className="px-5 py-3.5 hover:bg-[#FAFAFA] transition-colors space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onLoadTake(take)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[13px] font-medium text-[#0A0A0A] truncate">
                          {take.title}
                        </span>
                        {take.isReference && (
                          <span className="text-[10.5px] font-medium text-[#71717A] shrink-0">
                            Ref
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#71717A] line-clamp-2">{take.script}</p>
                    </button>
                  </div>

                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[11px] tabular-nums text-[#71717A]">
                      {take.isReference ? 'Uploaded' : take.voice} ·{' '}
                      {formatTimecode(take.acoustics.durationSec || take.durationSec)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!take.audioUrl}
                        onClick={() => onPlayLibraryTake(take)}
                        aria-label={isPlaying ? `Pause ${take.title}` : `Play ${take.title}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full border border-[#E4E4E7] bg-white text-[#0A0A0A] hover:bg-[#F4F4F5] disabled:opacity-35 cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <Play className="h-3 w-3 ml-0.5" aria-hidden="true" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={!take.audioUrl}
                        onClick={() => onDownloadTake(take)}
                        aria-label={`Download ${take.title}`}
                        className="flex h-7 w-7 items-center justify-center rounded-full text-[#71717A] hover:text-[#0A0A0A] hover:bg-[#F4F4F5] disabled:opacity-35 cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
}
