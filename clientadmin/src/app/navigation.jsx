import { ACCESS } from '@/features/auth/access.js'
import { inventoryPageOn } from '@/features/inventory/flags.js'
import { BUSINESS_GROUPS, COMMERCIAL_GROUPS, CORPORATE_GROUPS, CUSTOMER_GROUPS, GOVERNANCE_GROUPS, MONEY_GROUPS, PROJECT_GROUPS, TECHNOLOGY_GROUPS, pathsOf, sectionsFor } from '@/app/settingsMenu.js'

const icon = (d) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)

// Pages kept (routes still work) but left out of the menu, search and guide for now.
// Remove a path from here to show it again.
const HIDDEN_FOR_NOW = new Set(['/dev', '/qa'])

// Sidebar entries, in display order. An item is shown only if hasAccess(user, item.access).
const ALL_NAV_ITEMS = [
  {
    to: '/',
    label: 'Dashboard',
    end: true,
    access: ACCESS.dashboardInMenu,
    icon: icon(<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>),
  },
  {
    to: '/ceo',
    label: 'MIS',
    access: ACCESS.ceoDashboard,
    icon: icon(<><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /><circle cx="12" cy="12" r="6" /><path d="M12 12l3-2" /></>),
  },
  {
    to: '/business/private',
    label: 'Private Clients',
    access: ACCESS.ceoDashboard,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>),
  },
  {
    to: '/business/international',
    label: 'International Clients',
    access: ACCESS.ceoDashboard,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>),
  },
  {
    to: '/business/government',
    label: 'Government Tenders',
    access: ACCESS.ceoDashboard,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18" /></>),
  },
  {
    to: '/insights',
    label: 'Insights',
    access: ACCESS.insights,
    icon: icon(<><path d="M3 3v18h18" /><path d="M7 15l4-5 3 3 5-7" /><circle cx="19" cy="6" r="1.5" /></>),
  },
  {
    to: '/reports',
    label: 'Reports',
    access: ACCESS.reports,
    icon: icon(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h6M8 9h2" /></>),
  },
  {
    to: '/forecasting',
    label: 'Forecasting & alerts',
    access: ACCESS.forecasting,
    icon: icon(<><path d="M3 17l6-6 4 4 8-8" /><path d="M17 7h4v4" /></>),
  },
  {
    to: '/announcements',
    label: 'Announcements',
    access: ACCESS.announcements,
    icon: icon(<><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 6a8.5 8.5 0 0 1 0 12" /></>),
  },
  {
    to: '/policies',
    label: 'Policies & SOPs',
    access: ACCESS.policies,
    icon: icon(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M9 14l2 2 4-4" /></>),
  },
  {
    to: '/compliance',
    label: 'Risk & compliance',
    access: ACCESS.compliance,
    icon: icon(<><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/organizations',
    label: 'Companies',
    access: ACCESS.organizations,
    icon: icon(<><path d="M4 21V5a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16" /><path d="M14 9h5a1 1 0 0 1 1 1v11" /><path d="M8 8h2M8 12h2M8 16h2" /></>),
  },
  {
    to: '/org-units',
    label: 'Company structure',
    access: ACCESS.orgUnits,
    icon: icon(<><rect x="9" y="3" width="6" height="5" rx="1" /><rect x="3" y="16" width="6" height="5" rx="1" /><rect x="15" y="16" width="6" height="5" rx="1" /><path d="M12 8v4M6 16v-2a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v2" /></>),
  },
  {
    to: '/assets',
    label: 'Assets',
    access: ACCESS.assets,
    icon: icon(<><rect x="2" y="3" width="20" height="14" rx="2" /><line x1="8" y1="21" x2="16" y2="21" /><line x1="12" y1="17" x2="12" y2="21" /></>),
  },
  {
    to: '/money',
    label: 'Money overview',
    end: true,
    access: ACCESS.moneyDashboard,
    icon: icon(<><rect x="2" y="5" width="20" height="14" rx="2" /><circle cx="12" cy="12" r="3" /><path d="M6 12h.01M18 12h.01" /></>),
  },
  {
    to: '/money/reports',
    label: 'Money reports',
    end: true,
    access: ACCESS.moneyReports,
    icon: icon(<><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></>),
  },
  {
    to: '/expenses',
    label: 'Expenses',
    access: ACCESS.expenses,
    icon: icon(<><path d="M4 3h16v18l-3-2-3 2-2-2-2 2-3-2-3 2V3z" /><path d="M8 8h8M8 12h8M8 16h5" /></>),
  },
  {
    to: '/investments',
    label: 'Investments & income',
    access: ACCESS.investments,
    icon: icon(<><path d="M3 17l6-6 4 4 8-8" /><path d="M15 7h6v6" /></>),
  },
  {
    to: '/books',
    label: 'Books',
    access: ACCESS.books,
    icon: icon(<><path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z" /><path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z" /></>),
  },
  {
    to: '/fixed-assets',
    label: 'Fixed assets',
    access: ACCESS.books,
    icon: icon(<><path d="M3 21h18M5 21V7l7-4 7 4v14" /><path d="M9 21v-6h6v6" /></>),
  },
  {
    to: '/tax-filing',
    label: 'Tax filing',
    access: ACCESS.taxFiling,
    icon: icon(<><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M9 15l2 2 4-4" /></>),
  },
  {
    to: '/banking',
    label: 'Banking',
    access: ACCESS.banking,
    icon: icon(<><rect x="2" y="6" width="20" height="12" rx="2" /><circle cx="12" cy="12" r="2.5" /><path d="M6 12h.01M18 12h.01" /></>),
  },
  {
    to: '/vendors',
    label: 'Vendors',
    access: ACCESS.vendors,
    icon: icon(<><path d="M3 21h18M5 21V7l7-4 7 4v14" /><path d="M9 11h6M9 15h6" /></>),
  },
  {
    to: '/bills',
    label: 'Bills',
    access: ACCESS.bills,
    icon: icon(<><path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V3z" /><path d="M8 8h8M8 12h8M8 16h5" /></>),
  },
  {
    to: '/recurring-bills',
    label: 'Recurring bills',
    access: ACCESS.bills,
    icon: icon(<><path d="M17 2l4 4-4 4" /><path d="M3 11V9a4 4 0 0 1 4-4h14" /><path d="M7 22l-4-4 4-4" /><path d="M21 13v2a4 4 0 0 1-4 4H3" /></>),
  },
  {
    to: '/pay-bills',
    label: 'Pay bills',
    access: ACCESS.payBills,
    icon: icon(<><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M16 14h2" /></>),
  },
  {
    to: '/vendor-credits',
    label: 'Vendor credits',
    access: ACCESS.bills,
    icon: icon(<><path d="M9 14l-4-4 4-4" /><path d="M5 10h11a4 4 0 0 1 0 8h-1" /></>),
  },
  {
    to: '/statutory-payments',
    label: 'Statutory payments',
    access: ACCESS.statutoryPayments,
    icon: icon(<><path d="M12 3l8 4v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/finance-setup',
    label: 'Finance setup',
    access: ACCESS.financeSetupPage,
    icon: icon(<><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></>),
  },
  {
    to: '/planning',
    label: 'Planning',
    access: ACCESS.planning,
    icon: icon(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>),
  },
  {
    to: '/kpis',
    label: 'KPIs & targets',
    access: ACCESS.kpiPage,
    icon: icon(<><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></>),
  },
  {
    to: '/budgets',
    label: 'Budgets',
    access: ACCESS.budgets,
    icon: icon(<><rect x="2" y="6" width="20" height="13" rx="2" /><path d="M2 10h20" /></>),
  },
  {
    to: '/capacity',
    label: 'Capacity',
    access: ACCESS.capacity,
    icon: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M17 8v6M20 11h-6" /></>),
  },
  {
    to: '/people/jobs',
    label: 'Recruitment',
    access: ACCESS.recruitment,
    icon: icon(<><rect x="2" y="7" width="20" height="14" rx="2" /><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" /><path d="M12 12v.01" /><path d="M2 13a20 20 0 0 0 20 0" /></>),
  },
  {
    to: '/people/interviews',
    label: 'My interviews',
    access: ACCESS.interviews,
    icon: icon(<><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></>),
  },
  {
    to: '/initiatives',
    label: 'Strategic Initiatives',
    access: ACCESS.initiatives,
    icon: icon(<><path d="M5 21V4h11l-2 4 2 4H5" /></>),
  },
  {
    to: '/meetings',
    label: 'Meetings',
    access: ACCESS.meetings,
    icon: icon(<><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 9h18" /><path d="M8 14h4M8 17h8" /></>),
  },
  {
    to: '/committees',
    label: 'Committees',
    access: ACCESS.committees,
    icon: icon(<><circle cx="9" cy="7" r="3" /><circle cx="17" cy="9" r="2.5" /><path d="M3 20c0-3.5 3-5.5 6-5.5s6 2 6 5.5M14.5 15c2.5 0 5.5 1.3 5.5 4.5" /></>),
  },
  {
    to: '/roadmap',
    label: 'Roadmap',
    access: ACCESS.initiatives,
    icon: icon(<><path d="M4 6h10M8 12h12M4 18h9" /></>),
  },
  {
    to: '/people/shifts',
    label: 'Shift Management',
    access: ACCESS.manageAttendance,
    icon: icon(<><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>),
  },
  {
    to: '/people/job-description-templates',
    label: 'Job description templates',
    access: ACCESS.writeJobDescriptions,
    icon: icon(<><path d="M6 3h9l4 4v14H6z" /><path d="M14 3v5h5M9 13h7M9 17h7" /></>),
  },
  {
    to: '/people/designations',
    label: 'Designations & Pay Bands',
    access: ACCESS.designations,
    icon: icon(<><path d="M5 4h14v16H5z" /><path d="M9 9h6M9 13h6" /></>),
  },
  {
    to: '/people/attendance',
    label: 'Attendance',
    access: ACCESS.attendance,
    icon: icon(<><circle cx="12" cy="12" r="9" /><polyline points="12 6 12 12 16 14" /></>),
  },
  {
    to: '/people/leaves',
    label: 'Leave Management',
    access: ACCESS.leaves,
    icon: icon(<><rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /><path d="M9 16l2 2 4-4" /></>),
  },
  {
    to: '/people/payroll',
    label: 'Salary & Reimbursement',
    access: ACCESS.compensation,
    icon: icon(<><rect x="2" y="5" width="20" height="14" rx="2" /><line x1="2" y1="10" x2="22" y2="10" /><path d="M6 15h2M12 15h6" /></>),
  },
  {
    to: '/people/my-job',
    label: 'My job',
    access: null,
    icon: icon(<><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><line x1="3" y1="12" x2="21" y2="12" /></>),
  },
  {
    to: '/people/my-appraisal',
    label: 'My appraisal',
    access: ACCESS.appraisals,
    icon: icon(<><path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" /></>),
  },
  {
    to: '/people/appraisals',
    label: 'Appraisals',
    access: ACCESS.appraisals,
    icon: icon(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  },
  {
    to: '/people/my-training',
    label: 'My training',
    access: ACCESS.training,
    icon: icon(<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>),
  },
  {
    to: '/people/training',
    label: 'Training',
    access: ACCESS.manageTraining,
    icon: icon(<><path d="M22 10v6M2 10l10-5 10 5-10 5z" /><path d="M6 12v5c3 3 9 3 12 0v-5" /></>),
  },
  {
    to: '/people/skills',
    label: 'Skills',
    access: ACCESS.skills,
    icon: icon(<><path d="M12 2l2.4 7.4h7.6l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z" /></>),
  },
  {
    to: '/people/my-payslips',
    label: 'My payslips',
    access: null,
    icon: icon(<><path d="M7 3h10l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M9 12h8M9 16h6" /></>),
  },
  {
    to: '/people/my-letters',
    label: 'My letters',
    access: null,
    icon: icon(<><path d="M4 5h16v14H4z" /><path d="M4 7l8 6 8-6" /></>),
  },
  {
    to: '/people/my-education',
    label: 'My education',
    access: null,
    icon: icon(<><path d="M22 10v6M2 10l10-5 10 5-10 5z" /><path d="M6 12v5c3 3 9 3 12 0v-5" /></>),
  },
  {
    to: '/people/my-documents',
    label: 'My documents',
    access: null,
    icon: icon(<><path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>),
  },
  {
    to: '/people/my-verification',
    label: 'My verification',
    access: null,
    icon: icon(<><path d="M12 3l7 3v6c0 4.5-3 8-7 9-4-1-7-4.5-7-9V6l7-3z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/people/letters',
    label: 'Letters',
    access: ACCESS.letters,
    icon: icon(<><path d="M7 3h10l4 4v14H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M9 10h6M9 14h6M9 18h4" /></>),
  },
  {
    to: '/people/letter-templates',
    label: 'Letter templates',
    access: ACCESS.manageLetters,
    icon: icon(<><path d="M4 4h16v16H4z" /><path d="M8 8h8M8 12h8M8 16h5" /></>),
  },
  {
    to: '/people/warnings',
    label: 'Warnings',
    access: ACCESS.warnings,
    icon: icon(<><path d="M12 3l9 16H3L12 3z" /><path d="M12 10v4M12 17h.01" /></>),
  },
  {
    to: '/people/my-salary',
    label: 'My salary',
    access: null,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M9 9h6M9 12h6M12 9v9" /></>),
  },
  {
    to: '/people/role-changes',
    label: 'Role changes',
    access: ACCESS.roleChanges,
    icon: icon(<><polyline points="17 11 12 6 7 11" /><polyline points="17 18 12 13 7 18" /></>),
  },
  {
    to: '/people/approvals',
    label: 'Role change approvers',
    access: ACCESS.roleChangeSetup,
    icon: icon(<><path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/approvals/policies',
    label: 'Approval policies',
    access: ACCESS.decideRequests,
    icon: icon(<><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/people/org-chart',
    label: 'Org chart',
    access: ACCESS.people,
    icon: icon(<><rect x="9" y="3" width="6" height="5" rx="1" /><rect x="3" y="16" width="6" height="5" rx="1" /><rect x="15" y="16" width="6" height="5" rx="1" /><path d="M12 8v4M6 16v-4h12v4" /></>),
  },
  {
    to: '/people/post-report',
    label: 'Posts & FTE',
    access: ACCESS.people,
    icon: icon(<><line x1="4" y1="20" x2="20" y2="20" /><rect x="5" y="11" width="3" height="9" /><rect x="10.5" y="6" width="3" height="14" /><rect x="16" y="14" width="3" height="6" /></>),
  },
  {
    to: '/people/offboarding',
    label: 'Offboarding',
    access: ACCESS.manageSeparation,
    icon: icon(<><path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="8.5" cy="7" r="4" /><line x1="18" y1="11" x2="23" y2="11" /></>),
  },
  {
    to: '/calendars',
    label: 'Calendars',
    access: ACCESS.calendars,
    icon: icon(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M8 14h2M14 14h2M8 17h2" /></>),
  },
  {
    to: '/custom-fields',
    label: 'Custom fields',
    access: ACCESS.customFields,
    icon: icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h6M7 13h10M7 17h4" /><path d="M17 7v4M15 9h4" /></>),
  },
  {
    to: '/verticals',
    label: 'Business lines',
    access: ACCESS.verticals,
    icon: icon(<><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" /><path d="M4 7.5l8 4.5 8-4.5M12 12v9" /></>),
  },
  {
    to: '/data-import',
    label: 'Data import',
    access: ACCESS.dataImport,
    icon: icon(<><path d="M12 3v12M7 10l5 5 5-5" /><path d="M5 20h14" /></>),
  },
  {
    to: '/settings/notifications',
    label: 'Notifications',
    access: ACCESS.manageNotifications,
    icon: icon(<><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>),
  },
  {
    to: '/webhooks',
    label: 'Webhooks',
    access: ACCESS.manageWebhooks,
    icon: icon(<><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>),
  },
  {
    to: '/mail-controller',
    label: 'Mail accounts',
    access: ACCESS.manageMailAccounts,
    icon: icon(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>),
  },
  {
    to: '/mail',
    label: 'Send email',
    access: ACCESS.sendMail,
    icon: icon(<><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4 20-7z" /></>),
  },
  {
    to: '/marketing/campaigns',
    label: 'Campaigns',
    access: ACCESS.campaigns,
    icon: icon(<><path d="M3 11l14-6v14L3 13v-2z" /><path d="M7 14v5a2 2 0 0 0 2 2h1" /></>),
  },
  {
    to: '/leads',
    label: 'Leads',
    access: ACCESS.leads,
    icon: icon(<><path d="M3 4h18l-7 8v6l-4 2v-8L3 4z" /></>),
  },
  {
    to: '/prospects',
    label: 'Prospects',
    access: ACCESS.prospects,
    // Shown only once the server says this company may prospect (features/prospects/useProspecting.js).
    needs: 'prospecting',
    icon: icon(<><circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" /></>),
  },
  {
    to: '/settings/prospecting',
    label: 'Prospecting setup',
    access: ACCESS.prospects,
    needs: 'prospecting',
    icon: icon(<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>),
  },
  {
    to: '/opportunities',
    label: 'Opportunities',
    access: ACCESS.opportunities,
    icon: icon(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></>),
  },
  {
    to: '/tenders',
    label: 'Tenders & bids',
    access: ACCESS.tenders,
    icon: icon(<><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5z" /><path d="M9 13h6M9 17h4" /></>),
  },
  {
    to: '/customers',
    label: 'Customers',
    access: ACCESS.customers,
    icon: icon(<><path d="M3 21h18" /><path d="M5 21V8l7-5 7 5v13" /><path d="M9 21v-6h6v6" /></>),
  },
  {
    to: '/market-segments',
    label: 'Market segments',
    access: ACCESS.marketSegments,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 3v9l6.5 6.5" /></>),
  },
  {
    to: '/contracts',
    label: 'Onboarding',
    access: ACCESS.contracts,
    icon: icon(<><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8l-5-5z" /><path d="M14 3v5h5" /><path d="M8 13h8M8 17h5" /></>),
  },
  {
    to: '/retainers',
    label: 'Recurring revenue',
    access: ACCESS.retainers,
    icon: icon(<><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 4v5h-5" /><path d="M12 8v4l3 2" /></>),
  },
  {
    to: '/projects',
    label: 'Projects',
    access: ACCESS.projects,
    icon: icon(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18" /><path d="M8 13h4M8 16h7" /></>),
  },
  {
    to: '/lessons',
    label: 'Lessons learned',
    access: ACCESS.projects,
    icon: icon(<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /><path d="M9 8h7M9 12h5" /></>),
  },
  {
    to: '/dev',
    label: 'Software engineering',
    access: ACCESS.softwareDev,
    icon: icon(<><path d="M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12" /></>),
  },
  {
    to: '/qa',
    label: 'QA & testing',
    access: ACCESS.qa,
    icon: icon(<><path d="M9 11l3 3 6-6" /><circle cx="12" cy="12" r="9" /></>),
  },
  {
    to: '/support',
    label: 'Support desk',
    access: ACCESS.support,
    icon: icon(<><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></>),
  },
  {
    to: '/knowledge',
    label: 'Knowledge base',
    access: ACCESS.knowledge,
    icon: icon(<><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></>),
  },
  {
    to: '/amc',
    label: 'AMCs',
    access: ACCESS.amcs,
    icon: icon(<><path d="M12 2l8 4v6c0 5-3.5 9-8 10-4.5-1-8-5-8-10V6l8-4z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/amc/plans',
    label: 'AMC plans',
    access: ACCESS.amcPlansRead,
    icon: icon(<><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /><rect x="9" y="3" width="6" height="4" rx="1" /><path d="M9 12h6M9 16h4" /></>),
  },
  {
    to: '/amc/declined',
    label: 'Customers without AMC',
    access: ACCESS.amcs,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M8 12h8" /></>),
  },
  {
    to: '/settings/amc',
    label: 'AMC options',
    access: ACCESS.amcs,
    icon: icon(<><path d="M12 2l7 4v5c0 5-3 9-7 11-4-2-7-6-7-11V6l7-4z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/it-infra',
    label: 'IT infra & helpdesk',
    access: ACCESS.itInfra,
    icon: icon(<><rect x="3" y="4" width="18" height="6" rx="1" /><rect x="3" y="14" width="18" height="6" rx="1" /><circle cx="7" cy="7" r="1" /><circle cx="7" cy="17" r="1" /></>),
  },
  {
    to: '/vault',
    label: 'Secrets vault',
    access: ACCESS.vault,
    icon: icon(<><rect x="3" y="11" width="18" height="10" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /><circle cx="12" cy="16" r="1" /></>),
  },
  {
    to: '/approvals',
    label: 'Approval Dashboard',
    access: ACCESS.approvalsPage,
    icon: icon(<><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8 12.5l3 3 5-6" /></>),
  },
  {
    to: '/team-dashboard',
    label: 'Department dashboard',
    access: ACCESS.teamDashboard,
    icon: icon(<><circle cx="9" cy="8" r="3" /><path d="M3 20a6 6 0 0 1 12 0" /><path d="M16 4h5v5M21 4l-6 6" /></>),
  },
  {
    to: '/tasks',
    label: 'Tasks',
    access: ACCESS.tasks,
    icon: icon(<><path d="M9 11l3 3 8-8" /><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>),
  },
  {
    to: '/performance/me',
    label: 'My performance',
    access: ACCESS.tasks,
    icon: icon(<><path d="M4 20h16" /><path d="M6 16v-5M12 16V6M18 16v-8" /></>),
  },
  {
    to: '/work-report',
    label: 'Weekly work report',
    access: ACCESS.tasks,
    icon: icon(<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></>),
  },
  {
    to: '/requests',
    label: 'My requests',
    access: ACCESS.requestWork,
    icon: icon(<><path d="M22 2L11 13" /><path d="M22 2l-7 20-4-9-9-4 20-7z" /></>),
  },
  {
    to: '/task-types',
    label: 'Task types',
    access: ACCESS.deliverySetup,
    icon: icon(<><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><path d="M14 17.5h7M17.5 14v7" /></>),
  },
  {
    to: '/playbooks',
    label: 'Tasks checklist',
    access: ACCESS.deliverySetup,
    icon: icon(<><path d="M9 6h11M9 12h11M9 18h11" /><path d="M3.5 6l1 1 2-2M3.5 12l1 1 2-2M3.5 18l1 1 2-2" /></>),
  },
  {
    to: '/automatic-tasks',
    label: 'Automatic tasks',
    access: ACCESS.deliverySetup,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  },
  {
    to: '/project-templates',
    label: 'Project templates',
    access: ACCESS.projectTemplates,
    icon: icon(<><rect x="4" y="3" width="16" height="18" rx="2" strokeDasharray="3 2" /><path d="M8 8h8M8 12h8M8 16h5" /></>),
  },
  ...(inventoryPageOn('devices')
    ? [{
        to: '/inventory/devices',
        label: 'Devices',
        access: ACCESS.devices,
        icon: icon(<><rect x="3" y="7" width="13" height="10" rx="2" /><path d="M16 10l5-3v10l-5-3" /><circle cx="9.5" cy="12" r="2" /></>),
      }]
    : []),
  ...(inventoryPageOn('stock')
    ? [{
        to: '/inventory/stock',
        label: 'Stock',
        access: ACCESS.devices,
        icon: icon(<><path d="M3 9l9-5 9 5v11H3V9z" /><path d="M8 20v-6h8v6" /><path d="M8 11h8" /></>),
      }]
    : []),
  ...(inventoryPageOn('transfers')
    ? [{
        to: '/inventory/transfers',
        label: 'Transfers',
        access: ACCESS.stockTransfers,
        icon: icon(<><path d="M3 7h13l-3-3M21 17H8l3 3" /></>),
      }]
    : []),
  ...(inventoryPageOn('service')
    ? [
        {
          to: '/inventory/issues',
          label: 'Device issues',
          access: ACCESS.deviceIssues,
          icon: icon(<><path d="M12 3l9 16H3L12 3z" /><path d="M12 10v4M12 17h.01" /></>),
        },
        {
          to: '/inventory/repairs',
          label: 'Repairs',
          access: ACCESS.repairOrders,
          icon: icon(<><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4 2.5-2.5z" /></>),
        },
        {
          to: '/inventory/disposals',
          label: 'Disposals',
          access: ACCESS.disposals,
          icon: icon(<><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>),
        },
      ]
    : []),
  ...(inventoryPageOn('reports')
    ? [{
        to: '/inventory/reports',
        label: 'Inventory reports',
        access: ACCESS.inventoryReports,
        icon: icon(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
      }]
    : []),
  ...(inventoryPageOn('purchasing')
    ? [{
        to: '/inventory/purchase-orders',
        label: 'Purchasing',
        access: ACCESS.purchaseOrders,
        icon: icon(<><path d="M3 4h2l2.5 11h11L21 7H7" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></>),
      }]
    : []),
  {
    to: '/invoices',
    label: 'Invoices',
    access: ACCESS.invoices,
    icon: icon(<><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z" /><path d="M9 8h6M9 12h6M9 16h3" /></>),
  },
  {
    to: '/billing-schedules',
    label: 'Ready to bill',
    access: ACCESS.billingSchedules,
    icon: icon(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /><path d="M8 15l2 2 4-4" /></>),
  },
  {
    to: '/payments',
    label: 'Payments',
    access: ACCESS.payments,
    icon: icon(<><rect x="2" y="6" width="20" height="13" rx="2" /><path d="M2 10h20" /><path d="M6 15h4" /></>),
  },
  {
    to: '/collections',
    label: 'Collections',
    access: ACCESS.collections,
    icon: icon(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></>),
  },
  {
    to: '/tax-reports',
    label: 'Tax reports',
    access: ACCESS.taxReports,
    icon: icon(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  },
  {
    to: '/subscriptions',
    label: 'Subscriptions',
    access: ACCESS.subscriptions,
    icon: icon(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /><path d="M7 9h4M7 12h7" /></>),
  },
  {
    to: '/subscriptions/reports',
    label: 'MRR & renewals',
    access: ACCESS.subscriptions,
    icon: icon(<><path d="M4 19h16M7 16v-5M12 16V7M17 16v-3" /></>),
  },
  {
    to: '/service-providers',
    label: 'Suppliers',
    access: ACCESS.clientServices,
    icon: icon(<><path d="M20 7H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1z" /><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" /><path d="M3 13h18" /></>),
  },
  {
    to: '/offerings',
    label: 'Offerings',
    access: ACCESS.offerings,
    icon: icon(<><path d="M20 12l-8 8-9-9V3h8l9 9z" /><circle cx="7.5" cy="7.5" r="1.5" /></>),
  },
  {
    to: '/online-payments',
    label: 'Online payments',
    access: ACCESS.onlinePayments,
    icon: icon(<><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 10h18M7 15h4" /></>),
  },
  {
    to: '/accountant-access',
    label: 'Accountant access',
    access: ACCESS.accountantAccess,
    icon: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 11l2 2 4-4" /></>),
  },
  {
    to: '/tax-setup',
    label: 'Tax setup',
    access: ACCESS.taxSetup,
    icon: icon(<><path d="M19 5L5 19" /><circle cx="7" cy="7" r="2.5" /><circle cx="17" cy="17" r="2.5" /></>),
  },
  {
    to: '/documents',
    label: 'Documents',
    access: ACCESS.documents,
    icon: icon(<><path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" /><path d="M14 3v5h5M9 13h6M9 17h6" /></>),
  },
  ...(inventoryPageOn('purchasing')
    ? [
      {
        to: '/inventory/catalog',
        label: 'Models & vendors',
        access: ACCESS.deviceCatalog,
        icon: icon(<><path d="M4 7l8-4 8 4-8 4-8-4z" /><path d="M4 7v10l8 4 8-4V7" /><path d="M12 11v10" /></>),
      },
      ]
    : []),
  {
    to: '/document-categories',
    label: 'Document categories',
    access: ACCESS.documentCategories,
    icon: icon(<><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" /><path d="M8 13h8" /></>),
  },
  {
    to: '/users',
    label: 'Users and employees',
    access: ACCESS.usersOrPeople,
    icon: icon(<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 20a6.5 6.5 0 0 0-3-5.5" /></>),
  },
  {
    to: '/roles',
    label: 'Roles',
    access: ACCESS.roles,
    icon: icon(<><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" /><path d="M9 12l2 2 4-4" /></>),
  },
  {
    to: '/audit-log',
    label: 'Security log',
    access: ACCESS.auditLog,
    icon: icon(<path d="M3 12h4l3-8 4 16 3-8h4" />),
  },
]

export const NAV_ITEMS = ALL_NAV_ITEMS.filter((item) => !HIDDEN_FOR_NOW.has(item.to))

// What each page is for, in a sentence a new person understands. Shown in the sidebar's
// tooltip, the command palette, the home directory and the page's own intro.
const DESCRIPTIONS = {
  '/': 'Your starting point: what needs you today, and how the company is doing.',
  '/business/private': 'Revenue and clients of private-sector customers, in India and abroad.',
  '/business/international': 'Revenue and clients outside India, private and government.',
  '/business/government': 'Government clients: revenue and clients. Tenders have their own page.',
  '/insights': 'Compare branches, departments, teams and people: work, hours, budgets, KPIs and the Scorecard.',
  '/reports': 'Analytics report catalog, queued runs and execution history.',
  '/forecasting': 'Linear trend forecasts and threshold metric alert rules.',
  '/announcements': 'Official company notices sent to you, current and past.',
  '/policies': 'Policies and step-by-step operating procedures (SOPs), with reading sign-off.',
  '/compliance': 'Enterprise risk register, compliance frameworks with evidence, and internal audits.',
  '/marketing/campaigns': 'Marketing & ad campaigns: budgets, daily results, CSV imports, linked leads and ROAS.',
  '/tenders': 'Tender & bid management: go/no-bid checklists, EMD tracking and outcomes.',
  '/support': 'Support desk tickets, SLA response/resolution tracking, and customer surveys.',
  '/knowledge': 'Help articles and troubleshooting guides, linked to support tickets.',
  '/settings/amc': 'The building blocks your AMC plans are made from.',
  '/amc': 'Every customer’s maintenance contract: what it covers, what has been used and when it renews.',
  '/amc/declined': 'Customers who declined an optional AMC at onboarding and can still add one.',
  '/amc/plans': 'Maintenance plan templates offerings can include and customers can choose from.',
  '/dev': 'Software requirements, sprint planning, Git PR links and releases.',
  '/qa': 'QA test cases, execution runs, defects and release QA signoffs.',
  '/it-infra': 'Domains, SSL certificates, cloud services with expiry tracking, and internal IT helpdesk tickets.',
  '/vault': 'Team-shared passwords, API keys, SSH keys and recovery notes for company systems, customers and projects — encrypted with reveal and sharing audit logs.',
  '/ceo': 'Management Information System. Every company on one screen: revenue, money owed, projects, people, costs and what needs a decision.',
  '/organizations': 'The companies in your account, and switching between them.',
  '/org-units': 'Branches, departments and teams, and who belongs to each.',
  '/assets': 'Company equipment and software: who has what, servicing and disposal.',
  '/scorecard': 'How each KPI is doing against its target this period.',
  '/planning': 'Financial years, quarters and the goals set for them.',
  '/kpis': 'Set KPIs, give the company, each department, team and person a target, and record the values.',
  '/budgets': 'What each unit may spend, and what it has spent so far.',
  '/capacity': 'Who is busy and who is free: hours available against hours booked.',
  '/expenses': 'Running costs such as rent, travel and marketing, with bills attached and approval above a limit.',
  '/investments': 'Fixed deposits, funds, shares and property, and income such as interest, dividends and rent.',
  '/books': 'The company’s accounts: chart of accounts, journal entries, trial balance, opening balances and closing months.',
  '/money': 'At-a-glance cash, receivables, payables, profit, recurring revenue and transactions to review.',
  '/fixed-assets': 'What the company keeps and uses for years, its value today and its monthly depreciation.',
  '/tax-filing': 'GST and TDS returns worked out from your books, ready to check and upload.',
  '/money/reports': 'Profit and loss, balance sheet, trial balance, ageing, recurring revenue and tax reports in one place.',
  '/banking': 'The company’s bank, cash, card and Razorpay accounts: import statements, explain each line and reconcile to the bank.',
  '/vendors': 'One list of every supplier and service provider, with balances owed, advances and tax details.',
  '/bills': 'Vendor invoices with GST input credit, reverse charge, TDS, MSME alerts and approval before posting.',
  '/pay-bills': 'Settle one or many bills for a vendor in one payment; any extra becomes a vendor advance.',
  '/vendor-credits': 'Credit notes from vendors that reduce payables and reverse input GST.',
  '/statutory-payments': 'Record TDS (Challan 281), PF, ESI and professional tax deposits to clear statutory payables.',
  '/finance-setup': 'Billing settings, quotation discount thresholds, expense approval limits and categories.',
  '/people/jobs': 'Open positions, candidates and where each one is in hiring.',
  '/people/interviews': 'Interviews you are on the panel for, and their feedback.',
  '/people/attendance': 'Who is in today, late or away.',
  '/people/shifts': 'Working shifts and the one attendance is checked against.',
  '/initiatives': 'The work behind each goal, with milestones and updates.',
  '/meetings': 'Schedule meetings, record proceedings and decisions, and approve minutes.',
  '/roadmap': 'What is planned and when.',
  '/people/job-description-templates': 'Ready-made job descriptions the company writes once and links to designations.',
  '/people/designations': 'Designations and the salary range of each grade.',
  '/people/leaves': 'Apply for leave, and approve your team\'s requests.',
  '/people/payroll': 'Salaries, payslips and reimbursement claims.',
  '/people/role-changes': 'Promotions, transfers and new posts waiting for approval.',
  '/people/approvals': 'Who approves role changes, and the access each job gives.',
  '/people/org-chart': 'Who reports to whom.',
  '/people/post-report': 'Posts and headcount (FTE) by department.',
  '/people/offboarding': 'People leaving the company: notice, handover and final settlement.',
  '/calendars': 'Working days, hours and holidays for the company and its teams.',
  '/custom-fields': 'Add your own fields to forms such as leads, projects and tasks.',
  '/verticals': 'Your business lines (e.g. IT services, solar), kept for leads, opportunities, offerings and reporting.',
  '/data-import': 'Check and import CSV files for org units, leads, customers, projects, milestones, employees, leave balances, salaries and bank details.',
  '/webhooks': 'Signed outbound HTTPS webhooks for company events, secret rotation and test deliveries.',
  '/settings/notifications': 'Choose which events send a notice, to whom and on which channel; connect email, SMS and WhatsApp.',
  '/mail-controller': 'Company SMTP mail accounts, sender permissions and sent email log.',
  '/mail': 'Compose and send email from your assigned company mail accounts, and view what you have sent.',
  '/leads': 'New enquiries. Claim one, log your calls, then qualify the good ones into opportunities.',
  '/prospects': 'New businesses to approach, found through Apollo and company registers. Shortlist the good ones, find their contact, then add them as leads.',
  '/settings/prospecting': 'Which countries you may contact and how, people never to contact, and this month’s Apollo credits.',
  '/opportunities': 'Sales you are working on: quotations, negotiation, won or lost.',
  '/customers': 'Everyone you sell to: contacts, contracts, invoices and subscriptions in one place.',
  '/market-segments': 'Group customers and leads by market segment and compare pipeline and wins.',
  '/retainers': 'Customers on a monthly fee: their fee, how monthly recurring revenue moved, this month\'s work, billing and profit.',
  '/contracts': 'Won customers being set up: the signed agreement, activation (which starts billing) and the project.',
  '/performance/me': 'How your work is going: what you are on, what is late, and how finished tasks went.',
  '/work-report': 'The week you hand in on Friday: work completed, pending work, next week\'s plan and time spent, ready to print.',
  '/approvals': 'Everything waiting for your decision: purchase, leave, salary and role, quotation, expense and stock approvals, and task reviews.',
  '/people/my-job': 'Your job description: what your job is and how it is measured.',
  '/people/my-appraisal': 'Your appraisals: rate yourself, then see your manager’s ratings and your final rating.',
  '/people/appraisals': 'Appraisal cycles, the appraisals waiting for you, your team’s, and ratings by department.',
  '/people/my-training': 'Open training sessions to join, your enrolments, certificates, training needs and your team.',
  '/people/training': 'Training catalogue, scheduled sessions, rosters, needs, summaries and expiring certificates.',
  '/people/skills': 'Company skills catalogue and per-unit skills matrix with job description gap checks.',
  '/people/my-payslips': 'Your monthly payslips issued from finalized payroll runs.',
  '/people/my-letters': 'Official letters issued to you: open the PDF and confirm you have received it.',
  '/people/my-education': 'Keep your degrees, school records and certificates with their files.',
  '/people/my-documents': 'Upload and keep medical, previous job, family and other papers.',
  '/people/my-verification': 'Review and manage your background verification consent and check stages.',
  '/people/letters': 'Letters waiting to be issued, and every letter sent.',
  '/people/letter-templates': 'Edit the wording used for new HR letters. Changes affect new letters only.',
  '/people/warnings': 'Incidents, replies and warnings, with what to do next.',
  '/people/my-salary': 'Your active salary structure and monthly breakdown.',
  '/approvals/delegations': 'Delegate your approvals to a trusted colleague while you are away.',
  '/approvals/policies': 'Approval thresholds, steps and approver pools across Growth Management.',
  '/team-dashboard': 'A department or team at a glance: workload, time limits, projects and performance.',
  '/projects': 'Work you deliver for a customer or for the company: milestones, team, risks.',
  '/lessons': 'Lessons learned across projects you can view, searchable by topic, category and tag.',
  '/tasks': 'Your work and your team\'s: to do, in progress, in review, done.',
  '/requests': 'Work you asked other teams to do, and where it stands.',
  '/department-setup': 'Pick a department and an operation (SEO audit, Social media post, Bug…), see what is set up and what is missing, and set it up.',
  '/task-types': 'Kinds of task, how work is routed to teams, and delivery settings.',
  '/automatic-tasks': 'Switch automatic follow-up tasks on or off, set due offsets, and choose default owners.',
  '/playbooks': 'Saved checklists of steps (SMM, SEO, Ads). Fill a new task\'s steps from one, or start it for a client and the team ticks it off.',
  '/project-templates': 'Ready-made project plans: phases, milestones and workflows.',
  '/inventory/devices': 'Every device you track, where it is installed and its history.',
  '/inventory/stock': 'What is in each store or warehouse.',
  '/inventory/transfers': 'Moving stock between locations.',
  '/inventory/issues': 'Faults reported on devices, and who is fixing them.',
  '/inventory/repairs': 'Devices sent out for repair.',
  '/inventory/disposals': 'Devices being scrapped or sold off.',
  '/inventory/reports': 'Inventory numbers: stock, faults, repairs and costs.',
  '/inventory/purchase-orders': 'Buying devices: orders to vendors and goods received.',
  '/invoices': 'Bills sent to customers, credit notes, and what is still owed.',
  '/billing-schedules': 'Contract payments that are due now. Bill them with one click.',
  '/payments': 'Money received, and which invoices it pays.',
  '/collections': 'Customers who are late paying, and follow-ups with them.',
  '/tax-reports': 'GST charged against cash received, and TDS customers withheld.',
  '/subscriptions': 'Everything recurring your customers pay for — retainers, AMCs, hosting, domains and tracked services.',
  '/subscriptions/reports': 'Monthly recurring revenue movement, upcoming renewals and margin by subscription.',
  '/recurring-bills': 'Repeating vendor bills that draft themselves each period for approval and posting.',
  '/client-services': 'Everything recurring your customers pay for — retainers, AMCs, hosting, domains and tracked services.',
  '/service-providers': "The companies behind your customers' subscriptions, and their categories.",
  '/offerings': 'What you sell, with prices and how each is delivered.',
  '/tax-setup': 'Tax registrations, rates, rules and invoice numbering.',
  '/accountant-access': 'Who can do your books, and inviting your accountant.',
  '/online-payments': 'How customers pay you online, and the reminders they get.',
  '/documents': 'Every file attached to a record, in one place.',
  '/inventory/catalog': 'Product models and the vendors you buy them from.',
  '/document-categories': 'The kinds of document people can attach to records.',
  '/users': 'Everyone who can sign in, and the employees behind them.',
  '/roles': 'Bundles of permissions you give to people.',
  '/audit-log': 'Who signed in and changed access, for security checks.',
  '/committees': 'Governance committees, members, and linked committee meetings.',
}

// Sidebar sections: the groups of the Fillip enterprise plan, after the person's own
// "Employee Self-Service" (a company leader's menu starts with "CEO & Executive Control" instead:
// `sectionsFor`). Sub-headings are the plan's module names (`settingsMenu.js`). A page listed
// nowhere lands in Settings, so a new NAV_ITEMS entry is never hidden. On a long menu only the
// `startsOpen` sections begin open; with a shorter one a section with `openFor` starts open only for
// people who hold that permission. Section ids are what people's folded/open choice is saved under.
const grouped = (groups) => ({ groups, paths: pathsOf(groups) })

export const SECTIONS = [
  {
    id: 'work',
    label: 'Employee Self-Service',
    startsOpen: true,
    hint: 'What is on your plate',
    paths: ['/', '/announcements', '/team-dashboard', '/ceo', '/tasks', '/approvals', '/policies', '/people/leaves', '/people/my-job', '/people/my-appraisal', '/people/my-training', '/people/my-payslips', '/people/my-salary', '/people/my-letters', '/people/my-education', '/people/my-documents', '/people/my-verification', '/performance/me', '/work-report', '/requests', '/people/interviews', '/mail'],
  },
  { id: 'delivery', label: 'Project & Delivery', hint: 'The work you deliver, and how it is done', ...grouped(PROJECT_GROUPS) },
  { id: 'company', label: 'Governance & Strategy', openFor: ACCESS.deliverySetup, hint: 'How the company is organised, its goals and procedures', ...grouped(GOVERNANCE_GROUPS) },
  { id: 'sales', label: 'Commercial & Revenue', openFor: ACCESS.manageLeads, hint: 'From enquiry to customer', ...grouped(COMMERCIAL_GROUPS) },
  { id: 'money', label: 'Money', openFor: ACCESS.books, hint: 'What comes in, what goes out, and what the company is worth', ...grouped(MONEY_GROUPS) },
  { id: 'business', label: 'Business Vertical', hint: 'Overview dashboards by client segment (not the customer list)', ...grouped(BUSINESS_GROUPS) },
  { id: 'people', label: 'Corporate Management', hint: 'People, pay and purchasing', ...grouped(CORPORATE_GROUPS) },
  { id: 'assets', label: 'Technology & Assurance', openFor: ACCESS.manageAssets, hint: 'Equipment, stock and security', ...grouped(TECHNOLOGY_GROUPS) },
  { id: 'plan', label: 'Customer & Intelligence', hint: 'Support, documents and analysis', ...grouped(CUSTOMER_GROUPS) },
  { id: 'settings', label: 'Settings', openFor: ACCESS.deliverySetup, hint: 'Set once; change now and then', paths: ['/custom-fields', '/verticals', '/data-import', '/webhooks', '/mail-controller', '/settings/notifications', '/automatic-tasks'] },
]

// Every item carries its description, so each place that lists pages can say what they are for.
for (const item of NAV_ITEMS) item.description = DESCRIPTIONS[item.to] ?? null

// The items a user may open, grouped into sections (empty sections dropped).
export function navSections(items) {
  const groups = sectionsFor(SECTIONS, items).map((s) => ({ ...s, items: [] }))
  for (const item of items) {
    const group = groups.find((g) => g.paths.includes(item.to)) ?? groups.find((g) => g.id === 'settings')
    group.items.push(item)
  }
  for (const g of groups) g.items.sort((a, b) => g.paths.indexOf(a.to) - g.paths.indexOf(b.to))
  return groups.filter((g) => g.items.length > 0)
}

// Pages with no sidebar entry of their own, and the entry they belong under (for the breadcrumb
// and the open section): a quotation is part of a deal, an employee of Users and employees.
const BELONGS_UNDER = {
  '/quotations': '/opportunities',
  '/people/employees': '/users',
  '/task-workflows': '/task-types',
  '/customer-boards': '/customers',
}

// The nav item a path belongs to: the longest `to` that is the path or a parent of it.
export function navItemFor(items, pathname) {
  let best = null
  for (const item of items) {
    const match = item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(`${item.to}/`)
    if (match && (!best || item.to.length > best.to.length)) best = item
  }
  if (best && best.to !== '/') return best
  if (pathname.startsWith('/performance/') && pathname !== '/performance/me') {
    return items.find((item) => item.to === '/team-dashboard') || best
  }
  const parent = Object.keys(BELONGS_UNDER).find((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
  return (parent && items.find((item) => item.to === BELONGS_UNDER[parent])) || best
}

// Things a person can start from anywhere (the top bar's "New" menu and the command palette),
// shown only when they may do them. `hint` says what it is in plain words.
export const CREATE_ACTIONS = [
  { to: '/leads/new', label: 'Lead', hint: 'Someone interested in buying', access: ACCESS.manageLeads },
  { to: '/customers/new', label: 'Customer', hint: 'A company or person you sell to', access: ACCESS.manageCustomers },
  { to: '/opportunities/new', label: 'Opportunity', hint: 'A sale to quote for', access: ACCESS.manageOpportunities },
  { to: '/projects/new', label: 'Project', hint: 'Work to deliver, with milestones', access: ACCESS.manageProjects },
  { to: '/tasks/new?personal=1', label: 'Task for me', hint: 'A to-do of your own; someone reviews it if needed', access: ACCESS.personalTasks },
  { to: '/tasks/new', label: 'Task for a team', hint: 'Give work to a team, or to someone in it', access: ACCESS.manageTasks },
  { to: '/requests/new', label: 'Ask another team', hint: 'Their kind of work: it waits in their queue until someone takes it', access: ACCESS.requestWork },
  { to: '/knowledge/new', label: 'Knowledge article', hint: 'A help guide for staff or customer support replies', access: ACCESS.writeKnowledge },
  { to: '/people/leaves?apply=1', label: 'Leave application', hint: 'Ask for time off', access: ACCESS.leaves },
  { to: '/people/payroll?claim=1', label: 'Reimbursement claim', hint: 'Money you spent for work', access: null },
  { to: '/invoices/new', label: 'Invoice', hint: 'Bill a customer for an extra charge', access: ACCESS.manageInvoices },
  { to: '/payments/new', label: 'Payment received', hint: 'Record money a customer paid', access: ACCESS.recordPayments },
  { to: '/users/new', label: 'User', hint: 'Invite someone to sign in', access: ACCESS.inviteUsers },
  { to: '/assets/new', label: 'Asset', hint: 'Equipment or software to track', access: ACCESS.manageAssets },
  { to: '/expenses?new=1', label: 'Expense', hint: 'Rent, travel, marketing or another running cost', access: ACCESS.manageExpenses },
  { to: '/bills/new', label: 'Bill', hint: 'Record a vendor invoice with GST and TDS', access: ACCESS.manageBills },
  { to: '/banking?new=transfer', label: 'Transfer', hint: 'Move money between bank, cash, card or gateway accounts', access: ACCESS.writeBanking },
  { to: '/books?tab=journal&new=1', label: 'Journal', hint: 'Add a balanced manual journal entry', access: ACCESS.writeJournals },
  { to: '/meetings?new=1', label: 'Meeting', hint: 'Schedule a meeting, invite attendees and set the agenda', access: ACCESS.meetingsWrite },
  ...(inventoryPageOn('purchasing')
    ? [{ to: '/inventory/purchase-orders/new', label: 'Purchase order', hint: 'Buy from a vendor', access: ACCESS.managePurchaseOrders }]
    : []),
  ...(inventoryPageOn('transfers')
    ? [{ to: '/inventory/transfers/new', label: 'Stock transfer', hint: 'Move stock between locations', access: ACCESS.manageStockTransfers }]
    : []),
]

