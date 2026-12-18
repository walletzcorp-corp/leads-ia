import { Role } from '@prisma/client';

export type Perm =
  | 'leads:read' | 'leads:write' | 'leads:delete' | 'leads:assign'
  | 'search:run' | 'import:run' | 'lists:write' | 'campaigns:write'
  | 'funnel:write' | 'agenda:write' | 'activities:write' | 'ai:use'
  | 'reports:read' | 'export' | 'settings:write' | 'users:write'
  | 'competitors:write' | 'usage:read' | 'admin';

const ALL: Perm[] = [
  'leads:read', 'leads:write', 'leads:delete', 'leads:assign', 'search:run', 'import:run', 'lists:write',
  'campaigns:write', 'funnel:write', 'agenda:write', 'activities:write', 'ai:use', 'reports:read', 'export',
  'settings:write', 'users:write', 'competitors:write', 'usage:read',
];

export const ROLE_PERMS: Record<Role, Perm[]> = {
  SUPER_ADMIN: [...ALL, 'admin'],
  COMPANY_ADMIN: ALL,
  SALES_MANAGER: ALL.filter((p) => !['settings:write', 'users:write'].includes(p)),
  SDR: ['leads:read', 'leads:write', 'search:run', 'import:run', 'lists:write', 'funnel:write', 'agenda:write', 'activities:write', 'ai:use', 'reports:read'],
  CLOSER: ['leads:read', 'leads:write', 'funnel:write', 'agenda:write', 'activities:write', 'ai:use', 'reports:read'],
  ANALYST: ['leads:read', 'search:run', 'ai:use', 'reports:read', 'competitors:write'],
  AGENCY_CLIENT: ['leads:read', 'reports:read'],
};

export const can = (role: Role, perm: Perm) => ROLE_PERMS[role].includes(perm);
