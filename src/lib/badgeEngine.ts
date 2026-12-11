import { GENZ_BADGES, type BadgeContext, type BadgeDefinition, type BadgeProgress } from '../data/badges';

export interface EvaluatedBadge {
  badge: BadgeDefinition;
  progress: BadgeProgress;
}

export function evaluateAllBadges(ctx: BadgeContext): EvaluatedBadge[] {
  return GENZ_BADGES.map((badge) => ({
    badge,
    progress: badge.evaluate(ctx),
  }));
}
