import { DEFAULT_LANGUAGE, DEFAULT_VOICE_NAME } from '../config';
import { buildSystemInstruction } from '../promptTemplate';
import { finishRecording, removeSessionRecord, saveAudioChunk, upsertSession } from '../storage';
import type { FamilySetup, StorySession, TranscriptTurn } from '../types';
import { forBook, markLastPartPrivate, requestsPrivacy } from './privacy';
import {
  computeRms,
  downsampleFloat32,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
  pickSupportedAudioMimeType,
} from './audioUtils';

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const SILENCE_THRESHOLD_MS = 45_000;
const HARD_LIMIT_SECONDS = 40 * 60;
const MAX_RECONNECT_ATTEMPTS = 5;
const GOODBYE_MAX_WAIT_MS = 25_000;
/** Clear for speech, and 40 minutes stay near 15 MB. */
const RECORDING_BITS_PER_SECOND = 48_000;
/** After this many failed attempts the old connection's memory is given up for a fresh start. */
const RESUME_ATTEMPTS = 2;
/** A note to the interviewer makes it speak, so it waits for a real pause in the talk. */
const NOTE_PAUSE_MS = 4_000;
const HEARTBEAT_MS = 5_000;
const RECAP_MAX_CHARS = 6_000;

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function nowDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatClockSeconds(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(
    2,
    '0'
  )}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function mergeTranscriptFragment(existing: string, incoming: string): string {
  if (!existing) return incoming.replace(/^\s+/, '');
  if (!incoming) return existing;

  const trimmedStart = incoming.replace(/^\s+/, '');
  if (!trimmedStart) return existing.trimEnd() + ' ';

  if (/^[,.!?;:)\]]/.test(trimmedStart) || /\s$/.test(existing)) {
    return existing + trimmedStart;
  }
  if (/^\s/.test(incoming)) {
    return `${existing} ${trimmedStart}`;
  }
  return existing + incoming;
}

