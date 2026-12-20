// Replace guessed labels with the accessible names shown in your Fieldy UI.
const common = {
  parent: '',
  parentRole: 'button',
  navRole: 'link',
  formRole: '',
  formName: '',
  save: 'Save',
  update: 'Save',
  search: 'Search',
  searchRole: 'textbox',
  searchOnEnter: false,
  rowRole: 'row',
  cellRole: 'cell',
  edit: 'Edit',
  editRole: 'button',
  actions: '',
  editFromDetail: false,
  backAfterCreate: '',
  backAfterEdit: '',
  extraFields: {},
};
module.exports = {
  login: {
    email: 'Email',
    next: 'Next',
    password: 'Password',
    submit: 'Login',
    dashboard: 'Dashboard',
    dashboardRole: 'heading',
  },
  profile: {
    role: 'button',
    name: /profile|account menu|user menu/i,
    panel: '[role=menu], [role=dialog]',
  },
  // Use a role for a visible, post-login indicator of the active tenant.
  tenant: { role: 'button' },
  modules: [
    {
      ...common,
      label: 'Contact',
      nav: 'Contacts',
      create: 'Create Contact',
      nameField: 'Full Name',
      emailField: 'Email',
    },
    {
      ...common,
      label: 'Company',
      nav: 'Companies',
      create: 'Create Company',
      nameField: 'Company Name',
      emailField: '',
    },
  ],
};
