/* Our own line icons, drawn on a 24 grid. */
const PATHS = {
  find: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 20 20M8 10.5h5",
  label: "M4 5h8l8 8-7 7-9-9V5ZM8 9h.01",
  revoke: "M7 17 17 7M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z",
  group: "M4 7h10M4 12h10M4 17h10M18 6v12M18 18l-2.5-2.5M18 18l2.5-2.5",
  recipient: "M5 12h11M12 8l4 4-4 4M20 5v14",
  alert: "M6 17h12l-1.5-2.5V10a4.5 4.5 0 0 0-9 0v4.5L6 17ZM10.5 20h3",
  close: "M6 6l12 12M18 6 6 18",
  menu: "M5 9h14M5 15h14",
  wallet: "M4 7h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4V7ZM4 7l11-3v3M16 13h.01",
  again: "M19 12a7 7 0 1 1-2.2-5.1M19 4v4h-4",
  gear: "M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4",
  bin: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  log: "M12 7v5l3 2M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z",
  out: "M9 6h9v9M18 6 7 17",
} as const;
export type IconName = keyof typeof PATHS;
export const Icon = ({ name, size = 24 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[name]} /></svg>
);

/** The owner's logo: an R with a keyhole. */
export const Mark = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 555 565" aria-hidden="true">
    <path fill="currentColor" d="M0 0H347.5A192.5 199.5 0 0 1 438 375.5L556 565H348.5L290.5 322A109 109 0 1 0 195.5 322L137 565H0Z" />
  </svg>
);
export const Wordmark = () => <span className="logo"><Mark /> <span>revkey</span></span>;
