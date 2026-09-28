/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";

import { cleanup, render, screen } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { KineticTitle } from "./kinetic-title";

describe("kinetic title", () => {
  afterEach(cleanup);

  it("announces the headline once while the animated glyphs stay decorative", () => {
    render(createElement(KineticTitle, { id: "landing-title" }));
    const heading = screen.getByRole("heading", { level: 1, name: "흩어진 하루를, 하나의 흐름으로." });
    expect(heading).toHaveAttribute("id", "landing-title");
    expect(heading.querySelectorAll('[aria-hidden="true"]')).toHaveLength(2);
  });

  it("splits the scattered line into staggered glyphs that keep each word together", () => {
    render(createElement(KineticTitle, { id: "landing-title" }));
    const glyphs = [...screen.getByRole("heading", { level: 1 }).querySelectorAll<HTMLElement>("[style*='--i']")];
    expect(glyphs.map((glyph) => glyph.textContent).join("")).toBe("흩어진하루를,");
    expect(glyphs.map((glyph) => glyph.style.getPropertyValue("--i"))).toEqual(["0", "1", "2", "3", "4", "5", "6"]);
    expect(glyphs[3].parentElement).toBe(glyphs[6].parentElement);
    expect(glyphs[0].parentElement).not.toBe(glyphs[3].parentElement);
  });
});
