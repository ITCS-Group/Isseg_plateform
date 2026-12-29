"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { NotificationCenterItem, NotificationCenterProps, NotificationCenterStatus } from "@isseg/ui";
import { apiFetch, ApiError } from "./api";
import { useAuthStore } from "./auth";
import { surMessagesLus } from "./messagesLus";
import {
  CATEGORIE_NOTIFICATION_LABELS,
  type NotificationCountDto,
  type NotificationDto,
  type PaginatedNotifications,
} from "./types/notifications";

/** Intervalle nominal d'interrogation du compteur de non lues. */
const POLL_INTERVAL_MS = 60_000;
/** Plafond du délai entre deux interrogations après des erreurs successives. */
const MAX_POLL_INTERVAL_MS = 10 * 60_000;
/** Délai d'expiration de chaque requête (contrainte réseau : jamais d'attente indéfinie). */
const REQUEST_TIMEOUT_MS = 15_000;
/** Taille de page de la liste du panneau. */
const PAGE_SIZE = 10;

const SAFE_PATH_BASE = "https://isseg.invalid";

/**
 * Vrai si `lien` est un chemin relatif de l'application, sûr pour le routeur
 * Next : commence par `/`, pas par `//`, sans antislash ni caractère de
 * contrôle ou blanc (les navigateurs les ignorent ou les normalisent, ce qui
 * permettrait de fabriquer `//domaine`), et résolu sur la même origine.
 */
export function isSafeRelativePath(lien: string | null | undefined): lien is string {
  if (typeof lien !== "string" || lien.length === 0) return false;
  if (!lien.startsWith("/") || lien.startsWith("//")) return false;
  for (let i = 0; i < lien.length; i += 1) {
    const code = lien.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f || lien[i] === "\\") return false;
  }
  try {
    return new URL(lien, SAFE_PATH_BASE).origin === SAFE_PATH_BASE;
  } catch {
    return false;
  }
}

function isAbortError(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { name?: unknown }).name === "AbortError";
}

function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof ApiError) {
    if (e.status === 404) return "Cette notification n’existe plus.";
    if (e.status === 401) return "Votre session a expiré. Reconnectez-vous.";
    return typeof e.message === "string" && e.message ? e.message : fallback;
  }
  if (isAbortError(e)) return "Le serveur met trop de temps à répondre. Vérifiez votre connexion.";
  return fallback;
}

function toItem(dto: NotificationDto, pending: boolean): NotificationCenterItem {
  return {
    id: dto.id,
    title: dto.titre,
    message: dto.message,
    createdAt: dto.createdAt,
    categoryLabel: CATEGORIE_NOTIFICATION_LABELS[dto.categorie] ?? dto.categorie,
    read: dto.lueLe !== null,
    requiresAck: dto.requiertAccuse,
    acknowledged: dto.accuseLe !== null,
    hasLink: isSafeRelativePath(dto.lien),
    pending,
  };
}

/**
 * État et actions du centre de notifications de l'en-tête, prêts à être
 * passés tels quels à `NotificationCenter` (@isseg/ui).
 *
 * - Compteur : interrogé toutes les 60 s, uniquement quand l'onglet est
 *   visible. Les appels sont enchaînés (jamais deux en parallèle) ; après une
 *   erreur, le délai double jusqu'à 10 min, puis revient à 60 s au premier
 *   succès.
 * - Liste : chargée seulement à l'ouverture du panneau, page par page
 *   (« Charger plus »).
 * - Écritures (lu, accusé, tout lire) : mise à jour locale immédiate, puis
 *   recalage sur la réponse du serveur et relecture du compteur. Aucun
 *   réessai automatique ; un échec annule la mise à jour locale et affiche un
 *   message.
 */
