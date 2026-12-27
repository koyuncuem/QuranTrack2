#!/bin/sh
# Needs clang and wasm-ld.
cd "$(dirname "$0")/../engine" && clang --target=wasm32 -O3 -msimd128 -fno-math-errno -nostdlib -mbulk-memory -fno-builtin \
  -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=65536 -o tracker.wasm tracker.c && ls -l tracker.wasm
