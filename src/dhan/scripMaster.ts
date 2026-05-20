import axios from "axios";
import { parse } from "csv-parse/sync";

const SCRIP_MASTER_URL = "https://images.dhan.co/api-data/api-scrip-master.csv";

export interface ScripRow {
  SEM_SMST_SECURITY_ID: string;
  SEM_EXM_EXCH_ID: string;
  SEM_SEGMENT: string;
  SEM_INSTRUMENT_NAME: string;
  SEM_TRADING_SYMBOL: string;
  SEM_OPTION_TYPE: string;
  SEM_STRIKE_PRICE: string;
  SEM_EXPIRY_DATE: string;
  SEM_LOT_UNITS: string;
  SM_SYMBOL_NAME: string;
}

let cache: ScripRow[] | null = null;

export async function loadScripMaster(force = false): Promise<ScripRow[]> {
  if (cache && !force) return cache;
  const res = await axios.get<string>(SCRIP_MASTER_URL, { responseType: "text" });
  const rows = parse(res.data, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
  }) as ScripRow[];
  cache = rows;
  return rows;
}

export interface ResolvedContract {
  securityId: string;
  tradingSymbol: string;
  strike: number;
  expiry: string;
  lotSize: number;
}

function isFutureExpiry(expiry: string, today: Date): boolean {
  const d = new Date(expiry);
  return !isNaN(d.getTime()) && d.getTime() >= today.getTime();
}

export function filterNiftyCEs(rows: ScripRow[], underlying: string): ScripRow[] {
  const target = underlying.toUpperCase();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return rows.filter(
    (r) =>
      (r.SM_SYMBOL_NAME ?? "").toUpperCase() === target &&
      r.SEM_INSTRUMENT_NAME === "OPTIDX" &&
      r.SEM_OPTION_TYPE === "CE" &&
      !isNaN(parseFloat(r.SEM_STRIKE_PRICE)) &&
      isFutureExpiry(r.SEM_EXPIRY_DATE, today)
  );
}

export async function findNearestCE(
  underlying: string,
  spotPrice: number,
  _strikeStep: number
): Promise<ResolvedContract> {
  const rows = await loadScripMaster();
  const ces = filterNiftyCEs(rows, underlying);
  if (ces.length === 0) {
    throw new Error(
      `No ${underlying} CE contracts with future expiry found in scrip master`
    );
  }

  const soonestExpiry = ces.reduce((a, b) =>
    new Date(a.SEM_EXPIRY_DATE).getTime() < new Date(b.SEM_EXPIRY_DATE).getTime() ? a : b
  ).SEM_EXPIRY_DATE;

  const sameExpiry = ces.filter((r) => r.SEM_EXPIRY_DATE === soonestExpiry);
  const nearest = sameExpiry.reduce((best, cur) => {
    const bestDist = Math.abs(parseFloat(best.SEM_STRIKE_PRICE) - spotPrice);
    const curDist = Math.abs(parseFloat(cur.SEM_STRIKE_PRICE) - spotPrice);
    return curDist < bestDist ? cur : best;
  });

  return {
    securityId: nearest.SEM_SMST_SECURITY_ID,
    tradingSymbol: nearest.SEM_TRADING_SYMBOL,
    strike: parseFloat(nearest.SEM_STRIKE_PRICE),
    expiry: nearest.SEM_EXPIRY_DATE,
    lotSize: parseInt(nearest.SEM_LOT_UNITS, 10),
  };
}
