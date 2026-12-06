// One entry per menu item. An entry without "permission" is shown to every admin user.
// To add an entry (or a town hall one later), add a line here: the layout does not change.
export const ADMIN_MENU = [
    { id: 'home', label: 'Accueil', to: '/admin', end: true },
    {
        id: 'merchant-requests',
        label: 'Demandes des commerçants',
        to: '/admin/merchant-requests',
        permission: 'VALIDATE_MERCHANTS',
    },
];

// The JWT permissions only hide what the user cannot do: the services still check every call.
export function visibleEntries(menu, permissions) {
    return menu.filter((entry) => !entry.permission || permissions.includes(entry.permission));
}