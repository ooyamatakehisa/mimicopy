import { ArrowLeft } from "lucide-react";
import type { ReactNode } from "react";
import { IconButton } from "../../components/ui/Button";

export function TrackHeader({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  return (
    <header aria-label="曲の情報" className="grid min-w-0 shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border border-line bg-surface px-2 py-2 lg:px-4 lg:py-3">
      <IconButton className="size-11" data-event="back" title="ライブラリへ戻る" onClick={onBack}>
        <ArrowLeft size={20} />
      </IconButton>
      {children}
    </header>
  );
}
