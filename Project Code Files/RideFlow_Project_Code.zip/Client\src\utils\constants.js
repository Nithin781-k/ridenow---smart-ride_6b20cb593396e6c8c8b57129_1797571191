export const ROLES = Object.freeze({
  RIDER: 'rider',
  DRIVER: 'driver',
  BUS_OPERATOR: 'bus_operator',
  ADMIN: 'admin',
});

export const ROLE_LABELS = Object.freeze({
  [ROLES.RIDER]: 'Rider',
  [ROLES.DRIVER]: 'Driver',
  [ROLES.BUS_OPERATOR]: 'Bus Operator',
  [ROLES.ADMIN]: 'Administrator',
});

export function getDashboardPathForRole(role) {
  switch (role) {
    case ROLES.RIDER:
      return '/rider';
    case ROLES.DRIVER:
      return '/driver';
    case ROLES.BUS_OPERATOR:
      return '/operator';
    case ROLES.ADMIN:
      return '/admin';
    default:
      return '/';
  }
}
