// Extra Nitro settings that @lovable.dev/vite-tanstack-config doesn't expose.
// Vercel Cron: the daily payment-reminder run (04:00 UTC = 09:30 India time). Vercel calls the path
// with "Authorization: Bearer $CRON_SECRET"; the route refuses anything else.
export default {
  vercel: {
    config: {
      crons: [{ path: "/api/cron/payment-reminders", schedule: "0 4 * * *" }],
    },
  },
};
