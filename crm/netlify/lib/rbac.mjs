// Roles y permisos (RBAC). Esta es la ÚNICA definición: el servidor la aplica en cada petición
// y la web solo la usa para mostrar u ocultar controles (nunca es la barrera de seguridad).
export const STATUSES = ['prospecto', 'contactado', 'reunion', 'propuesta', 'ganado', 'perdido'];
export const CONTACT_TYPES = ['Llamada', 'WhatsApp', 'Email', 'Visita', 'Reunión', 'Otro', 'Estado'];

export const PERMISSIONS = {
  'clients.view_all': 'Ver todos los clientes (sin esto, solo los suyos)',
  'clients.create': 'Crear clientes',
  'clients.edit_own': 'Editar sus clientes',
  'clients.edit_all': 'Editar cualquier cliente',
  'clients.delete_own': 'Eliminar sus clientes',
  'clients.delete_all': 'Eliminar cualquier cliente',
  'clients.assign': 'Asignar o cambiar el responsable',
  'clients.export': 'Exportar clientes (CSV / JSON)',
  'data.import': 'Importar datos (reemplaza todo)',
  'search.use': 'Usar el buscador de Google Maps',
  'templates.edit': 'Editar las plantillas de mensaje',
  'users.manage': 'Gestionar usuarios',
  'audit.view': 'Ver el registro de actividad',
};

export const ROLES = {
  admin: {
    label: 'Admin', desc: 'Control total: usuarios, datos y ajustes.',
    perms: Object.keys(PERMISSIONS),
  },
  comercial: {
    label: 'Comercial', desc: 'Trabaja sus propios clientes; no ve los de otras personas.',
    perms: ['clients.create', 'clients.edit_own', 'clients.delete_own', 'clients.export', 'search.use'],
  },
  lector: {
    label: 'Solo lectura', desc: 'Ve todos los clientes y las estadísticas, sin modificar nada.',
    perms: ['clients.view_all'],
  },
};

export const hasPerm = (u, p) => !!(u && ROLES[u.role] && ROLES[u.role].perms.includes(p));
export const canSee = (u, c) => hasPerm(u, 'clients.view_all') || c.owner === u.id;
export const canEdit = (u, c) => hasPerm(u, 'clients.edit_all') || (hasPerm(u, 'clients.edit_own') && c.owner === u.id);
export const canDelete = (u, c) => hasPerm(u, 'clients.delete_all') || (hasPerm(u, 'clients.delete_own') && c.owner === u.id);
