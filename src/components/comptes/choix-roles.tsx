import { Checkbox } from "@/components/ui/checkbox";
import { ROLES_GERES_PAR_PREFET } from "@/lib/permissions";
import { LIBELLE_ROLE, type Role } from "@/lib/roles";

/** Plusieurs rôles peuvent appartenir à une même identité ; un seul espace est actif. */
export function ChoixRoles({
  roles,
  onChange,
}: {
  roles: Role[];
  onChange: (roles: Role[]) => void;
}) {
  const choix = ROLES_GERES_PAR_PREFET;
  function basculer(role: Role, coche: boolean) {
    if (!coche) return onChange(roles.filter((r) => r !== role));
    onChange([...roles, role]);
  }
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1.5 text-[13px] font-semibold text-muted-foreground">Rôles</legend>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        {choix.map((role) => (
          <label key={role} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
            <Checkbox className="rounded-[5px]" checked={roles.includes(role)} onCheckedChange={(v) => basculer(role, v === true)} />
            {LIBELLE_ROLE[role]}
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Avec plusieurs rôles, la personne travaille dans un seul à la fois et en change depuis « Mon compte ».
        {" Parent peut être associé à un rôle professionnel. La personne change d'espace depuis « Mon compte »."}
      </p>
    </fieldset>
  );
}
