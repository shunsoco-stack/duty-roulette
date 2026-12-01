const test = require("node:test");
const assert = require("node:assert/strict");
const { NOW, fixture } = require("./helpers");
const { confirmDraw, replaceAssignment } = require("../src/lib/draw.ts");
const { replacementCandidates } = require("../src/lib/fairness.ts");
const { toggleAbsence } = require("../src/lib/absence.ts");

test("交代先がほかの当番の担当者だけなら同日重複を許可する", () => {
  let state = fixture();
  const duty = state.duties[0];
  duty.memberIds = ["m0", "m1"];
  state = confirmDraw(state, "notes", ["m1"], NOW);
  state = confirmDraw(state, duty.id, ["m0"], NOW);
  const record = state.history[1];

  const options = replacementCandidates(state, duty, record.date, record.memberIds);
  assert.deepEqual(options.members.map((member) => member.id), ["m1"]);
  assert.equal(options.overlapRelaxed, true);

  const replaced = replaceAssignment(state, record.id, "m0", "m1", "交代", NOW);
  assert.deepEqual(replaced.history[1].memberIds, ["m1"]);
  assert.deepEqual(replaced.audit[0].from, ["m0"]);
  assert.deepEqual(replaced.audit[0].to, ["m1"]);

  const absent = toggleAbsence(state, "m1", record.date, "外出");
  assert.deepEqual(replacementCandidates(absent, duty, record.date, record.memberIds), {
    members: [],
    overlapRelaxed: false,
  });
  assert.throws(() => replaceAssignment(absent, record.id, "m0", "m1", "交代", NOW), /対象外/);
});

test("2人当番の交代でもほかの当番がない交代先が1人いれば重複を避ける", () => {
  let state = fixture();
  const duty = state.duties[0];
  duty.count = 2;
  duty.memberIds = ["m0", "m1", "m2", "m3"];
  state.duties[1].count = 2;
  state.noOverlap = false;
  state = confirmDraw(state, duty.id, ["m0", "m1"], NOW);
  state = confirmDraw(state, "notes", ["m0", "m1"], NOW);
  state = confirmDraw(state, "kitchen", ["m3"], NOW);
  state.noOverlap = true;
  const record = state.history[0];

  const options = replacementCandidates(state, duty, record.date, record.memberIds);
  assert.deepEqual(options.members.map((member) => member.id), ["m2"]);
  assert.equal(options.overlapRelaxed, false);
  assert.throws(() => replaceAssignment(state, record.id, "m1", "m3", "交代", NOW), /対象外/);

  const replaced = replaceAssignment(state, record.id, "m1", "m2", "交代", NOW);
  assert.deepEqual(replaced.history[0].memberIds, ["m0", "m2"]);
});
