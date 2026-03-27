#!/bin/bash
# Generate TypeScript client from OpenAPI spec

set -e

if [ $# -lt 2 ]; then
  echo "Usage: $0 <openapi-spec.yaml> <output-dir>"
  exit 1
fi

OPENAPI_SPEC="$1"
OUTPUT_DIR="$2"

echo "Generating TypeScript client from $OPENAPI_SPEC..."
# Add code generation command here (e.g., using openapi-generator or swagger-codegen)

echo "TypeScript client generated in $OUTPUT_DIR"

