import { redirect } from "next/navigation";
import { PAGE_MESSAGES } from "@/app/messages/_lib/messages";

/** Ancienne adresse : les messages ont leur espace, commun à tout le personnel. */
export default function MessagerieItPage() {
  redirect(PAGE_MESSAGES);
}
