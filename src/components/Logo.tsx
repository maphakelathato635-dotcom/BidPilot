export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="grid size-8 place-items-center rounded-lg bg-accent-500 text-navy-950 shadow-sm">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M4 19V7l5 3 3-5 3 5 5-3v12" />
          <path d="M9 19h6" />
        </svg>
      </span>
      <span className={`text-[17px] font-semibold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}>
        Bid<span className="text-accent-500">Pilot</span>
      </span>
    </span>
  )
}
