/**
 * Central client-side UI constants (voices, languages).
 * Model IDs and Gemini API access live exclusively on the server in server.ts.
 */
export const DEFAULT_LANGUAGE = 'he-IL';
export const DEFAULT_VOICE_NAME = 'Sulafat';

export interface VoiceOption {
  id: string;
  description: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'Sulafat', description: 'חם, רגוע ומזמין' },
  { id: 'Vindemiatrix', description: 'רך, עדין וסבלני' },
  { id: 'Achird', description: 'ידידותי, טבעי וקרוב' },
  { id: 'Aoede', description: 'בהיר, נעים וחייכני' },
  { id: 'Zephyr', description: 'צלול, שקט וקליל' },
  { id: 'Charon', description: 'עמוק, יציב ומכבד' },
  { id: 'Orus', description: 'שלו, ברור ורגוע' },
  { id: 'Kore', description: 'ברור, בטוח ומאוזן' },
  { id: 'Fenrir', description: 'חמים, נמוך ועשיר' },
];

export interface LanguageOption {
  code: string;
  label: string;
  englishName: string;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'he-IL', label: 'עברית (ברירת מחדל)', englishName: 'Hebrew (he-IL)' },
  { code: 'en-US', label: 'אנגלית (English)', englishName: 'English (en-US)' },
  { code: 'ru-RU', label: 'רוסית (Русский)', englishName: 'Russian (ru-RU)' },
  { code: 'fr-FR', label: 'צרפתית (Français)', englishName: 'French (fr-FR)' },
  { code: 'es-ES', label: 'ספרדית (Español)', englishName: 'Spanish (es-ES)' },
  { code: 'ar-IL', label: 'ערבית (العربية)', englishName: 'Arabic (ar-IL)' },
  { code: 'de-DE', label: 'גרמנית (Deutsch)', englishName: 'German (de-DE)' },
  { code: 'yi', label: 'יידיש (Yiddish)', englishName: 'Yiddish' },
];
