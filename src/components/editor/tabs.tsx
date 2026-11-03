"use client";

import { X } from "lucide-react";

interface Props {
  tabs: string[];
  active: string;
  onOpen(path: string): void;
  onClose(path: string): void;
}

export function Tabs({ tabs, active, onOpen, onClose }: Props) {
  return (
    <div role="tablist" aria-label="Open files" className="flex h-10 overflow-x-auto">
      {tabs.map((tab) => {
        const selected = tab === active;
        return (
          <div
            key={tab}
            title={tab}
            onAuxClick={(e) => { if (e.button === 1) onClose(tab); }}
            className={`flex shrink-0 items-center border-r border-border ${selected ? "bg-background text-foreground shadow-[inset_0_2px_0_var(--primary)]" : "text-muted-foreground hover:text-foreground"}`}
          >
            <button role="tab" aria-selected={selected} className="h-full pl-3 pr-1.5" onClick={() => onOpen(tab)}>
              {tab.split("/").pop()}
            </button>
            <button aria-label={`Close ${tab}`} className="mr-1.5 grid size-5 place-items-center rounded-sm hover:bg-muted" onClick={() => onClose(tab)}>
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
