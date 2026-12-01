// The label every task started from a service checklist carries; the dashboard's "Checklists" card looks for it.
export const PLAYBOOK_LABEL = 'playbook'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

// A checklist's title with its placeholders filled in for `day`, as delivery fills them for the
// tasks a monthly rule makes: {date} (2026-12-01), {month} (12), {month_name} (December), {year}.
export function fillTitle(title, day = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  const values = {
    '{date}': `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`,
    '{month_name}': MONTHS[day.getMonth()],
    '{month}': pad(day.getMonth() + 1),
    '{year}': String(day.getFullYear()),
  }
  return Object.entries(values).reduce((text, [key, value]) => text.split(key).join(value), title)
}

// Ready checklists an admin starts from and edits: the usual work for each service, in the order it
// is done. Each item begins with its stage (Setup, Content, Publish, Report) so a flat list reads well.
export const STARTER_CHECKLISTS = [
  {
    name: 'SMM',
    items: [
      'Setup: Collect the brand kit (logo, colours, fonts, tone of voice)',
      'Setup: Get admin access to every social account and page',
      'Setup: Agree goals and KPIs (reach, engagement, followers, leads)',
      'Setup: Audit current profiles (name, bio, links, highlights, consistency)',
      'Setup: Research competitors and the target audience',
      'Setup: Agree content pillars and how often to post on each platform',
      'Content: Prepare the monthly content calendar',
      'Content: Write captions, hashtags and calls to action',
      'Content: Design posts, carousels, reels and stories',
      'Content: Review inside the team (quality, brand, spelling)',
      'Content: Get the client’s approval on the calendar and creatives',
      'Publish: Schedule and publish posts as per the calendar',
      'Publish: Reply to comments and messages within 24 hours',
      'Publish: Engage with relevant accounts and communities',
      'Publish: Update stories and highlights',
      'Publish: Boost the best posts if there is a paid budget',
      'Report: Check performance every week and adjust',
      'Report: Prepare the monthly report (reach, engagement, growth, top posts)',
      'Report: Share the report with the client and hold a review call',
      'Report: Apply the learnings to next month’s calendar',
    ],
  },
  {
    name: 'Local SEO',
    items: [
      'Setup: Claim and verify the Google Business Profile',
      'Setup: Choose the main and extra business categories',
      'Setup: Fill in services, products, hours and description',
      'Setup: Make the name, address and phone number identical everywhere',
      'Setup: Research local keywords for each service and area',
      'Optimise: Add good photos and videos to the profile',
      'Optimise: Create location or service-area pages on the website',
      'Optimise: Add local business schema markup',
      'Optimise: Embed the Google map and add the address in the website footer',
      'Build: List the business in the main local directories (citations)',
      'Build: Fix or remove duplicate and wrong listings',
      'Build: Set up a way to ask happy customers for reviews',
      'Maintain: Reply to every review, good or bad',
      'Maintain: Publish Google Business posts and offers',
      'Maintain: Track local map rankings for the target keywords',
      'Report: Prepare the monthly report (calls, directions, rankings, reviews)',
    ],
  },
  {
    name: 'Technical SEO',
    items: [
      'Audit: Crawl the whole website and list the errors',
      'Audit: Connect Google Search Console and check indexing',
      'Audit: Check robots.txt and the XML sitemap',
      'Fix: Fix broken links and 404 pages',
      'Fix: Set up correct 301 redirects and remove redirect chains',
      'Fix: Fix duplicate pages with canonical tags',
      'Fix: Make sure the site is fully on HTTPS',
      'Speed: Test Core Web Vitals and page speed on mobile and desktop',
      'Speed: Compress images and remove heavy scripts',
      'Mobile: Check the site works well on phones',
      'Structure: Add structured data (schema) where it applies',
      'Structure: Improve internal linking and the URL structure',
      'Structure: Fix missing or duplicate titles and meta descriptions',
      'Monitor: Watch crawl errors and indexing every week',
      'Report: Prepare the monthly report (issues fixed, speed, indexed pages)',
    ],
  },
  {
    name: 'Ads (Google and Meta)',
    items: [
      'Setup: Agree the goal, budget and what counts as a lead or sale',
      'Setup: Get access to the ad accounts and the payment method',
      'Setup: Install tracking (GA4, Meta pixel, conversions) and test it',
      'Setup: Build the account and campaign structure',
      'Setup: Research keywords and audiences',
      'Setup: Write ads and design creatives',
      'Setup: Get the client’s approval before launch',
      'Run: Launch the campaigns with UTM links on every ad',
      'Run: Check spend and results every day for the first week',
      'Run: Add negative keywords and clean up search terms every week',
      'Run: Test new ads, audiences and landing pages',
      'Run: Pause what does not work and move budget to what does',
      'Report: Prepare the monthly report (spend, leads, cost per lead, return)',
      'Report: Share the report and agree next month’s budget and plan',
    ],
  },
]
