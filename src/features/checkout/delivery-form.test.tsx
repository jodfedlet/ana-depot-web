// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fr } from "@/i18n/messages/fr";
import { I18nProvider } from "@/i18n/provider";
import type { HaitiDivisionsDto } from "@/lib/api/dto";
import { emptyAddress, type AddressDraft } from "@/lib/geo/address";
import { haitiDivisionsFixture } from "@/lib/geo/haiti.fixture";
import { DeliveryForm } from "./delivery-form";

const getHaitiDivisions = vi.fn<() => Promise<HaitiDivisionsDto>>();
vi.mock("@/lib/api/public", async (original) => ({ ...(await original<typeof import("@/lib/api/public")>()), getHaitiDivisions: () => getHaitiDivisions() }));

let latest: AddressDraft = emptyAddress;
function Harness({ initial = emptyAddress }: { initial?: AddressDraft }) {
  const [address, setAddress] = useState(initial);
  const change = (next: AddressDraft) => {
    latest = next;
    setAddress(next);
  };
  return <DeliveryForm address={address} errors={{}} onChange={change} zones={[]} contactPhone="+509 3700 0000" />;
}

const show = (initial?: AddressDraft) => {
  latest = initial ?? emptyAddress;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nProvider locale="fr" messages={fr as never}><Harness initial={initial} /></I18nProvider>
    </QueryClientProvider>,
  );
};

const box = (name: string) => screen.getByRole("combobox", { name });
const queryBox = (name: string) => screen.queryByRole("combobox", { name });
/** Opens the list and reads what it offers. */
async function offered(user: ReturnType<typeof userEvent.setup>, name: string): Promise<string[]> {
  await user.click(box(name));
  const list = screen.getByRole("listbox", { name });
  const names = within(list).queryAllByRole("option").map(optionName);
  await user.keyboard("{Escape}");
  return names;
}
async function pick(user: ReturnType<typeof userEvent.setup>, name: string, text: string) {
  await user.click(box(name));
  await user.keyboard("{Control>}a{/Control}");
  await user.type(box(name), text);
  await user.click(within(screen.getByRole("listbox", { name })).getByRole("option", { name: text }));
}
/** What a screen reader announces: the text without decorative parts (the flag). */
const optionName = (o: HTMLElement) => {
  const copy = o.cloneNode(true) as HTMLElement;
  copy.querySelectorAll("[aria-hidden]").forEach((n) => n.remove());
  return copy.textContent ?? "";
};
const communes = (department: string) => haitiDivisionsFixture.departments.find((d) => d.name === department)!.communes;

beforeEach(() => {
  getHaitiDivisions.mockReset();
  getHaitiDivisions.mockResolvedValue(haitiDivisionsFixture);
});
afterEach(() => { latest = emptyAddress; });

describe("country", () => {
  it("is a searchable list of every country, alphabetical, with Haïti in it", async () => {
    const user = userEvent.setup();
    show();
    const all = await offered(user, "Pays");
    expect(all).toHaveLength(249);
    expect(all).toContain("Haïti");
    expect(all[0]).toBe("Afghanistan");
    expect([...all].sort((a, b) => a.localeCompare(b, "fr", { sensitivity: "base" }))).toEqual(all);
    await user.type(box("Pays"), "hai");
    expect(within(screen.getByRole("listbox", { name: "Pays" })).getAllByRole("option").map(optionName)).toContain("Haïti");
    // the code, never the name, is what is kept
    await user.click(screen.getByRole("option", { name: "Haïti" }));
    expect(latest.country).toBe("HT");
  });

  it("asks nothing else until a country is chosen", () => {
    show();
    expect(queryBox("Département")).toBeNull();
    expect(screen.queryByLabelText(/Ville/)).toBeNull();
    expect(getHaitiDivisions).not.toHaveBeenCalled();
  });

  it("can be chosen with the keyboard only", async () => {
    const user = userEvent.setup();
    show();
    box("Pays").focus();
    await user.keyboard("haïti");
    expect(box("Pays").getAttribute("aria-expanded")).toBe("true");
    await user.keyboard("{ArrowDown}{ArrowUp}{Enter}");
    expect(latest.country).toBe("HT");
    expect(box("Pays").getAttribute("aria-expanded")).toBe("false");
    expect((box("Pays") as HTMLInputElement).value).toBe("Haïti");
    // Escape closes and keeps the choice
    await user.keyboard("{ArrowDown}");
    expect(box("Pays").getAttribute("aria-expanded")).toBe("true");
    await user.keyboard("{Escape}");
    expect((box("Pays") as HTMLInputElement).value).toBe("Haïti");
  });
});

