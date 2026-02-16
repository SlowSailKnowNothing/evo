import { ChevronRight } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface ParaSectionProps {
  title: string;
  icon: LucideIcon;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export function ParaSection({
  title,
  icon: Icon,
  count,
  collapsed,
  onToggle,
  children,
}: ParaSectionProps) {
  return (
    <section className="border-b border-border last:border-b-0">
      <button
        onClick={onToggle}
        className="w-full flex items-center gap-2 px-4 py-2.5 bg-section-header hover:bg-section-hover transition-colors"
      >
        <ChevronRight
          size={14}
          className={`text-text-secondary transition-transform duration-200 ${
            collapsed ? "" : "rotate-90"
          }`}
        />
        <Icon size={16} className="text-text-secondary" />
        <span className="text-sm text-text-primary font-medium">{title}</span>
        <span className="ml-auto text-xs text-text-secondary bg-bg-tertiary px-1.5 py-0.5 rounded">
          {count}
        </span>
      </button>
      {!collapsed && (
        <div className="px-3 py-2 space-y-1.5">{children}</div>
      )}
    </section>
  );
}
