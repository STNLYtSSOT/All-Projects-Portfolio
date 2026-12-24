import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text: string; action?: ReactNode }) {
  return (
    <div className="border-base-300 bg-base-200/50 mx-auto flex max-w-lg flex-col items-center rounded-[20px] border border-dashed px-6 py-14 text-center">
      <span className="border-base-300 bg-base-100 grid size-14 place-items-center rounded-full border">
        <Icon className="size-6" strokeWidth={1.5} />
      </span>
      <h2 className="mt-5 text-xl font-semibold">{title}</h2>
      <p className="text-muted mt-2 max-w-sm">{text}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
