# Hostinger Unlimited (Web Hosting) প্ল্যানে WorkBridge চালু করার গাইড

মোট সময়: প্রায় ৩০–৪০ মিনিট। কোড লিখতে হবে না — hPanel-এ কয়েকটা জিনিস তৈরি করবেন আর একটা ZIP ফাইল আপলোড করবেন।

> VPS কিনলে এই গাইড নয়, [HOSTINGER.md](HOSTINGER.md) দেখুন।

আপনার যা লাগবে: `workbridge-hostinger.zip` ফাইল (আমি পাঠিয়েছি; নিজে বানাতে চাইলে `freelance-app` ফোল্ডারে `npm run package`)।

---

## ধাপ ১ — MySQL ডেটাবেস তৈরি

hPanel → **Websites** → আপনার ওয়েবসাইট → **Databases** → **MySQL Databases** (বা Management)।

1. **Database name:** যেমন `workbridge` (Hostinger সামনে নিজে একটা প্রিফিক্স বসাবে, যেমন `u123456789_workbridge`)
2. **Username:** যেমন `workbridge` (→ `u123456789_workbridge`)
3. **Password:** শক্ত একটা পাসওয়ার্ড (Generate চাপতে পারেন)। **কোথাও নিরাপদে লিখে রাখুন, কাউকে দেবেন না।**
4. **Create** চাপুন।

তৈরি হলে তালিকায় এই চারটা জিনিস লিখে রাখুন — ধাপ ৪-এ লাগবে:
**ডেটাবেসের পুরো নাম**, **ইউজারনেমের পুরো নাম**, **পাসওয়ার্ড**, আর **MySQL host** (সাধারণত `localhost`; hPanel অন্য কিছু দেখালে সেটাই)।

> **Remote MySQL চালু করবেন না।** ওটা বন্ধ থাকলে বাইরে থেকে কেউ ডেটাবেসে ঢুকতে পারে না — শুধু আপনার সাইট পারে।

## ধাপ ২ — ব্যাকআপ পাঠানোর ইমেইল (খুবই জরুরি)

এই প্ল্যানে ফ্রি মেইলবক্স আছে। সাইট প্রতি রাতে এই মেইলবক্স থেকে পুরো ডেটাবেসের **এনক্রিপ্ট করা** কপি আপনার ব্যক্তিগত ইমেইলে (যেমন Gmail) পাঠাবে — Hostinger-এর বাইরে একটা কপি সবসময় থাকবে।

hPanel → **Emails** → আপনার ডোমেইন → **Create email account**:
- যেমন `backup@আপনার-ডোমেইন` আর একটা পাসওয়ার্ড। লিখে রাখুন।

## ধাপ ৩ — Node.js Web App তৈরি করে ZIP আপলোড

hPanel → **Websites** → **Add website** (বা আপনার ওয়েবসাইট) → **Node.js Web App** → **Upload files** (ফাইল আপলোড পদ্ধতি)।

- ফাইল: `workbridge-hostinger.zip`
- **Node.js version:** **22** (বা 24) — 20 বা 18 বেছে নেবেন না
- **Entry file / Start command:** `server/index.js` (বা `npm start`)
- **Build command:** খালি রাখুন / None (ZIP-এ সাইট আগেই বিল্ড করা আছে)। ঘরটা বাধ্যতামূলক হলে `npm run build`।
- **Domain:** যে ডোমেইন/সাবডোমেইনে সাইট চলবে (যেমন `work.10takaschool.com` বা নতুন ডোমেইন)

## ধাপ ৪ — Environment variables (সেটিংস)

Node.js অ্যাপের সেটিংসে **Environment variables** অংশে নিচের প্রতিটা **Name = Value** যোগ করুন (`<...>` জায়গায় আপনার তথ্য):

| Name | Value |
|------|-------|
| `NODE_ENV` | `production` |
| `SITE_NAME` | আপনার সাইটের নাম, যেমন `WorkBridge` |
| `BASE_URL` | `https://আপনার-ডোমেইন` |
| `DB_HOST` | ধাপ ১-এর MySQL host (যেমন `localhost`) |
| `DB_NAME` | ডেটাবেসের পুরো নাম (`u123456789_workbridge`) |
| `DB_USER` | ইউজারনেমের পুরো নাম |
| `DB_PASSWORD` | ডেটাবেসের পাসওয়ার্ড |
| `ADMIN_EMAIL` | আপনার ইমেইল — এটা দিয়ে অ্যাডমিন লগইন করবেন |
| `ADMIN_PASSWORD` | শক্ত অ্যাডমিন পাসওয়ার্ড (অন্তত ১২ অক্ষর) |
| `PLATFORM_FEE_PERCENT` | `10` (আপনার কমিশন %) |
| `MANUAL_PAYMENT_ACCOUNTS` | `bKash:01XXXXXXXXX;Nagad:01XXXXXXXXX` |
| `DEMO_PAYMENTS` | `false` |
| `SMTP_HOST` | `smtp.hostinger.com` |
| `SMTP_PORT` | `465` |
| `SMTP_USER` | ধাপ ২-এর মেইলবক্স, যেমন `backup@আপনার-ডোমেইন` |
| `SMTP_PASSWORD` | ওই মেইলবক্সের পাসওয়ার্ড |
| `BACKUP_EMAIL_TO` | যেখানে ব্যাকআপ যাবে — **আপনার ব্যক্তিগত Gmail** (Hostinger-এর বাইরের ইমেইল) |
| `BACKUP_PASSWORD` | ব্যাকআপ এনক্রিপ্ট করার পাসওয়ার্ড (অন্তত ১২ অক্ষর) |

