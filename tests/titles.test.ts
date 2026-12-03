import { describe, expect, it } from "vitest";
import { isRelevantFederalTitle, isRelevantTitle } from "@/lib/titles";

describe("isRelevantTitle", () => {
  it.each([
    ["Senior Frontend Engineer", true],
    ["Full-Stack Developer (React/Node)", true],
    ["Front End Developer", true],
    ["Fullstack Software Engineer", true],
    ["UI Engineer", true],
    ["React Developer", true],
    ["Web Developer", true],
    ["Software Engineer, Frontend", true],
    ["Software Engineer - Web Platform", true],
    ["Design Engineer", false],
    ["UI Designer", false],
    ["UX/UI Designer & Engineer", true],
    ["Engineering Manager, Frontend", false],
    ["Staff iOS Engineer", false],
    ["Product Designer", false],
    ["Frontend Engineering Intern", false],
    ["Director of Web Engineering", false],
    ["Principal Frontend Engineer", false],
    ["Android Engineer", false],
    ["Backend Engineer (Go)", false],
    ["QA Engineer, Web", false],
    ["Head of Frontend", false],
    ["Software Engineer", false],
    ["Vue Developer", true],
    ["Senior Vue.js Engineer", true],
    ["Software Engineer (Vue/Nuxt)", true],
  ] as const)("%s → %s", (title, expected) => {
    expect(isRelevantTitle(title)).toBe(expected);
  });
});

describe("isRelevantFederalTitle", () => {
  it.each([
    ["IT Specialist (APPSW)", true],
    ["IT Specialist (APPSW/SYSANALYSIS)", true],
    ["Information Technology Specialist (APPSW)", true],
    ["IT Specialist (INFOSEC)", false],
    ["Supervisory IT Specialist (APPSW)", false],
    ["Front End Developer", true],
    ["IT Program Manager", false],
  ])("%s → %s", (title, expected) => {
    expect(isRelevantFederalTitle(title)).toBe(expected);
  });

  it("leaves APPSW titles out of the ordinary filter", () => {
    expect(isRelevantTitle("IT Specialist (APPSW)")).toBe(false);
  });
});
