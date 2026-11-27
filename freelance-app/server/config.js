// All settings come from environment variables (see .env.example).
export function loadConfig(env = process.env) {
  return {
    siteName: env.SITE_NAME || 'WorkBridge',
    baseUrl: (env.BASE_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, ''),
    feePercent: Number(env.PLATFORM_FEE_PERCENT ?? 10),
    minWithdrawalCents: Math.round(Number(env.MIN_WITHDRAWAL ?? 10) * 100),
    // Demo deposits add money instantly with no real payment — for testing only. Off when NODE_ENV=production unless forced.
    demoPayments: env.DEMO_PAYMENTS ? env.DEMO_PAYMENTS === 'true' : env.NODE_ENV !== 'production',
    stripeSecretKey: env.STRIPE_SECRET_KEY || '',
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
    // "Send money" accounts shown to users for manual deposits (bKash, Nagad, bank...). Format: "bKash:01XXXXXXXXX;Nagad:01XXXXXXXXX"
    manualAccounts: (env.MANUAL_PAYMENT_ACCOUNTS || '')
      .split(';').map((s) => s.trim()).filter(Boolean)
      .map((s) => { const i = s.indexOf(':'); return { method: s.slice(0, i).trim(), account: s.slice(i + 1).trim() }; })
      .filter((a) => a.method && a.account),
    adminEmail: env.ADMIN_EMAIL || '',
    adminPassword: env.ADMIN_PASSWORD || '',
    secureCookies: env.NODE_ENV === 'production',
    // Backups (see server/backup.js)
    backupPassword: env.BACKUP_PASSWORD || '',
    backupDir: env.BACKUP_DIR || '',
    backupKeep: Number(env.BACKUP_KEEP || 14),
    backupHourUtc: Number(env.BACKUP_HOUR_UTC ?? 21), // 21:00 UTC = 3 AM in Bangladesh
    smtp: {
      host: env.SMTP_HOST || '',
      port: Number(env.SMTP_PORT || 465),
      user: env.SMTP_USER || '',
      password: env.SMTP_PASSWORD || '',
      from: env.SMTP_FROM || '',
      to: env.BACKUP_EMAIL_TO || '',
    },
  };
}
