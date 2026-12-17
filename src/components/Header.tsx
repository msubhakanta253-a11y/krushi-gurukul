import { NavSection } from '../types/classroom';

interface HeaderProps {
  activeNav: NavSection;
  onSelectNav: (nav: NavSection) => void;
  onResetLab: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string }> = [
  { id: 'labs', label: '3D Lab' },
  { id: 'plan', label: 'Growth Plan' },
  { id: 'guide', label: 'Data & Soil' },
  { id: 'models', label: 'Farm Setups' },
];

export function Header({ activeNav, onSelectNav, onResetLab }: HeaderProps) {
  return (
    <header className="bg-light-surface-container-lowest border-b border-light-outline-variant">
      <div className="max-w-[1520px] mx-auto px-page-margin py-2.5 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onSelectNav('labs')}
          className="font-headline text-title-lg text-light-on-surface hover:text-light-primary transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary rounded-sm"
        >
          Krushi Gurukul
        </button>

        {/* Zone 2: Concise Single-Line Navigation Links */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-6">
          {NAV_ITEMS.map((item) => {
            const isActive = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => onSelectNav(item.id)}
                className={
                  isActive
                    ? 'font-label text-label-lg text-light-primary border-b-2 border-light-primary py-1 whitespace-nowrap shrink-0 cursor-pointer'
                    : 'font-label text-label-lg text-light-on-surface-variant hover:text-light-on-surface py-1 border-b-2 border-transparent transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer'
                }
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          {activeNav === 'labs' ? (
            <button
              type="button"
              onClick={onResetLab}
              title="Reset sliders, time, and water settings to defaults"
              className="px-4 py-2 rounded-md border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary hover:text-light-primary font-label text-label-md text-light-on-surface transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset Lab
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSelectNav('labs')}
              className="px-4 py-2 rounded-md bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open 3D Lab
            </button>
          )}
        </div>
      </div>

      {/* Mobile compact nav row */}
      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden items-center gap-5 px-page-margin py-2 overflow-x-auto border-t border-light-outline-variant"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onSelectNav(item.id)}
              className={
                isActive
                  ? 'font-label text-label-md text-light-primary border-b-2 border-light-primary pb-1 whitespace-nowrap shrink-0'
                  : 'font-label text-label-md text-light-on-surface-variant hover:text-light-on-surface pb-1 whitespace-nowrap shrink-0'
              }
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
