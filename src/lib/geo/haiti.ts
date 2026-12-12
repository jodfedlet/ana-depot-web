/**
 * Haiti's administrative hierarchy as the API serves it (`GET /store/geo/haiti`, from the dataset the API ships): departments → communes → communal sections, with the
 * dataset's identifiers and spellings. Relationships are followed by identifier only; a name is never a key. Nothing here is invented or completed by hand.
 */
export interface HaitiSection { id: string; name: string }
export interface HaitiCommune { id: string; name: string; sections: HaitiSection[] }
export interface HaitiDepartment { id: string; name: string; communes: HaitiCommune[] }
export interface HaitiDivisions {
  departments: HaitiDepartment[];
  source: { name: string; url: string; license: string; attribution: string; revision: string; retrieved: string };
}

const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
const byName = <T extends { name: string }>(a: T, b: T) => collator.compare(a.name, b.name);

/** Departments alphabetically. */
export const departmentsOf = (d: HaitiDivisions | undefined): HaitiDepartment[] => (d ? [...d.departments].sort(byName) : []);

export const findDepartment = (d: HaitiDivisions | undefined, id: string): HaitiDepartment | undefined => d?.departments.find((x) => x.id === id);

/** ONLY the communes of this department, alphabetically (none without a department). */
export const communesOf = (d: HaitiDivisions | undefined, departmentId: string): HaitiCommune[] =>
  [...(findDepartment(d, departmentId)?.communes ?? [])].sort(byName);

export function findCommune(d: HaitiDivisions | undefined, departmentId: string, communeId: string): HaitiCommune | undefined {
  return findDepartment(d, departmentId)?.communes.find((c) => c.id === communeId);
}

/** ONLY the communal sections of this commune of this department, in the dataset's order (1re, 2e, … section). */
export const sectionsOf = (d: HaitiDivisions | undefined, departmentId: string, communeId: string): HaitiSection[] =>
  findCommune(d, departmentId, communeId)?.sections ?? [];

/** Accent- and case-insensitive text for searching ("gonaives" finds "Gonaïves"). */
export const searchKey = (s: string): string => s.normalize("NFD").replace(/\p{M}+/gu, "").toLocaleLowerCase("fr").replace(/[^a-z0-9]+/g, " ").trim();
