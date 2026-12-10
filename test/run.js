#!/usr/bin/env node
/* 트립킷 테스트 실행기 — node test/run.js
   계산 로직(calc.js)만 검증하며 네트워크가 필요 없다. */
"use strict";

var path = require("path");
var calc = require(path.join(__dirname, "..", "calc.js"));
var tests = require(path.join(__dirname, "tests.js"));

var passed = 0;
var failed = [];

tests.forEach(function (test) {
  try {
    test.run(calc);
    passed += 1;
    console.log("  ✓ " + test.name);
  } catch (error) {
    failed.push({ name: test.name, message: (error && error.message) || String(error) });
    console.log("  ✗ " + test.name);
    console.log("    → " + ((error && error.message) || String(error)));
  }
});

console.log("");
console.log("트립킷 테스트: " + passed + "통과 · " + failed.length + "실패 (총 " + tests.length + ")");

process.exit(failed.length ? 1 : 0);
