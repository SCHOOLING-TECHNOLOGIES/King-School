import type { ReactNode } from "react";

import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

/** Panneau glissant du bas pour les formulaires et les actions. Se ferme avec Échap. */
export function BottomSheet({
  ouvert,
  onFermer,
  titre,
  description,
  children,
}: {
  ouvert: boolean;
  onFermer: () => void;
  titre: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Drawer open={ouvert} onOpenChange={(o) => !o && onFermer()}>
      <DrawerContent className="mx-auto max-h-[90dvh] max-w-[440px] rounded-t-[18px] bg-card">
        <DrawerHeader className="px-4 pb-2 text-left">
          <DrawerTitle className="font-display text-xl font-extrabold">{titre}</DrawerTitle>
          <DrawerDescription className={description ? "text-[13px]" : "sr-only"}>
            {description ?? titre}
          </DrawerDescription>
        </DrawerHeader>
        <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-6">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
