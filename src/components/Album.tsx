export function AlbumTitle() {
  return (
    <div className="album-title flex items-center gap-2 font-cover text-cloth">
      <svg aria-hidden="true" viewBox="0 0 54 46" width="50" fill="currentColor">
        <circle cx="27" cy="13" r="10" fill="var(--sun)" />
        <path d="M4 13Q18 14 25 23V38Q17 29 4 29ZM50 13Q36 14 29 23V38Q37 29 50 29Z" />
        <path d="M1 20V33Q16 33 26 43Q14 36 1 37ZM53 20V33Q38 33 28 43Q40 36 53 37Z" />
      </svg>
      סיפורי משפחה
    </div>
  );
}

export function Orchard() {
  return <img className="orchard" alt="" width="1536" height="1024" src="/orchard.webp" />;
}

export function Microphone() {
  return (
    <svg aria-hidden="true" width="1.2em" height="1.2em" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
      <rect x="8.6" y="2" width="6.8" height="12" rx="3.4" />
      <path d="M5 10.5a7 7 0 0 0 14 0M12 18v4m-3 0h6" />
    </svg>
  );
}
