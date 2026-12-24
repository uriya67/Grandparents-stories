export type GenderForm = 'male' | 'female';

export type TextSizeLevel = 'normal' | 'large' | 'xlarge';

export type ContrastMode = 'warm' | 'high';

export type AppTab = 'setup' | 'talk' | 'sessions';

export interface KeyPerson {
  name: string;
  relation: string;
}

export interface SensitiveTopic {
  topic: string;
  handlingNote: string;
}

export interface FamilySetup {
  fullName: string;
  preferredName: string;
  genderForm: GenderForm;
  birthYear: string;
  birthplace: string;
  languages: string;
  startLanguage: string;
  mixesLanguages: boolean;
  keyPeople: KeyPerson[];
  keyPlacesAndDates: string;
  lovesToTalkAbout: string;
  familyHopes: string;
  sensitiveTopics: SensitiveTopic[];
  notes: string;
  familyMemberName: string;
  familyMemberRelation: string;
  sessionFocus: string;
  voiceName: string;
  personality: string;
}

export interface TranscriptTurn {
  id: string;
  speakerRole: 'interviewer' | 'grandparent';
  speaker: string;
  text: string;
  time: string;
  isPrivate?: boolean;
  privateReason?: string;
}

export interface TopicNote {
  topic: string;
  summary: string;
  time: string;
}

export interface GapFlag {
  question: string;
  time: string;
}

export interface TechnicalErrorLog {
  message: string;
  time: string;
  context?: string;
}

export interface StorySession {
  id: string;
  startedAt: string; // ISO timestamp
  endedAt?: string; // ISO timestamp
  dateLabel: string; // YYYY-MM-DD
  startTimeLabel: string; // HH:MM
  durationSeconds: number;
  status: 'in_progress' | 'completed';
  transcript: TranscriptTurn[];
  topics: TopicNote[];
  gaps: GapFlag[];
  summary: string;
  summaryStatus: 'pending' | 'loading' | 'ready' | 'error';
  errors: TechnicalErrorLog[];
  hasAudio: boolean;
  audioMimeType?: string;
  grandparentPreferredName: string;
}

export interface AccessibilityPrefs {
  textSize: TextSizeLevel;
  contrast: ContrastMode;
}
