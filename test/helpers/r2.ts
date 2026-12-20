/** In-memory R2 bucket for unit tests: put/get/delete/list with prefix, enough for the photo flows. */
export type TestR2 = R2Bucket & { keys: () => string[] }

export function createTestR2(): TestR2 {
  const objects = new Map<string, { bytes: Uint8Array; contentType?: string }>()
  const bucket = {
    keys: () => [...objects.keys()].sort(),
    put: async (key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType?: string } }) => {
      objects.set(key, { bytes: new Uint8Array(value.slice(0)), contentType: options?.httpMetadata?.contentType })
      return { key }
    },
    get: async (key: string) => {
      const object = objects.get(key)
      if (!object) return null
      return { key, body: new Response(object.bytes).body, httpMetadata: { contentType: object.contentType }, size: object.bytes.length }
    },
    delete: async (keys: string | string[]) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key)
    },
    list: async ({ prefix = '' }: { prefix?: string } = {}) => ({
      objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })),
      truncated: false,
    }),
  }
  return bucket as unknown as TestR2
}
