"use client";

import { useState } from "react";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { ErrorState } from "@/app/bibliotheque/_components/FetchStates";
import type { PermissionItem } from "./OngletPermissions";

export interface RoleItem {
  id: string;
  nomRole: string;
  permissions: PermissionItem[];
}

const PASTILLE = "rounded-full px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40";

/** Un rôle et ses permissions — POST et DELETE /roles/:id/permissions/:permissionId (ADMIN). */
export function CarteRole({
  role,
  permissions,
  onChange,
}: {
  role: RoleItem;
  permissions: PermissionItem[];
  onChange: () => Promise<void>;
}) {
  const { submitting, error, run } = useSubmit();
  const [ouvert, setOuvert] = useState(false);
  const libres = permissions.filter((p) => !role.permissions.some((x) => x.id === p.id));

  async function basculer(p: PermissionItem, methode: "POST" | "DELETE") {
    if ((await run(`/roles/${role.id}/permissions/${p.id}`, methode)) !== null) await onChange();
  }

  return (
    <div className="min-w-0 rounded-xl bg-white p-4 shadow-sm">
      <p className="break-words font-semibold text-navy">{role.nomRole}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {role.permissions.length === 0 && <span className="text-xs text-navy/60">Aucune permission</span>}
        {role.permissions.map((p) =>
          ouvert ? (
            <button
              key={p.id}
              type="button"
              disabled={submitting}
              onClick={() => void basculer(p, "DELETE")}
              aria-label={`Retirer ${p.nomPermission} à ${role.nomRole}`}
              className={`${PASTILLE} bg-gold/20 text-navy hover:bg-gold/30`}
            >
              {p.nomPermission} <span aria-hidden="true">×</span>
            </button>
          ) : (
            <span key={p.id} className="rounded-full bg-gold/20 px-2 py-0.5 text-xs font-medium text-navy">
              {p.nomPermission}
            </span>
          ),
        )}
      </div>
      {ouvert && (
        <div className="mt-3 border-t border-navy/10 pt-3">
          <p className="mb-2 text-xs text-navy/60">
            {libres.length > 0 ? "Ajouter une permission" : "Toutes les permissions sont attribuées."}
          </p>
          <div className="flex flex-wrap gap-2">
            {libres.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={submitting}
                onClick={() => void basculer(p, "POST")}
                aria-label={`Attribuer ${p.nomPermission} à ${role.nomRole}`}
                className={`${PASTILLE} bg-navy/5 text-navy/70 hover:bg-navy/10`}
              >
                + {p.nomPermission}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && <ErrorState message={error} />}
      <button
        type="button"
        onClick={() => setOuvert((v) => !v)}
        aria-expanded={ouvert}
        aria-label={`${ouvert ? "Fermer" : "Gérer"} les permissions de ${role.nomRole}`}
        className="mt-3 text-xs font-medium text-navy underline underline-offset-2 hover:text-navy/70"
      >
        {ouvert ? "Fermer" : "Gérer les permissions"}
      </button>
    </div>
  );
}
