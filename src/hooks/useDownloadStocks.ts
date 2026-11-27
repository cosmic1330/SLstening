import { info, warn } from "@tauri-apps/plugin-log";
import { sendNotification } from "@tauri-apps/plugin-notification";
import { load } from "cheerio";
import { useCallback, useState } from "react";
import { tauriFetcher, TauriFetcherType } from "../api/http_cache";
import useStocksStore from "../store/Stock.store";
import { StockStoreType } from "../types";
import { reportHandledError } from "../diagnostics";

enum QueryStockType {
  TWSE = 2,
  OTC = 4,
}

export default function useDownloadStocks() {
  const { update_menu } = useStocksStore();
  const [disable, setDisable] = useState(false);
  const [failed, setFailed] = useState(false);

  const queryStocks = useCallback(async (type: QueryStockType) => {
    const data: StockStoreType[] = [];
    try {
      const url = `https://isin.twse.com.tw/isin/C_public.jsp?strMode=${type}`;
      const arrayBuffer = (await tauriFetcher(
        url,
        TauriFetcherType.ArrayBuffer
      )) as ArrayBuffer;

      // 使用 TextDecoder轉換編碼big5->utf-8
      const decoder = new TextDecoder("big5");
      const decodedText = decoder.decode(arrayBuffer);
      const $ = load(decodedText);

      const rows = $("tbody tr").toArray();
      const thirdRowToEnd = rows.slice(2);

      for (let i = 0; i < thirdRowToEnd.length; i++) {
        const row = thirdRowToEnd[i];
        const firstTd = $(row).find("td").eq(0).text(); // 第一個<td>
        const [id, name] = firstTd.split("　");

        // id必須是四位數字且第一位不是0且第一位不是0
        if (id.length !== 4 && !/^\d+$/.test(id) || id[0] === "0") {
          warn(`Invalid ID: ${id} ${name}`);
          continue;
        }
        const type = $(row).find("td").eq(3).text(); // 第四個<td>
        const group = $(row).find("td").eq(4).text(); // 第五個<td>
        if (id.length === 4) {
          data.push({ id, name, type, group });
        } else {
          info(`Invalid ID length: ${id} ${name}`);
        }
      }
    } catch (e) {
      reportHandledError("stock_catalog_fetch", e, "STOCK_CATALOG_FETCH_FAILED");
    }
    return data;
  }, []);

  const handleDownloadMenu = useCallback(async () => {
    try {
      setDisable(true);
      setFailed(false);
      const TWSE_data = await queryStocks(QueryStockType.TWSE);
      const OTC_data = await queryStocks(QueryStockType.OTC);
      if (!TWSE_data.length || !OTC_data.length) {
        setFailed(true);
        return;
      }
      TWSE_data.push(...OTC_data);
      await update_menu(TWSE_data);
      sendNotification({ title: "Menu", body: "Update Success!" });
    } catch (e) {
      setFailed(true);
      reportHandledError("stock_catalog_update", e, "STOCK_CATALOG_UPDATE_FAILED");
    } finally {
      setDisable(false);
    }
  }, []);

  return { handleDownloadMenu, disable, failed };
}
