/**
 * Central client-side UI constants (voices, languages, hero asset).
 * Model IDs and Gemini API access live exclusively on the server in server.ts.
 */
export const DEFAULT_LANGUAGE = 'he-IL';
export const DEFAULT_VOICE_NAME = 'Sulafat';

export const HERO_IMAGE_PATH = '/src/assets/images/warm_tea_journal_1798114481319.jpg';

export interface VoiceOption {
  id: string;
  label: string;
  description: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  { id: 'Sulafat', label: 'סולפאת (ברירת מחדל)', description: 'חם, רגוע ומזמין' },
  { id: 'Vindemiatrix', label: 'וינדמיאטריקס', description: 'רך, עדין וסבלני' },
  { id: 'Achird', label: 'אכירד', description: 'ידידותי, טבעי וקרוב' },
  { id: 'Aoede', label: 'אאודה', description: 'בהיר, נעים וחייכני' },
  { id: 'Zephyr', label: 'זפיר', description: 'צלול, שקט וקליל' },
  { id: 'Charon', label: 'כרון', description: 'עמוק, יציב ומכבד' },
  { id: 'Orus', label: 'אורוס', description: 'שלו, ברור ורגוע' },
  { id: 'Kore', label: 'קורה', description: 'ברור, בטוח ומאוזן' },
  { id: 'Fenrir', label: 'פנריר', description: 'חמים, נמוך ועשיר' },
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
