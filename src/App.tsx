import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu } from 'lucide-react';
import type {
  ActiveView,
  DeliverySettings,
  ScriptPreset,
  TakeRecord,
  VoiceId,
  VoiceProfile,
} from './types';
import {
  DEFAULT_REFERENCE_PROFILE,
  DEFAULT_REFERENCE_TRANSCRIPT,
  createDefaultDeliverySettings,
} from './data/presets';
import { countWords } from './utils/audioAnalysis';
import {
  analyzeAudioBlob,
  blobToBase64,
  renderMasteredWavBlob,
} from './utils/audioMastering';
import { buildStyleDirective } from './utils/scriptCadence';
import {
  deleteAudioBlob,
  loadAudioBlob,
  loadSavedProfiles,
  loadSavedTakesMeta,
  saveAudioBlob,
  saveCustomProfiles,
  saveTakesMeta,
} from './utils/takeStorage';
import { base64ToUint8Array } from './utils/wavUtils';
import { SidebarNav } from './components/SidebarNav';
import { PlayerDock } from './components/PlayerDock';
import { StudioView } from './components/StudioView';
import { VoiceMatchView } from './components/VoiceMatchView';
import { ScriptCoachView } from './components/ScriptCoachView';
import { TranscribeView } from './components/TranscribeView';
import { LibraryView } from './components/LibraryView';

const AUDITION_SAMPLE_TEXT =
  'Imagine you want to explain a complex idea in thirty seconds. Keep each beat crisp, drop the fluff, and let the answer land.';

