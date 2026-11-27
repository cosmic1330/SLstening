/** @vitest-environment jsdom */
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import i18n from "../../../i18n";
import VolumeRatio from "./VolumeRatio";

it.each([
  ["zh-TW", 60, "量縮"],
  ["zh-TW", 100, "常態"],
  ["zh-TW", 300, "放量"],
  ["en", 180, "Elevated"],
])("shows the volume interpretation without a multiplier for %s and an estimate of %s", async (language, estimated, status) => {
  await i18n.changeLanguage(language);
  render(<VolumeRatio estimatedVolume={estimated} avgDaysVolume={100} />);

  const metric = screen.getByRole("button", { name: new RegExp(status) });
  expect(metric.textContent).toContain(status);
  expect(metric.textContent).not.toMatch(/\d|×/);
  expect(screen.queryByRole("tooltip")).toBeNull();
});

it("explains the 10-day baseline in the detail tooltip", async () => {
  await i18n.changeLanguage("zh-TW");
  render(<VolumeRatio estimatedVolume={100} avgDaysVolume={100} />);

  fireEvent.mouseOver(screen.getByRole("button", { name: /預估量／十日均量/ }));
  const tooltip = await screen.findByRole("tooltip");
  expect(tooltip.textContent).toContain("前十個交易日的平均成交量");
  expect(tooltip.textContent).not.toContain("×");
});
