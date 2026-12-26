"use client";

import { useEffect, useId, useRef } from "react";
import { Bell, Check, CheckCheck, Loader2, RefreshCw, X } from "lucide-react";

export type NotificationCenterStatus = "idle" | "loading" | "ready" | "error";

/** Notification déjà mise en forme pour l'affichage (aucune logique métier ici). */
export interface NotificationCenterItem {
  id: string;
  title: string;
  message: string;
  /** Date de création, ISO 8601. */
  createdAt: string;
  /** Libellé de catégorie déjà traduit (ex. « Validation des notes »). */
  categoryLabel: string;
  read: boolean;
  /** Un accusé de prise de connaissance explicite est attendu. */
  requiresAck: boolean;
  acknowledged: boolean;
  /** La notification mène à un écran : la navigation est gérée par le parent via `onSelect`. */
  hasLink: boolean;
  /** Une écriture est en cours sur cette notification : ses actions sont désactivées. */
  pending?: boolean;
}

export interface NotificationCenterProps {
  /** Panneau ouvert (contrôlé par le parent, qui charge la liste à l'ouverture). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Nombre de non lues ; `null` tant qu'il est inconnu (aucun badge affiché). */
  unreadCount: number | null;
  items: NotificationCenterItem[];
  /** État du chargement de la première page de la liste. */
  status: NotificationCenterStatus;
  error?: string | null;
  onRetry: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError?: string | null;
  onLoadMore: () => void;
  /** Clic sur une notification : marquer comme lue et, si `hasLink`, naviguer. */
  onSelect: (id: string) => void;
  onAcknowledge: (id: string) => void;
  onMarkAllRead: () => void;
  markAllPending?: boolean;
  /** Échec d'une écriture (lu, accusé, tout lire), affiché en tête du panneau. */
  actionError?: string | null;
  onDismissActionError?: () => void;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const relativeFormatter =
  typeof Intl !== "undefined" && "RelativeTimeFormat" in Intl
    ? new Intl.RelativeTimeFormat("fr", { numeric: "auto" })
    : null;

/** Date relative courte (« il y a 5 minutes »), date absolue au-delà d'une semaine. */
function formatRelative(iso: string, now: number): string {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return "";
  const diff = Math.round((time - now) / 1000);
  const abs = Math.abs(diff);
  if (abs < MINUTE) return "à l’instant";
  if (relativeFormatter && abs < 7 * DAY) {
    if (abs < HOUR) return relativeFormatter.format(Math.round(diff / MINUTE), "minute");
    if (abs < DAY) return relativeFormatter.format(Math.round(diff / HOUR), "hour");
    return relativeFormatter.format(Math.round(diff / DAY), "day");
  }
  const date = new Date(time);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

function formatFull(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

function bellLabel(count: number | null): string {
  if (!count) return "Notifications";
  return `Notifications, ${count} non lue${count > 1 ? "s" : ""}`;
}

/**
 * Centre de notifications de l'en-tête : cloche avec badge et panneau.
 *
 * Purement présentationnel : aucun appel réseau, tout l'état métier (liste,
 * compteur, écritures) est fourni par le parent. Sous `sm`, le panneau occupe
 * tout l'écran ; au-delà, il est ancré sous la cloche. Fermeture par Échap
 * (le focus revient sur la cloche), par clic extérieur ou par le bouton
 * « Fermer ».
 */
export function NotificationCenter({
  open,
  onOpenChange,
  unreadCount,
  items,
  status,
  error,
  onRetry,
  hasMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
  onSelect,
  onAcknowledge,
  onMarkAllRead,
  markAllPending = false,
  actionError,
  onDismissActionError,
}: NotificationCenterProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const titleId = useId();

  // Focus déplacé sur le panneau à l'ouverture, pour que les lecteurs d'écran
  // l'annoncent et que la navigation clavier y commence.
  useEffect(() => {
    if (open) panelRef.current?.focus();
  }, [open]);

  // Échap et clic extérieur, uniquement quand le panneau est ouvert.
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onOpenChange(false);
        buttonRef.current?.focus();
      }
    }

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (target && containerRef.current && !containerRef.current.contains(target)) {
        onOpenChange(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
    };
  }, [open, onOpenChange]);

  function closeAndRefocus() {
    onOpenChange(false);
    buttonRef.current?.focus();
  }

  const badge = unreadCount && unreadCount > 0 ? (unreadCount > 99 ? "99+" : String(unreadCount)) : null;
  const hasUnread = (unreadCount ?? 0) > 0 || items.some((item) => !item.read);
  const now = Date.now();

