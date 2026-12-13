export type OrganisationAction = 'door' | 'manage' | 'assignRoles';

export function permits(role: unknown, action: OrganisationAction): boolean {
  if (role === 'owner') return true;
  if (role === 'admin') return action === 'manage' || action === 'door';
  return role === 'checkin_staff' && action === 'door';
}