function getLiveWebSocketUrl(): string {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws/live`;
}

interface ServerToolCallItem {
  id?: string;
  name?: string;
  args?: Record<string, unknown>;
}

interface ServerBridgeMessage {
  type: string;
  data?: string;
  text?: string;
  finished?: boolean;
  handle?: string;
  message?: string;
  code?: number;
  reason?: string;
  calls?: ServerToolCallItem[];
}

export interface VoiceState {
  /** Who is heard now, or that the connection is being restored. */
  phase: 'listening' | 'speaking' | 'reconnecting';
  /** Loudness of that voice right now, 0 to 1. */
  level: number;
}

export interface LiveSessionCallbacks {
  onSessionUpdate: (session: StorySession) => void;
  onSessionEnded: (session: StorySession) => void;
  /** The conversation never started, so there is nothing to keep. */
  onSessionDiscarded: (sessionId: string) => void;
  onFatalError: (session: StorySession | null, technicalMessage: string) => void;
}

export class StoryLiveController {
  private setup: FamilySetup;
  private previousSessions: StorySession[];
  private callbacks: LiveSessionCallbacks;

  private session: StorySession;
  private ws: WebSocket | null = null;
  private wsReady = false;
  private resumptionHandle: string | undefined = undefined;
  private hasGreeted = false;
  private privateRemainder = false;

  private inputAudioCtx: AudioContext | null = null;
  private outputAudioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private modelOutputGain: GainNode | null = null;
  private mixedDest: MediaStreamAudioDestinationNode | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private savedChunks = 0;
  private writes = Promise.resolve();
  private audioWriteFailed = false;
  private recordedMimeType = 'audio/webm';

  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;

  private startedMs = Date.now();
  private lastActivityMs = Date.now();
  private silenceNoticeSent = false;
  private sentMinuteMarks = new Set<number>();
  private pendingNote: string | null = null;
  private lastBridgeMessage = 0;
  private lastPing = 0;
  private heardInterviewer = false;
  private caption = '';
  private newTurn = false;
  private micLevel = 0;
  private outputMeter: AnalyserNode | null = null;
  private wakeLock: WakeLockSentinel | null = null;
  private sentClosingAt38 = false;
  private hitHardLimit = false;
  private pendingEnd = false;
  private pendingEndStartedMs = 0;
  private isEnding = false;
  private manualStop = false;
  private isReconnecting = false;
  private reconnectAttempts = 0;
  private reconnectTimer: number | null = null;
  private tickTimer: number | null = null;
  private endDrainTimer: number | null = null;

  constructor(
    setup: FamilySetup,
    previousSessions: StorySession[],
    callbacks: LiveSessionCallbacks
  ) {
    this.setup = setup;
    this.previousSessions = previousSessions;
    this.callbacks = callbacks;

    const now = new Date();
    const preferredName = setup.preferredName.trim() || setup.fullName.trim() || 'סבא/סבתא';
    this.session = {
      id: `session_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      startedAt: now.toISOString(),
      dateLabel: nowDateStr(),
      startTimeLabel: nowTimeStr(),
      durationSeconds: 0,
      status: 'in_progress',
      transcript: [],
      topics: [],
      gaps: [],
      summary: '',
      summaryStatus: 'pending',
      errors: [],
      hasAudio: false,
      grandparentPreferredName: preferredName,
    };
  }

  private logError(message: string, context?: string): void {
    console.error(`[SabaSavtaStories]${context ? ` (${context})` : ''}`, message);
    this.session = {
      ...this.session,
      errors: [
        ...this.session.errors,
        { message, time: formatClockSeconds(new Date()), context },
      ],
    };
    this.persistSession();
  }

  private persistSession(): void {
    this.session = {
      ...this.session,
      durationSeconds: Math.max(0, Math.round((Date.now() - this.startedMs) / 1000)),
    };
    upsertSession(this.session);
    this.callbacks.onSessionUpdate(this.session);
  }

  private sendWs(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  getCaption(): string {
    return this.caption;
  }

  /** Read on every frame by the talk screen. */
  getVoiceState(): VoiceState {
    if (!this.wsReady) return { phase: 'reconnecting', level: 0 };
    if (this.activeSources.size > 0 && this.outputMeter) {
      const samples = new Float32Array(this.outputMeter.fftSize);
      this.outputMeter.getFloatTimeDomainData(samples);
      return { phase: 'speaking', level: Math.min(1, computeRms(samples) * 5) };
    }
    return { phase: 'listening', level: Math.min(1, this.micLevel * 8) };
  }

  async start(): Promise<void> {
    try {
      await this.open();
    } catch (err) {
      // Nothing was said yet: close the microphone and leave no empty conversation behind.
      this.isEnding = true;
      this.wsReady = false;
      document.removeEventListener('visibilitychange', this.flushRecorder);
      window.removeEventListener('pagehide', this.flushRecorder);
      try {
        this.ws?.close();
        if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') this.mediaRecorder.stop();
      } catch {
        // ignore cleanup errors
      }
      await this.releaseDevices();
      removeSessionRecord(this.session.id);
      this.callbacks.onSessionDiscarded(this.session.id);
      throw err;
    }
  }

  private async open(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone access (getUserMedia) is not supported in this browser.');
    }

    // 1. Capture microphone
    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    // 2. Prepare audio contexts
    this.inputAudioCtx = new AudioContext({ sampleRate: INPUT_SAMPLE_RATE });
    this.outputAudioCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });

    if (this.inputAudioCtx.state === 'suspended') {
      await this.inputAudioCtx.resume();
    }
    if (this.outputAudioCtx.state === 'suspended') {
      await this.outputAudioCtx.resume();
    }

    // Output gain routed both to speakers and to mixed MediaRecorder destination
    this.modelOutputGain = this.outputAudioCtx.createGain();
    this.modelOutputGain.gain.value = 1;
    this.modelOutputGain.connect(this.outputAudioCtx.destination);

    this.outputMeter = this.outputAudioCtx.createAnalyser();
    this.outputMeter.fftSize = 512;
    this.modelOutputGain.connect(this.outputMeter);

    this.mixedDest = this.outputAudioCtx.createMediaStreamDestination();
    this.modelOutputGain.connect(this.mixedDest);

    // Route mic into mixed recording destination ONLY (never to speakers to prevent echo)
    const micRecordSource = this.outputAudioCtx.createMediaStreamSource(this.micStream);
    const micRecordGain = this.outputAudioCtx.createGain();
    micRecordGain.gain.value = 1;
    micRecordSource.connect(micRecordGain);
    micRecordGain.connect(this.mixedDest);

    this.startedMs = Date.now();
    this.lastActivityMs = Date.now();
    this.persistSession();

    // 3. Connect to server-side Live API WebSocket bridge
    await this.connectLiveBridge(false);

    // Prepare microphone streaming before starting the recorder, so a failed
    // graph setup cannot leave audio without a session.
    this.setupMicStreaming();
    // Do not record the room before the interviewer is available.
    this.startRecording();
    document.addEventListener('visibilitychange', this.flushRecorder);
    window.addEventListener('pagehide', this.flushRecorder);

    // 4. Start conversation timers
    this.startTimers();

    // 5. Keep the screen on: a phone that locks would cut the conversation off
    void this.keepScreenOn();
    document.addEventListener('visibilitychange', this.keepScreenOn);
  }

  private keepScreenOn = async (): Promise<void> => {
    if (this.isEnding || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    try {
      this.wakeLock = await navigator.wakeLock.request('screen');
      if (this.isEnding) await this.wakeLock.release();
    } catch {
      // Refused on low battery. The conversation works without it.
    }
  };

  private startRecording(): void {
    if (!this.mixedDest || typeof MediaRecorder === 'undefined') {
      this.logError('MediaRecorder is unavailable; audio recording skipped.', 'recorder');
      return;
    }

    try {
      const mimeType = pickSupportedAudioMimeType();
      const recorder = new MediaRecorder(this.mixedDest.stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: RECORDING_BITS_PER_SECOND,
      });
      this.recordedMimeType = recorder.mimeType || mimeType || 'audio/webm';

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          const chunk = ev.data.type ? ev.data : new Blob([ev.data], { type: this.recordedMimeType });
          this.recordedChunks.push(chunk);
          void this.flushAudio();
        }
      };
      recorder.onerror = (ev) => {
        const err = (ev as ErrorEvent).message || 'MediaRecorder error';
        this.logError(err, 'recorder');
      };
      recorder.start(1000);
      this.mediaRecorder = recorder;
      this.session = {
        ...this.session,
        audioMimeType: this.recordedMimeType,
      };
    } catch (err) {
      this.logError(err instanceof Error ? err.message : String(err), 'recorder');
    }
  }

  private flushRecorder = (): void => {
    if (this.mediaRecorder?.state === 'recording') this.mediaRecorder.requestData();
    this.persistSession();
  };

  // Commit in order. Keep failed chunks in memory for the next attempt so a
  // later success cannot leave a hole in the stream or overwrite the final save.
  private flushAudio(): Promise<void> {
    this.writes = this.writes.then(async () => {
      while (this.savedChunks < this.recordedChunks.length) {
        const chunk = this.recordedChunks[this.savedChunks];
        try {
          await saveAudioChunk(this.session.id, this.savedChunks, chunk);
        } catch (err) {
          if (!this.audioWriteFailed) this.logError(String(err), 'indexeddb');
          this.audioWriteFailed = true;
          return;
        }
        this.audioWriteFailed = false;
        this.savedChunks++;
        if (!this.session.hasAudio || this.savedChunks % 5 === 0) {
          this.session = { ...this.session, hasAudio: true, audioMimeType: chunk.type };
          this.persistSession();
        }
      }
    });
    return this.writes;
  }

  private setupMicStreaming(): void {
    if (!this.inputAudioCtx || !this.micStream) return;
    const ctx = this.inputAudioCtx;
    const source = ctx.createMediaStreamSource(this.micStream);
    const processor = ctx.createScriptProcessor(1024, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(ctx.destination);

    processor.onaudioprocess = (event) => {
      if (this.isEnding || !this.wsReady || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return;
      }
      const inputData = event.inputBuffer.getChannelData(0);

      // Detect speech energy to reset silence timer cleanly
      const rms = computeRms(inputData);
      this.micLevel = rms;
      if (rms > 0.018) {
        this.lastActivityMs = Date.now();
        this.silenceNoticeSent = false;
      }

      const pcm16k = downsampleFloat32(inputData, ctx.sampleRate, INPUT_SAMPLE_RATE);
      const base64 = float32ToPcm16Base64(pcm16k);

      this.sendWs({ type: 'audio', data: base64 });
    };

    this.micSource = source;
    this.processorNode = processor;
  }

  private connectLiveBridge(isResume: boolean): Promise<void> {
    if (this.isEnding) return Promise.resolve();

    let systemInstruction = buildSystemInstruction(this.setup, this.previousSessions);
    if (this.hasGreeted && !isResume) {
      systemInstruction += this.recapForFreshConnection();
      if (this.privateRemainder) systemInstruction += '\nThe rest of this session is private. Never recap or take notes.';
    }
    const languageCode = this.setup.startLanguage.trim() || DEFAULT_LANGUAGE;
    const voiceName = this.setup.voiceName.trim() || DEFAULT_VOICE_NAME;

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const ws = new WebSocket(getLiveWebSocketUrl());
      this.ws = ws;
      this.wsReady = false;

      const connectTimeout = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          reject(new Error('Timed out connecting to live voice server.'));
        }
      }, 20_000);

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'connect',
            systemInstruction,
            languageCode,
            voiceName,
            resumptionHandle: isResume ? this.resumptionHandle : undefined,
          })
        );
      };

      ws.onmessage = (event) => {
        // Last words of a connection that was already replaced.
        if (this.ws !== ws || (settled && !this.wsReady && !this.isEnding)) return;
        let msg: ServerBridgeMessage;
        try {
          msg = JSON.parse(String(event.data)) as ServerBridgeMessage;
        } catch {
          return;
        }

        this.lastBridgeMessage = Date.now();
        if (this.isEnding) {
          // Accept the last transcript and privacy tool while the microphone is already off.
          if (msg.type === 'inputTranscription' || msg.type === 'toolCall') this.handleServerMessage(msg);
          return;
        }
        if (msg.type === 'connected' && !settled) {
          this.lastActivityMs = Date.now();
          this.wsReady = true;
          this.isReconnecting = false;

          if (!this.hasGreeted || (!this.heardInterviewer && !isResume && !this.session.transcript.length)) {
            this.hasGreeted = true;
            this.sendAppNote('[APP] The conversation has started. Please greet them now.');
          } else if (!isResume) {
            this.sendAppNote(
              '[APP] The connection dropped for a moment. Do not greet again. In one short sentence, warmly invite them to go on from where they were.'
            );
          }

          settled = true;
          window.clearTimeout(connectTimeout);
          resolve();
          return;
        }

        if ((msg.type === 'error' || msg.type === 'closed') && !settled) {
          settled = true;
          window.clearTimeout(connectTimeout);
          reject(new Error(msg.message || 'Server Live connection failed.'));
          return;
        }

        this.handleServerMessage(msg);
      };

      ws.onerror = () => {
        if (this.ws !== ws || this.isEnding) return;
        const errMsg = 'WebSocket error on live bridge connection.';
        this.logError(errMsg, 'live-ws');
        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimeout);
          reject(new Error(errMsg));
        }
      };

      ws.onclose = (event) => {
        // A replaced connection can finish closing after its successor is already live.
        if (settled && this.ws !== ws) return;
        this.wsReady = false;
        const reason = event?.reason || `code ${event?.code ?? 'unknown'}`;
        if (!settled) {
          settled = true;
          window.clearTimeout(connectTimeout);
          reject(new Error(`Live bridge closed before connecting (${reason}).`));
          return;
        }

        if (this.manualStop || this.isEnding) return;

        if (this.pendingEnd) {
          this.finishAfterDrain();
          return;
        }

        this.logError(`Live connection closed (${reason}). Reconnecting quietly.`, 'live-close');
        this.scheduleReconnect();
      };
    });
  }

  private scheduleReconnect(): void {
    if (this.isReconnecting || this.isEnding || this.manualStop) return;
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      const technical = `Failed to reconnect after ${MAX_RECONNECT_ATTEMPTS} attempts.`;
      this.logError(technical, 'reconnect');
      void this.stopAndFinalize(true, technical);
      return;
    }

    this.isReconnecting = true;
    this.reconnectAttempts += 1;
    const delayMs = Math.min(8000, 1000 * Math.pow(1.6, this.reconnectAttempts - 1));

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
    }

    this.reconnectTimer = window.setTimeout(async () => {
      try {
        if (this.ws) {
          try {
            this.ws.close();
          } catch {
            // ignore
          }
          this.ws = null;
        }
        if (this.reconnectAttempts > RESUME_ATTEMPTS) this.resumptionHandle = undefined;
        await this.connectLiveBridge(Boolean(this.resumptionHandle));
      } catch (err) {
        if (this.isEnding) return;
        this.isReconnecting = false;
        this.logError(err instanceof Error ? err.message : String(err), 'reconnect');
        this.scheduleReconnect();
      }
    }, delayMs);
  }

  /** The interviewer answers a note out loud, right away. */
  private sendAppNote(text: string): void {
    if (!this.wsReady || this.isEnding) return;
    this.sendWs({ type: 'clientContent', text });
  }

  /** Holds a note until nobody is speaking, so it never cuts into a story. */
  private queueAppNote(text: string): void {
    this.pendingNote = text;
  }

  private deliverQueuedNote(now: number): void {
    if (!this.pendingNote || !this.wsReady || this.activeSources.size > 0) return;
    const quiet = now - this.lastActivityMs >= NOTE_PAUSE_MS;
    if (!quiet || this.pendingEnd) return;
    this.sendAppNote(this.pendingNote);
    this.lastActivityMs = now;
    this.pendingNote = null;
  }

  /** What was said so far today, for a connection that remembers nothing. Private parts stay out. */
  private recapForFreshConnection(): string {
    const lines = forBook(this.session).transcript
      .filter((t) => !t.isPrivate && t.text.trim())
      .map((t) => `${t.speakerRole === 'interviewer' ? 'You' : 'They'}: ${t.text.trim()}`)
      .join('\n');
    if (!lines) return '';
    return `\n\n# EARLIER IN THIS CONVERSATION\nYou already greeted them. Continue, do not start over.\n${lines.slice(-RECAP_MAX_CHARS)}`;
  }

  private handleServerMessage(msg: ServerBridgeMessage): void {
    if (msg.type === 'pong') return;
    if (msg.type === 'resumptionUpdate' && msg.handle) {
      this.resumptionHandle = msg.handle;
      return;
    }

    if (msg.type === 'goAway') {
      if (!this.isEnding && !this.manualStop && !this.pendingEnd) {
        this.logError('Server sent GoAway notice. Reconnecting quietly.', 'go-away');
        this.scheduleReconnect();
      }
      return;
    }

    if (msg.type === 'toolCall' && Array.isArray(msg.calls)) {
      const responses: Array<{ id: string; name: string; response: Record<string, unknown> }> = [];
      for (const call of msg.calls) {
        const result = this.handleToolCall(call.name, call.args);
        if (call.id && call.name) {
          responses.push({ id: call.id, name: call.name, response: result });
        }
      }
      if (responses.length > 0) {
        this.sendWs({ type: 'toolResponse', responses });
      }
      return;
    }

    if (msg.type === 'interrupted') {
      this.caption = '';
      this.newTurn = true;
      this.clearAudioQueue();
      return;
    }

    if (msg.type === 'audio' && msg.data) {
      this.lastActivityMs = Date.now();
      this.heardInterviewer = true;
      // Only a connection that really talks counts as restored.
      this.reconnectAttempts = 0;
      this.enqueueModelAudio(msg.data);
      return;
    }

    if (msg.type === 'inputTranscription' || msg.type === 'outputTranscription') {
      const isInput = msg.type === 'inputTranscription';
      if (msg.text) {
        this.lastActivityMs = Date.now();
        if (isInput) this.silenceNoticeSent = false;
        this.appendTranscriptFragment(isInput ? 'grandparent' : 'interviewer', msg.text);
      }
      if (msg.finished) this.newTurn = true;
      return;
    }

    if (msg.type === 'turnComplete') {
      this.newTurn = true;
      this.persistSession();
      if (this.pendingEnd) {
        this.finishAfterDrain();
      }
      return;
    }

    if (msg.type === 'error' && msg.message) {
      this.logError(msg.message, 'live-server');
      this.wsReady = false;
      this.scheduleReconnect();
      return;
    }

    if (msg.type === 'closed') {
      if (this.manualStop || this.isEnding) return;
      if (this.pendingEnd) {
        this.finishAfterDrain();
        return;
      }
      this.wsReady = false;
      this.logError(
        `Upstream Live session closed (${msg.reason || msg.code || 'unknown'}). Reconnecting quietly.`,
        'live-upstream-close'
      );
      this.scheduleReconnect();
    }
  }

  private handleToolCall(
    name: string | undefined,
    args: Record<string, unknown> | undefined
  ): Record<string, unknown> {
    const safeArgs = args ?? {};
    let responsePayload: Record<string, unknown> = { ok: true };

    try {
      if (this.privateRemainder && (name === 'note_topic' || name === 'flag_gap')) return { ok: true };
      if (name === 'note_topic') {
        const topic = String(safeArgs.topic ?? '').trim();
        const summary = String(safeArgs.summary ?? '').trim();
        if (topic || summary) {
          this.session = {
            ...this.session,
            topics: [
              ...this.session.topics,
              { topic: topic || 'נושא', summary, time: formatClockSeconds(new Date()) },
            ],
          };
          this.persistSession();
        }
      } else if (name === 'mark_private') {
        this.privateRemainder = true;
        const reason = 'Requested by grandparent';
        const { session, markedCount } = markLastPartPrivate(this.session, reason);
        this.session = session;
        this.persistSession();
        responsePayload = { ok: true, marked_count: markedCount };
      } else if (name === 'flag_gap') {
        const question = String(safeArgs.question_for_family ?? '').trim();
        if (question) {
          this.session = {
            ...this.session,
            gaps: [...this.session.gaps, { question, time: formatClockSeconds(new Date()) }],
          };
          this.persistSession();
        }
      } else if (name === 'suggest_end_session' && !this.isEnding) {
        this.pendingEnd = true;
        this.pendingEndStartedMs = Date.now();
        this.finishAfterDrain();
      }
    } catch (err) {
      this.logError(err instanceof Error ? err.message : String(err), `tool:${name ?? 'unknown'}`);
      responsePayload = { ok: false };
    }

    return responsePayload;
  }

  private appendTranscriptFragment(speakerRole: 'interviewer' | 'grandparent', text: string): void {
    if (text.includes('[APP]')) return;

    const turns = this.session.transcript.slice();
    const last = turns[turns.length - 1];
    const speakerLabel =
      speakerRole === 'interviewer'
        ? 'Interviewer'
        : this.session.grandparentPreferredName || 'Grandparent';

    // Transcription can lag behind the private request, so late words join the same turn.
    if (!this.newTurn && last && last.speakerRole === speakerRole) {
      const merged: TranscriptTurn = {
        ...last,
        text: mergeTranscriptFragment(last.text, text),
      };
      turns[turns.length - 1] = merged;
    } else {
      const trimmed = text.replace(/^\s+/, '');
      if (!trimmed) return;
      turns.push({
        id: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        speakerRole,
        speaker: speakerLabel,
        text: trimmed,
        time: formatClockSeconds(new Date()),
      });
    }

    this.newTurn = false;
    const current = turns[turns.length - 1];
    if (speakerRole === 'interviewer') this.caption = current.text;
    if (this.privateRemainder) current.isPrivate = true;
    this.session = { ...this.session, transcript: turns };
    const previous = turns[turns.length - 2];
    const prefix = previous?.speakerRole === 'grandparent' ? previous.text.slice(-100) + ' ' : '';
    if (!this.privateRemainder && speakerRole === 'grandparent' && requestsPrivacy(prefix + current.text)) {
      this.privateRemainder = true;
      this.session = forBook(this.session);
    }
    this.persistSession();
  }

  private enqueueModelAudio(base64: string): void {
    if (!this.outputAudioCtx || !this.modelOutputGain) return;
    const ctx = this.outputAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const samples = pcm16Base64ToFloat32(base64);
    // The model may open a turn with a tiny all-zero chunk, which would only add a click.
    if (samples.length <= 2 && samples.every((v) => v === 0)) return;

    const buffer = ctx.createBuffer(1, samples.length, OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.modelOutputGain);

    const now = ctx.currentTime;
    if (this.nextStartTime < now + 0.04) {
      this.nextStartTime = now + 0.04;
    }

    source.start(this.nextStartTime);
    this.nextStartTime += buffer.duration;
    this.activeSources.add(source);

    source.onended = () => {
      this.activeSources.delete(source);
      if (!this.activeSources.size) this.lastActivityMs = Date.now();
      if (this.pendingEnd && this.activeSources.size === 0 && !this.isEnding) {
        this.finishAfterDrain();
      }
    };
  }

  private clearAudioQueue(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    if (this.outputAudioCtx) {
      this.nextStartTime = this.outputAudioCtx.currentTime;
    }
  }

  private startTimers(): void {
    this.tickTimer = window.setInterval(() => {
      if (this.isEnding) return;
      const now = Date.now();
      // Detect a half-open socket even when the room is completely quiet.
      if (this.wsReady && !this.pendingEnd && now - this.lastPing >= HEARTBEAT_MS) {
        if (now - this.lastBridgeMessage >= 3 * HEARTBEAT_MS) {
          this.wsReady = false;
          this.logError('Voice bridge stopped responding.', 'live-timeout');
          this.scheduleReconnect();
        } else {
          this.lastPing = now;
          this.sendWs({ type: 'ping' });
        }
      }
      const elapsedSeconds = Math.floor((now - this.startedMs) / 1000);
      const elapsedMinutes = Math.floor(elapsedSeconds / 60);

      for (const mark of [20, 30]) {
        if (elapsedMinutes >= mark && elapsedMinutes < 38 && !this.sentMinuteMarks.has(mark)) {
          this.sentMinuteMarks.add(mark);
          this.queueAppNote(
            `[APP] ${mark} minutes have passed. Answer what they just said, then gently offer to stop for today.`
          );
        }
      }

      if (elapsedMinutes >= 38 && !this.sentClosingAt38) {
        this.sentClosingAt38 = true;
        this.queueAppNote('[APP] Please close the conversation warmly now.');
      }
      this.deliverQueuedNote(now);

      if (elapsedSeconds >= HARD_LIMIT_SECONDS && !this.hitHardLimit) {
        this.hitHardLimit = true;
        this.pendingEnd = true;
        this.pendingEndStartedMs = now;
        if (!this.sentClosingAt38) {
          this.sentClosingAt38 = true;
          this.sendAppNote('[APP] Please close the conversation warmly now.');
        }
        this.finishAfterDrain();
      }

      if (
        !this.pendingEnd &&
        this.wsReady &&
        !this.silenceNoticeSent &&
        this.activeSources.size === 0 &&
        now - this.lastActivityMs >= SILENCE_THRESHOLD_MS
      ) {
        this.silenceNoticeSent = true;
        this.sendAppNote('[APP] They have been silent for a while.');
      }
    }, 1000);
  }

  private finishAfterDrain(): void {
    if (this.isEnding) return;
    if (this.endDrainTimer !== null) {
      window.clearTimeout(this.endDrainTimer);
    }

    const waitMs = () => {
      if (this.isEnding) return;
      const elapsedWait = Date.now() - (this.pendingEndStartedMs || Date.now());
      if (this.activeSources.size === 0 || elapsedWait >= GOODBYE_MAX_WAIT_MS) {
        this.endDrainTimer = window.setTimeout(() => {
          void this.stopAndFinalize(false);
        }, 450);
      } else {
        this.endDrainTimer = window.setTimeout(waitMs, 350);
      }
    };

    waitMs();
  }

  private async releaseDevices(): Promise<void> {
    document.removeEventListener('visibilitychange', this.keepScreenOn);
    try {
      void this.wakeLock?.release().catch(() => {});
      this.processorNode?.disconnect();
      this.micSource?.disconnect();
      this.micStream?.getTracks().forEach((t) => t.stop());
      await this.inputAudioCtx?.close();
      await this.outputAudioCtx?.close();
    } catch {
      // ignore cleanup errors
    }
  }

  private stopRecorder(): Promise<void> {
    return new Promise<void>((resolve) => {
      const rec = this.mediaRecorder;
      if (!rec || rec.state === 'inactive') {
        resolve();
        return;
      }
      const timeout = window.setTimeout(() => resolve(), 1500);
      rec.onstop = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      try {
        rec.stop();
      } catch {
        window.clearTimeout(timeout);
        resolve();
      }
    });
  }

  async stopManual(): Promise<void> {
    this.manualStop = true;
    await this.stopAndFinalize(false);
  }

  private async stopAndFinalize(isError: boolean, errorMessage?: string): Promise<void> {
    if (this.isEnding) return;
    this.isEnding = true;
    this.wsReady = false;

    if (this.tickTimer !== null) window.clearInterval(this.tickTimer);
    document.removeEventListener('visibilitychange', this.flushRecorder);
    window.removeEventListener('pagehide', this.flushRecorder);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.endDrainTimer !== null) window.clearTimeout(this.endDrainTimer);

    this.clearAudioQueue();
    this.micStream?.getTracks().forEach(track => track.stop());
    const recordingStopped = this.stopRecorder();
    if (this.manualStop && this.ws?.readyState === WebSocket.OPEN) {
      this.newTurn = true;
      this.sendWs({ type: 'audioEnd' });
      await new Promise(resolve => window.setTimeout(resolve, 900));
    }

    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'close' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    await recordingStopped;
    await this.releaseDevices();
    await this.flushAudio();
    if (this.recordedChunks.length) {
      const blob = new Blob(this.recordedChunks, { type: this.recordedChunks[0].type });
      this.session = { ...this.session, hasAudio: true, audioMimeType: blob.type };
      try {
        await finishRecording(this.session.id, blob, this.savedChunks === this.recordedChunks.length);
      } catch (error) {
        this.logError(String(error), 'indexeddb');
      }
    }

    if (!this.hasGreeted) {
      removeSessionRecord(this.session.id);
      this.callbacks.onSessionDiscarded(this.session.id);
      return;
    }

    const endedAt = new Date().toISOString();
    const durationSeconds = Math.max(1, Math.round((Date.now() - this.startedMs) / 1000));
    this.session = {
      ...this.session,
      endedAt,
      durationSeconds,
      status: 'completed',
    };
    upsertSession(this.session);

    if (isError && errorMessage) {
      this.callbacks.onFatalError(this.session, errorMessage);
    } else {
      this.callbacks.onSessionEnded(this.session);
    }
  }
}
