import { AudioLines } from "lucide-react";
import type { ReactNode } from "react";

export function AppHeader({ actions, onNavigateHome }: {
  actions: ReactNode;
  onNavigateHome: () => void;
}) {
  return (
    <header className="flex min-w-0 items-center gap-4 px-1 py-2 max-lg:flex-col max-lg:items-stretch max-lg:gap-2 lg:gap-10">
      <h1>
        <button
          className="flex items-center gap-2.5 rounded-lg text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal"
          type="button"
          title="ライブラリへ"
          data-event="home"
          onClick={onNavigateHome}
        >
          <span className="grid size-9 place-items-center rounded-xl bg-teal text-app">
            <AudioLines size={23} strokeWidth={2.5} />
          </span>
          Mimicopy
        </button>
      </h1>
      {actions}
    </header>
  );
}
