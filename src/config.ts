import "dotenv/config";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required env: ${name}`);
  return v;
}

export const config = {
  port: parseInt(process.env.PORT ?? "3000", 10),
  webhookSecret: process.env.WEBHOOK_SECRET ?? "",
  dryRun: (process.env.DRY_RUN ?? "true").toLowerCase() === "true",
  dhan: {
    clientId: req("DHAN_CLIENT_ID"),
    accessToken: req("DHAN_ACCESS_TOKEN"),
    baseUrl: process.env.DHAN_BASE_URL ?? "https://api.dhan.co",
  },
  trading: {
    underlying: process.env.UNDERLYING ?? "NIFTY",
    strikeStep: parseInt(process.env.STRIKE_STEP ?? "50", 10),
    lots: parseInt(process.env.LOTS ?? "1", 10),
    productType: process.env.PRODUCT_TYPE ?? "INTRADAY",
  },
};
