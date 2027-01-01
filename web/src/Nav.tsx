interface Props { place: string; user: string | null; count: number; go: (to: string) => void; onNew: () => void }

/** The floating menu. It is the same on every page. */
export function Nav({ place, user, count, go, onNew }: Props) {
  const tab = (to: string) => `rounded-full px-3 py-2.5 font-semibold transition-colors sm:px-4 ${place === to ? 'bg-white text-ink' : 'text-white hover:bg-white/15'}`
  return (
    <header className="room-focus pointer-events-none fixed inset-x-0 top-3 z-40 flex justify-center px-3 sm:top-5">
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-full bg-[#071c69]/80 p-1.5 text-[15px] shadow-[0_18px_40px_-16px_rgb(3_17_92/0.8)] ring-1 ring-white/20 backdrop-blur-xl sm:gap-1">
        <a href="#" onClick={e => { e.preventDefault(); go('') }} className="display rounded-full px-3 py-1.5 text-xl font-bold text-white sm:px-4">AskFirst<span className="sr-only"> home page</span></a>
        <nav className="flex items-center gap-0.5 sm:gap-1">
          {(place || count > 0) && <button onClick={() => go('history')} aria-current={place === 'history' ? 'page' : undefined} className={tab('history')}>History<span className="max-sm:sr-only"> ({count})</span></button>}
          <button onClick={() => go('account')} aria-current={place === 'account' ? 'page' : undefined} className={tab('account')}>{user ? 'Account' : 'Log in'}</button>
          {place !== 'new' && <button onClick={onNew} className="rounded-full bg-lime px-4 py-2.5 font-bold text-ink transition-colors hover:bg-white sm:px-5"><span className="sm:hidden">New</span><span className="max-sm:hidden">Make a brief</span></button>}
        </nav>
      </div>
    </header>
  )
}
