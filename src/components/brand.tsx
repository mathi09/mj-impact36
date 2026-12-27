export function Brand({ subtitle, compact = false }: { subtitle: string; compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <svg aria-hidden viewBox="0 0 32 32" className={compact ? "size-7" : "size-9"}>
        <rect width="32" height="32" rx="6" fill="#fff" fillOpacity=".12" />
        <path d="M7 23h18" stroke="#C9D6E6" strokeWidth="2" strokeLinecap="round" />
        <path d="M12.6 16.5 18.8 12" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="10" cy="18" r="3" fill="#8FC9C2" />
        <circle cx="22" cy="10" r="3.6" fill="#fff" />
      </svg>
      <span>
        <span className={`block leading-tight font-bold text-white ${compact ? "text-base" : "text-lg"}`}>MJ Impact360</span>
        {!compact && <span className="block text-xs leading-snug text-navy-text">{subtitle}</span>}
      </span>
    </span>
  );
}
