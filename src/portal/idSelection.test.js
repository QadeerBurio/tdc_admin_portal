import { formatIds, universityOptions, matchesUniversity, NO_UNIVERSITY, cityOptions, matchesCity } from "./idSelection";

test("formatIds: ids:<a,b,c>, order kept, duplicates and blanks dropped", () => {
  expect(formatIds(["a", "b", "a", "", null, " c "])).toBe("ids:a,b,c");
  expect(formatIds([])).toBe("ids:");
});

test("universityOptions: by name with counts, students without one last", () => {
  const users = [
    { university: { _id: "u2", name: "SZABIST" } },
    { university: { _id: "u1", name: "IBA Karachi" } },
    { university: { _id: "u2", name: "SZABIST" } },
    { university: null },
  ];
  expect(universityOptions(users)).toEqual([
    { value: "u1", label: "IBA Karachi", count: 1 },
    { value: "u2", label: "SZABIST", count: 2 },
    { value: NO_UNIVERSITY, label: "no university", count: 1 },
  ]);
});

test("matchesUniversity", () => {
  const a = { university: { _id: "u1" } };
  const none = { university: null };
  expect(matchesUniversity(a, "all")).toBe(true);
  expect(matchesUniversity(a, "u1")).toBe(true);
  expect(matchesUniversity(a, "u2")).toBe(false);
  expect(matchesUniversity(none, NO_UNIVERSITY)).toBe(true);
  expect(matchesUniversity(a, NO_UNIVERSITY)).toBe(false);
});

test("city filters group saved cities by case and whitespace, and include missing cities", () => {
  const students = [{ city: "Karachi" }, { city: " karachi " }, { city: "Lahore" }, {}];
  const options = cityOptions(students);
  expect(options.map(({ label, count }) => [label, count])).toEqual([["Karachi", 2], ["Lahore", 1], ["No city set", 1]]);
  expect(students.filter((u) => matchesCity(u, options[0].value))).toEqual(students.slice(0, 2));
  expect(students.filter((u) => matchesCity(u, options[2].value))).toEqual([students[3]]);
});

test("students with a saved university name can be filtered without a directory ID", () => {
  const student = { universityName: " Example University " };
  const [option] = universityOptions([student]);
  expect(option.label).toBe("Example University");
  expect(matchesUniversity(student, option.value)).toBe(true);
  expect(matchesUniversity(student, NO_UNIVERSITY)).toBe(false);
});
