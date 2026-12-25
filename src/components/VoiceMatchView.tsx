import { useRef, useState } from 'react';
import { Upload, Mic, Square, Play, Pause, RotateCcw, Loader2, AlertCircle } from 'lucide-react';
import type { TakeRecord, VoiceProfile } from '../types';
import { compareAcousticProfiles, formatTimecode } from '../utils/audioAnalysis';
import { WaveformCanvas } from './WaveformCanvas';

interface VoiceMatchViewProps {
  profiles: VoiceProfile[];
  activeProfile: VoiceProfile;
  compareTake: TakeRecord | null;
  referencePlaying: boolean;
  referenceTime: number;
  takePlaying: boolean;
  takeTime: number;
  isAnalyzingUpload: boolean;
  analysisError: string | null;
  onDismissError: () => void;
  onSelectProfile: (profileId: string) => void;
  onResetDefaultProfile: () => void;
  onAnalyzeAudioFile: (file: File) => void;
  onToggleReferencePlay: () => void;
  onSeekReference: (sec: number) => void;
  onToggleTakePlay: () => void;
  onSeekTake: (sec: number) => void;
}

export function VoiceMatchView({
  profiles,
  activeProfile,
  compareTake,
  referencePlaying,
  referenceTime,
  takePlaying,
  takeTime,
  isAnalyzingUpload,
  analysisError,
  onDismissError,
  onSelectProfile,
  onResetDefaultProfile,
  onAnalyzeAudioFile,
  onToggleReferencePlay,
  onSeekReference,
  onToggleTakePlay,
  onSeekTake,
}: VoiceMatchViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const timerRef = useRef<number | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const deltas = compareTake
    ? compareAcousticProfiles(activeProfile.acoustics, compareTake.acoustics)
    : [];

  const startRecording = async () => {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
        const file = new File([blob], `recorded-reference-${Date.now()}.${ext}`, {
          type: blob.type || 'audio/webm',
        });
        onAnalyzeAudioFile(file);
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setMicError('Microphone access was unavailable or denied. You can upload an audio file instead.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-8 py-8 space-y-8">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between border-b border-[#E4E4E7] pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0A0A0A]">Voice Match</h1>
          <p className="mt-1 text-sm text-[#52525B] max-w-2xl">
            Inspect the measured acoustic signature of your reference voice, compare generated takes side-by-side, or upload a new clip to calibrate a fresh profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onAnalyzeAudioFile(file);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={isAnalyzingUpload || isRecording}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E4E4E7] bg-white px-3.5 text-sm font-medium text-[#0A0A0A] hover:bg-[#F4F4F5] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isAnalyzingUpload ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            {isAnalyzingUpload ? 'Analyzing...' : 'Upload reference'}
          </button>

          {!isRecording ? (
            <button
              type="button"
              disabled={isAnalyzingUpload}
              onClick={startRecording}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0A0A0A] px-3.5 text-sm font-medium text-white hover:bg-[#27272A] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              Record reference
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#DC2626] px-3.5 text-sm font-medium text-white hover:bg-[#B91C1C] transition-colors cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop ({recordSeconds}s)
            </button>
          )}
        </div>
      </div>

      {(analysisError || micError) && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
            <span>{analysisError || micError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setMicError(null);
              onDismissError();
            }}
            className="text-xs font-medium text-[#991B1B] hover:text-[#7F1D1D] shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {profiles.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {profiles.map((prof) => {
              const active = prof.id === activeProfile.id;
              return (
                <button
                  key={prof.id}
                  type="button"
                  onClick={() => onSelectProfile(prof.id)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    active
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-white'
                      : 'border-[#E4E4E7] bg-white text-[#52525B] hover:text-[#0A0A0A]'
                  }`}
                >
                  {prof.name}
                </button>
              );
            })}
          </div>
          {!activeProfile.isDefault && (
            <button
              type="button"
              onClick={onResetDefaultProfile}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#0A0A0A] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Restore original clip
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <div className="flex flex-col gap-3 rounded-xl border border-[#E4E4E7] bg-[#FAFAFA] p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0A0A0A]">Reference (A)</h2>
              <p className="text-xs text-[#71717A] mt-0.5 truncate">{activeProfile.sourceLabel}</p>
            </div>
            <span className="font-mono text-xs tabular-nums text-[#52525B]">
              {formatTimecode(referenceTime)} / {formatTimecode(activeProfile.acoustics.durationSec)}
            </span>
          </div>

          <div className="flex items-center gap-3 mt-1">
            <button
              type="button"
              disabled={!activeProfile.audioUrl}
              onClick={onToggleReferencePlay}
              aria-label={referencePlaying ? 'Pause reference track' : 'Play reference track'}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-white hover:bg-[#27272A] disabled:opacity-40 transition-colors cursor-pointer"
            >
              {referencePlaying ? (
                <Pause className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4 ml-0.5" aria-hidden="true" />
              )}
            </button>
            <div className="flex-1 min-w-0">
              <WaveformCanvas
                peaks={activeProfile.waveformPeaks}
                durationSec={activeProfile.acoustics.durationSec}
                currentTime={referenceTime}
                onSeek={onSeekReference}
                height={70}
                accentColor="#0A0A0A"
                unplayedColor="#D4D4D8"
                ariaLabel="Reference voice waveform"
                testId="match-ref-waveform"
              />
            </div>
          </div>

          <p className="text-xs leading-relaxed text-[#52525B] border-t border-[#E4E4E7] pt-3 mt-auto">
            {activeProfile.personaSummary}
          </p>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-[#E4E4E7] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#0A0A0A]">Generated Take (B)</h2>
              <p className="text-xs text-[#71717A] mt-0.5 truncate">
                {compareTake ? `${compareTake.title} · ${compareTake.voice}` : 'No generated take selected yet'}
              </p>
            </div>
            {compareTake && (
              <span className="font-mono text-xs tabular-nums text-[#52525B]">
                {formatTimecode(takeTime)} / {formatTimecode(compareTake.acoustics.durationSec || compareTake.durationSec)}
              </span>
            )}
          </div>

          {compareTake ? (
            <>
              <div className="flex items-center gap-3 mt-1">
                <button
                  type="button"
                  onClick={onToggleTakePlay}
                  aria-label={takePlaying ? 'Pause comparison take' : 'Play comparison take'}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#0A0A0A] text-white hover:bg-[#27272A] transition-colors cursor-pointer"
                >
                  {takePlaying ? (
                    <Pause className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Play className="h-4 w-4 ml-0.5" aria-hidden="true" />
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <WaveformCanvas
                    peaks={compareTake.waveformPeaks}
                    overlayPeaks={activeProfile.waveformPeaks}
                    durationSec={compareTake.acoustics.durationSec || compareTake.durationSec}
                    currentTime={takeTime}
                    onSeek={onSeekTake}
                    height={70}
                    accentColor="#0A0A0A"
                    unplayedColor="#A1A1AA"
                    overlayColor="rgba(161, 161, 170, 0.25)"
                    ariaLabel="Generated take waveform overlaid with reference"
                    testId="match-take-waveform"
                  />
                </div>
              </div>
              <p className="text-xs leading-relaxed text-[#52525B] border-t border-[#E4E4E7] pt-3 mt-auto">
                Dark bars show your generated take overlaid against the muted reference envelope behind it.
              </p>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-[#D4D4D8] bg-[#FAFAFA] px-4 py-8 text-center">
              <p className="text-xs text-[#71717A] max-w-xs">
                Generate speech in Text to Speech to compare pace, pauses, pitch register, and loudness side-by-side.
              </p>
            </div>
          )}
        </div>
      </div>

      <section aria-label="Measured acoustic profile" className="border-t border-[#E4E4E7] pt-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-[#0A0A0A]">Measured Acoustic Profile</h2>
          <p className="text-xs text-[#71717A] mt-0.5">{activeProfile.pacingNote}</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#E4E4E7] text-xs font-medium text-[#71717A]">
                <th className="py-2.5 pr-4">Metric</th>
                <th className="py-2.5 px-4 text-right">Reference (A)</th>
                {compareTake && (
                  <>
                    <th className="py-2.5 px-4 text-right">Take (B)</th>
                    <th className="py-2.5 px-4 text-right">Delta</th>
                  </>
                )}
                <th className="py-2.5 pl-4">Guidance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4F4F5] text-sm">
              {compareTake
                ? deltas.map((row) => (
                    <tr key={row.key}>
                      <td className="py-3 pr-4 font-medium text-[#0A0A0A]">{row.label}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#0A0A0A]">
                        {row.formattedRef}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#0A0A0A]">
                        {row.formattedTake}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono text-xs tabular-nums font-medium ${
                          row.status === 'matched'
                            ? 'text-[#15803D]'
                            : row.status === 'close'
                              ? 'text-[#B45309]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {row.formattedDelta}
                      </td>
                      <td className="py-3 pl-4 text-xs text-[#52525B]">{row.note}</td>
                    </tr>
                  ))
                : [
                    {
                      label: 'Overall Pace',
                      val: `${activeProfile.acoustics.wpmTotal} WPM`,
                      note: `Active articulation speed: ${activeProfile.acoustics.wpmActive} WPM`,
                    },
                    {
                      label: 'Average Pause',
                      val: `${activeProfile.acoustics.avgPauseSec.toFixed(2)}s`,
                      note: `${activeProfile.acoustics.pausesSec.length} measured phrase pauses across ${activeProfile.acoustics.segmentCount} segments`,
                    },
                    {
                      label: 'Median Pitch (F0)',
                      val: `${activeProfile.acoustics.f0Median} Hz`,
                      note: `P10–P90 register spans ${activeProfile.acoustics.f0MinP10} Hz to ${activeProfile.acoustics.f0MaxP90} Hz`,
                    },
                    {
                      label: 'Pitch Range',
                      val: `${activeProfile.acoustics.rangeSemitones.toFixed(1)} st`,
                      note: 'Melodic movement across voiced speech frames',
                    },
                    {
                      label: 'Active Loudness',
                      val: `${activeProfile.acoustics.activeRmsDbfs.toFixed(1)} dBFS`,
                      note: `Overall integrated RMS: ${activeProfile.acoustics.avgRmsDbfs.toFixed(1)} dBFS`,
                    },
                    {
                      label: 'Peak Ceiling',
                      val: `${activeProfile.acoustics.peakDbfs.toFixed(1)} dBFS`,
                      note: 'Speaker Boost normalizes takes to match this headroom',
                    },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-3 pr-4 font-medium text-[#0A0A0A]">{row.label}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#0A0A0A]">
                        {row.val}
                      </td>
                      <td className="py-3 pl-4 text-xs text-[#52525B]">{row.note}</td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Reference transcript" className="border-t border-[#E4E4E7] pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
          <h2 className="text-base font-semibold text-[#0A0A0A]">Reference Transcript</h2>
          <span className="text-xs text-[#71717A]">{activeProfile.toneTags.join(' · ')}</span>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-[#3F3F46]">
          {activeProfile.transcript || 'No transcript available for this clip.'}
        </p>
      </section>
    </div>
  );
}
