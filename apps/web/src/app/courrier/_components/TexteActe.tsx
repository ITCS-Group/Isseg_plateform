/** Texte d'un acte, avec ses retours à la ligne et ses espaces. */
export function TexteActe({ corps }: { corps: string }) {
  return (
    <div className="mt-2 whitespace-pre-wrap break-words rounded-xl border border-navy/10 bg-page p-4 text-sm leading-relaxed text-navy">
      {corps}
    </div>
  );
}
