import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import Layout, { LayoutSkeleton } from '@/app/layout/Layout.jsx'
import RequireAccess from '@/features/auth/components/RequireAccess.jsx'
import ProspectingGate from '@/features/prospects/components/ProspectingGate.jsx'
import { ACCESS } from '@/features/auth/access.js'
import Login from '@/features/auth/pages/Login.jsx'
import ForgotPassword from '@/features/auth/pages/ForgotPassword.jsx'
import SetPassword from '@/features/auth/pages/SetPassword.jsx'
import { ActiveOrgProvider } from '@/features/organizations/ActiveOrg.jsx'
import { pages } from '@/app/pages.js'
import { inventoryPageOn } from '@/features/inventory/flags.js'
import { PageSkeleton } from '@/shared/components/Skeleton.jsx'

const Dashboard = lazy(pages.Dashboard)
const Organizations = lazy(pages.Organizations)
const OrganizationCreate = lazy(pages.OrganizationCreate)
const OrganizationDetail = lazy(pages.OrganizationDetail)
const Users = lazy(pages.Users)
const UserInvite = lazy(pages.UserInvite)
const UserDetail = lazy(pages.UserDetail)
const Roles = lazy(pages.Roles)
const OrgUnits = lazy(pages.OrgUnits)
const OrgUnitCreate = lazy(pages.OrgUnitCreate)
const OrgUnitDetail = lazy(pages.OrgUnitDetail)
const Calendars = lazy(pages.Calendars)
const CustomFields = lazy(pages.CustomFields)
const FormFields = lazy(pages.FormFields)
const Verticals = lazy(pages.Verticals)
const DataImport = lazy(pages.DataImport)
const AuditLog = lazy(pages.AuditLog)
const Profile = lazy(pages.Profile)
const Notifications = lazy(pages.Notifications)
const Announcements = lazy(pages.Announcements)
const AnnouncementDetail = lazy(pages.AnnouncementDetail)
const Customers = lazy(pages.Customers)
const CustomerCreate = lazy(pages.CustomerCreate)
const CustomerDetail = lazy(pages.CustomerDetail)
const MarketSegments = lazy(pages.MarketSegments)
const Subscriptions = lazy(pages.Subscriptions)
const SubscriptionDetail = lazy(pages.SubscriptionDetail)
const SubscriptionForm = lazy(pages.SubscriptionForm)
const RecurringBills = lazy(pages.RecurringBills)
const RecurringBillForm = lazy(pages.RecurringBillForm)
const MrrAndRenewals = lazy(pages.MrrAndRenewals)
const ServiceProviders = lazy(pages.ServiceProviders)
const Leads = lazy(pages.Leads)
const Campaigns = lazy(pages.Campaigns)
const CampaignDetail = lazy(pages.CampaignDetail)
const LeadCreate = lazy(pages.LeadCreate)
const LeadDetail = lazy(pages.LeadDetail)
const LeadImport = lazy(pages.LeadImport)
const Prospects = lazy(pages.Prospects)
const ProspectDetail = lazy(pages.ProspectDetail)
const FindPeople = lazy(pages.FindPeople)
const ProspectingSettings = lazy(pages.ProspectingSettings)
const ProspectRuns = lazy(pages.ProspectRuns)
const ProspectResults = lazy(pages.ProspectResults)
const Opportunities = lazy(pages.Opportunities)
const OpportunityDetail = lazy(pages.OpportunityDetail)
const OpportunityCreate = lazy(pages.OpportunityCreate)
const QuotationDetail = lazy(pages.QuotationDetail)
const Contracts = lazy(pages.Contracts)
const ContractDetail = lazy(pages.ContractDetail)
const Retainers = lazy(pages.Retainers)
const Offerings = lazy(pages.Offerings)
const AmcSettings = lazy(pages.AmcSettings)
const AmcPlans = lazy(pages.AmcPlans)
const AmcPlanDetail = lazy(pages.AmcPlanDetail)
const Amcs = lazy(pages.Amcs)
const AmcDetail = lazy(pages.AmcDetail)
const AmcDeclines = lazy(pages.AmcDeclines)
const Invoices = lazy(pages.Invoices)
const InvoiceCreate = lazy(pages.InvoiceCreate)
const InvoiceDetail = lazy(pages.InvoiceDetail)
const Payments = lazy(pages.Payments)
const PaymentCreate = lazy(pages.PaymentCreate)
const PaymentDetail = lazy(pages.PaymentDetail)
const Collections = lazy(pages.Collections)
const BillingSchedules = lazy(pages.BillingSchedules)
const TaxSettings = lazy(pages.TaxSettings)
const TaxReports = lazy(pages.TaxReports)
const OnlinePayments = lazy(pages.OnlinePayments)
const AccountantAccess = lazy(pages.AccountantAccess)
const DocumentLibrary = lazy(pages.DocumentLibrary)
const DocumentCategories = lazy(pages.DocumentCategories)
const PublicShare = lazy(pages.PublicShare)
const PublicPay = lazy(pages.PublicPay)
const Devices = lazy(pages.Devices)
const DeviceDetail = lazy(pages.DeviceDetail)
const StockLocations = lazy(pages.StockLocations)
const PurchaseOrders = lazy(pages.PurchaseOrders)
const PurchaseOrderCreate = lazy(pages.PurchaseOrderCreate)
const PurchaseOrderDetail = lazy(pages.PurchaseOrderDetail)
const DeviceCatalog = lazy(pages.DeviceCatalog)
const Transfers = lazy(pages.Transfers)
const TransferCreate = lazy(pages.TransferCreate)
const TransferDetail = lazy(pages.TransferDetail)
const Issues = lazy(pages.Issues)
const IssueDetail = lazy(pages.IssueDetail)
const Repairs = lazy(pages.Repairs)
const Disposals = lazy(pages.Disposals)
const InventoryReports = lazy(pages.InventoryReports)
const Projects = lazy(pages.Projects)
const ProjectCreate = lazy(pages.ProjectCreate)
const ProjectDetail = lazy(pages.ProjectDetail)
const LessonsLibrary = lazy(pages.LessonsLibrary)
const ProjectSetup = lazy(pages.ProjectSetup)
const CustomerBoard = lazy(pages.CustomerBoard)
const Playbooks = lazy(pages.Playbooks)
const ProjectTemplates = lazy(pages.ProjectTemplates)
const ProjectTemplateBuilder = lazy(pages.ProjectTemplateBuilder)
const Tasks = lazy(pages.Tasks)
const TaskCreate = lazy(pages.TaskCreate)
const TaskDetail = lazy(pages.TaskDetail)
const TaskTypes = lazy(pages.TaskTypes)
const AutomaticTasks = lazy(pages.AutomaticTasks)
const TeamDashboard = lazy(pages.TeamDashboard)
const PersonPerformance = lazy(pages.PersonPerformance)
const WorkReport = lazy(pages.WorkReport)
const Approvals = lazy(pages.Approvals)
const ApprovalDelegations = lazy(pages.ApprovalDelegations)
const ApprovalPolicies = lazy(pages.ApprovalPolicies)
const DepartmentSetup = lazy(pages.DepartmentSetup)
const WorkflowBuilder = lazy(pages.WorkflowBuilder)
const Requests = lazy(pages.Requests)
const RequestCreate = lazy(pages.RequestCreate)
const Assets = lazy(pages.Assets)
const Insights = lazy(pages.Insights)
const Reports = lazy(pages.Reports)
const Forecasting = lazy(pages.Forecasting)
const Policies = lazy(pages.Policies)
const PolicyDetail = lazy(pages.PolicyDetail)
const Compliance = lazy(pages.Compliance)
const Tenders = lazy(pages.Tenders)
const SupportDesk = lazy(pages.SupportDesk)
const KnowledgeBase = lazy(pages.KnowledgeBase)
const KnowledgeArticle = lazy(pages.KnowledgeArticle)
const KnowledgeEditor = lazy(pages.KnowledgeEditor)
const SoftwareDev = lazy(pages.SoftwareDev)
const QaTesting = lazy(pages.QaTesting)
const ItInfra = lazy(pages.ItInfra)
const Vault = lazy(pages.Vault)
const NotificationSettings = lazy(pages.NotificationSettings)
const Webhooks = lazy(pages.Webhooks)
const MailController = lazy(pages.MailController)
const SendMail = lazy(pages.SendMail)
const CommandCenter = lazy(pages.CommandCenter)
const PrivateClients = lazy(pages.PrivateClients)
const InternationalClients = lazy(pages.InternationalClients)
const GovernmentClients = lazy(pages.GovernmentClients)
const Planning = lazy(pages.Planning)
const Kpis = lazy(pages.Kpis)
const Budgets = lazy(pages.Budgets)
const Expenses = lazy(pages.Expenses)
const ExpenseDetail = lazy(pages.ExpenseDetail)
const Investments = lazy(pages.Investments)
const InvestmentDetail = lazy(pages.InvestmentDetail)
const Books = lazy(pages.Books)
const Banking = lazy(pages.Banking)
const MoneyDashboard = lazy(pages.MoneyDashboard)
const MoneyReports = lazy(pages.MoneyReports)
const CashFlow = lazy(pages.CashFlow)
const FixedAssets = lazy(pages.FixedAssets)
const TaxFiling = lazy(pages.TaxFiling)
const ProfitAndLoss = lazy(pages.ProfitAndLoss)
const BalanceSheet = lazy(pages.BalanceSheet)
const CustomerStatement = lazy(pages.CustomerStatement)
const Vendors = lazy(pages.Vendors)
const VendorDetail = lazy(pages.VendorDetail)
const Bills = lazy(pages.Bills)
const BillForm = lazy(pages.BillForm)
const BillDetail = lazy(pages.BillDetail)
const PayBills = lazy(pages.PayBills)
const VendorCredits = lazy(pages.VendorCredits)
const StatutoryPayments = lazy(pages.StatutoryPayments)
const JournalEntryDetail = lazy(pages.JournalEntryDetail)
const FinanceSetup = lazy(pages.FinanceSetup)
const BudgetDetail = lazy(pages.BudgetDetail)
const Capacity = lazy(pages.Capacity)
const AssetDetail = lazy(pages.AssetDetail)
const AssetCreate = lazy(pages.AssetCreate)
const Employees = lazy(pages.Employees)
const EmployeeDetail = lazy(pages.EmployeeDetail)
const RecruitmentJobs = lazy(pages.RecruitmentJobs)
const RequisitionDetail = lazy(pages.RequisitionDetail)
const MyInterviews = lazy(pages.MyInterviews)
const AttendanceBoard = lazy(pages.AttendanceBoard)
const LeaveManager = lazy(pages.LeaveManager)
const PayrollHub = lazy(pages.PayrollHub)
const PayrollRules = lazy(pages.PayrollRules)
const PayrollRunDetail = lazy(pages.PayrollRunDetail)
const PayrollWorkerDetail = lazy(pages.PayrollWorkerDetail)
const MyJob = lazy(pages.MyJob)
const MyAppraisal = lazy(pages.MyAppraisal)
const Appraisals = lazy(pages.Appraisals)
const AppraisalDetail = lazy(pages.AppraisalDetail)
const MyTraining = lazy(pages.MyTraining)
const Training = lazy(pages.Training)
const Skills = lazy(pages.Skills)
const MyPayslips = lazy(pages.MyPayslips)
const MySalary = lazy(pages.MySalary)
const Letters = lazy(pages.Letters)
const LetterDetail = lazy(pages.LetterDetail)
const LetterTemplates = lazy(pages.LetterTemplates)
const MyLetters = lazy(pages.MyLetters)
const MyEducation = lazy(pages.MyEducation)
const MyDocuments = lazy(pages.MyDocuments)
const MyVerification = lazy(pages.MyVerification)
const Warnings = lazy(pages.Warnings)
const CaseDetail = lazy(pages.CaseDetail)
const SeparationManager = lazy(pages.SeparationManager)
const RoleChanges = lazy(pages.RoleChanges)
const RoleChangeSetup = lazy(pages.RoleChangeSetup)
const OrgChart = lazy(pages.OrgChart)
const PostsReport = lazy(pages.PostsReport)
const ShiftManagement = lazy(pages.ShiftManagement)
const Initiatives = lazy(pages.Initiatives)
const Meetings = lazy(pages.Meetings)
const MeetingDetail = lazy(pages.MeetingDetail)
const Committees = lazy(pages.Committees)
const CommitteeDetail = lazy(pages.CommitteeDetail)
const Roadmap = lazy(pages.Roadmap)
const Designations = lazy(pages.Designations)
const DesignationDetail = lazy(pages.DesignationDetail)
const JobDescriptionTemplates = lazy(pages.JobDescriptionTemplates)
const JobDescriptionTemplateEdit = lazy(pages.JobDescriptionTemplateEdit)


