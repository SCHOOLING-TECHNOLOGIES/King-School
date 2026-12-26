import {
  BarChart3,
  Bell,
  BookOpen,
  CheckCheck,
  ClipboardPen,
  Clock,
  FileText,
  Home,
  MessageCircleQuestion,
  Pencil,
  School,
  ShieldCheck,
  TriangleAlert,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { Icone } from "@/lib/roles";

export const ICONES: Record<Icone, LucideIcon> = {
  accueil: Home,
  eleves: Users,
  classes: BookOpen,
  horloge: Clock,
  presence: CheckCheck,
  document: FileText,
  finances: Wallet,
  cloche: Bell,
  bouclier: ShieldCheck,
  crayon: Pencil,
  alerte: TriangleAlert,
  ecole: School,
  inscription: ClipboardPen,
  statistiques: BarChart3,
  assistant: MessageCircleQuestion,
};
