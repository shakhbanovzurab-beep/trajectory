import {
  Activity,
  Brain,
  GraduationCap,
  Hash,
  Megaphone,
  Repeat,
  Rocket,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

interface ChannelIconProps {
  icon: string;
  className?: string;
}

const MAP: Record<string, LucideIcon> = {
  hash: Hash,
  megaphone: Megaphone,
  users: Users,
  graduation: GraduationCap,
  brain: Brain,
  rocket: Rocket,
  trending: TrendingUp,
  repeat: Repeat,
  sparkles: Sparkles,
  target: Target,
  star: Star,
  activity: Activity,
};

export function ChannelIcon({ icon, className }: ChannelIconProps) {
  const Component = MAP[icon] ?? Hash;
  return <Component className={cn("h-5 w-5", className)} />;
}
