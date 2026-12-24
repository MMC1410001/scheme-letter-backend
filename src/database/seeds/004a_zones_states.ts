// Geography: zone → region → depot
//
// All geographic data lives in the single `regions` table using:
//   level = 'zone'   — 5 zones  (ZN01-SOU, ZN02-WES, ZN03-CEN, ZN04-EAS, ZN05-NOR)
//   level = 'region' — 30 regions, each with parent_id → their zone row
//   level = 'depot'  — depots under regions (added per operational need)
//
// This seed is intentionally a no-op.
// Zone and region rows are seeded in 001_regions.ts.
// Depot rows are added operationally as new depot codes are onboarded.
//
// To query the full hierarchy:
//   SELECT r.*, zone.code as zone_code, zone.name as zone_name
//   FROM regions r
//   LEFT JOIN regions zone ON r.parent_id = zone.id
//   WHERE r.level = 'region' AND r.active = true

export async function seed(): Promise<void> {
  // no-op — see comment above
}
