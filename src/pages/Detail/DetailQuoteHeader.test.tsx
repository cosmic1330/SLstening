/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import i18n from "../../i18n";
import DetailQuoteHeader from "./DetailQuoteHeader";

describe("DetailQuoteHeader", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
  });

  it("labels the closing price and change from the previous bar", () => {
    render(
      <DetailQuoteHeader
        name="TSMC"
        symbol="2330"
        latest={{ t: Date.UTC(2026, 10, 26, 17) / 1000, c: 1065 }}
        previousClose={1050}
        intraday
      />,
    );

    expect(screen.getByRole("heading", { name: "TSMC", level: 1 })).toBeTruthy();
    expect(screen.getByText("2330")).toBeTruthy();
    expect(screen.getByText("Latest bar close", { exact: false })).toBeTruthy();
    expect(screen.getByText("1,065")).toBeTruthy();
    expect(screen.getByTitle("Compared with the previous bar").textContent).toBe("+1.43%");
    expect(screen.getByText(/Nov 27, 2026.*01:00/).getAttribute("datetime")).toBe("2026-11-26T17:00:00.000Z");
  });

  it("shows the symbol and an unavailable price while the chart data loads", () => {
    render(<DetailQuoteHeader symbol="2330" intraday={false} />);

    expect(screen.getByRole("heading", { name: "2330" })).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
    expect(screen.queryByTitle("Compared with the previous bar")).toBeNull();
  });
});