describe("Haiti: département → commune → section communale", () => {
  it("shows the Haitian lists once they are loaded, with a loading state meanwhile", async () => {
    let answer: (v: HaitiDivisionsDto) => void = () => {};
    getHaitiDivisions.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const user = userEvent.setup();
    show();
    await pick(user, "Pays", "Haïti");
    expect(screen.getByRole("status", { name: /Chargement des départements/ })).toBeTruthy();
    expect(queryBox("Département")).toBeNull();
    await act(async () => answer(haitiDivisionsFixture));
    expect((await screen.findByRole("combobox", { name: "Département" }) as HTMLInputElement).disabled).toBe(false);
    expect(screen.queryByRole("status", { name: /Chargement/ })).toBeNull();
  });

  it("explains a failed load and retries; no place is invented meanwhile", async () => {
    getHaitiDivisions.mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    show();
    await pick(user, "Pays", "Haïti");
    expect(await screen.findByText(/n'a pas pu être chargée/)).toBeTruthy();
    expect(queryBox("Département")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Réessayer" }));
    expect((await screen.findByRole("combobox", { name: "Département" }) as HTMLInputElement).disabled).toBe(false);
    expect(getHaitiDivisions).toHaveBeenCalledTimes(2);
  });

  it("keeps the commune list closed until a department is chosen, and the section list until a commune is", async () => {
    const user = userEvent.setup();
    show({ ...emptyAddress, country: "HT" });
    await screen.findByRole("combobox", { name: "Département" });
    expect((box("Commune") as HTMLInputElement).disabled).toBe(true);
    expect(box("Commune").getAttribute("placeholder")).toBe("Choisissez d'abord un département");
    expect((box("Section communale") as HTMLInputElement).disabled).toBe(true);
    await pick(user, "Département", "Nord");
    expect((box("Commune") as HTMLInputElement).disabled).toBe(false);
    expect((box("Section communale") as HTMLInputElement).disabled).toBe(true);
    await pick(user, "Commune", "Cap-Haïtien");
    expect((box("Section communale") as HTMLInputElement).disabled).toBe(false);
  });

  it("lists all ten departments alphabetically", async () => {
    const user = userEvent.setup();
    show({ ...emptyAddress, country: "HT" });
    await screen.findByRole("combobox", { name: "Département" });
    expect(await offered(user, "Département")).toEqual(["Artibonite", "Centre", "Grande'Anse", "Nippes", "Nord", "Nord-Est", "Nord-Ouest", "Ouest", "Sud", "Sud-Est"]);
  });

  // The mandatory regression scenario.
  it("REGRESSION: Gonaïves is not offered in Ouest, is offered in Artibonite, and then only its own sections are listed", async () => {
    const user = userEvent.setup();
    show();
    // 1. Haïti
    await pick(user, "Pays", "Haïti");
    await screen.findByRole("combobox", { name: "Département" });
    // 2. Ouest
    await pick(user, "Département", "Ouest");
    // 3. Gonaïves is NOT available
    const ouest = await offered(user, "Commune");
    expect(ouest).not.toContain("Gonaïves");
    expect(ouest).toEqual(expect.arrayContaining(["Port-au-Prince", "Carrefour", "Delmas", "Pétion-Ville", "Tabarre"]));
    expect(ouest).toHaveLength(communes("Ouest").length);
    await user.type(box("Commune"), "gonaives");
    expect(within(screen.getByRole("listbox", { name: "Commune" })).queryAllByRole("option")).toHaveLength(0);
    expect(screen.getByText("Aucun résultat.")).toBeTruthy();
    await user.keyboard("{Escape}");
    // 4. Artibonite
    await pick(user, "Département", "Artibonite");
    // 5. Gonaïves IS available
    const artibonite = await offered(user, "Commune");
    expect(artibonite).toContain("Gonaïves");
    expect(artibonite).toHaveLength(communes("Artibonite").length);
    // 6. Gonaïves (found without its accent)
    await user.click(box("Commune"));
    await user.type(box("Commune"), "gonaives");
    await user.click(screen.getByRole("option", { name: "Gonaïves" }));
    const gonaives = communes("Artibonite").find((c) => c.name === "Gonaïves")!;
    expect(latest).toMatchObject({ country: "HT", departmentId: "HT05", communeId: gonaives.id });
    // 7. only its communal sections
    const sections = await offered(user, "Section communale");
    expect(sections).toEqual(gonaives.sections.map((s) => s.name));
    const others = haitiDivisionsFixture.departments.flatMap((d) => d.communes).filter((c) => c.id !== gonaives.id).flatMap((c) => c.sections.map((s) => s.name));
    expect(sections.filter((s) => others.includes(s) && !gonaives.sections.some((g) => g.name === s))).toEqual([]);
  });

  it("clears the commune and section when the department changes, and the section when the commune changes", async () => {
    const user = userEvent.setup();
    show({ ...emptyAddress, country: "HT" });
    await screen.findByRole("combobox", { name: "Département" });
    await pick(user, "Département", "Artibonite");
    await pick(user, "Commune", "Gonaïves");
    const first = communes("Artibonite").find((c) => c.name === "Gonaïves")!.sections[0];
    await pick(user, "Section communale", first.name);
    expect(latest.sectionId).toBe(first.id);

    await pick(user, "Commune", "Saint-Marc");
    expect(latest.sectionId).toBe("");
    expect((box("Section communale") as HTMLInputElement).value).toBe("");

    await pick(user, "Département", "Ouest");
    expect(latest).toMatchObject({ departmentId: "HT01", communeId: "", sectionId: "" });
    expect((box("Commune") as HTMLInputElement).value).toBe("");
    expect((box("Section communale") as HTMLInputElement).disabled).toBe(true);
  });

  it("clears every place when the country changes", async () => {
    const user = userEvent.setup();
    show({ ...emptyAddress, country: "HT" });
    await screen.findByRole("combobox", { name: "Département" });
    await pick(user, "Département", "Artibonite");
    await pick(user, "Commune", "Gonaïves");
    await user.type(screen.getByLabelText(/Localité/), "Raboteau");
    await pick(user, "Pays", "France");
    expect(latest).toMatchObject({ country: "FR", departmentId: "", communeId: "", sectionId: "", locality: "" });
    await pick(user, "Pays", "Haïti");
    expect((box("Département") as HTMLInputElement).value).toBe("");
    expect((box("Commune") as HTMLInputElement).disabled).toBe(true);
  });

  it("asks for the neighbourhood and street once the commune is chosen, marking what is required", async () => {
    const user = userEvent.setup();
    show({ ...emptyAddress, country: "HT" });
    await screen.findByRole("combobox", { name: "Département" });
    expect(screen.queryByLabelText(/Adresse \/ Rue/)).toBeNull();
    await pick(user, "Département", "Ouest");
    await pick(user, "Commune", "Delmas");
    expect(screen.getByLabelText(/Localité \/ Quartier/).getAttribute("aria-required")).toBe("true");
    expect(screen.getByLabelText(/Adresse \/ Rue/).getAttribute("aria-required")).toBe("true");
    expect(screen.getByLabelText(/Repère/).getAttribute("aria-required")).toBeNull();
    expect(box("Département").getAttribute("aria-required")).toBe("true");
    expect(box("Section communale").getAttribute("aria-required")).toBeNull();
    expect(screen.getByText("Les champs marqués d'un * sont obligatoires.")).toBeTruthy();
    // no Haitian-only field is asked for a postal address abroad, and the reverse
    expect(screen.queryByLabelText(/Code postal/)).toBeNull();
    expect(screen.queryByLabelText(/Appartement/)).toBeNull();
  });
});

describe("another country: the address is typed", () => {
  it("shows the flexible form and never the Haitian lists", async () => {
    const user = userEvent.setup();
    show();
    await pick(user, "Pays", "Canada");
    expect(queryBox("Département")).toBeNull();
    expect(queryBox("Commune")).toBeNull();
    expect(screen.getByLabelText(/^Ville/).getAttribute("aria-required")).toBe("true");
    for (const optional of [/État \/ Province \/ Région/, /District \/ Quartier/, /Code postal/, /Appartement, unité, bâtiment/, /Repère/, /Instructions de livraison/, /Téléphone pour la livraison/]) {
      expect(screen.getByLabelText(optional).getAttribute("aria-required")).toBeNull();
    }
    expect(screen.getByLabelText(/Adresse \/ Rue/).getAttribute("aria-required")).toBe("true");
    await user.type(screen.getByLabelText(/^Ville/), "Montréal");
    await user.type(screen.getByLabelText(/Code postal/), "H2T 1S1");
    expect(latest).toMatchObject({ country: "CA", city: "Montréal", postalCode: "H2T 1S1", departmentId: "", communeId: "" });
    expect(getHaitiDivisions).not.toHaveBeenCalled();
  });
});

describe("small screens", () => {
  it("stacks the fields in one column by default and only uses two from the small breakpoint", async () => {
    show({ ...emptyAddress, country: "HT" });
    await screen.findByRole("combobox", { name: "Département" });
    const grid = screen.getByTestId("delivery-form").querySelector(".grid")!;
    expect(grid.className).toMatch(/(^|\s)grid(\s|$)/);
    expect(grid.className).toMatch(/sm:grid-cols-2/);
    expect(grid.className).not.toMatch(/(^|\s)grid-cols-2/);
    // the lists stay inside the field's width and scroll instead of covering the page
    const list = document.getElementById(box("Pays").getAttribute("aria-controls")!)!;
    expect(list.getAttribute("role")).toBe("listbox");
    expect(list.className).toMatch(/w-full/);
    expect(list.className).toMatch(/max-h-72/);
    expect(list.className).toMatch(/overflow-auto/);
  });
});
