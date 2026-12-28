import { Checkbox } from "@/components/ui/checkbox";
import { ROLES_CUMULABLES, ROLES_GERES_PAR_PREFET } from "@/lib/permissions";
import { LIBELLE_ROLE, type Role } from "@/lib/roles";

/** Rôles d'un compte. Les rôles métier se cumulent ; Parent reste un compte à part. */
export function ChoixRoles({
  roles,
  onChange,
  avecParent = false,
}: {
  roles: Role[];
  onChange: (roles: Role[]) => void;
  avecParent?: boolean;
}) {
  const choix = avecParent ? ROLES_GERES_PAR_PREFET : ROLES_CUMULABLES;
  function basculer(role: Role, coche: boolean) {
    if (!coche) return onChange(roles.filter((r) => r !== role));
    onChange(role === "parent" ? ["parent"] : [...roles.filter((r) => r !== "parent"), role]);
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
        {avecParent && " Un compte Parent ne peut pas avoir d'autre rôle."}
      </p>
    </fieldset>
  );
}