  return (
    // Ce panneau montre déjà ses propres attentes (cf. actions-en-cours, apps/web).
    <div ref={containerRef} data-sans-indicateur className="relative flex-shrink-0">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-label={bellLabel(unreadCount)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-haspopup="dialog"
        className="relative flex h-9 w-9 items-center justify-center rounded-xl text-navy/60 transition-colors hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy"
      >
        <Bell size={18} strokeWidth={1.75} aria-hidden="true" />
        {badge && (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-status-red px-1 text-[0.625rem] font-semibold leading-none text-white"
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="fixed inset-0 z-50 flex flex-col bg-white focus:outline-none sm:absolute sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[70vh] sm:w-screen sm:max-w-sm sm:overflow-hidden sm:rounded-xl sm:border sm:border-navy/10 sm:shadow-lg"
        >
          <div className="flex items-center justify-between gap-2 border-b border-navy/10 px-4 py-3">
            <h2 id={titleId} className="truncate text-sm font-semibold text-navy">
              Notifications
            </h2>
            <div className="flex flex-shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onMarkAllRead}
                disabled={!hasUnread || markAllPending}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-navy hover:bg-page disabled:cursor-not-allowed disabled:text-navy/30 disabled:hover:bg-transparent"
              >
                {markAllPending ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCheck size={14} aria-hidden="true" />
                )}
                Tout marquer comme lu
              </button>
              <button
                type="button"
                onClick={closeAndRefocus}
                aria-label="Fermer les notifications"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-navy/60 hover:bg-page"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="flex items-start justify-between gap-2 border-b border-status-red/20 bg-status-red/10 px-4 py-2 text-xs text-status-red"
            >
              <p className="min-w-0 break-words">{actionError}</p>
              {onDismissActionError && (
                <button
                  type="button"
                  onClick={onDismissActionError}
                  aria-label="Masquer le message d’erreur"
                  className="flex-shrink-0 rounded hover:bg-status-red/10"
                >
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          <div className="min-h-0 flex-1 overflow-y-auto" aria-busy={status === "loading" || loadingMore}>
            {status === "error" && items.length > 0 && (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 border-b border-navy/10 bg-page px-4 py-2 text-xs text-status-red"
              >
                <span className="min-w-0 break-words">{error || "Actualisation impossible."}</span>
                <RetryButton onClick={onRetry} />
              </div>
            )}

            {items.length === 0 && (status === "loading" || status === "idle") && (
              <p role="status" className="flex items-center justify-center gap-2 px-4 py-10 text-sm text-navy/50">
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
                Chargement des notifications…
              </p>
            )}

            {items.length === 0 && status === "error" && (
              <div role="alert" className="flex flex-col items-center gap-3 px-4 py-10 text-center">
                <p className="text-sm text-status-red">{error || "Impossible de charger les notifications."}</p>
                <RetryButton onClick={onRetry} />
              </div>
            )}

            {items.length === 0 && status === "ready" && (
              <p className="px-4 py-10 text-center text-sm text-navy/50">Aucune notification pour le moment.</p>
            )}

            {items.length > 0 && (
              <ul className="divide-y divide-navy/10">
                {items.map((item) => (
                  <NotificationRow
                    key={item.id}
                    item={item}
                    now={now}
                    onSelect={onSelect}
                    onAcknowledge={onAcknowledge}
                    actionsDisabled={markAllPending}
                  />
                ))}
              </ul>
            )}

            {items.length > 0 && (hasMore || loadMoreError) && (
              <div className="flex flex-col items-center gap-2 border-t border-navy/10 px-4 py-3">
                {loadMoreError && (
                  <p role="alert" className="text-center text-xs text-status-red">
                    {loadMoreError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  className="inline-flex items-center gap-2 rounded-lg border border-navy/20 px-3 py-1.5 text-xs font-medium text-navy hover:bg-page disabled:cursor-wait disabled:opacity-60"
                >
                  {loadingMore && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
                  {loadingMore ? "Chargement…" : loadMoreError ? "Réessayer" : "Charger plus"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex flex-shrink-0 items-center gap-1.5 rounded-lg border border-navy/20 bg-white px-3 py-1.5 text-xs font-medium text-navy hover:bg-page"
    >
      <RefreshCw size={14} aria-hidden="true" />
      Réessayer
    </button>
  );
}

interface NotificationRowProps {
  item: NotificationCenterItem;
  now: number;
  onSelect: (id: string) => void;
  onAcknowledge: (id: string) => void;
  actionsDisabled: boolean;
}

function NotificationRow({ item, now, onSelect, onAcknowledge, actionsDisabled }: NotificationRowProps) {
  const disabled = actionsDisabled || item.pending === true;
  // Une notification lue et sans lien n'a plus d'action : simple texte.
  const interactive = item.hasLink || !item.read;

  const content = (
    <>
      <span className="flex min-w-0 items-center gap-1.5 text-xs text-navy/50">
        <span className="truncate">{item.categoryLabel}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={item.createdAt} title={formatFull(item.createdAt)} className="flex-shrink-0">
          {formatRelative(item.createdAt, now)}
        </time>
      </span>
      <span className={`mt-0.5 block break-words text-sm text-navy ${item.read ? "font-normal" : "font-semibold"}`}>
        {item.title}
      </span>
      <span className="mt-0.5 block whitespace-pre-line break-words text-sm text-navy/70">{item.message}</span>
      <span className="sr-only">{item.read ? "Lue." : "Non lue."}</span>
    </>
  );

  return (
    <li className={`flex gap-3 px-4 py-3 ${item.read ? "bg-white" : "bg-gold/5"}`}>
      <span
        aria-hidden="true"
        className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${item.read ? "bg-navy/10" : "bg-gold"}`}
      />
      <div className="min-w-0 flex-1">
        {interactive ? (
          <button
            type="button"
            onClick={() => onSelect(item.id)}
            disabled={disabled}
            title={item.hasLink ? "Ouvrir" : "Marquer comme lue"}
            className="block w-full min-w-0 rounded-md text-left hover:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy disabled:cursor-wait"
          >
            {content}
          </button>
        ) : (
          <div className="min-w-0">{content}</div>
        )}

        {item.requiresAck &&
          (item.acknowledged ? (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-status-green">
              <Check size={14} aria-hidden="true" />
              Réception accusée
            </p>
          ) : (
            <button
              type="button"
              onClick={() => onAcknowledge(item.id)}
              disabled={disabled}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-medium text-white hover:bg-navy/90 disabled:cursor-wait disabled:opacity-60"
            >
              {item.pending && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}
              Accuser réception
            </button>
          ))}
      </div>
    </li>
  );
}