> ⚠️ **`BACKUP_PASSWORD` কাগজে লিখে নিরাপদ জায়গায় রাখুন।** এটা হারালে ব্যাকআপ ফাইল কেউই খুলতে পারবে না — আপনিও না, আমিও না। আবার এটার কারণেই ইমেইল কেউ পেয়ে গেলেও ডেটা পড়তে পারবে না।

সেভ করে অ্যাপ **Deploy / Restart** করুন।

## ধাপ ৫ — চালু হওয়ার পর তিনটা পরীক্ষা (আসল ইউজার আনার আগে)

**পরীক্ষা ১ — সাইট আর ডেটাবেস কাজ করছে**
`https://আপনার-ডোমেইন` খুলুন → Log in (ADMIN_EMAIL/ADMIN_PASSWORD) → **Admin** পেজ। নিচে **Backups** বক্সে লেখা থাকা উচিত: `Database: MySQL · Automatic nightly backup: on (email) · Encryption: on`। "SQLite" দেখালে DB_* সেটিংস ঠিক হয়নি — অ্যাপ বন্ধ করে ধাপ ৪ আবার দেখুন।

**পরীক্ষা ২ — নতুন deploy করলে ডেটা থাকে**
একটা টেস্ট ক্লায়েন্ট অ্যাকাউন্ট খুলে একটা জব পোস্ট করুন → hPanel থেকে অ্যাপ **Redeploy/Restart** করুন → সাইটে গিয়ে দেখুন অ্যাকাউন্ট আর জব আছে কিনা। থাকলে ✅।

**পরীক্ষা ৩ — ব্যাকআপ ইমেইলে আসে**
Admin → Backups → **Back up now**। কয়েক মিনিটের মধ্যে আপনার Gmail-এ `… backup …` বিষয়ের ইমেইল আসবে, সাথে `.json.gz.enc` ফাইল। (Spam ফোল্ডারও দেখুন; এলে "Not spam" করুন।) এরপর প্রতি রাতে বাংলাদেশ সময় ভোর ৩টার দিকে নিজে থেকে আসবে।

তিনটাই ✅ হলে সাইট লাইভ করতে পারেন। কোনোটা আটকালে আমাকে কী দেখছেন জানান (পাসওয়ার্ড বাদ দিয়ে)।

## ব্যাকআপ — তিন স্তর

| স্তর | কী | আপনার কাজ |
|------|-----|-----------|
| ১ | **রাতের এনক্রিপ্টেড ইমেইল ব্যাকআপ** (Hostinger-এর বাইরে) | ইমেইলগুলো মুছবেন না। মাঝে মাঝে Admin পেজে "Last automatic backup" তারিখ দেখুন — লাল "FAILED" দেখলে আমাকে জানান |
| ২ | **Admin → Download backup** | মাসে একবার নামিয়ে কম্পিউটার/Google Drive-এ রাখুন |
| ৩ | **Hostinger-এর দৈনিক ব্যাকআপ** (প্ল্যানে আছে) | কিছু ভুল হলে hPanel → Backups থেকে আগের দিনের ডেটাবেস ফেরত আনা যায় |

## ব্যাকআপ থেকে ডেটা ফেরত আনা (restore)

শুধু বড় দুর্ঘটনায় দরকার হবে। নিয়ম: **নতুন, খালি একটা ডেটাবেসে** ফেরত আনা হয় (পুরনোটা নষ্ট হওয়ার ভয় নেই)।

1. hPanel-এ নতুন একটা MySQL ডেটাবেস তৈরি করুন (ধাপ ১-এর মতো)।
2. নিজের কম্পিউটারে (Node.js 22+ থাকলে) `freelance-app` ফোল্ডারে:
   ```
   npm install
   DB_HOST=… DB_NAME=… DB_USER=… DB_PASSWORD=… BACKUP_PASSWORD=… npm run restore -- ব্যাকআপ-ফাইল.json.gz.enc
   ```
   (এর জন্য hPanel-এ সাময়িকভাবে Remote MySQL-এ নিজের IP যোগ করতে হবে, কাজ শেষে মুছে দিন।)
   কাজটা জটিল লাগলে ব্যাকআপ ফাইল রেখে আমাকে বলুন — ধাপে ধাপে করিয়ে দেব।
3. অ্যাপের `DB_NAME`/`DB_USER`/`DB_PASSWORD` নতুন ডেটাবেসের নামে বদলে Restart করুন।

## নিরাপত্তা চেকলিস্ট

- ✅ সব গোপন তথ্য (ডেটাবেস, অ্যাডমিন, ইমেইল, ব্যাকআপ পাসওয়ার্ড) শুধু hPanel-এর environment variables-এ — কোডে বা GitHub-এ নেই।
- ✅ `DEMO_PAYMENTS=false` — না হলে যে কেউ ফ্রি টাকা যোগ করতে পারবে।
- ✅ Remote MySQL বন্ধ।
- ✅ hPanel অ্যাকাউন্টে **Two-factor authentication (2FA)** চালু করুন (Account → Security)।
- ✅ ADMIN_PASSWORD আর BACKUP_PASSWORD আলাদা ও শক্ত; কাউকে দেবেন না।
- ✅ bKash/Nagad ডিপোজিট অনুমোদনের আগে নিজের স্টেটমেন্টে TrxID মিলিয়ে নিন।

## পরে কোড আপডেট

নতুন ফিচার এলে আমি নতুন `workbridge-hostinger.zip` দেব → hPanel → Node.js app → নতুন ফাইল আপলোড/Redeploy। ডেটা MySQL-এ থাকে, তাই আপডেটে মোছে না। (আপডেটের আগে Admin → Download backup চাপলে আরও নিশ্চিন্ত।)
