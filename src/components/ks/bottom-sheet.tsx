import { X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";

/** Formulaires et actions : panneau du bas sur téléphone, fenêtre centrée à partir de 600 px. Se ferme avec Échap. */
export function BottomSheet({
  ouvert,
  onFermer,
  titre,
  description,
  large = false,
  children,
}: {
  ouvert: boolean;
  onFermer: () => void;
  titre: string;
  description?: string;
  /** Tableau large : la fenêtre s'étend sur tablette et ordinateur. */
  large?: boolean;
  children: ReactNode;
}) {
  return (
    <Drawer open={ouvert} onOpenChange={(o) => !o && onFermer()}>
      <DrawerContent className={cn("mx-auto max-h-[90dvh] max-w-[440px] rounded-t-[18px] bg-card md:inset-0 md:m-auto md:h-fit md:max-w-[520px] md:rounded-[18px] md:after:hidden md:[&>div:first-child]:hidden", large && "md:max-w-[min(64rem,calc(100vw-3rem))]")}>
        <DrawerClose
          aria-label="Fermer"
          className="absolute top-3.5 right-3.5 hidden size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden md:grid"
        >
          <X className="size-5" />
        </DrawerClose>
        <DrawerHeader className="px-4 pb-2 text-left md:px-6 md:pt-5 md:pr-14">
          <DrawerTitle className="font-display text-xl font-extrabold">{titre}</DrawerTitle>
          <DrawerDescription className={description ? "text-[13px]" : "sr-only"}>
            {description ?? titre}
          </DrawerDescription>
        </DrawerHeader>
        <div className="flex flex-col gap-3 overflow-y-auto px-4 pb-6 md:px-6 [&>*]:shrink-0">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}
