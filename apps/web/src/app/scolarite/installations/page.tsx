import { EffectifsInstallation } from "@/components/installations/EffectifsInstallation";
import { PAGE_INSTALLATIONS_SCOLARITE } from "@/components/installations/installations";

export default function InstallationsPage() {
  return <EffectifsInstallation base={PAGE_INSTALLATIONS_SCOLARITE} peutPrevenir={false} />;
}
