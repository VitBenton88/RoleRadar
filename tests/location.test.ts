import { describe, expect, it } from "vitest";
import { classifyJobLocation, classifyLocation } from "@/lib/location";

describe("classifyLocation", () => {
  it.each([
    // from the plan
    ["Remote - US", undefined, "remote_us"],
    ["Remote (EMEA)", undefined, "reject"],
    ["Fort Lauderdale, FL (Hybrid)", undefined, "south_florida"],
    ["Orlando, FL", undefined, "reject"],
    ["New York, NY; Remote - US", undefined, "remote_us"],
    ["Toronto or Miami, FL", undefined, "south_florida"],
    ["Remote", undefined, "unknown"], // remote, but where? the LLM decides
    ["Remote, Canada", undefined, "reject"],
    ["Boca Raton, Florida", undefined, "south_florida"],
    ["United States", true, "remote_us"],
    ["", undefined, "unknown"],
    // extra real-world shapes
    ["Remote - US or Canada", undefined, "remote_us"],
    ["Remote (USA)", undefined, "remote_us"],
    ["Anywhere in the United States", undefined, "remote_us"],
    ["Remote - LATAM", undefined, "reject"],
    ["Remote, Europe", undefined, "reject"],
    ["San Francisco, CA", undefined, "reject"],
    ["Ft. Lauderdale, FL", undefined, "south_florida"],
    ["Miami", undefined, "south_florida"],
    ["West Palm Beach, FL - Hybrid", undefined, "south_florida"],
    ["Broward County, Florida", undefined, "south_florida"],
    ["Hybrid - Doral, FL", undefined, "south_florida"],
    ["Miami, FL | Remote (UK)", undefined, "south_florida"],
    ["United States", undefined, "unknown"],
    ["Multiple Locations", undefined, "unknown"],
    ["London, UK", true, "reject"],
    ["Remote - India", undefined, "reject"],
    ["North America", true, "remote_us"],
    ["", true, "unknown"],
    // live HN shapes: a bare work-mode part modifies the place parts, it is not a place itself
    ["Utrecht, The Netherlands; HYBRID", undefined, "reject"],
    ["Berlin, Germany; REMOTE (CET)", undefined, "reject"],
    ["New York, NY; HYBRID (2 days/week in office)", undefined, "reject"],
    ["New York, NY; REMOTE", undefined, "remote_us"],
    ["Miami, FL; ONSITE", undefined, "south_florida"],
    ["REMOTE (CET)", undefined, "reject"],
    ["REMOTE (US, Canada)", undefined, "remote_us"],
    // live Greenhouse shapes: an onsite place outside the tri-county area is a reject
    ["Dublin", undefined, "reject"],
    ["Mountain View, California", undefined, "reject"],
    ["Tokyo, Japan", undefined, "reject"],
    ["Riyadh, Saudi Arabia", undefined, "reject"],
    ["New York, New York, United States; San Francisco, California, United States", undefined, "reject"],
    ["San Francisco, CA • New York, NY • United States", undefined, "unknown"], // bare US tag kept; LLM decides
    ["N/A", undefined, "unknown"],
    ["United States (Remote)", undefined, "remote_us"],
    ["Remote US", undefined, "remote_us"],
    ["Hybrid", undefined, "unknown"],
    ["Miami, Oklahoma", undefined, "reject"],
    // remote + a place we can't confirm as US → let the LLM decide
    ["Sweden (Remote)", undefined, "reject"],
    ["Lisbon (Remote)", undefined, "unknown"], // a place the rules don't know: LLM decides
    ["Remote - Austin, TX", undefined, "remote_us"],
    ["Remote - Texas", undefined, "remote_us"],
    ["Remote, Fully remote", undefined, "unknown"],
    // remote with no place at all (JSearch's "Anywhere"): often worldwide or nearshore hiring, so the LLM decides
    ["Anywhere", true, "unknown"],
    ["Anywhere", undefined, "unknown"],
    ["Fully remote", undefined, "unknown"],
    ["Remote", true, "unknown"],
    ["Remote, FL", undefined, "remote_us"],
    // review: a US country tag next to a non-US place must still count (Ashby/Lever multi-location shape)
    ["Remote - Canada or US", undefined, "remote_us"],
    ["Remote (Canada or US)", undefined, "remote_us"],
    ["Remote - Canada; United States", undefined, "remote_us"],
    ["Remote: Canada | USA", undefined, "remote_us"],
    ["Remote (EU or US)", undefined, "remote_us"],
    ["Remote, Canada / USA", undefined, "remote_us"],
    ["Canada or United States (Remote)", undefined, "remote_us"],
    ["Toronto, ON; United States", undefined, "unknown"],
    ["Canada; United States", true, "remote_us"],
    // review: South Florida region names, and bare Florida goes to the LLM
    ["South Florida", undefined, "south_florida"],
    ["South Florida (Hybrid)", undefined, "south_florida"],
    ["Boca", undefined, "south_florida"],
    ["Brickell, Miami", undefined, "south_florida"],
    ["Florida", undefined, "unknown"],
    ["Florida, United States", undefined, "unknown"],
    ["FL", undefined, "unknown"],
    ["Greece", undefined, "reject"], // remote flag alone may be worldwide; let the LLM decide
  ] as const)("%j (remote=%s) → %s", (text, remote, expected) => {
    expect(classifyLocation(text, remote)).toBe(expected);
  });
});

describe("federal location text", () => {
  it("reads USAJOBS remote and multi-city locations", () => {
    expect(classifyJobLocation("Anywhere in the U.S. (remote job)", true, "IT Specialist (APPSW)")).toBe("remote_us");
    expect(classifyJobLocation("Miami, Florida; Washington, District of Columbia", false, "Front End Developer")).toBe("south_florida");
  });
});

describe("classifyJobLocation with a place-less location", () => {
  it.each([
    ["Anywhere", true, "Senior Full Stack Java Engineer - Remote (US)", "remote_us"],
    ["Remote", false, "Frontend Engineer, USA only", "remote_us"],
    ["Anywhere", true, "Frontend Developer – LatAm", "reject"],
    ["", true, "React Developer (Brazil)", "reject"],
    ["Anywhere", true, "Frontend Developer - Americas", "unknown"],
    ["Anywhere", true, "Frontend Developer", "unknown"],
    ["Hybrid", false, "Frontend Developer (US)", "unknown"], // not remote, so a US title says nothing about where
    ["Hybrid", false, "Frontend Developer – Germany", "reject"],
    ["Remote - US", true, "Frontend Developer – LatAm", "remote_us"], // the location names a place, so the title doesn't override it
  ] as const)("%j + %j → %s", (loc, remote, title, expected) => {
    expect(classifyJobLocation(loc, remote, title)).toBe(expected);
  });
});
