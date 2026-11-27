# Hostinger VPS-এ WorkBridge চালু করার গাইড

মোট সময়: প্রায় ৩০ মিনিট। আপনাকে কোনো কোড লিখতে হবে না — শুধু একটা কমান্ড কপি-পেস্ট করবেন।

---

## ধাপ ১ — VPS কিনুন

1. hostinger.com → **VPS Hosting** → **KVM 1** (শুরুর জন্য যথেষ্ট; পরে আপগ্রেড করা যায়)।
2. সেটআপের সময়:
   - **Operating system:** "Plain OS" → **Ubuntu 24.04** (কোনো প্যানেল/টেমপ্লেট লাগবে না)
   - **Server location:** India বা Singapore (বাংলাদেশের কাছে, সাইট দ্রুত খুলবে)
   - **Root password:** শক্ত একটা পাসওয়ার্ড দিন, কোথাও লিখে রাখুন। **কাউকে (আমাকেও) দেবেন না।**
3. কেনা শেষ হলে hPanel → **VPS** → আপনার সার্ভার। এখানে **IP address** দেখবেন (যেমন `145.223.xx.xx`) — এটা লাগবে।

## ধাপ ২ — ডোমেইন সার্ভারের দিকে পয়েন্ট করুন

যে ডোমেইনে সাইট চলবে, তার DNS-এ একটা **A record** যোগ করুন:

| Type | Name | Points to | TTL |
|------|------|-----------|-----|
| A | `@` (মূল ডোমেইন) অথবা `work` (সাবডোমেইন হলে) | আপনার VPS-এর IP | 3600 / default |

- **ডোমেইন Hostinger থেকে কিনলে:** hPanel → **Domains** → ডোমেইন → **DNS / Nameservers** → Add record।
- **`work.10takaschool.com` ব্যবহার করতে চাইলে:** 10takaschool.com যেখান থেকে কেনা (Namecheap, GoDaddy, Hostinger…) সেখানের DNS-এ Name = `work` দিয়ে A record দিন। মূল 10takaschool.com সাইটে কোনো প্রভাব পড়বে না।

DNS ছড়াতে ৫ মিনিট থেকে কয়েক ঘণ্টা লাগতে পারে।

## ধাপ ৩ — এক কমান্ডে সব সেটআপ

1. hPanel → VPS → **Browser terminal** (বা Terminal) খুলুন। (আপনি root হিসেবে ঢুকবেন।)
2. নিচের লাইনটা কপি করে পেস্ট করুন, Enter চাপুন:

```bash
curl -fsSL https://raw.githubusercontent.com/emranislam/profile/main/freelance-app/deploy/setup.sh -o setup.sh && bash setup.sh
```

3. স্ক্রিপ্ট কয়েকটা প্রশ্ন করবে:
   - **Domain** — যেমন `work.10takaschool.com`
   - **Site name** — সাইটের নাম (Enter চাপলে WorkBridge)
   - **Admin email ও password** — এটা দিয়েই আপনি সাইটের অ্যাডমিন হিসেবে লগইন করবেন (পাসওয়ার্ড স্ক্রিনে দেখা যাবে না, এটা স্বাভাবিক)
   - **bKash / Nagad নম্বর** — ইউজাররা এই নম্বরে Send Money করে ওয়ালেটে টাকা যোগ করবে
   - **Platform fee** — প্রতি পেমেন্ট থেকে আপনার কমিশন (Enter = 10%)

৫–১০ মিনিট পর **"Done!"** দেখাবে, সাথে সাইটের ঠিকানা। এটা নিজে থেকেই:
Node.js বসায় → অ্যাপ নামিয়ে বিল্ড করে → সবসময় চালু থাকার ব্যবস্থা করে (সার্ভার রিস্টার্ট হলেও) → nginx ও ফ্রি HTTPS (🔒) বসায় → ফায়ারওয়াল চালু করে → প্রতি রাতে ডেটাবেসের ব্যাকআপ রাখে।

> **"does not point to this server yet"** দেখালে: ধাপ ২-এর DNS এখনো ছড়ায়নি। ১৫–৩০ মিনিট পর স্ক্রিপ্ট যে `certbot …` কমান্ডটা দেখিয়েছে সেটা চালান — HTTPS চালু হয়ে যাবে।

## ধাপ ৪ — চালু হওয়ার পর

1. `https://আপনার-ডোমেইন` খুলুন → **Log in** → অ্যাডমিন ইমেইল/পাসওয়ার্ড → **Admin** পেজ।
2. একটা ক্লায়েন্ট আর একটা ফ্রিল্যান্সার অ্যাকাউন্ট খুলে নিজে একবার পুরো কাজ করে দেখুন (জব পোস্ট → প্রপোজাল → হায়ার → bKash ডিপোজিট → অ্যাডমিন থেকে অনুমোদন → মাইলস্টোন ফান্ড → রিলিজ → উইথড্র)।
3. প্রতিদিন Admin পেজে দেখুন: **Deposits** (bKash-এ আসল টাকা এসেছে কিনা মিলিয়ে Approve), **Withdrawals** (নিজে টাকা পাঠিয়ে Mark paid), **Disputes**।

## দরকারি কমান্ড (Browser terminal-এ)

| কাজ | কমান্ড |
|-----|--------|
| নতুন কোড/ফিচার আপডেট করা | `bash /opt/workbridge/freelance-app/deploy/update.sh` |
| সেটিংস বদলানো (fee, bKash নম্বর, Stripe…) | `nano /etc/workbridge.env` → সেভ (Ctrl+O, Enter, Ctrl+X) → `systemctl restart workbridge` |
| অ্যাপ চলছে কিনা | `systemctl status workbridge` |
| এরর/লগ দেখা | `journalctl -u workbridge -n 100` |
| ব্যাকআপ কোথায় | `ls /var/backups/workbridge` (১৪ দিনের কপি থাকে) |

**ব্যাকআপ পরামর্শ:** মাসে একবার hPanel → VPS → **Snapshots** থেকে snapshot নিন, আর মাঝে মাঝে `/var/backups/workbridge`-এর ফাইল নিজের কম্পিউটারে নামিয়ে রাখুন। এই ফাইলেই সব অ্যাকাউন্ট আর ব্যালান্স।

## কার্ড পেমেন্ট (ঐচ্ছিক, পরে)

Stripe অ্যাকাউন্ট থাকলে `/etc/workbridge.env`-এ `STRIPE_SECRET_KEY` ও `STRIPE_WEBHOOK_SECRET` বসান। Stripe Dashboard → Webhooks-এ ঠিকানা দিন
`https://আপনার-ডোমেইন/api/payments/stripe/webhook` (event: `checkout.session.completed`), তারপর `systemctl restart workbridge`।

## সমস্যা হলে

- **সাইট খুলছে না:** `systemctl status workbridge` আর `journalctl -u workbridge -n 50` চালিয়ে আউটপুট আমাকে পাঠান (পাসওয়ার্ড থাকলে মুছে দিয়ে)।
- **অ্যাডমিন পাসওয়ার্ড ভুলে গেছেন:** `/etc/workbridge.env`-এ `ADMIN_EMAIL` নতুন একটা ইমেইল দিন, নতুন `ADMIN_PASSWORD` দিন, `systemctl restart workbridge` — নতুন অ্যাডমিন তৈরি হবে।
- **স্ক্রিপ্ট আবার চালানো নিরাপদ** — পুরনো সেটিংস আর ডেটা থেকে যায়।