function RequireAuth({ children }) {
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()
  if (loading) return <LayoutSkeleton />
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />
  return children
}

export default function App() {
  // Pages load on demand. Layout has its own boundary so the sidebar stays put while a
  // page's code arrives; this one only covers a route rendered outside it.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Routes>
        {/* Public: sign-in and the pages the invitation / reset emails link to */}
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/accept-invitation" element={<SetPassword mode="invite" />} />
        <Route path="/reset-password" element={<SetPassword mode="reset" />} />
        <Route path="/share/:token" element={<PublicShare />} />
        {/* The customer's page: the token is the access (no sign-in) */}
        <Route path="/pay/:token" element={<PublicPay />} />
        <Route
          element={
            <RequireAuth>
              <ActiveOrgProvider>
                <Layout />
              </ActiveOrgProvider>
            </RequireAuth>
          }
        >
          <Route path="/" element={<RequireAccess rule={ACCESS.dashboard}><Dashboard /></RequireAccess>} />
          <Route path="/organizations" element={<RequireAccess rule={ACCESS.organizations}><Organizations /></RequireAccess>} />
          <Route path="/organizations/new" element={<RequireAccess rule={ACCESS.organizations}><OrganizationCreate /></RequireAccess>} />
          <Route path="/organizations/:id" element={<RequireAccess rule={ACCESS.organizations}><OrganizationDetail /></RequireAccess>} />
          <Route path="/users" element={<RequireAccess rule={ACCESS.usersOrPeople}><Users /></RequireAccess>} />
          <Route path="/users/new" element={<RequireAccess rule={ACCESS.inviteUsers}><UserInvite /></RequireAccess>} />
          <Route path="/users/:id" element={<RequireAccess rule={ACCESS.users}><UserDetail /></RequireAccess>} />
          <Route path="/roles" element={<RequireAccess rule={ACCESS.roles}><Roles /></RequireAccess>} />
          <Route path="/org-units" element={<RequireAccess rule={ACCESS.orgUnits}><OrgUnits /></RequireAccess>} />
          <Route path="/org-units/new" element={<RequireAccess rule={ACCESS.createOrgUnit}><OrgUnitCreate /></RequireAccess>} />
          <Route path="/org-units/:id" element={<RequireAccess rule={ACCESS.orgUnits}><OrgUnitDetail /></RequireAccess>} />
          <Route path="/assets" element={<RequireAccess rule={ACCESS.assets}><Assets /></RequireAccess>} />
          <Route path="/assets/new" element={<RequireAccess rule={ACCESS.manageAssets}><AssetCreate /></RequireAccess>} />
          <Route path="/assets/:id" element={<RequireAccess rule={ACCESS.assets}><AssetDetail /></RequireAccess>} />
          <Route path="/scorecard" element={<RequireAccess rule={ACCESS.scorecard}><Navigate to="/insights?tab=scorecard" replace /></RequireAccess>} />
          <Route path="/insights" element={<RequireAccess rule={ACCESS.insights}><Insights /></RequireAccess>} />
          <Route path="/reports" element={<RequireAccess rule={ACCESS.reports}><Reports /></RequireAccess>} />
          <Route path="/forecasting" element={<RequireAccess rule={ACCESS.forecasting}><Forecasting /></RequireAccess>} />
          <Route path="/policies" element={<RequireAccess rule={ACCESS.policies}><Policies /></RequireAccess>} />
          <Route path="/policies/:id" element={<RequireAccess rule={ACCESS.policies}><PolicyDetail /></RequireAccess>} />
          <Route path="/compliance" element={<RequireAccess rule={ACCESS.compliance}><Compliance /></RequireAccess>} />
          <Route path="/tenders" element={<RequireAccess rule={ACCESS.tenders}><Tenders /></RequireAccess>} />
          <Route path="/support" element={<RequireAccess rule={ACCESS.support}><SupportDesk /></RequireAccess>} />
          <Route path="/knowledge" element={<RequireAccess rule={ACCESS.knowledge}><KnowledgeBase /></RequireAccess>} />
          <Route path="/knowledge/new" element={<RequireAccess rule={ACCESS.writeKnowledge}><KnowledgeEditor /></RequireAccess>} />
          <Route path="/knowledge/:id" element={<RequireAccess rule={ACCESS.knowledge}><KnowledgeArticle /></RequireAccess>} />
          <Route path="/knowledge/:id/edit" element={<RequireAccess rule={ACCESS.editKnowledge}><KnowledgeEditor /></RequireAccess>} />
          <Route path="/settings/amc" element={<RequireAccess rule={ACCESS.amcs}><AmcSettings /></RequireAccess>} />
          <Route path="/amc/plans" element={<RequireAccess rule={ACCESS.amcPlansRead}><AmcPlans /></RequireAccess>} />
          <Route path="/amc/plans/new" element={<RequireAccess rule={ACCESS.amcPlans}><AmcPlanDetail /></RequireAccess>} />
          <Route path="/amc/plans/:id" element={<RequireAccess rule={ACCESS.amcPlansRead}><AmcPlanDetail /></RequireAccess>} />
          <Route path="/amc" element={<RequireAccess rule={ACCESS.amcs}><Amcs /></RequireAccess>} />
          <Route path="/amc/declined" element={<RequireAccess rule={ACCESS.amcs}><AmcDeclines /></RequireAccess>} />
          <Route path="/amc/:id" element={<RequireAccess rule={ACCESS.amcs}><AmcDetail /></RequireAccess>} />
          <Route path="/dev" element={<RequireAccess rule={ACCESS.softwareDev}><SoftwareDev /></RequireAccess>} />
          <Route path="/qa" element={<RequireAccess rule={ACCESS.qa}><QaTesting /></RequireAccess>} />
          <Route path="/it-infra" element={<RequireAccess rule={ACCESS.itInfra}><ItInfra /></RequireAccess>} />
          <Route path="/vault" element={<RequireAccess rule={ACCESS.vault}><Vault /></RequireAccess>} />
          <Route path="/ceo" element={<RequireAccess rule={ACCESS.ceoDashboard}><CommandCenter /></RequireAccess>} />
          <Route path="/business/private" element={<RequireAccess rule={ACCESS.ceoDashboard}><PrivateClients /></RequireAccess>} />
          <Route path="/business/international" element={<RequireAccess rule={ACCESS.ceoDashboard}><InternationalClients /></RequireAccess>} />
          <Route path="/business/government" element={<RequireAccess rule={ACCESS.ceoDashboard}><GovernmentClients /></RequireAccess>} />
          <Route path="/planning" element={<RequireAccess rule={ACCESS.planning}><Planning /></RequireAccess>} />
          <Route path="/kpis" element={<RequireAccess rule={ACCESS.kpiPage}><Kpis /></RequireAccess>} />
          <Route path="/budgets" element={<RequireAccess rule={ACCESS.budgets}><Budgets /></RequireAccess>} />
          <Route path="/budgets/:id" element={<RequireAccess rule={ACCESS.budgets}><BudgetDetail /></RequireAccess>} />
          <Route path="/expenses" element={<RequireAccess rule={ACCESS.expenses}><Expenses /></RequireAccess>} />
          <Route path="/expenses/:id" element={<RequireAccess rule={ACCESS.expenses}><ExpenseDetail /></RequireAccess>} />
          <Route path="/investments" element={<RequireAccess rule={ACCESS.investments}><Investments /></RequireAccess>} />
          <Route path="/investments/:id" element={<RequireAccess rule={ACCESS.investments}><InvestmentDetail /></RequireAccess>} />
          <Route path="/money" element={<RequireAccess rule={ACCESS.moneyDashboard}><MoneyDashboard /></RequireAccess>} />
          <Route path="/money/reports" element={<RequireAccess rule={ACCESS.moneyReports}><MoneyReports /></RequireAccess>} />
          <Route path="/money/reports/profit-and-loss" element={<RequireAccess rule={ACCESS.books}><ProfitAndLoss /></RequireAccess>} />
          <Route path="/money/reports/cash-flow" element={<RequireAccess rule={ACCESS.books}><CashFlow /></RequireAccess>} />
          <Route path="/fixed-assets" element={<RequireAccess rule={ACCESS.books}><FixedAssets /></RequireAccess>} />
          <Route path="/tax-filing" element={<RequireAccess rule={ACCESS.taxFiling}><TaxFiling /></RequireAccess>} />
          <Route path="/money/reports/balance-sheet" element={<RequireAccess rule={ACCESS.books}><BalanceSheet /></RequireAccess>} />
          <Route path="/books" element={<RequireAccess rule={ACCESS.books}><Books /></RequireAccess>} />
          <Route path="/books/entries/:id" element={<RequireAccess rule={ACCESS.books}><JournalEntryDetail /></RequireAccess>} />
          <Route path="/banking" element={<RequireAccess rule={ACCESS.banking}><Banking /></RequireAccess>} />
          <Route path="/vendors" element={<RequireAccess rule={ACCESS.vendors}><Vendors /></RequireAccess>} />
          <Route path="/vendors/:id" element={<RequireAccess rule={ACCESS.vendors}><VendorDetail /></RequireAccess>} />
          <Route path="/bills" element={<RequireAccess rule={ACCESS.bills}><Bills /></RequireAccess>} />
          <Route path="/bills/new" element={<RequireAccess rule={ACCESS.manageBills}><BillForm /></RequireAccess>} />
          <Route path="/bills/:id" element={<RequireAccess rule={ACCESS.bills}><BillDetail /></RequireAccess>} />
          <Route path="/bills/:id/edit" element={<RequireAccess rule={ACCESS.manageBills}><BillForm /></RequireAccess>} />
          <Route path="/recurring-bills" element={<RequireAccess rule={ACCESS.bills}><RecurringBills /></RequireAccess>} />
          <Route path="/recurring-bills/new" element={<RequireAccess rule={ACCESS.manageBills}><RecurringBillForm /></RequireAccess>} />
          <Route path="/recurring-bills/:id/edit" element={<RequireAccess rule={ACCESS.manageBills}><RecurringBillForm /></RequireAccess>} />
          <Route path="/pay-bills" element={<RequireAccess rule={ACCESS.payBills}><PayBills /></RequireAccess>} />
          <Route path="/vendor-credits" element={<RequireAccess rule={ACCESS.bills}><VendorCredits /></RequireAccess>} />
          <Route path="/statutory-payments" element={<RequireAccess rule={ACCESS.statutoryPayments}><StatutoryPayments /></RequireAccess>} />
          <Route path="/finance-setup" element={<RequireAccess rule={ACCESS.financeSetupPage}><FinanceSetup /></RequireAccess>} />
          <Route path="/capacity" element={<RequireAccess rule={ACCESS.capacity}><Capacity /></RequireAccess>} />
          <Route path="/calendars" element={<RequireAccess rule={ACCESS.calendars}><Calendars /></RequireAccess>} />
          <Route path="/custom-fields" element={<RequireAccess rule={ACCESS.customFields}><CustomFields /></RequireAccess>} />
          <Route path="/custom-fields/:form" element={<RequireAccess rule={ACCESS.customFields}><FormFields /></RequireAccess>} />
          <Route path="/verticals" element={<RequireAccess rule={ACCESS.verticals}><Verticals /></RequireAccess>} />
          <Route path="/data-import" element={<RequireAccess rule={ACCESS.dataImport}><DataImport /></RequireAccess>} />
          <Route path="/settings/notifications" element={<RequireAccess rule={ACCESS.manageNotifications}><NotificationSettings /></RequireAccess>} />
          <Route path="/webhooks" element={<RequireAccess rule={ACCESS.manageWebhooks}><Webhooks /></RequireAccess>} />
          <Route path="/mail-controller" element={<RequireAccess rule={ACCESS.manageMailAccounts}><MailController /></RequireAccess>} />
          <Route path="/mail" element={<RequireAccess rule={ACCESS.sendMail}><SendMail /></RequireAccess>} />
          {/* Vertical packs were replaced by per-form custom fields and the Verticals page. */}
          <Route path="/vertical-packs/*" element={<Navigate to="/verticals" replace />} />
          <Route path="/marketing/campaigns" element={<RequireAccess rule={ACCESS.campaigns}><Campaigns /></RequireAccess>} />
          <Route path="/marketing/campaigns/:id" element={<RequireAccess rule={ACCESS.campaigns}><CampaignDetail /></RequireAccess>} />
          <Route path="/leads" element={<RequireAccess rule={ACCESS.leads}><Leads /></RequireAccess>} />
          <Route path="/leads/new" element={<RequireAccess rule={ACCESS.manageLeads}><LeadCreate /></RequireAccess>} />
          <Route path="/leads/import" element={<RequireAccess rule={ACCESS.importLeads}><LeadImport /></RequireAccess>} />
          <Route path="/leads/:id" element={<RequireAccess rule={ACCESS.leads}><LeadDetail /></RequireAccess>} />
          <Route path="/prospects" element={<RequireAccess rule={ACCESS.prospects}><ProspectingGate><Prospects /></ProspectingGate></RequireAccess>} />
          <Route path="/prospects/find" element={<RequireAccess rule={ACCESS.manageProspects}><ProspectingGate><FindPeople /></ProspectingGate></RequireAccess>} />
          <Route path="/prospects/runs" element={<RequireAccess rule={ACCESS.prospects}><ProspectingGate><ProspectRuns /></ProspectingGate></RequireAccess>} />
          <Route path="/prospects/results" element={<RequireAccess rule={ACCESS.prospects}><ProspectingGate><ProspectResults /></ProspectingGate></RequireAccess>} />
          <Route path="/prospects/:id" element={<RequireAccess rule={ACCESS.prospects}><ProspectingGate><ProspectDetail /></ProspectingGate></RequireAccess>} />
          <Route path="/settings/prospecting" element={<RequireAccess rule={ACCESS.prospects}><ProspectingGate><ProspectingSettings /></ProspectingGate></RequireAccess>} />
          <Route path="/opportunities" element={<RequireAccess rule={ACCESS.opportunities}><Opportunities /></RequireAccess>} />
          <Route path="/opportunities/new" element={<RequireAccess rule={ACCESS.manageOpportunities}><OpportunityCreate /></RequireAccess>} />
          <Route path="/opportunities/:id" element={<RequireAccess rule={ACCESS.opportunities}><OpportunityDetail /></RequireAccess>} />
          <Route path="/quotations/:id" element={<RequireAccess rule={ACCESS.opportunities}><QuotationDetail /></RequireAccess>} />
          <Route path="/contracts" element={<RequireAccess rule={ACCESS.contracts}><Contracts /></RequireAccess>} />
          <Route path="/contracts/:id" element={<RequireAccess rule={ACCESS.contracts}><ContractDetail /></RequireAccess>} />
          <Route path="/retainers" element={<RequireAccess rule={ACCESS.retainers}><Retainers /></RequireAccess>} />
          <Route path="/offerings" element={<RequireAccess rule={ACCESS.offerings}><Offerings /></RequireAccess>} />
          <Route path="/invoices" element={<RequireAccess rule={ACCESS.invoices}><Invoices /></RequireAccess>} />
          <Route path="/invoices/new" element={<RequireAccess rule={ACCESS.manageInvoices}><InvoiceCreate /></RequireAccess>} />
          <Route path="/invoices/:id" element={<RequireAccess rule={ACCESS.invoices}><InvoiceDetail /></RequireAccess>} />
          <Route path="/payments" element={<RequireAccess rule={ACCESS.payments}><Payments /></RequireAccess>} />
          <Route path="/payments/new" element={<RequireAccess rule={ACCESS.recordPayments}><PaymentCreate /></RequireAccess>} />
          <Route path="/payments/:id" element={<RequireAccess rule={ACCESS.payments}><PaymentDetail /></RequireAccess>} />
          <Route path="/collections" element={<RequireAccess rule={ACCESS.collections}><Collections /></RequireAccess>} />
          <Route path="/billing-schedules" element={<RequireAccess rule={ACCESS.billingSchedules}><BillingSchedules /></RequireAccess>} />
          <Route path="/tax-setup" element={<RequireAccess rule={ACCESS.taxSetup}><TaxSettings /></RequireAccess>} />
          <Route path="/online-payments" element={<RequireAccess rule={ACCESS.onlinePayments}><OnlinePayments /></RequireAccess>} />
          <Route path="/accountant-access" element={<RequireAccess rule={ACCESS.accountantAccess}><AccountantAccess /></RequireAccess>} />
          <Route path="/tax-reports" element={<RequireAccess rule={ACCESS.taxReports}><TaxReports /></RequireAccess>} />
          {inventoryPageOn('devices') && (
            <>
              <Route path="/inventory/devices" element={<RequireAccess rule={ACCESS.devices}><Devices /></RequireAccess>} />
              <Route path="/inventory/devices/:id" element={<RequireAccess rule={ACCESS.devices}><DeviceDetail /></RequireAccess>} />
            </>
          )}
          {inventoryPageOn('stock') && (
            <Route path="/inventory/stock" element={<RequireAccess rule={ACCESS.devices}><StockLocations /></RequireAccess>} />
          )}
          {inventoryPageOn('transfers') && (
            <>
              <Route path="/inventory/transfers" element={<RequireAccess rule={ACCESS.stockTransfers}><Transfers /></RequireAccess>} />
              <Route path="/inventory/transfers/new" element={<RequireAccess rule={ACCESS.manageStockTransfers}><TransferCreate /></RequireAccess>} />
              <Route path="/inventory/transfers/:id" element={<RequireAccess rule={ACCESS.stockTransfers}><TransferDetail /></RequireAccess>} />
            </>
          )}
          {inventoryPageOn('service') && (
            <>
              <Route path="/inventory/issues" element={<RequireAccess rule={ACCESS.deviceIssues}><Issues /></RequireAccess>} />
              <Route path="/inventory/issues/:id" element={<RequireAccess rule={ACCESS.deviceIssues}><IssueDetail /></RequireAccess>} />
              <Route path="/inventory/repairs" element={<RequireAccess rule={ACCESS.repairOrders}><Repairs /></RequireAccess>} />
              <Route path="/inventory/disposals" element={<RequireAccess rule={ACCESS.disposals}><Disposals /></RequireAccess>} />
            </>
          )}
          {inventoryPageOn('reports') && (
            <Route path="/inventory/reports" element={<RequireAccess rule={ACCESS.inventoryReports}><InventoryReports /></RequireAccess>} />
          )}
          {inventoryPageOn('purchasing') && (
            <>
              <Route path="/inventory/purchase-orders" element={<RequireAccess rule={ACCESS.purchaseOrders}><PurchaseOrders /></RequireAccess>} />
              <Route path="/inventory/purchase-orders/new" element={<RequireAccess rule={ACCESS.managePurchaseOrders}><PurchaseOrderCreate /></RequireAccess>} />
              <Route path="/inventory/purchase-orders/:id" element={<RequireAccess rule={ACCESS.purchaseOrders}><PurchaseOrderDetail /></RequireAccess>} />
              <Route path="/inventory/catalog" element={<RequireAccess rule={ACCESS.deviceCatalog}><DeviceCatalog /></RequireAccess>} />
            </>
          )}
          <Route path="/projects" element={<RequireAccess rule={ACCESS.projects}><Projects /></RequireAccess>} />
          <Route path="/projects/new" element={<RequireAccess rule={ACCESS.manageProjects}><ProjectCreate /></RequireAccess>} />
          <Route path="/projects/:id" element={<RequireAccess rule={ACCESS.projects}><ProjectDetail /></RequireAccess>} />
          <Route path="/projects/:id/setup" element={<RequireAccess rule={ACCESS.setUpProjects}><ProjectSetup /></RequireAccess>} />
          <Route path="/lessons" element={<RequireAccess rule={ACCESS.projects}><LessonsLibrary /></RequireAccess>} />
          <Route path="/customer-boards/:clientId" element={<RequireAccess rule={ACCESS.projects}><CustomerBoard /></RequireAccess>} />
          <Route path="/playbooks" element={<RequireAccess rule={ACCESS.deliverySetup}><Playbooks /></RequireAccess>} />
          <Route path="/project-templates" element={<RequireAccess rule={ACCESS.projectTemplates}><ProjectTemplates /></RequireAccess>} />
          <Route path="/project-templates/:code" element={<RequireAccess rule={ACCESS.projectTemplates}><ProjectTemplateBuilder /></RequireAccess>} />
          <Route path="/tasks" element={<RequireAccess rule={ACCESS.tasks}><Tasks /></RequireAccess>} />
          <Route path="/tasks/new" element={<RequireAccess rule={ACCESS.createTasks}><TaskCreate /></RequireAccess>} />
          <Route path="/approvals" element={<RequireAccess rule={ACCESS.approvalsPage}><Approvals /></RequireAccess>} />
          <Route path="/approvals/delegations" element={<RequireAccess rule={ACCESS.decideRequests}><ApprovalDelegations /></RequireAccess>} />
          <Route path="/approvals/policies" element={<RequireAccess rule={ACCESS.decideRequests}><ApprovalPolicies /></RequireAccess>} />
          <Route path="/performance/:userId" element={<RequireAccess rule={ACCESS.tasks}><PersonPerformance /></RequireAccess>} />
          <Route path="/work-report" element={<RequireAccess rule={ACCESS.tasks}><WorkReport /></RequireAccess>} />
          <Route path="/team-dashboard" element={<RequireAccess rule={ACCESS.teamDashboard}><TeamDashboard /></RequireAccess>} />
          <Route path="/tasks/:id" element={<RequireAccess rule={ACCESS.tasks}><TaskDetail /></RequireAccess>} />
          <Route path="/task-types" element={<RequireAccess rule={ACCESS.tasks}><TaskTypes /></RequireAccess>} />
          <Route path="/automatic-tasks" element={<RequireAccess rule={ACCESS.deliverySetup}><AutomaticTasks /></RequireAccess>} />
          <Route path="/department-setup" element={<RequireAccess rule={ACCESS.departmentSetup}><DepartmentSetup /></RequireAccess>} />
          <Route path="/task-workflows/:code" element={<RequireAccess rule={ACCESS.designWorkflows}><WorkflowBuilder /></RequireAccess>} />
          <Route path="/requests" element={<RequireAccess rule={ACCESS.requestWork}><Requests /></RequireAccess>} />
          <Route path="/requests/new" element={<RequireAccess rule={ACCESS.requestWork}><RequestCreate /></RequireAccess>} />
          <Route path="/customers" element={<RequireAccess rule={ACCESS.customers}><Customers /></RequireAccess>} />
          <Route path="/customers/new" element={<RequireAccess rule={ACCESS.manageCustomers}><CustomerCreate /></RequireAccess>} />
          <Route path="/customers/:id" element={<RequireAccess rule={ACCESS.customers}><CustomerDetail /></RequireAccess>} />
          <Route path="/customers/:id/statement" element={<RequireAccess rule={ACCESS.invoices}><CustomerStatement /></RequireAccess>} />
          <Route path="/market-segments" element={<RequireAccess rule={ACCESS.marketSegments}><MarketSegments /></RequireAccess>} />
          <Route path="/client-services" element={<Navigate to="/subscriptions?source=client_service" replace />} />
          <Route path="/subscriptions" element={<RequireAccess rule={ACCESS.subscriptions}><Subscriptions /></RequireAccess>} />
          <Route path="/subscriptions/new" element={<RequireAccess rule={ACCESS.manageSubscriptions}><SubscriptionForm /></RequireAccess>} />
          <Route path="/subscriptions/reports" element={<RequireAccess rule={ACCESS.subscriptions}><MrrAndRenewals /></RequireAccess>} />
          <Route path="/subscriptions/:id" element={<RequireAccess rule={ACCESS.subscriptions}><SubscriptionDetail /></RequireAccess>} />
          <Route path="/subscriptions/:id/edit" element={<RequireAccess rule={ACCESS.manageSubscriptions}><SubscriptionForm /></RequireAccess>} />
          <Route path="/service-providers" element={<RequireAccess rule={ACCESS.clientServices}><ServiceProviders /></RequireAccess>} />
          <Route path="/documents" element={<RequireAccess rule={ACCESS.documents}><DocumentLibrary /></RequireAccess>} />
          <Route path="/document-categories" element={<RequireAccess rule={ACCESS.documentCategories}><DocumentCategories /></RequireAccess>} />
          <Route path="/people/employees" element={<RequireAccess rule={ACCESS.people}><Employees /></RequireAccess>} />
          <Route path="/people/employees/:id" element={<RequireAccess rule={ACCESS.people}><EmployeeDetail /></RequireAccess>} />
          <Route path="/people/jobs" element={<RequireAccess rule={ACCESS.recruitment}><RecruitmentJobs /></RequireAccess>} />
          <Route path="/people/jobs/:id" element={<RequireAccess rule={ACCESS.recruitment}><RequisitionDetail /></RequireAccess>} />
          <Route path="/people/interviews" element={<RequireAccess rule={ACCESS.interviews}><MyInterviews /></RequireAccess>} />
          <Route path="/people/attendance" element={<RequireAccess rule={ACCESS.attendance}><AttendanceBoard /></RequireAccess>} />
          <Route path="/people/leaves" element={<RequireAccess rule={ACCESS.leaves}><LeaveManager /></RequireAccess>} />
          <Route path="/people/payroll" element={<RequireAccess rule={null}><PayrollHub /></RequireAccess>} />
          <Route path="/people/payroll/rules" element={<RequireAccess rule={ACCESS.compensation}><PayrollRules /></RequireAccess>} />
          <Route path="/people/payroll/:runId" element={<RequireAccess rule={ACCESS.compensation}><PayrollRunDetail /></RequireAccess>} />
          <Route path="/people/payroll/:runId/:workerId" element={<RequireAccess rule={ACCESS.compensation}><PayrollWorkerDetail /></RequireAccess>} />
          <Route path="/people/my-job" element={<RequireAccess rule={null}><MyJob /></RequireAccess>} />
          <Route path="/people/my-appraisal" element={<RequireAccess rule={ACCESS.appraisals}><MyAppraisal /></RequireAccess>} />
          <Route path="/people/appraisals" element={<RequireAccess rule={ACCESS.appraisals}><Appraisals /></RequireAccess>} />
          <Route path="/people/appraisals/:id" element={<RequireAccess rule={ACCESS.appraisals}><AppraisalDetail /></RequireAccess>} />
          <Route path="/people/my-training" element={<RequireAccess rule={ACCESS.training}><MyTraining /></RequireAccess>} />
          <Route path="/people/training" element={<RequireAccess rule={ACCESS.manageTraining}><Training /></RequireAccess>} />
          <Route path="/people/skills" element={<RequireAccess rule={ACCESS.skills}><Skills /></RequireAccess>} />
          <Route path="/people/my-payslips" element={<RequireAccess rule={null}><MyPayslips /></RequireAccess>} />
          <Route path="/people/my-salary" element={<RequireAccess rule={null}><MySalary /></RequireAccess>} />
          <Route path="/people/my-letters" element={<RequireAccess rule={null}><MyLetters /></RequireAccess>} />
          <Route path="/people/my-education" element={<RequireAccess rule={null}><MyEducation /></RequireAccess>} />
          <Route path="/people/my-documents" element={<RequireAccess rule={null}><MyDocuments /></RequireAccess>} />
          <Route path="/people/my-verification" element={<RequireAccess rule={null}><MyVerification /></RequireAccess>} />
          <Route path="/people/letters" element={<RequireAccess rule={ACCESS.letters}><Letters /></RequireAccess>} />
          <Route path="/people/letters/:id" element={<RequireAccess rule={ACCESS.letters}><LetterDetail /></RequireAccess>} />
          <Route path="/people/letter-templates" element={<RequireAccess rule={ACCESS.manageLetters}><LetterTemplates /></RequireAccess>} />
          <Route path="/people/warnings" element={<RequireAccess rule={ACCESS.warnings}><Warnings /></RequireAccess>} />
          <Route path="/people/warnings/:id" element={<RequireAccess rule={ACCESS.warnings}><CaseDetail /></RequireAccess>} />
          <Route path="/people/offboarding" element={<RequireAccess rule={ACCESS.manageSeparation}><SeparationManager /></RequireAccess>} />
          <Route path="/people/role-changes" element={<RequireAccess rule={ACCESS.roleChanges}><RoleChanges /></RequireAccess>} />
          <Route path="/people/approvals" element={<RequireAccess rule={ACCESS.roleChangeSetup}><RoleChangeSetup /></RequireAccess>} />
          <Route path="/people/org-chart" element={<RequireAccess rule={ACCESS.people}><OrgChart /></RequireAccess>} />
          <Route path="/initiatives" element={<RequireAccess rule={ACCESS.initiatives}><Initiatives /></RequireAccess>} />
          <Route path="/meetings" element={<RequireAccess rule={ACCESS.meetings}><Meetings /></RequireAccess>} />
          <Route path="/meetings/:id" element={<RequireAccess rule={ACCESS.meetings}><MeetingDetail /></RequireAccess>} />
          <Route path="/committees" element={<RequireAccess rule={ACCESS.committees}><Committees /></RequireAccess>} />
          <Route path="/committees/:id" element={<RequireAccess rule={ACCESS.committees}><CommitteeDetail /></RequireAccess>} />
          <Route path="/roadmap" element={<RequireAccess rule={ACCESS.initiatives}><Roadmap /></RequireAccess>} />
          <Route path="/people/shifts" element={<RequireAccess rule={ACCESS.manageAttendance}><ShiftManagement /></RequireAccess>} />
          <Route path="/people/designations" element={<RequireAccess rule={ACCESS.designations}><Designations /></RequireAccess>} />
          <Route path="/people/designations/:id" element={<RequireAccess rule={ACCESS.designations}><DesignationDetail /></RequireAccess>} />
          <Route path="/people/job-description-templates" element={<RequireAccess rule={ACCESS.writeJobDescriptions}><JobDescriptionTemplates /></RequireAccess>} />
          <Route path="/people/job-description-templates/:id" element={<RequireAccess rule={ACCESS.writeJobDescriptions}><JobDescriptionTemplateEdit /></RequireAccess>} />
          <Route path="/people/post-report" element={<RequireAccess rule={ACCESS.people}><PostsReport /></RequireAccess>} />
          <Route path="/audit-log" element={<RequireAccess rule={ACCESS.auditLog}><AuditLog /></RequireAccess>} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/announcements" element={<RequireAccess rule={ACCESS.announcements}><Announcements /></RequireAccess>} />
          <Route path="/announcements/:id" element={<RequireAccess rule={ACCESS.announcements}><AnnouncementDetail /></RequireAccess>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
