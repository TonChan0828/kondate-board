import { z } from "zod";

/**
 * 外に公開する、返事の定義。
 * zod のままでは「書いていない項目は禁止」になり、前の定義を覚えている AI が、あとから増えた項目を拒否する。
 */
export function outputJsonSchema(schema: z.ZodType) {
  return z.toJSONSchema(schema, {
    io: "output",
    override: ({ jsonSchema }) => {
      if (jsonSchema.additionalProperties === false) delete jsonSchema.additionalProperties;
    },
  });
}

/** MCP の道具に渡す形。core の定義を緩めると型まで緩むので、公開する定義だけを差し替える。 */
export function toolOutput<T extends z.ZodType>(schema: T) {
  const standard = schema["~standard"];
  return {
    "~standard": {
      ...standard,
      jsonSchema: { ...standard.jsonSchema, output: () => outputJsonSchema(schema) },
    },
  };
}
