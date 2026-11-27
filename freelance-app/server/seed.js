// Fills the database with demo accounts, jobs and a running contract. Safe to run once on an empty database.
import { openDb, now } from './db.js';
import { loadConfig } from './app.js';
import { hashPassword } from './lib.js';
import { makeServices } from './services.js';

const db = await openDb();
const svc = makeServices(db, loadConfig());

if ((await db.get('SELECT count(*) n FROM users')).n > 0) {
  console.log('Database already has users — seed skipped. Delete data/workbridge.db to start fresh.');
  await db.close();
  process.exit(0);
}

const PW = hashPassword('password123');
const user = async (email, name, role, extra = {}) => (await db.run(
  `INSERT INTO users (email, password_hash, name, role, title, bio, skills, hourly_rate_cents, country, company)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  email, PW, name, role, extra.title || '', extra.bio || '', JSON.stringify(extra.skills || []),
  extra.rate || 0, extra.country || '', extra.company || '',
)).id;

await db.tx(async () => {
  await user('admin@example.com', 'Site Admin', 'admin');
  const c1 = await user('client@example.com', 'Nadia Rahman', 'client', { country: 'Bangladesh', company: 'Shapla Foods Ltd.', bio: 'We run an online grocery store in Dhaka.' });
  const c2 = await user('client2@example.com', 'James Carter', 'client', { country: 'United Kingdom', company: 'Carter Studio' });
  const f1 = await user('freelancer@example.com', 'Arif Hossain', 'freelancer', {
    title: 'Full-Stack Web Developer (React, Node.js)', country: 'Bangladesh', rate: 2500,
    skills: ['React', 'Node.js', 'PostgreSQL', 'Tailwind CSS', 'REST APIs'],
    bio: 'I build fast, clean web apps. 6 years of experience with startups and agencies. I communicate daily and deliver on time.',
  });
  const f2 = await user('designer@example.com', 'Sadia Akter', 'freelancer', {
    title: 'UI/UX & Brand Designer', country: 'Bangladesh', rate: 2000,
    skills: ['Figma', 'UI Design', 'Logo Design', 'Branding', 'Illustrator'],
    bio: 'Designer focused on simple, friendly interfaces. 120+ projects for clients in 15 countries.',
  });
  const f3 = await user('writer@example.com', 'Michael Brown', 'freelancer', {
    title: 'SEO Content Writer & Copywriter', country: 'Canada', rate: 3000,
    skills: ['SEO', 'Copywriting', 'Blog Writing', 'Content Strategy'],
    bio: 'I write content that ranks and converts. Former journalist.',
  });
  const f4 = await user('data@example.com', 'Tanvir Ahmed', 'freelancer', {
    title: 'Data Analyst — Python, SQL, Power BI', country: 'Bangladesh', rate: 1800,
    skills: ['Python', 'SQL', 'Power BI', 'Excel', 'Data Visualization'],
    bio: 'Turning messy data into clear dashboards and decisions.',
  });

  await db.run("INSERT INTO portfolio_items (user_id, title, description, url) VALUES (?, 'Online shop for a fashion brand', 'React storefront with bKash and card checkout, 20k monthly visitors.', 'https://example.com')", f1);
  await db.run("INSERT INTO portfolio_items (user_id, title, description) VALUES (?, 'Restaurant booking system', 'Node.js API and admin dashboard for 12 branches.')", f1);
  await db.run("INSERT INTO portfolio_items (user_id, title, description) VALUES (?, 'Fintech mobile app UI', 'Complete design system and 60 screens in Figma.')", f2);

  const job = async (client, title, description, category, skills, type, min, max, level, duration, daysAgo = 0) => (await db.run(
    `INSERT INTO jobs (client_id, title, description, category, skills, budget_type, budget_min_cents, budget_max_cents, experience_level, duration, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    client, title, description, category, JSON.stringify(skills), type, min * 100, max * 100, level, duration, now(-daysAgo * 86400),
  )).id;

  const j1 = await job(c1, 'Build an online grocery store with bKash payment', 'We need a modern, mobile-friendly online grocery store. Customers should browse products by category, add to cart, and pay with bKash or cash on delivery. Admin panel to manage products, stock and orders is required.\n\nPlease share similar work you have done.', 'Web Development', ['React', 'Node.js', 'bKash API'], 'fixed', 800, 1200, 'intermediate', '1 to 3 months', 2);
  await job(c1, 'Design a logo and brand kit for a food company', 'Looking for a creative designer to make a logo, color palette, and simple brand guidelines for our grocery brand "Shapla Foods". We want something fresh, green and trustworthy.', 'Design & Creative', ['Logo Design', 'Branding'], 'fixed', 150, 300, 'intermediate', 'Less than 1 month', 1);
  await job(c2, 'Write 10 SEO blog posts about remote work', 'We need 10 well-researched blog posts (1,200–1,500 words each) about remote work, productivity and team tools. Must be original and optimized for given keywords.', 'Writing & Translation', ['SEO', 'Blog Writing'], 'fixed', 400, 600, 'expert', '1 to 3 months', 3);
  await job(c2, 'Ongoing React developer for our design studio', 'We are looking for a reliable React developer to help with client projects about 15–20 hours per week. Long-term work for the right person.', 'Web Development', ['React', 'TypeScript', 'Tailwind CSS'], 'hourly', 20, 35, 'expert', 'More than 6 months', 0);
  await job(c1, 'Sales dashboard in Power BI', 'Connect our sales spreadsheets to a Power BI dashboard showing daily sales, top products and stock alerts.', 'Data Science & Analytics', ['Power BI', 'Excel'], 'fixed', 200, 350, 'entry', 'Less than 1 month', 5);
  await job(c2, 'Translate a website from English to Bengali', 'About 8,000 words of website content to translate into natural, friendly Bengali.', 'Writing & Translation', ['Translation', 'Bengali'], 'fixed', 120, 200, 'intermediate', 'Less than 1 month', 4);

  // A hired contract with money in escrow, so every screen has something to show.
  const p1 = (await db.run("INSERT INTO proposals (job_id, freelancer_id, cover_letter, bid_cents, duration, status) VALUES (?, ?, ?, ?, '2 months', 'hired')",
    j1, f1, 'Hello Nadia! I have built three e-commerce sites with bKash checkout, including a grocery store in Chattogram. I can deliver the store, admin panel and payment integration in about 8 weeks, with weekly demos.', 100000)).id;
  await db.run("INSERT INTO proposals (job_id, freelancer_id, cover_letter, bid_cents, duration) VALUES (?, ?, ?, ?, '3 months')",
    j1, f4, 'Hi, I am a developer and data analyst. I can build the store and also give you a sales dashboard. I would love to discuss the details on a call.', 90000);
  await db.run("UPDATE jobs SET status = 'in_progress' WHERE id = ?", j1);
  const k = (await db.run("INSERT INTO contracts (job_id, proposal_id, client_id, freelancer_id, title, type, rate_cents) VALUES (?, ?, ?, ?, 'Online grocery store', 'fixed', 100000)", j1, p1, c1, f1)).id;
  await svc.credit(c1, 150000, 'deposit', 'Demo deposit', 'seed', null);
  const m1 = (await db.run("INSERT INTO milestones (contract_id, title, amount_cents, created_by) VALUES (?, 'Design & product catalog', 30000, ?)", k, c1)).id;
  await db.run("INSERT INTO milestones (contract_id, title, amount_cents, created_by) VALUES (?, 'Cart, checkout & bKash', 40000, ?)", k, c1);
  await db.run("INSERT INTO milestones (contract_id, title, amount_cents, created_by) VALUES (?, 'Admin panel & launch', 30000, ?)", k, c1);
  const contract = await db.get('SELECT * FROM contracts WHERE id = ?', k);
  await svc.fundMilestone(await db.get('SELECT * FROM milestones WHERE id = ?', m1), contract);
  const conv = (await db.run('INSERT INTO conversations (client_id, freelancer_id, job_id, job_key) VALUES (?, ?, ?, ?)', c1, f1, j1, j1)).id;
  await db.run('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', conv, c1, 'Welcome aboard, Arif! The first milestone is funded. Can you share a first design by next week?');
  await db.run('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', conv, f1, 'Thank you! Yes, I will send the homepage and category page designs by Thursday.');
});

await db.close();
console.log(`Demo data added. All passwords: password123
  admin@example.com       (admin)
  client@example.com      (client, $1,200 in wallet, one contract)
  freelancer@example.com  (freelancer, hired)
  designer@example.com, writer@example.com, data@example.com (freelancers)
  client2@example.com     (client)`);
