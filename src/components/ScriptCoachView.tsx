import { useState } from 'react';
import { ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import type { AdaptedScriptResult, VoiceProfile } from '../types';
import { analyzeScriptCadence, estimateDurationAtWpm } from '../utils/scriptCadence';

interface ScriptCoachViewProps {
  profile: VoiceProfile;
  initialDraft: string;
  targetWpm: number;
  onSendToStudio: (script: string) => void;
}

export function ScriptCoachView({
  profile,
  initialDraft,
  targetWpm,
  onSendToStudio,
}: ScriptCoachViewProps) {
  const [rawText, setRawText] = useState(
    initialDraft ||
      'Suspension bridges work by using big cables draped over tall towers. Those cables hold up the deck via vertical suspenders, and concrete anchorages keep the cables from pulling loose under heavy tension. Engineers also put a stiff truss beneath the deck so wind does not twist or wobble the road.'
  );
  const [goalDuration, setGoalDuration] = useState<string>('');
  const [checkedCadence, setCheckedCadence] = useState(false);
  const [isAdapting, setIsAdapting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AdaptedScriptResult | null>(null);

  const report = analyzeScriptCadence(rawText, targetWpm);

  const handleRewrite = async () => {
    setError(null);
    if (!rawText.trim()) {
      setError('Paste a draft script or rough notes first.');
      return;
    }
    setIsAdapting(true);
    try {
      const parsedDuration = goalDuration.trim() ? Number(goalDuration) : null;
      const response = await fetch('/api/script/adapt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rawText,
          targetWpm,
          avgPauseSec: profile.acoustics.avgPauseSec,
          personaSummary: profile.personaSummary,
          referenceTranscript: profile.transcript,
          goalDurationSec:
            parsedDuration && Number.isFinite(parsedDuration) && parsedDuration >= 10
              ? parsedDuration
              : null,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Could not rewrite the script right now.');
      }
      const adapted = String(data.adaptedScript || '').trim();
      setResult({
        adaptedScript: adapted,
        rationale: String(data.rationale || ''),
        changesSummary: Array.isArray(data.changesSummary) ? data.changesSummary : [],
        estimatedDurationSec: estimateDurationAtWpm(adapted, targetWpm),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Script rewrite failed.');
    } finally {
      setIsAdapting(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1160px] px-4 sm:px-8 py-8 space-y-8">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E4E4E7] pb-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0A0A0A]">Script Coach</h1>
          <p className="mt-1 text-sm text-[#52525B]">
            Reshape any rough draft to match the exact sentence rhythm and pacing of{' '}
            <span className="font-medium text-[#0A0A0A]">{profile.name}</span>.
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono text-xs tabular-nums text-[#71717A] whitespace-nowrap shrink-0">
          <span>Target: {Math.round(targetWpm)} WPM</span>
          <span aria-hidden="true">·</span>
          <span>~15 words/sentence</span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        <section aria-label="Source draft" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="coach-draft-input" className="text-sm font-semibold text-[#0A0A0A]">
              Source draft or notes
            </label>
            <div className="flex items-center gap-2">
              <label htmlFor="goal-duration-input" className="text-xs text-[#71717A] whitespace-nowrap">
                Target seconds
              </label>
              <input
                id="goal-duration-input"
                type="number"
                min={10}
                max={300}
                placeholder="Auto"
                value={goalDuration}
                onChange={(e) => setGoalDuration(e.target.value)}
                className="h-8 w-20 rounded-lg border border-[#E4E4E7] bg-white px-2 font-mono text-xs tabular-nums text-[#0A0A0A] placeholder:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none"
              />
            </div>
          </div>

          <textarea
            id="coach-draft-input"
            value={rawText}
            onChange={(e) => {
              setRawText(e.target.value);
              setCheckedCadence(false);
            }}
            rows={9}
            placeholder="Paste rough notes, an article excerpt, or an early narration draft..."
            className="w-full resize-y rounded-xl border border-[#E4E4E7] bg-white p-4 text-sm leading-relaxed text-[#0A0A0A] placeholder:text-[#A1A1AA] focus:border-[#0A0A0A] focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="font-mono text-xs tabular-nums text-[#71717A]">
              {report.wordCount} words · {report.sentenceCount} sentences · est. {report.estimatedDurationSec.toFixed(1)}s
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCheckedCadence(true)}
                className="h-9 px-3.5 text-xs font-medium rounded-lg border border-[#E4E4E7] bg-white text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
              >
                Check Cadence
              </button>
              <button
                type="button"
                disabled={isAdapting || report.wordCount === 0}
                onClick={handleRewrite}
                className="inline-flex h-9 items-center gap-2 px-4 text-xs font-medium rounded-lg bg-[#0A0A0A] text-white hover:bg-[#27272A] disabled:opacity-45 transition-colors cursor-pointer"
              >
                {isAdapting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                {isAdapting ? 'Rewriting...' : 'Rewrite in This Style'}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B]"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {(checkedCadence || report.sentenceCount > 0) && (
            <div className="border-t border-[#E4E4E7] pt-5 space-y-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-sm font-medium text-[#0A0A0A]">Sentence Rhythm Check</h2>
                <span className="font-mono text-xs tabular-nums text-[#71717A]">
                  Avg {report.avgWordsPerSentence} words (ref {report.referenceAvgWordsPerSentence})
                </span>
              </div>

              <div className="space-y-2.5">
                {report.sentences.map((s) => {
                  const pct = Math.min(100, Math.round((s.wordCount / 30) * 100));
                  const barColor =
                    s.status === 'matched'
                      ? 'bg-[#0A0A0A]'
                      : s.status === 'long'
                        ? 'bg-[#DC2626]'
                        : 'bg-[#A1A1AA]';
                  return (
                    <div key={s.index} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-4 text-xs">
                        <span className="text-[#27272A] truncate">
                          {s.index}. {s.text}
                        </span>
                        <span className="font-mono tabular-nums text-[#71717A] shrink-0">
                          {s.wordCount}w
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#F4F4F5] overflow-hidden">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {checkedCadence && (
                <ul className="space-y-1 pt-2 text-xs text-[#52525B]">
                  {report.notes.map((note, idx) => (
                    <li key={idx}>• {note}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        <section aria-label="Adapted script output" className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Matched Script Output</h2>
            {result && (
              <span className="font-mono text-xs tabular-nums text-[#71717A]">
                est. {result.estimatedDurationSec.toFixed(1)}s at {Math.round(targetWpm)} WPM
              </span>
            )}
          </div>

          {!result ? (
            <div className="flex min-h-[248px] flex-col items-center justify-center rounded-xl border border-dashed border-[#D4D4D8] bg-[#FAFAFA] px-6 py-10 text-center">
              <p className="text-sm font-medium text-[#0A0A0A]">Ready to adapt your script</p>
              <p className="mt-1.5 max-w-sm text-xs text-[#71717A]">
                Click &ldquo;Rewrite in This Style&rdquo; to reshape your draft with punchy explainer transitions, breath pauses, and reference-matched sentence lengths.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <textarea
                aria-label="Adapted narration script"
                value={result.adaptedScript}
                onChange={(e) =>
                  setResult({
                    ...result,
                    adaptedScript: e.target.value,
                    estimatedDurationSec: estimateDurationAtWpm(e.target.value, targetWpm),
                  })
                }
                rows={9}
                className="w-full resize-y rounded-xl border border-[#E4E4E7] bg-white p-4 text-sm leading-relaxed text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onSendToStudio(result.adaptedScript)}
                  className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0A0A0A] px-4 text-xs font-medium text-white hover:bg-[#27272A] transition-colors cursor-pointer"
                >
                  Send to Text to Speech
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {(result.rationale || result.changesSummary.length > 0) && (
                <div className="border-t border-[#E4E4E7] pt-4 space-y-2">
                  {result.rationale && (
                    <p className="text-xs leading-relaxed text-[#3F3F46]">{result.rationale}</p>
                  )}
                  {result.changesSummary.length > 0 && (
                    <ul className="space-y-1 text-xs text-[#52525B]">
                      {result.changesSummary.map((change, i) => (
                        <li key={i}>• {change}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
