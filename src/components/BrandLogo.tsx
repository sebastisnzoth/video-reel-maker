import { Film } from 'lucide-react';

interface BrandLogoProps {
  compact?: boolean;
}

export function BrandLogo({ compact = false }: BrandLogoProps) {
  return (
    <div className="flex items-center gap-2.5 select-none">
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-fuchsia-500 to-rose-500 shadow-lg shadow-violet-500/25">
        <Film className="h-4.5 w-4.5 text-white" strokeWidth={2.4} />
      </div>
      {!compact && (
        <div className="flex flex-col leading-none">
          <span className="font-display text-base font-bold tracking-tight text-white">
            ReelForge
          </span>
          <span className="mt-0.5 text-[10px] font-semibold tracking-[0.18em] text-zinc-400 uppercase">
            Studio
          </span>
        </div>
      )}
    </div>
  );
}
