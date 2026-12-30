"use client";

import { EmploisDuTemps } from "@/components/emploi-du-temps/EmploisDuTemps";

/** Consultation par la DGA Études, les chefs et les secrétaires, dans leur périmètre. */
export default function EmploisDuTempsPedagogiePage() {
  return (
    <EmploisDuTemps
      description="Emplois du temps saisis par la Scolarité, avec les séances annulées ou déplacées. Pour un changement, adressez-vous à elle."
      peutSaisir={false}
      aucuneClasse="Aucune classe ne vous est accessible. Si vous en attendiez, demandez à l'administrateur de vérifier votre rattachement."
    />
  );
}
