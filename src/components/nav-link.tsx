"use client";

import {
  Building2,
  CalendarCheck,
  CalendarDays,
  CircleUser,
  ClipboardCheck,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Menu,
  MessagesSquare,
  Settings,
  SquarePen,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/server/navigation";
import { AppLink } from "./app-link";

const ICONS: Record<NavItem["icon"], LucideIcon> = {
  overview: LayoutDashboard,
  programmes: FolderKanban,
  participants: Users,
  sessions: CalendarDays,
  coaching: MessagesSquare,
  assessments: ClipboardCheck,
  outcomes: TrendingUp,
  reports: FileText,
  settings: Settings,
  today: CalendarCheck,
  record: SquarePen,
  more: Menu,
  platform: Building2,
  account: CircleUser,
};

export function NavLink({ item, variant }: { item: NavItem; variant: "side" | "bottom" | "list" }) {
  const path = usePathname();
  const active = path === item.href || path.startsWith(`${item.href}/`);
  const Icon = ICONS[item.icon];
  const style = {
    side: `flex min-h-11 items-center gap-3 rounded-md px-3 font-semibold ${active ? "bg-navy-soft text-white" : "text-navy-text hover:bg-navy-soft/60 hover:text-white"}`,
    bottom: `flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[0.8125rem] font-semibold ${active ? "text-brand-dark" : "text-muted"}`,
    list: "flex min-h-13 items-center gap-3 px-4 font-semibold text-navy hover:bg-wash",
  }[variant];
  return (
    <AppLink href={item.href} aria-current={active ? "page" : undefined} className={style}>
      <Icon aria-hidden className={variant === "bottom" ? "size-6" : "size-5 shrink-0"} strokeWidth={active ? 2.4 : 2} />
      {item.label}
    </AppLink>
  );
}