export function useNotifications(): NotificationCenterProps {
  const router = useRouter();
  const token = useAuthStore((state) => state.accessToken);

  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [open, setOpenState] = useState(false);
  const [notifications, setNotifications] = useState<NotificationDto[]>([]);
  const [status, setStatus] = useState<NotificationCenterStatus>("idle");
  const [listError, setListError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [markAllPending, setMarkAllPending] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const controllersRef = useRef(new Set<AbortController>());
  const listControllerRef = useRef<AbortController | null>(null);
  const listSeqRef = useRef(0);
  /** Relance immédiate de la lecture du compteur, fournie par la boucle d'interrogation. */
  const refreshCountRef = useRef<() => void>(() => {});

  useEffect(() => {
    mountedRef.current = true;
    const controllers = controllersRef.current;
    return () => {
      mountedRef.current = false;
      controllers.forEach((controller) => controller.abort());
      controllers.clear();
    };
  }, []);

  /** apiFetch avec délai d'expiration et annulation au démontage. */
  const request = useCallback(
    async <T>(path: string, method: "GET" | "PATCH" = "GET", controller = new AbortController()): Promise<T> => {
      controllersRef.current.add(controller);
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        return await apiFetch<T>(path, { method, token, signal: controller.signal });
      } finally {
        clearTimeout(timer);
        controllersRef.current.delete(controller);
      }
    },
    [token],
  );

  // ── Interrogation du compteur ─────────────────────────────────────────────
  useEffect(() => {
    if (!token) return;

    // État local à cette boucle : un changement de jeton en démarre une
    // nouvelle sans hériter d'un appel en cours de la précédente.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let inFlight = false;
    let rerunRequested = false;
    let failures = 0;
    let nextDueAt = 0;

    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const schedule = (delay: number) => {
      clearTimer();
      nextDueAt = Date.now() + delay;
      if (document.visibilityState === "visible") timer = setTimeout(run, delay);
    };

    async function run() {
      clearTimer();
      if (cancelled) return;
      if (inFlight) {
        rerunRequested = true;
        return;
      }
      // Onglet masqué : la boucle reprend au prochain `visibilitychange`.
      if (document.visibilityState !== "visible") return;

      inFlight = true;
      try {
        const { count } = await request<NotificationCountDto>("/notifications/non-lues/compte");
        if (cancelled) return;
        setUnreadCount(count);
        failures = 0;
      } catch {
        if (cancelled) return;
        failures += 1;
      } finally {
        inFlight = false;
      }

      if (rerunRequested) {
        rerunRequested = false;
        schedule(0);
      } else {
        schedule(Math.min(POLL_INTERVAL_MS * 2 ** failures, MAX_POLL_INTERVAL_MS));
      }
    }

    function handleVisibilityChange() {
      if (cancelled) return;
      if (document.visibilityState !== "visible") {
        clearTimer();
        return;
      }
      if (inFlight || timer !== null) return;
      timer = setTimeout(run, Math.max(0, nextDueAt - Date.now()));
    }

    refreshCountRef.current = () => {
      void run();
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    void run();

    return () => {
      cancelled = true;
      clearTimer();
      refreshCountRef.current = () => {};
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [token, request]);

  // Lire un message lit aussi sa notification côté serveur.
  useEffect(() => surMessagesLus(() => refreshCountRef.current()), []);

  // ── Liste ─────────────────────────────────────────────────────────────────
  const loadFirstPage = useCallback(async () => {
    listControllerRef.current?.abort();
    const controller = new AbortController();
    listControllerRef.current = controller;
    const seq = ++listSeqRef.current;

    setStatus("loading");
    setListError(null);
    setLoadingMore(false);
    setLoadMoreError(null);
    try {
      const result = await request<PaginatedNotifications>(
        `/notifications?page=1&limit=${PAGE_SIZE}`,
        "GET",
        controller,
      );
      if (!mountedRef.current || seq !== listSeqRef.current) return;
      setNotifications(result.data);
      setPage(result.meta.page);
      setTotalPages(result.meta.totalPages);
      setStatus("ready");
    } catch (e) {
      if (!mountedRef.current || seq !== listSeqRef.current) return;
      setListError(errorMessage(e, "Impossible de charger les notifications."));
      setStatus("error");
    }
  }, [request]);

  const loadMore = useCallback(async () => {
    if (loadingMore || status === "loading" || page >= totalPages) return;
    const controller = new AbortController();
    listControllerRef.current = controller;
    const seq = listSeqRef.current;

    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const result = await request<PaginatedNotifications>(
        `/notifications?page=${page + 1}&limit=${PAGE_SIZE}`,
        "GET",
        controller,
      );
      if (!mountedRef.current || seq !== listSeqRef.current) return;
      // Des notifications arrivées entre-temps décalent les pages : on
      // ignore celles déjà affichées.
      setNotifications((prev) => {
        const known = new Set(prev.map((n) => n.id));
        return [...prev, ...result.data.filter((n) => !known.has(n.id))];
      });
      setPage(result.meta.page);
      setTotalPages(result.meta.totalPages);
    } catch (e) {
      if (!mountedRef.current || seq !== listSeqRef.current) return;
      setLoadMoreError(errorMessage(e, "Impossible de charger la suite."));
    } finally {
      if (mountedRef.current && seq === listSeqRef.current) setLoadingMore(false);
    }
  }, [loadingMore, status, page, totalPages, request]);

  const onOpenChange = useCallback(
    (next: boolean) => {
      setOpenState(next);
      if (next && !open) void loadFirstPage();
    },
    [open, loadFirstPage],
  );

  // ── Écritures ─────────────────────────────────────────────────────────────
  const setPending = useCallback((id: string, pending: boolean) => {
    setPendingIds((prev) => {
      const next = new Set(prev);
      if (pending) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  /**
   * Écriture sur une notification : `optimistic` est appliqué tout de suite,
   * la réponse du serveur le remplace ; en cas d'échec, l'état précédent est
   * restauré. Pas de réessai automatique.
   */
  const writeOne = useCallback(
    async (
      target: NotificationDto,
      action: "lue" | "accuse",
      optimistic: NotificationDto,
      fallbackError: string,
    ) => {
      const wasUnread = target.lueLe === null;
      const becomesRead = optimistic.lueLe !== null;

      setPending(target.id, true);
      setActionError(null);
      setNotifications((prev) => prev.map((n) => (n.id === target.id ? optimistic : n)));
      if (wasUnread && becomesRead) setUnreadCount((c) => (c === null ? c : Math.max(0, c - 1)));

      try {
        const updated = await request<NotificationDto>(
          `/notifications/${encodeURIComponent(target.id)}/${action}`,
          "PATCH",
        );
        if (!mountedRef.current) return;
        setNotifications((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
      } catch (e) {
        if (!mountedRef.current) return;
        if (e instanceof ApiError && e.status === 404) {
          // Introuvable côté serveur : on la retire de la liste.
          setNotifications((prev) => prev.filter((n) => n.id !== target.id));
        } else {
          setNotifications((prev) => prev.map((n) => (n.id === target.id ? target : n)));
          if (wasUnread && becomesRead) setUnreadCount((c) => (c === null ? c : c + 1));
        }
        setActionError(errorMessage(e, fallbackError));
      } finally {
        if (mountedRef.current) {
          setPending(target.id, false);
          // Relecture du compteur (lecture seule) pour se recaler sur le serveur.
          refreshCountRef.current();
        }
      }
    },
    [request, setPending],
  );

  const markAsRead = useCallback(
    (id: string) => {
      const target = notifications.find((n) => n.id === id);
      if (!target || target.lueLe !== null || pendingIds.has(id) || markAllPending) return;
      void writeOne(
        target,
        "lue",
        { ...target, lueLe: new Date().toISOString() },
        "Impossible de marquer la notification comme lue.",
      );
    },
    [notifications, pendingIds, markAllPending, writeOne],
  );

  const onAcknowledge = useCallback(
    (id: string) => {
      const target = notifications.find((n) => n.id === id);
      if (!target || !target.requiertAccuse || target.accuseLe !== null) return;
      if (pendingIds.has(id) || markAllPending) return;
      const nowIso = new Date().toISOString();
      void writeOne(
        target,
        "accuse",
        { ...target, accuseLe: nowIso, lueLe: target.lueLe ?? nowIso },
        "Impossible d’accuser réception de la notification.",
      );
    },
    [notifications, pendingIds, markAllPending, writeOne],
  );

  const onMarkAllRead = useCallback(async () => {
    if (markAllPending) return;
    const previouslyUnread = new Set(notifications.filter((n) => n.lueLe === null).map((n) => n.id));
    const previousCount = unreadCount;
    const nowIso = new Date().toISOString();

    setMarkAllPending(true);
    setActionError(null);
    setNotifications((prev) => prev.map((n) => (n.lueLe === null ? { ...n, lueLe: nowIso } : n)));
    setUnreadCount(0);

    try {
      await request<NotificationCountDto>("/notifications/tout-lire", "PATCH");
    } catch (e) {
      if (!mountedRef.current) return;
      setNotifications((prev) =>
        prev.map((n) => (previouslyUnread.has(n.id) && n.lueLe === nowIso ? { ...n, lueLe: null } : n)),
      );
      setUnreadCount(previousCount);
      setActionError(errorMessage(e, "Impossible de marquer les notifications comme lues."));
    } finally {
      if (mountedRef.current) {
        setMarkAllPending(false);
        refreshCountRef.current();
      }
    }
  }, [markAllPending, notifications, unreadCount, request]);

  const onSelect = useCallback(
    (id: string) => {
      const target = notifications.find((n) => n.id === id);
      if (!target) return;
      if (target.lueLe === null) markAsRead(id);
      if (isSafeRelativePath(target.lien)) {
        setOpenState(false);
        router.push(target.lien);
      }
    },
    [notifications, markAsRead, router],
  );

  const items = useMemo(
    () => notifications.map((n) => toItem(n, pendingIds.has(n.id))),
    [notifications, pendingIds],
  );

  return {
    open,
    onOpenChange,
    unreadCount,
    items,
    status,
    error: listError,
    onRetry: () => void loadFirstPage(),
    hasMore: page < totalPages,
    loadingMore,
    loadMoreError,
    onLoadMore: () => void loadMore(),
    onSelect,
    onAcknowledge,
    onMarkAllRead: () => void onMarkAllRead(),
    markAllPending,
    actionError,
    onDismissActionError: () => setActionError(null),
  };
}
