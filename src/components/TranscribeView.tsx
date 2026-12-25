import { useRef, useState } from 'react';
import { Upload, Mic, Square, Copy, Check, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import { blobToBase64 } from '../utils/audioMastering';
import { countWords } from '../utils/audioAnalysis';

interface TranscribeViewProps {
  onSendToStudio: (transcript: string, title?: string) => void;
}

export function TranscribeView({ onSendToStudio }: TranscribeViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [fileName, setFileName] = useState<string>('');
  const [transcript, setTranscript] = useState<string>('');
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const runTranscription = async (file: File) => {
    setError(null);
    setFileName(file.name);
    setIsTranscribing(true);
    try {
      const audioBase64 = await blobToBase64(file);
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64,
          mimeType: file.type || 'audio/wav',
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'Transcription failed.');
      }
      setTranscript(String(data.transcript || '').trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to transcribe audio.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const startRecording = async () => {
    setError(null);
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
        const file = new File([blob], `recording-${Date.now()}.${ext}`, {
          type: blob.type || 'audio/webm',
        });
        runTranscription(file);
      };
      recorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch {
      setError('Microphone access was unavailable or denied. Upload an audio file instead.');
    }
  };

  const stopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleCopy = async () => {
    if (!transcript) return;
    try {
      await navigator.clipboard.writeText(transcript);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const words = countWords(transcript);

  return (
    <div className="mx-auto max-w-[960px] px-4 sm:px-8 py-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-[#E4E4E7] pb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0A0A0A]">Speech to Text</h1>
          <p className="mt-1 text-sm text-[#52525B]">
            Upload or record spoken audio, extract clean punctuated text, and send it straight to Text to Speech.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) runTranscription(file);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            disabled={isTranscribing || isRecording}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-[#E4E4E7] bg-white px-3.5 text-sm font-medium text-[#0A0A0A] hover:bg-[#F4F4F5] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
          >
            {isTranscribing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            Upload audio
          </button>

          {!isRecording ? (
            <button
              type="button"
              disabled={isTranscribing}
              onClick={startRecording}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#0A0A0A] px-3.5 text-sm font-medium text-white hover:bg-[#27272A] disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
              Record
            </button>
          ) : (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#DC2626] px-3.5 text-sm font-medium text-white hover:bg-[#B91C1C] transition-colors whitespace-nowrap cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              Stop ({recordSeconds}s)
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B]"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-[#DC2626]" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {!transcript && !isTranscribing ? (
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center rounded-2xl border border-dashed border-[#D4D4D8] bg-[#FAFAFA] px-6 py-20 text-center hover:border-[#0A0A0A]/40 hover:bg-[#F4F4F5] transition-colors cursor-pointer"
        >
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white border border-[#E4E4E7] mb-4">
            <Upload className="h-5 w-5 text-[#0A0A0A]" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-[#0A0A0A]">Click to upload an audio clip</p>
          <p className="mt-1 text-xs text-[#71717A]">
            Supports WAV, MP3, M4A, OGG, and WebM recordings
          </p>
        </button>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-[#71717A]">
            <span className="truncate font-medium text-[#0A0A0A]">
              {isTranscribing ? `Transcribing ${fileName}...` : fileName || 'Transcript'}
            </span>
            {!isTranscribing && (
              <span className="font-mono tabular-nums">{words} words</span>
            )}
          </div>

          <div className="rounded-xl border border-[#E4E4E7] bg-white overflow-hidden">
            {isTranscribing ? (
              <div className="p-6 space-y-3">
                <div className="h-4 w-3/4 rounded bg-[#F4F4F5] animate-pulse" />
                <div className="h-4 w-full rounded bg-[#F4F4F5] animate-pulse" />
                <div className="h-4 w-5/6 rounded bg-[#F4F4F5] animate-pulse" />
              </div>
            ) : (
              <textarea
                aria-label="Transcribed text"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                rows={10}
                className="w-full resize-y bg-transparent p-5 text-[15px] leading-[1.7] text-[#0A0A0A] focus:outline-none"
              />
            )}

            {!isTranscribing && transcript && (
              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E4E4E7] bg-[#FAFAFA] px-4 py-2.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#0A0A0A] hover:bg-[#F4F4F5] transition-colors cursor-pointer"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? 'Copied' : 'Copy text'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSendToStudio(
                      transcript,
                      fileName ? `${fileName.replace(/\.[^.]+$/, '')} — Re-voiced` : undefined
                    )
                  }
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0A0A0A] px-3.5 text-xs font-medium text-white hover:bg-[#27272A] transition-colors cursor-pointer"
                >
                  Send to Text to Speech
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
