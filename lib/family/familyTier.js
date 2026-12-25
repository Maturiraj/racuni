import { getEffectiveTier, tierRank } from '@/lib/billing/getEffectiveTier'

/**
 * Bolji od vlastitog i obiteljskog plana. `familyPlan` je rezultat RPC-a
 * get_my_family_plan / family_plan_for_user (redak ili polje redaka).
 */
export function mergeFamilyTier(ownTier, familyPlan) {
  const row = Array.isArray(familyPlan) ? familyPlan[0] : familyPlan
  const family = getEffectiveTier(row)
  return tierRank(family) > tierRank(ownTier) ? family : ownTier
}
