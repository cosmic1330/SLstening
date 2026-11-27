/** @vitest-environment jsdom */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import StockCardHeader from "./StockCardHeader";

describe("StockCardHeader", () => {
  it("keeps the stock identity visible and formats quotes with excessive precision", () => {
    render(
      <StockCardHeader
        id="2330"
        type="上市"
        name="台積電"
        lastPrice={1234.456789}
        percent={1.252345}
        priceUnit="TWD"
        actions={null}
      />,
    );

    expect(screen.getByRole("heading", { name: "台積電" })).toBeTruthy();
    expect(screen.getByText("2330 · 上市")).toBeTruthy();
    expect(screen.getByText("1,234.4568")).toBeTruthy();
    expect(screen.getByText("TWD")).toBeTruthy();
    expect(screen.getByText("+1.25%")).toBeTruthy();
  });
});
