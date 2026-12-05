/** Line icons for amenities and key facts, chosen from the owner's own amenity wording (no amenities are added). */
const P: Record<string, string> = {
  bed: "M3 18v-6a2 2 0 012-2h14a2 2 0 012 2v6M3 15h18M7 10V7h4v3",
  bath: "M4 12h16v3a4 4 0 01-4 4H8a4 4 0 01-4-4v-3zM6 12V6a2 2 0 014 0",
  wifi: "M2 9a15 15 0 0120 0M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 19.5h.01",
  sun: "M12 4V2M12 22v-2M4 12H2M22 12h-2M5.6 5.6 4.2 4.2M19.8 19.8l-1.4-1.4M5.6 18.4l-1.4 1.4M19.8 4.2l-1.4 1.4M12 16a4 4 0 100-8 4 4 0 000 8z",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7z",
  coffee: "M5 8h11v6a5 5 0 01-5 5h-1a5 5 0 01-5-5zM16 10h2a2 2 0 010 4h-2M8 3v2M11 3v2",
  tv: "M3 6h18v11H3zM8 21h8",
  wash: "M5 3h14v18H5zM5 7h14M12 17a4 4 0 100-8 4 4 0 000 8z",
  slide: "M3 7h12v10H3zM15 9h6v6h-6M18 12h-2",
  people: "M16 19v-1a4 4 0 00-8 0v1M12 11a3 3 0 100-6 3 3 0 000 6zM20 19v-1a3 3 0 00-3-3M4 19v-1a3 3 0 013-3",
  ruler: "M3 15 15 3l6 6L9 21zM7 11l2 2M10 8l2 2M13 5l2 2",
  moon: "M20 14A8 8 0 1110 4a7 7 0 0010 10z",
  pin: "M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12a2 2 0 100-4 2 2 0 000 4z",
  water: "M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z",
  check: "M5 12l5 5L20 7",
  satellite: "M4 20a8 8 0 018-8M4 16a4 4 0 014-4M13 3l8 8-4 4-8-8zM15 9l-3 3",
};

export function iconFor(text: string): keyof typeof P {
  const t = text.toLowerCase();
  if (/starlink|satellite/.test(t)) return "satellite";
  if (/wi-?fi|internet|antenna|winegard/.test(t)) return "wifi";
  if (/solar/.test(t)) return "sun";
  if (/inverter|generator|battery|power|onan|victron/.test(t)) return "bolt";
  if (/bed|sleep/.test(t)) return "bed";
  if (/bath|shower|toilet/.test(t)) return "bath";
  if (/coffee|nespresso|kitchen|cook/.test(t)) return "coffee";
  if (/tv|television/.test(t)) return "tv";
  if (/wash|dryer|laundry/.test(t)) return "wash";
  if (/slide/.test(t)) return "slide";
  if (/water|tank/.test(t)) return "water";
  return "check";
}

export function Icon({ name, className = "h-5 w-5" }: { name: keyof typeof P; className?: string }) {
  return <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name]} /></svg>;
}

export function AmenityIcon({ text, className }: { text: string; className?: string }) {
  return <Icon name={iconFor(text)} className={className} />;
}
