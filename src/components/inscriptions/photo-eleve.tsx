import { Camera, UserRound } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { preparerPhoto } from "@/lib/fichiers";
import { cn } from "@/lib/utils";

/** Photo de l'élève au format identité, ou silhouette quand elle manque. `photo` : JPEG en base64. */
export function PhotoEleve({ photo, className }: { photo: string | null | undefined; className?: string }) {
  return (
    <span className={cn("grid h-28 w-[90px] shrink-0 place-items-center overflow-hidden rounded-[10px] border border-border bg-muted text-muted-foreground", className)}>
      {photo
        ? <img src={`data:image/jpeg;base64,${photo}`} alt="Photo de l'élève" className="size-full object-cover" />
        : <UserRound role="img" aria-label="Aucune photo" className="size-12" strokeWidth={1.4} />}
    </span>
  );
}

export function ChoixPhoto({ photo, onChange }: { photo: string | null | undefined; onChange: (photo: string | null) => void }) {
  const id = useId();
  const [erreur, setErreur] = useState<string | null>(null);
  const [lecture, setLecture] = useState(false);
  async function choisir(fichier: File | undefined) {
    if (!fichier) return;
    setErreur(null);
    setLecture(true);
    try {
      onChange(await preparerPhoto(fichier));
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "La photo n'a pas été lue.");
    } finally {
      setLecture(false);
    }
  }
  return (
    <div className="flex items-center gap-4">
      <PhotoEleve photo={photo} />
      <div className="flex min-w-0 flex-col items-start gap-2">
        <p className="text-sm"><b>Photo de l'élève</b><span className="block text-xs text-muted-foreground">Facultative. Visage de face, sur fond clair.</span></p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <label htmlFor={id} className="cursor-pointer focus-within:ring-2 focus-within:ring-ring">
              <Camera /> {lecture ? "Préparation…" : photo ? "Changer la photo" : "Ajouter une photo"}
              <input id={id} type="file" accept="image/*" className="sr-only" disabled={lecture} onChange={(e) => { void choisir(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </Button>
          {photo && <Button type="button" size="sm" variant="ghost" onClick={() => onChange(null)}>Retirer</Button>}
        </div>
        {erreur && <p role="alert" className="text-xs text-bad">{erreur}</p>}
      </div>
    </div>
  );
}
