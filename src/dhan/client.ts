import axios, { AxiosInstance } from "axios";
import { config } from "../config.js";

const http: AxiosInstance = axios.create({
  baseURL: config.dhan.baseUrl,
  headers: {
    "access-token": config.dhan.accessToken,
    "client-id": config.dhan.clientId,
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  timeout: 8000,
});

const NIFTY_INDEX_SECURITY_ID = 13;

export async function getNiftySpotLtp(): Promise<number> {
  const res = await http.post("/v2/marketfeed/ltp", {
    IDX_I: [NIFTY_INDEX_SECURITY_ID],
  });
  const ltp = res.data?.data?.IDX_I?.[String(NIFTY_INDEX_SECURITY_ID)]?.last_price;
  if (typeof ltp !== "number") {
    throw new Error(`Unexpected LTP response: ${JSON.stringify(res.data)}`);
  }
  return ltp;
}

export interface PlaceOrderParams {
  securityId: string;
  quantity: number;
  productType: string;
}

export async function placeMarketBuyOrder(params: PlaceOrderParams) {
  const body = {
    dhanClientId: config.dhan.clientId,
    transactionType: "BUY",
    exchangeSegment: "NSE_FNO",
    productType: params.productType,
    orderType: "MARKET",
    validity: "DAY",
    securityId: params.securityId,
    quantity: params.quantity,
    disclosedQuantity: 0,
    price: 0,
    triggerPrice: 0,
    afterMarketOrder: false,
  };

  if (config.dryRun) {
    return { dryRun: true, wouldSend: body };
  }

  const res = await http.post("/v2/orders", body);
  return res.data;
}