const VIEW_TITLES: Record<ActiveView, string> = {
  studio: 'Text to Speech',
  transcribe: 'Speech to Text',
  match: 'Voice Match',
  coach: 'Script Coach',
  library: 'History',
};

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [deckMode, setDeckMode] = useState<'reference' | 'take'>('reference');

  const [profiles, setProfiles] = useState<VoiceProfile[]>([DEFAULT_REFERENCE_PROFILE]);
  const [activeProfileId, setActiveProfileId] = useState<string>(DEFAULT_REFERENCE_PROFILE.id);
  const [script, setScript] = useState<string>(DEFAULT_REFERENCE_TRANSCRIPT);
  const [takeTitle, setTakeTitle] = useState<string>('Suspension Bridge — Matched Take');
  const [settings, setSettings] = useState<DeliverySettings>(() =>
    createDefaultDeliverySettings(DEFAULT_REFERENCE_PROFILE)
  );

  const [savedTakes, setSavedTakes] = useState<TakeRecord[]>([]);
  const [selectedTakeId, setSelectedTakeId] = useState<string | null>(null);
  const [libraryPlayingId, setLibraryPlayingId] = useState<string | null>(null);

  const [isGenerating, setIsGenerating] = useState(false);
  const [auditioningVoice, setAuditioningVoice] = useState<VoiceId | null>(null);
  const [isAnalyzingUpload, setIsAnalyzingUpload] = useState(false);
  const [studioError, setStudioError] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const refAudioEl = useRef<HTMLAudioElement | null>(null);
  const takeAudioEl = useRef<HTMLAudioElement | null>(null);
  const auditionAudioEl = useRef<HTMLAudioElement | null>(null);
  const auditionCacheRef = useRef<Record<string, string>>({});
  const objectUrlsRef = useRef<string[]>([]);

  const [referencePlaying, setReferencePlaying] = useState(false);
  const [referenceTime, setReferenceTime] = useState(0);
  const [takePlaying, setTakePlaying] = useState(false);
  const [takeTime, setTakeTime] = useState(0);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [profiles, activeProfileId]
  );

  const activeTake = useMemo(() => {
    if (selectedTakeId) {
      const found = savedTakes.find((t) => t.id === selectedTakeId);
      if (found) return found;
    }
    return savedTakes[0] ?? null;
  }, [savedTakes, selectedTakeId]);

  const referenceLibraryEntry = useMemo<TakeRecord>(
    () => ({
      id: `ref-entry-${activeProfile.id}`,
      title: activeProfile.name,
      script: activeProfile.transcript || activeProfile.sourceLabel,
      voice: activeProfile.recommendedVoice,
      engine: 'expressive',
      targetWpm: activeProfile.acoustics.wpmTotal,
      styleDirective: activeProfile.defaultStyleDirective,
      masteringEnabled: false,
      createdAt: new Date(0).toISOString(),
      durationSec: activeProfile.acoustics.durationSec,
      wordCount: activeProfile.acoustics.wordCount,
      isReference: true,
      audioUrl: activeProfile.audioUrl,
      acoustics: activeProfile.acoustics,
      waveformPeaks: activeProfile.waveformPeaks,
      referenceProfileId: activeProfile.id,
    }),
    [activeProfile]
  );

  const allLibraryTakes = useMemo(
    () => [referenceLibraryEntry, ...savedTakes],
    [referenceLibraryEntry, savedTakes]
  );

  const trackObjectUrl = useCallback((url: string) => {
    objectUrlsRef.current.push(url);
    return url;
  }, []);

  useEffect(() => {
    let cancelled = false;

    const bootstrap = async () => {
      try {
        const res = await fetch(DEFAULT_REFERENCE_PROFILE.audioUrl);
        if (res.ok) {
          const blob = await res.blob();
          const { acoustics, waveformPeaks } = await analyzeAudioBlob(
            blob,
            countWords(DEFAULT_REFERENCE_TRANSCRIPT)
          );
          if (!cancelled) {
            setProfiles((prev) =>
              prev.map((p) =>
                p.isDefault
                  ? { ...p, acoustics: { ...p.acoustics, ...acoustics }, waveformPeaks }
                  : p
              )
            );
          }
        }
      } catch {
        // Keep measured static metrics if decode fails
      }

      const customMeta = loadSavedProfiles();
      if (customMeta.length > 0 && !cancelled) {
        const hydratedProfiles: VoiceProfile[] = [];
        for (const prof of customMeta) {
          const blob = await loadAudioBlob(prof.id);
          const url = blob ? trackObjectUrl(URL.createObjectURL(blob)) : '';
          hydratedProfiles.push({ ...prof, audioUrl: url });
        }
        if (!cancelled) {
          setProfiles((prev) => {
            const existingIds = new Set(prev.map((p) => p.id));
            return [...prev, ...hydratedProfiles.filter((p) => !existingIds.has(p.id))];
          });
        }
      }

      const takesMeta = loadSavedTakesMeta();
      if (takesMeta.length > 0 && !cancelled) {
        const hydratedTakes: TakeRecord[] = [];
        for (const take of takesMeta) {
          const blob = await loadAudioBlob(take.id);
          if (blob) {
            const url = trackObjectUrl(URL.createObjectURL(blob));
            hydratedTakes.push({ ...take, audioUrl: url });
          } else {
            hydratedTakes.push(take);
          }
        }
        if (!cancelled) {
          setSavedTakes(hydratedTakes);
          if (hydratedTakes[0]) {
            setSelectedTakeId(hydratedTakes[0].id);
          }
        }
      }
    };

    bootstrap();

    return () => {
      cancelled = true;
    };
  }, [trackObjectUrl]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    refAudioEl.current = audio;

    const onTime = () => setReferenceTime(audio.currentTime);
    const onPlay = () => {
      setReferencePlaying(true);
      setDeckMode('reference');
    };
    const onPause = () => {
      setReferencePlaying(false);
      setLibraryPlayingId((prev) => (prev?.startsWith('ref-entry-') ? null : prev));
    };
    const onEnded = () => {
      setReferencePlaying(false);
      setReferenceTime(0);
      setLibraryPlayingId((prev) => (prev?.startsWith('ref-entry-') ? null : prev));
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  useEffect(() => {
    const audio = new Audio();
    audio.preload = 'metadata';
    takeAudioEl.current = audio;

    const onTime = () => setTakeTime(audio.currentTime);
    const onPlay = () => {
      setTakePlaying(true);
      setDeckMode('take');
    };
    const onPause = () => {
      setTakePlaying(false);
      setLibraryPlayingId((prev) => (prev && !prev.startsWith('ref-entry-') ? null : prev));
    };
    const onEnded = () => {
      setTakePlaying(false);
      setTakeTime(0);
      setLibraryPlayingId((prev) => (prev && !prev.startsWith('ref-entry-') ? null : prev));
    };

    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('ended', onEnded);
    };
  }, []);

  useEffect(() => {
    if (takeAudioEl.current) {
      takeAudioEl.current.playbackRate = settings.playbackRate;
    }
  }, [settings.playbackRate]);

  useEffect(() => {
    const audio = refAudioEl.current;
    if (!audio || !activeProfile.audioUrl) return;
    if (audio.src !== new URL(activeProfile.audioUrl, window.location.origin).href) {
      audio.pause();
      audio.src = activeProfile.audioUrl;
      audio.load();
      setReferenceTime(0);
      setReferencePlaying(false);
    }
  }, [activeProfile.audioUrl]);

  useEffect(() => {
    const audio = takeAudioEl.current;
    if (!audio || !activeTake?.audioUrl) return;
    if (audio.src !== activeTake.audioUrl) {
      audio.pause();
      audio.src = activeTake.audioUrl;
      audio.playbackRate = settings.playbackRate;
      audio.load();
      setTakeTime(0);
      setTakePlaying(false);
    }
  }, [activeTake?.audioUrl, settings.playbackRate]);

  const pauseAllOther = useCallback((except: 'ref' | 'take' | 'audition') => {
    if (except !== 'ref') refAudioEl.current?.pause();
    if (except !== 'take') takeAudioEl.current?.pause();
    if (except !== 'audition') auditionAudioEl.current?.pause();
  }, []);

  const handleToggleReferencePlay = useCallback(() => {
    const audio = refAudioEl.current;
    if (!audio || !activeProfile.audioUrl) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    pauseAllOther('ref');
    if (audio.src !== new URL(activeProfile.audioUrl, window.location.origin).href) {
      audio.src = activeProfile.audioUrl;
    }
    setDeckMode('reference');
    audio.play().catch(() => {
      setStudioError('Unable to play the reference audio in this browser.');
    });
  }, [activeProfile.audioUrl, pauseAllOther]);

  const handleSeekReference = useCallback((sec: number) => {
    const audio = refAudioEl.current;
    if (!audio) return;
    audio.currentTime = sec;
    setReferenceTime(sec);
  }, []);

  const handleToggleTakePlay = useCallback(() => {
    const audio = takeAudioEl.current;
    if (!audio || !activeTake?.audioUrl) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    pauseAllOther('take');
    if (audio.src !== activeTake.audioUrl) {
      audio.src = activeTake.audioUrl;
      audio.playbackRate = settings.playbackRate;
    }
    setDeckMode('take');
    audio.play().catch(() => {
      setStudioError('Unable to play the generated take.');
    });
  }, [activeTake, pauseAllOther, settings.playbackRate]);

  const handleSeekTake = useCallback((sec: number) => {
    const audio = takeAudioEl.current;
    if (!audio) return;
    audio.currentTime = sec;
    setTakeTime(sec);
  }, []);

  const handleUpdateSettings = useCallback(
    (patch: Partial<DeliverySettings>, syncDirective = false) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        if (syncDirective) {
          next.styleDirective = buildStyleDirective(next, activeProfile.acoustics);
        }
        return next;
      });
    },
    [activeProfile.acoustics]
  );

  const handleResetToReference = useCallback(() => {
    setSettings(createDefaultDeliverySettings(activeProfile));
  }, [activeProfile]);

  const handleGenerate = useCallback(async () => {
    setStudioError(null);
    const trimmed = script.trim();
    if (!trimmed) {
      setActiveView('studio');
      setStudioError('Please enter a narration script before generating speech.');
      return;
    }

    setIsGenerating(true);
    try {
      const response = await fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: trimmed,
          voice: settings.voice,
          engine: settings.engine,
          styleDirective: settings.styleDirective,
          language: 'en-US',
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Voice generation failed.');
      }

      const rawBytes = base64ToUint8Array(data.audioBase64);
      const rawCopy = new Uint8Array(rawBytes.byteLength);
      rawCopy.set(rawBytes);
      const rawBlob = new Blob([rawCopy], { type: data.mimeType || 'audio/wav' });

      const finalBlob = await renderMasteredWavBlob(rawBlob, {
        enabled: settings.masteringEnabled,
        targetPeakDbfs: activeProfile.acoustics.peakDbfs || -1.1,
        warmth: settings.warmth,
      });

      const words = countWords(trimmed);
      const { acoustics, waveformPeaks } = await analyzeAudioBlob(finalBlob, words);
      const objectUrl = trackObjectUrl(URL.createObjectURL(finalBlob));
      const takeId = `take-${Date.now()}`;

      const newTake: TakeRecord = {
        id: takeId,
        title: takeTitle.trim() || `Take ${savedTakes.length + 1}`,
        script: trimmed,
        voice: settings.voice,
        engine: settings.engine,
        targetWpm: settings.targetWpm,
        styleDirective: settings.styleDirective,
        masteringEnabled: settings.masteringEnabled,
        createdAt: new Date().toISOString(),
        durationSec: acoustics.durationSec,
        wordCount: words,
        audioUrl: objectUrl,
        acoustics,
        waveformPeaks,
        referenceProfileId: activeProfile.id,
      };

      await saveAudioBlob(takeId, finalBlob);

      setSavedTakes((prev) => {
        const next = [newTake, ...prev];
        saveTakesMeta(next);
        return next;
      });
      setSelectedTakeId(takeId);
      setDeckMode('take');
      setTakeTime(0);
      setActiveView('studio');

      const audio = takeAudioEl.current;
      if (audio) {
        pauseAllOther('take');
        audio.src = objectUrl;
        audio.playbackRate = settings.playbackRate;
        audio.play().catch(() => {});
      }
    } catch (err) {
      setActiveView('studio');
      setStudioError(err instanceof Error ? err.message : 'Unable to generate narration.');
    } finally {
      setIsGenerating(false);
    }
  }, [activeProfile, pauseAllOther, savedTakes.length, script, settings, takeTitle, trackObjectUrl]);

  const handleAuditionVoice = useCallback(
    async (voice: VoiceId) => {
      setStudioError(null);
      pauseAllOther('audition');
      const cacheKey = `${voice}:${settings.engine}:${settings.styleDirective.slice(0, 80)}`;
      const cachedUrl = auditionCacheRef.current[cacheKey];

      if (cachedUrl) {
        if (!auditionAudioEl.current) auditionAudioEl.current = new Audio();
        auditionAudioEl.current.src = cachedUrl;
        auditionAudioEl.current.play().catch(() => {});
        return;
      }

      setAuditioningVoice(voice);
      try {
        const response = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: AUDITION_SAMPLE_TEXT,
            voice,
            engine: settings.engine,
            styleDirective: settings.styleDirective,
            language: 'en-US',
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || `Could not audition ${voice}.`);
        }
        const bytes = base64ToUint8Array(data.audioBase64);
        const copy = new Uint8Array(bytes.byteLength);
        copy.set(bytes);
        const blob = new Blob([copy], { type: 'audio/wav' });
        const url = trackObjectUrl(URL.createObjectURL(blob));
        auditionCacheRef.current[cacheKey] = url;
        if (!auditionAudioEl.current) auditionAudioEl.current = new Audio();
        auditionAudioEl.current.src = url;
        auditionAudioEl.current.play().catch(() => {});
      } catch (err) {
        setStudioError(err instanceof Error ? err.message : 'Voice audition failed.');
      } finally {
        setAuditioningVoice(null);
      }
    },
    [pauseAllOther, settings.engine, settings.styleDirective, trackObjectUrl]
  );

  const handleAnalyzeAudioFile = useCallback(
    async (file: File) => {
      setAnalysisError(null);
      setIsAnalyzingUpload(true);
      try {
        const [{ acoustics, waveformPeaks }, audioBase64] = await Promise.all([
          analyzeAudioBlob(file, 0),
          blobToBase64(file),
        ]);

        const response = await fetch('/api/voice/analyze', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64,
            mimeType: file.type || 'audio/wav',
            fileName: file.name,
          }),
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data.error || 'Reference clip analysis failed.');
        }

        const transcript = String(data.transcript || '').trim();
        const wordCount = countWords(transcript);
        const wpmTotal =
          acoustics.durationSec > 0 && wordCount > 0
            ? Math.round(wordCount / (acoustics.durationSec / 60))
            : DEFAULT_REFERENCE_PROFILE.acoustics.wpmTotal;

        const profileId = `ref-${Date.now()}`;
        await saveAudioBlob(profileId, file);
        const objectUrl = trackObjectUrl(URL.createObjectURL(file));

        const newProfile: VoiceProfile = {
          id: profileId,
          name: String(data.suggestedName || file.name.replace(/\.[^.]+$/, '')),
          audioUrl: objectUrl,
          sourceLabel: file.name,
          isDefault: false,
          transcript,
          personaSummary: data.personaSummary,
          toneTags: data.toneTags || ['Custom reference'],
          pacingNote:
            data.pacingNote ||
            `${wpmTotal} WPM overall with ${acoustics.avgPauseSec.toFixed(2)}s pauses.`,
          recommendedVoice: data.recommendedVoice || 'Charon',
          defaultStyleDirective: data.defaultStyleDirective,
          acoustics: {
            ...acoustics,
            wordCount,
            wpmTotal,
            wpmActive:
              acoustics.activeSpeechRatio > 0 && wordCount > 0
                ? Math.round(wordCount / ((acoustics.durationSec * acoustics.activeSpeechRatio) / 60))
                : wpmTotal,
          },
          waveformPeaks,
        };

        setProfiles((prev) => {
          const next = [...prev, newProfile];
          saveCustomProfiles(next);
          return next;
        });
        setActiveProfileId(profileId);
        setDeckMode('reference');
        setSettings({
          voice: newProfile.recommendedVoice,
          engine: 'expressive',
          targetWpm: wpmTotal,
          energy: typeof data.energy === 'number' ? data.energy : 52,
          pauseScale: Math.max(0.2, Math.min(0.75, acoustics.avgPauseSec || 0.39)),
          pitchExpressiveness:
            typeof data.pitchExpressiveness === 'number' ? data.pitchExpressiveness : 52,
          warmth: typeof data.warmth === 'number' ? data.warmth : 55,
          masteringEnabled: true,
          playbackRate: 1.0,
          styleDirective: newProfile.defaultStyleDirective,
        });
      } catch (err) {
        setAnalysisError(err instanceof Error ? err.message : 'Unable to analyze uploaded audio.');
      } finally {
        setIsAnalyzingUpload(false);
      }
    },
    [trackObjectUrl]
  );

  const handleSelectProfile = useCallback(
    (profileId: string) => {
      const target = profiles.find((p) => p.id === profileId);
      if (!target) return;
      setActiveProfileId(target.id);
      setDeckMode('reference');
      setSettings(createDefaultDeliverySettings(target));
    },
    [profiles]
  );

  const handleDownloadTake = useCallback((take: TakeRecord) => {
    if (!take.audioUrl) return;
    const link = document.createElement('a');
    link.href = take.audioUrl;
    const slug =
      take.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'cadence-take';
    link.download = `${slug}.wav`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }, []);

  const handlePlayLibraryTake = useCallback(
    (take: TakeRecord) => {
      if (take.isReference) {
        if (libraryPlayingId === take.id) {
          refAudioEl.current?.pause();
          setLibraryPlayingId(null);
        } else {
          setLibraryPlayingId(take.id);
          handleToggleReferencePlay();
        }
        return;
      }

      if (!take.audioUrl) return;
      if (libraryPlayingId === take.id && takeAudioEl.current && !takeAudioEl.current.paused) {
        takeAudioEl.current.pause();
        setLibraryPlayingId(null);
        return;
      }

      setSelectedTakeId(take.id);
      setDeckMode('take');
      setLibraryPlayingId(take.id);
      pauseAllOther('take');
      const audio = takeAudioEl.current;
      if (audio) {
        audio.src = take.audioUrl;
        audio.currentTime = 0;
        audio.playbackRate = settings.playbackRate;
        audio.play().catch(() => setLibraryPlayingId(null));
      }
    },
    [handleToggleReferencePlay, libraryPlayingId, pauseAllOther, settings.playbackRate]
  );

  const handleDeleteTake = useCallback(
    (takeId: string) => {
      deleteAudioBlob(takeId);
      setSavedTakes((prev) => {
        const next = prev.filter((t) => t.id !== takeId);
        saveTakesMeta(next);
        if (selectedTakeId === takeId) {
          setSelectedTakeId(next[0]?.id ?? null);
          if (!next[0]) setDeckMode('reference');
        }
        return next;
      });
    },
    [selectedTakeId]
  );

  const handleLoadTakeInStudio = useCallback((take: TakeRecord) => {
    setScript(take.script);
    setTakeTitle(take.title);
    if (!take.isReference) {
      setSelectedTakeId(take.id);
      setDeckMode('take');
      setSettings((prev) => ({
        ...prev,
        voice: take.voice,
        engine: take.engine,
        targetWpm: take.targetWpm,
        styleDirective: take.styleDirective,
      }));
    }
    setActiveView('studio');
  }, []);

  const handleSelectPreset = useCallback((preset: ScriptPreset) => {
    setTakeTitle(preset.title);
    setScript(preset.text);
  }, []);

  return (
    <div className="flex min-h-screen lg:h-screen lg:overflow-hidden bg-white text-[#0A0A0A]">
      <SidebarNav
        activeView={activeView}
        activeProfile={activeProfile}
        referencePlaying={referencePlaying}
        takeCount={allLibraryTakes.length}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onSelectView={setActiveView}
        onToggleReferencePlay={handleToggleReferencePlay}
      />

      <div className="flex flex-1 min-w-0 flex-col min-h-screen lg:min-h-0 lg:h-screen lg:overflow-hidden">
        {/* Minimal top bar matching ElevenLabs workspace header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E4E4E7] bg-white/95 backdrop-blur-sm px-4 sm:px-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="flex lg:hidden h-9 w-9 items-center justify-center rounded-lg text-[#0A0A0A] hover:bg-[#F4F4F5] shrink-0 cursor-pointer"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <span className="font-display text-[15px] font-semibold tracking-tight text-[#0A0A0A] whitespace-nowrap truncate">
              {VIEW_TITLES[activeView]}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setActiveView(activeView === 'match' ? 'studio' : 'match')}
            className={`${
              activeView === 'match' ? 'inline-flex' : 'inline-flex lg:hidden'
            } h-8 items-center rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors whitespace-nowrap shrink-0 cursor-pointer`}
          >
            {activeView === 'match' ? 'Back to Studio' : 'Voice Match'}
          </button>
        </header>

        {/* Active View Content */}
        <main
          className={
            activeView === 'studio'
              ? 'flex flex-1 min-w-0 min-h-0 flex-col lg:overflow-hidden'
              : 'flex-1 min-w-0 min-h-0 overflow-y-auto'
          }
        >
          {activeView === 'studio' && (
            <StudioView
              profile={activeProfile}
              script={script}
              takeTitle={takeTitle}
              settings={settings}
              allTakes={allLibraryTakes}
              activePlayingId={libraryPlayingId}
              referencePlaying={referencePlaying}
              referenceTime={referenceTime}
              isGenerating={isGenerating}
              auditioningVoice={auditioningVoice}
              errorMessage={studioError}
              onDismissError={() => setStudioError(null)}
              onChangeScript={setScript}
              onChangeTitle={setTakeTitle}
              onSelectPreset={handleSelectPreset}
              onUpdateSettings={handleUpdateSettings}
              onResetToReference={handleResetToReference}
              onGenerate={handleGenerate}
              onAuditionVoice={handleAuditionVoice}
              onToggleReferencePlay={handleToggleReferencePlay}
              onSeekReference={handleSeekReference}
              onPlayLibraryTake={handlePlayLibraryTake}
              onLoadTake={handleLoadTakeInStudio}
              onDownloadTake={handleDownloadTake}
              onOpenVoiceMatch={() => setActiveView('match')}
              onOpenScriptCoach={() => setActiveView('coach')}
            />
          )}

          {activeView === 'transcribe' && (
            <TranscribeView
              onSendToStudio={(text, title) => {
                setScript(text);
                if (title) setTakeTitle(title);
                setActiveView('studio');
              }}
            />
          )}

          {activeView === 'match' && (
            <VoiceMatchView
              profiles={profiles}
              activeProfile={activeProfile}
              compareTake={activeTake}
              referencePlaying={referencePlaying}
              referenceTime={referenceTime}
              takePlaying={takePlaying}
              takeTime={takeTime}
              isAnalyzingUpload={isAnalyzingUpload}
              analysisError={analysisError}
              onDismissError={() => setAnalysisError(null)}
              onSelectProfile={handleSelectProfile}
              onResetDefaultProfile={() => handleSelectProfile(DEFAULT_REFERENCE_PROFILE.id)}
              onAnalyzeAudioFile={handleAnalyzeAudioFile}
              onToggleReferencePlay={handleToggleReferencePlay}
              onSeekReference={handleSeekReference}
              onToggleTakePlay={handleToggleTakePlay}
              onSeekTake={handleSeekTake}
            />
          )}

          {activeView === 'coach' && (
            <ScriptCoachView
              profile={activeProfile}
              initialDraft={script}
              targetWpm={settings.targetWpm}
              onSendToStudio={(adapted) => {
                setScript(adapted);
                setTakeTitle(`${activeProfile.name.split(' ')[0]} — Adapted Script`);
                setActiveView('studio');
              }}
            />
          )}

          {activeView === 'library' && (
            <LibraryView
              takes={allLibraryTakes}
              activePlayingId={libraryPlayingId}
              onPlayTake={handlePlayLibraryTake}
              onLoadTakeInStudio={handleLoadTakeInStudio}
              onCompareTake={(take) => {
                setSelectedTakeId(take.id);
                setActiveView('match');
              }}
              onDownloadTake={handleDownloadTake}
              onDeleteTake={handleDeleteTake}
              onGoToStudio={() => setActiveView('studio')}
            />
          )}
        </main>

        {/* Signature pinned bottom audio player dock */}
        <PlayerDock
          profile={activeProfile}
          latestTake={activeTake}
          deckMode={deckMode}
          onChangeDeckMode={setDeckMode}
          referencePlaying={referencePlaying}
          referenceTime={referenceTime}
          takePlaying={takePlaying}
          takeTime={takeTime}
          playbackRate={settings.playbackRate}
          onChangePlaybackRate={(rate) => handleUpdateSettings({ playbackRate: rate }, false)}
          onToggleReferencePlay={handleToggleReferencePlay}
          onSeekReference={handleSeekReference}
          onToggleTakePlay={handleToggleTakePlay}
          onSeekTake={handleSeekTake}
          onDownloadTake={handleDownloadTake}
        />
      </div>
    </div>
  );
}
