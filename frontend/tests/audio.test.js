import test from "node:test";
import assert from "node:assert/strict";
import { encodeWav } from "../app/audio.js";

test("encodes mono PCM samples as a 16 kHz WAV", () => {
  const view = new DataView(encodeWav(new Float32Array([-1, 0, 1])));
  assert.equal(view.byteLength, 50);
  assert.equal(view.getUint32(24, true), 16000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getUint32(40, true), 6);
  assert.equal(view.getInt16(44, true), -32768);
  assert.equal(view.getInt16(46, true), 0);
  assert.equal(view.getInt16(48, true), 32767);
});
