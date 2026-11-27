/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import i18n from "../../../i18n";
import MovingAverageMetric from "./MovingAverageMetric";

it("shows the deduction details from the metric's tooltip trigger", async () => {
  await i18n.changeLanguage("en");
  render(
    <MovingAverageMetric
      period={5}
      lastPrice={1065}
      ma={1045.2}
      deductionValue={1010}
      tomorrowDeductionValue={1008}
      deductionTime="2026-11-23"
      tomorrowDeductionTime="2026-11-24"
    />,
  );

  fireEvent.mouseOver(screen.getByRole("button", { name: /MA5.*Positive signal/ }));
  const tooltip = await screen.findByRole("tooltip");
  expect(tooltip.textContent).toContain("2026-11-23");
  expect(tooltip.textContent).toContain("2026-11-24");
  expect(tooltip.textContent).toContain("Next roll-off price");
});
