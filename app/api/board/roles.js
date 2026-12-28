// This binding is owned by the host. Never take reviewer rights from a client action.
export function canReview(userId, configuredIds) {
  if (!userId || typeof configuredIds !== "string") return false
  return configuredIds.split(",").some(id => id.trim() === userId)
}
