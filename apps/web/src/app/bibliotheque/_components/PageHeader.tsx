import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  description?: string;
  /** Action principale (bouton ou lien), alignée à droite à partir de sm. */
  action?: ReactNode;
}

/** L'action passe sous le titre quand il lui resterait trop peu de place (tablette, deux boutons). */
export function PageHeader({ title, description, action }: PageHeaderProps) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
      <div className="min-w-0 sm:flex-1 sm:basis-60">
        <h1 className="break-words text-xl font-semibold text-navy">{title}</h1>
        {description && <p className="mt-1 text-sm text-navy/60">{description}</p>}
      </div>
      {action && <div className="flex-shrink-0">{action}</div>}
    </div>
  );
}
