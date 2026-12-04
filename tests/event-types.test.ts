import test from "node:test";
import assert from "node:assert/strict";
import { eventTypeKey, getEventTypeOptions, taskEventType } from "../src/lib/eventTypes";

test("event types are trimmed, case-insensitive, and fall back to legacy categories", () => {
  const tasks = [
    { eventType: " Work ", category: "Client" },
    { eventType: "work", category: "Other" },
    { eventType: "", category: " Projects " },
  ];

  assert.deepEqual(getEventTypeOptions(tasks), [
    { key: "projects", label: "Projects" },
    { key: "work", label: "Work" },
  ]);
  assert.equal(taskEventType({ eventType: "  ", category: "Home" }), "Home");
  assert.equal(eventTypeKey(" Work "), "work");
});
