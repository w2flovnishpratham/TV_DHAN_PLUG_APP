import express, { Request, Response } from "express";
import { z } from "zod";
import { config } from "./config.js";
import { getNiftySpotLtp, placeMarketBuyOrder } from "./dhan/client.js";
import { filterNiftyCEs, findNearestCE, loadScripMaster } from "./dhan/scripMaster.js";

const app = express();
app.use(express.json());

const SignalSchema = z.object({
  action: z.literal("BUY_CALL"),
  secret: z.string().optional(),
  ticker: z.string().optional(),
});

app.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true, dryRun: config.dryRun });
});

app.get("/debug/nifty", async (_req: Request, res: Response) => {
  try {
    const rows = await loadScripMaster();
    const ces = filterNiftyCEs(rows, config.trading.underlying);
    const byExpiry = new Map<string, number[]>();
    for (const r of ces) {
      const strikes = byExpiry.get(r.SEM_EXPIRY_DATE) ?? [];
      strikes.push(parseFloat(r.SEM_STRIKE_PRICE));
      byExpiry.set(r.SEM_EXPIRY_DATE, strikes);
    }
    const summary = [...byExpiry.entries()]
      .sort(([a], [b]) => new Date(a).getTime() - new Date(b).getTime())
      .slice(0, 5)
      .map(([expiry, strikes]) => {
        const sorted = [...strikes].sort((a, b) => a - b);
        return {
          expiry,
          strikeCount: sorted.length,
          minStrike: sorted[0],
          maxStrike: sorted[sorted.length - 1],
          sampleStrikes: sorted.slice(0, 3).concat(sorted.slice(-3)),
        };
      });
    res.json({
      underlying: config.trading.underlying,
      totalCERows: ces.length,
      nextExpiries: summary,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/webhook/tradingview", async (req: Request, res: Response) => {
  const startedAt = Date.now();
  let parsed: z.infer<typeof SignalSchema>;
  try {
    parsed = SignalSchema.parse(req.body);
  } catch (err) {
    return res.status(400).json({ error: "Invalid signal payload", details: String(err) });
  }

  if (config.webhookSecret && parsed.secret !== config.webhookSecret) {
    return res.status(401).json({ error: "Invalid webhook secret" });
  }

  console.log(`[signal] ${parsed.action} received at ${new Date().toISOString()}`);

  try {
    const spot = await getNiftySpotLtp();
    console.log(`[spot] ${config.trading.underlying} LTP = ${spot}`);

    const contract = await findNearestCE(
      config.trading.underlying,
      spot,
      config.trading.strikeStep
    );
    console.log(
      `[contract] ${contract.tradingSymbol} (id=${contract.securityId}, strike=${contract.strike}, expiry=${contract.expiry}, lot=${contract.lotSize})`
    );

    const quantity = contract.lotSize * config.trading.lots;
    const order = await placeMarketBuyOrder({
      securityId: contract.securityId,
      quantity,
      productType: config.trading.productType,
    });
    console.log(`[order] ${JSON.stringify(order)}`);

    res.json({
      ok: true,
      elapsedMs: Date.now() - startedAt,
      spot,
      contract,
      quantity,
      dryRun: config.dryRun,
      order,
    });
  } catch (err: any) {
    const upstream = err.response?.data;
    const status = err.response?.status ?? 502;
    console.error(`[error] ${err.message}`, upstream ?? "");
    res.status(status).json({
      error: err.message,
      upstream,
    });
  }
});

app.listen(config.port, async () => {
  console.log(
    `Webhook portal listening on :${config.port} (dryRun=${config.dryRun})`
  );
  try {
    const rows = await loadScripMaster();
    console.log(`Scrip master loaded: ${rows.length} rows`);
  } catch (err) {
    console.error("Failed to preload scrip master:", err);
  }
});
