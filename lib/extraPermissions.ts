// Planner access never grants access to the shelf or logs.
export const extraPermissions = [
  "shelf:manage",
  "money:log",
  "meals:log",
] as const;
export type ExtraPermission = (typeof extraPermissions)[number];
export const permissionLabels: Record<ExtraPermission, string> = {
  "shelf:manage": "Learning shelf",
  "money:log": "Log money",
  "meals:log": "Log meals",
};
export function validPermissions(value: unknown): value is ExtraPermission[] {
  return (
    Array.isArray(value) &&
    value.length <= extraPermissions.length &&
    new Set(value).size === value.length &&
    value.every((v) => extraPermissions.includes(v))
  );
}
